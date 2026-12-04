import { Resolver } from "node:dns/promises";
import { get } from "node:https";
import type { IncomingMessage } from "node:http";
import { isIP } from "node:net";
import type { User } from "@supabase/supabase-js";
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

async function readPublicResource(start: URL, signal: AbortSignal, accept: string) {
  const first = publicUrl(start.href);
  if (!first) return null;
  let url = first;
  for (let hop = 0; hop <= 2; hop++) {
    const address = await publicAddress(url.hostname, signal);
    // Mantém o IP validado na conexão e usa o domínio original para SNI e verificação do certificado.
    const response = await new Promise<IncomingMessage>((resolve, reject) => {
      get({
        hostname: address, port: 443, servername: url.hostname, path: url.pathname + url.search,
        agent: false, signal, maxHeaderSize: 16384,
        headers: { Host: url.host, Accept: accept, "Accept-Encoding": "identity",
          "User-Agent": "Mangaba-Profile/1.0 (+https://mangaba.walisson.dev)" },
      }, resolve).on("error", reject);
    });
    const status = response.statusCode ?? 0;
    if (status === 200) return { url, response };
    response.destroy();
    if (![301, 302, 303, 307, 308].includes(status)) return null;
    const next = publicUrl(response.headers.location ?? "", url);
    if (!next) return null;
    url = next;
  }
  return null;
}

async function readBody(response: IncomingMessage, limit: number, truncate = false) {
  if (!truncate && Number(response.headers["content-length"]) > limit) return null;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of response) {
    const bytes = Buffer.from(chunk);
    if (!truncate && size + bytes.length > limit) return null;
    const part = bytes.subarray(0, limit - size);
    chunks.push(part);
    size += part.length;
    if (truncate && size === limit) break;
  }
  return Buffer.concat(chunks, size);
}

function contentType(response: IncomingMessage) {
  return response.headers["content-type"]?.split(";")[0].trim().toLowerCase() ?? "";
}

export async function readPublicPage(start: URL, signal: AbortSignal) {
  const resource = await readPublicResource(start, signal, "text/html");
  if (!resource) return null;
  const { url, response } = resource;
  try {
    if (!["text/html", "application/xhtml+xml"].includes(contentType(response))
      || /noimageindex/i.test(String(response.headers["x-robots-tag"] ?? ""))) return null;
    const body = await readBody(response, maxBytes, true);
    return body ? { url, body: body.toString("utf8") } : null;
  } finally {
    response.destroy();
  }
}

export async function readPublicImage(start: URL, signal: AbortSignal) {
  const formats = ["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"];
  const resource = await readPublicResource(start, signal, formats.join(", "));
  if (!resource) return null;
  try {
    if (!formats.includes(contentType(resource.response))) return null;
    return await readBody(resource.response, 3 * 1024 * 1024);
  } finally {
    resource.response.destroy();
  }
}

