import { Resolver } from "node:dns/promises";
import { get } from "node:https";
import type { IncomingMessage } from "node:http";
import { isIP } from "node:net";
import { Parser } from "htmlparser2";
import ipaddr from "ipaddr.js";

type Candidate = { url: string; source: string };
const maxBytes = 256 * 1024;

export function publicUrl(value: string, base?: URL) {
  if (!value || value.length > 2048 || /[\s\\\u0000-\u001f]/u.test(value)) return null;
  try {
    const url = new URL(value, base);
    if (url.protocol !== "https:" || url.username || url.password || url.port || isIP(url.hostname)
      || !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/i.test(url.hostname)
      || /\.(?:local|localhost|internal|onion)$/i.test(url.hostname)) return null;
    url.hash = "";
    return url;
  } catch {
    return null;
  }
}

async function publicAddress(host: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const resolver = new Resolver({ timeout: 1100, tries: 1 });
  const cancel = () => resolver.cancel();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const addresses = await resolver.resolve4(host);
    if (!addresses.length || addresses.some(ip => ipaddr.IPv4.parse(ip).range() !== "unicast")) {
      throw new Error("Endereço de rede indisponível.");
    }
    return addresses[0];
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

async function readPublicPage(start: URL, signal: AbortSignal, json = false) {
  let url = start;
  for (let hop = 0; hop <= 2; hop++) {
    const address = await publicAddress(url.hostname, signal);
    // Mantém o IP validado na conexão e usa o domínio original para SNI e verificação do certificado.
    const response = await new Promise<IncomingMessage>((resolve, reject) => {
      get({
        hostname: address, port: 443, servername: url.hostname, path: url.pathname + url.search,
        agent: false, signal, maxHeaderSize: 16384,
        headers: { Host: url.host, Accept: json ? "application/json" : "text/html", "Accept-Encoding": "identity",
          "User-Agent": "Mangaba-Profile/1.0 (+https://mangaba.walisson.dev)" },
      }, resolve).on("error", reject);
    });
    try {
      const status = response.statusCode ?? 0;
      if ([301, 302, 303, 307, 308].includes(status)) {
        const next = publicUrl(response.headers.location ?? "", url);
        if (!next || hop === 2) return null;
        url = next;
        continue;
      }
      const type = response.headers["content-type"]?.split(";")[0].trim().toLowerCase();
      if (status !== 200 || !(json ? type === "application/json" : type === "text/html" || type === "application/xhtml+xml")
        || /noimageindex/i.test(String(response.headers["x-robots-tag"] ?? ""))) return null;
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of response) {
        const part = Buffer.from(chunk).subarray(0, maxBytes - size);
        chunks.push(part);
        size += part.length;
        if (size === maxBytes) break;
      }
      return { url, body: Buffer.concat(chunks, size).toString("utf8") };
    } finally {
      response.destroy();
    }
  }
  return null;
}

function personImages(document: unknown, result: string[], depth = 0) {
  if (!document || typeof document !== "object" || depth > 6 || result.length >= 4) return;
  if (Array.isArray(document)) {
    for (const node of document.slice(0, 32)) personImages(node, result, depth + 1);
    return;
  }
  const node = document as Record<string, unknown>;
  const types = Array.isArray(node["@type"]) ? node["@type"] : [node["@type"]];
  if (types.some(type => typeof type === "string" && /^(?:https?:\/\/schema\.org\/)?Person$/i.test(type))) {
    const images = Array.isArray(node.image) ? node.image : [node.image];
    for (const image of images.slice(0, 4)) {
      const value = typeof image === "string" ? image : image?.contentUrl ?? image?.url;
      if (typeof value === "string") result.push(value);
    }
  }
  personImages(node.mainEntity, result, depth + 1);
  personImages(node["@graph"], result, depth + 1);
}

export function photoMetadata(html: string, base: URL) {
  const people: string[] = [];
  const og: string[] = [];
  let script: string | null = null;
  let allow = true;
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (tag === "script" && attrs.type?.toLowerCase() === "application/ld+json") script = "";
      if (tag !== "meta") return;
      const property = (attrs.property || attrs.name || "").toLowerCase();
      if ((property === "og:image" || property === "og:image:secure_url") && attrs.content && og.length < 4) og.push(attrs.content);
      if (property === "robots" && /noimageindex/i.test(attrs.content ?? "")) allow = false;
    },
    ontext(text) { if (script !== null) script += text; },
    onclosetag(tag) {
      if (tag !== "script" || script === null) return;
      try { personImages(JSON.parse(script), people); } catch { /* Metadados opcionais. */ }
      script = null;
    },
  });
  parser.end(html);
  if (!allow) return [];
  const images = [...people, ...og].map(value => publicUrl(value, base)?.href).filter((value): value is string => !!value);
  return [...new Set(images)].slice(0, 4);
}

async function fromProfile(profile: URL): Promise<Candidate[]> {
  const signal = AbortSignal.timeout(4000);
  try {
    if (/^(?:www\.)?github\.com$/.test(profile.hostname)) {
      const username = /^\/([a-z\d](?:[a-z\d-]{0,37}[a-z\d])?)\/?$/i.exec(profile.pathname)?.[1];
      if (!username) return [];
      const page = await readPublicPage(new URL("https://api.github.com/users/" + username), signal, true);
      if (!page) return [];
      const user = JSON.parse(page.body);
      const avatar = typeof user.avatar_url === "string" ? publicUrl(user.avatar_url) : null;
      if (user.type !== "User" || user.login?.toLowerCase() !== username.toLowerCase() || avatar?.hostname !== "avatars.githubusercontent.com") return [];
      return [{ url: avatar.href, source: profile.href }];
    }
    const linkedIn = /(^|\.)linkedin\.com$/.test(profile.hostname);
    if (linkedIn && !/^\/in\/[^/]+\/?$/i.test(profile.pathname)) return [];
    const page = await readPublicPage(profile, signal);
    if (!page || (linkedIn && !/^\/in\/[^/]+\/?$/i.test(page.url.pathname))) return [];
    const results: Candidate[] = [];
    for (const url of photoMetadata(page.body, page.url)) {
      try {
        await publicAddress(new URL(url).hostname, signal);
        results.push({ url, source: profile.href });
      } catch { /* Outra sugestão pode ter um endereço público válido. */ }
    }
    return results;
  } catch {
    return [];
  }
}

export async function findPhotos(links: string[]) {
  const profiles = [...new Set(links)].map(value => publicUrl(value)).filter((url): url is URL => !!url);
  const candidates = new Map<string, Candidate>();
  for (let i = 0; i < profiles.length && candidates.size < 5; i += 3) {
    const batch = await Promise.all(profiles.slice(i, i + 3).map(fromProfile));
    for (const candidate of batch.flat()) if (!candidates.has(candidate.url)) candidates.set(candidate.url, candidate);
  }
  return [...candidates.values()].slice(0, 5);
}