export function openGraphImages(html: string, base: URL) {
  const images = new Set<string>();
  let allowed = true;
  const parser = new Parser({ onopentag(tag, attrs) {
    if (tag !== "meta") return;
    const property = (attrs.property || attrs.name || "").trim().toLowerCase();
    if (property === "robots" && /noimageindex/i.test(attrs.content ?? "")) allowed = false;
    if (images.size >= 3 || !["og:image", "og:image:url", "og:image:secure_url"].includes(property)) return;
    const image = publicUrl(attrs.content?.trim() ?? "", base);
    if (image) images.add(image.href);
  } });
  parser.end(html);
  return allowed ? [...images] : [];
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

const githubHost = /^(?:www\.)?github\.com$/;
const linkedinHost = /(^|\.)linkedin\.com$/;
const githubPath = /^\/([a-z\d](?:[a-z\d-]{0,37}[a-z\d])?)\/?$/i;
const linkedinPath = /^\/in\/[^/]+\/?$/i;
const portraitLabel = /\b(?:foto (?:de|do) perfil|retrato|portrait|headshot|profile (?:photo|picture|image))\b/i;

export function profileUrl(value: string) {
  const address = value.trim().replace(/^http:\/\//i, "https://");
  const url = publicUrl(/^[\w.-]+\.[a-z]{2,63}(?:[/?#]|$)/i.test(address) ? "https://" + address : address);
  if (url && githubHost.test(url.hostname)) {
    url.pathname = url.pathname.replace(/^\/+/, "/");
    if (!githubPath.test(url.pathname)) return null;
    url.search = "";
  }
  if (url && linkedinHost.test(url.hostname) && !linkedinPath.test(url.pathname)) return null;
  return url;
}

export function photoMetadata(html: string, base: URL) {
  const people: string[] = [];
  const portraits: string[] = [];
  const social: string[] = [];
  let socialImage = "";
  const github = githubHost.test(base.hostname);
  const linkedin = linkedinHost.test(base.hostname);
  let githubLogin = "";
  let githubAvatar = "";
  let personDepth = 0;
  let script: string | null = null;
  let allow = true;
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (tag === "script" && attrs.type?.toLowerCase() === "application/ld+json") script = "";
      if (github) {
        if (personDepth || /^https?:\/\/schema\.org\/Person$/i.test(attrs.itemtype ?? "")) personDepth++;
        if (personDepth && tag === "a" && attrs.itemprop === "image" && !githubAvatar) githubAvatar = attrs.href ?? "";
      }
      if (tag === "img" && portraits.length < 4) {
        const portrait = linkedin ? attrs.class?.split(/\s+/).includes("top-card-layout__entity-image") : portraitLabel.test(attrs.alt ?? "");
        const source = attrs["data-delayed-url"] || attrs["data-src"] || attrs.src;
        if (portrait && source) portraits.push(source);
      }
      if (tag !== "meta") return;
      const property = (attrs.property || attrs.name || "").toLowerCase();
      if (["og:image", "og:image:url", "og:image:secure_url"].includes(property)) {
        socialImage = attrs.content ?? "";
        if (linkedin && socialImage && social.length < 4) social.push(socialImage);
      }
      if (property === "og:image:alt" && socialImage && social.length < 4 && portraitLabel.test(attrs.content ?? "")) social.push(socialImage);
      if (property === "profile:username") githubLogin = attrs.content?.toLowerCase() ?? "";
      if (property === "robots" && /noimageindex/i.test(attrs.content ?? "")) allow = false;
    },
    ontext(text) { if (script !== null) script += text; },
    onclosetag(tag) {
      if (personDepth) personDepth--;
      if (tag !== "script" || script === null) return;
      try { personImages(JSON.parse(script), people); } catch { /* Metadados opcionais. */ }
      script = null;
    },
  });
  parser.end(html);
  if (!allow) return [];
  if (github) {
    const avatar = publicUrl(githubAvatar, base);
    return githubLogin === githubPath.exec(base.pathname)?.[1].toLowerCase() &&
      avatar?.hostname === "avatars.githubusercontent.com" && /^\/u\/\d+$/.test(avatar.pathname) ? [avatar.href] : [];
  }
  if (linkedin && !linkedinPath.test(base.pathname)) return [];
  const images = [...people, ...portraits, ...social]
    .map(value => publicUrl(value, base))
    .filter((url): url is URL => !!url && (!linkedin || (url.hostname === "media.licdn.com" && url.pathname.includes("profile-displayphoto"))))
    .map(url => url.href);
  return [...new Set(images)].slice(0, 4);
}

async function fromProfile(profile: URL): Promise<Candidate[]> {
  const signal = AbortSignal.timeout(4000);
  try {
    const page = await readPublicPage(profile, signal);
    if (!page || (githubHost.test(profile.hostname) && !githubHost.test(page.url.hostname))
      || (linkedinHost.test(profile.hostname) && !linkedinHost.test(page.url.hostname))) return [];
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

export function googlePhoto(user: Pick<User, "identities">): Candidate | null {
  for (const identity of user.identities ?? []) {
    if (identity.provider !== "google") continue;
    const picture = identity.identity_data?.picture || identity.identity_data?.avatar_url;
    const url = typeof picture === "string" ? publicUrl(picture) : null;
    if (url && /^lh\d+\.googleusercontent\.com$/.test(url.hostname)) return { url: url.href, source: "Conta Google" };
  }
  return null;
}

export async function findPhotos(links: string[], accountPhoto: Candidate | null = null) {
  const profiles = [...new Set(links.map(value => profileUrl(value)?.href).filter((href): href is string => !!href))];
  const candidates = new Map<string, Candidate>();
  if (accountPhoto) candidates.set(accountPhoto.url, accountPhoto);
  for (let i = 0; i < profiles.length && candidates.size < 5; i += 3) {
    const batch = await Promise.all(profiles.slice(i, i + 3).map(href => fromProfile(new URL(href))));
    for (const candidate of batch.flat()) if (!candidates.has(candidate.url)) candidates.set(candidate.url, candidate);
  }
  return [...candidates.values()].slice(0, 5);
}
