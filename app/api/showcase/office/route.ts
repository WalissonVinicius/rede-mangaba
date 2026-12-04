import { z } from "zod";
import { discoverOffice, officeVersion, parseOfficeUrl } from "@/lib/github-office";
import { isLocalPreview, officeSnapshot, ownPreviewProject, previewViewer, publishedOffice, publishOffice } from "@/lib/local-community";
import { hostedOwner, hostedRooms, hostedRpc, hostedShowcase } from "@/lib/hosted-showcase";
import { officeThumbnail } from "@/lib/office-thumbnail";
import { publicOffices } from "@/lib/public-offices";
import { sameOrigin } from "@/lib/request-origin";

const input = z.object({
  project: z.string().uuid(),
  tracking: z.string().max(2048),
  commit: z.string().regex(/^[a-f0-9]{40}$/),
  harness: z.enum(["crewai", "claude"]).optional(),
  expected: z.union([z.string().uuid(), z.literal("")]),
});

const thumbnails = new Map<string, Promise<Buffer>>();

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const example = publicOffices.find(item => item.id === params.get("exemplo"));
  const project = z.string().uuid().safeParse(params.get("projeto"));
  const published = !example && project.success
    ? isLocalPreview(request) ? publishedOffice(project.data) : (await hostedRooms())[project.data] : undefined;
  const office = example?.office ?? published?.office;
  if (!office?.agents.length) return new Response(null, { status: 404 });
  const revision = z.string().uuid().safeParse(published?.revision);
  const key = example ? `${example.id}:${office.commit}` : revision.success && project.success ? `${project.data}:${revision.data}` : undefined;
  const tag = example ? `"office-thumb-v2-${key}"` : revision.success ? `"office-thumb-v2-${revision.data}"` : undefined;
  const stable = revision.success && params.get("revisao") === revision.data;
  const headers: Record<string, string> = {
    "Content-Type": "image/webp",
    "Cache-Control": example ? "private, max-age=3600" : stable ? "private, max-age=86400, immutable" : "no-store",
  };
  if (tag && (example || stable)) {
    headers.ETag = tag;
    if (request.headers.get("If-None-Match") === tag) return new Response(null, { headers, status: 304 });
  }
  try {
    let thumbnail = key && thumbnails.get(key);
    if (!thumbnail) {
      thumbnail = officeThumbnail(office, published?.seats);
      if (key) {
        if (thumbnails.size >= 12) thumbnails.delete(thumbnails.keys().next().value!);
        thumbnails.set(key, thumbnail);
      }
    }
    return new Response(new Uint8Array(await thumbnail), { headers });
  } catch {
    if (key) thumbnails.delete(key);
    return new Response(null, { status: 500 });
  }
}

export async function POST(request: Request) {
  const error = (message: string, status: number) => Response.json({ error: message }, { status });
  if (!sameOrigin(request)) return error("Reabra a página para publicar.", 403);
  const preview = isLocalPreview(request);
  const owner = preview ? previewViewer(request) : await hostedOwner(request);
  if (!owner) return error("Entre para publicar o escritório.", 401);
  const data = input.safeParse(await request.json().catch(() => null));
  if (!data.success) return error("Confira o projeto e a versão importada.", 400);
  const { project, tracking, commit, harness, expected } = data.data;
  const owned = preview ? ownPreviewProject(owner, project) : (await hostedShowcase(owner)).projects.some(item => item.id === project && item.mine);
  if (!owned) return error("Somente o autor pode vincular este projeto.", 403);
  try {
    const office = await discoverOffice(officeVersion(parseOfficeUrl(tracking), commit), harness);
    if (!office.agents.length) return error("Importe uma equipe antes de publicar.", 422);
    const previous = preview ? undefined : (await hostedRooms())[project];
    const result = preview ? publishOffice(owner, project, office, tracking, harness, expected)
      : await hostedRpc<boolean>("publish", { p_owner: owner, p_project: project, p_expected: expected,
        p_office: { ...officeSnapshot(office, tracking, harness, previous), publishedAt: Date.now() } }) ? "ok" : "conflict";
    if (result === "forbidden") return error("Esse projeto não está mais disponível.", 403);
    if (result === "conflict") return error("A sala já mudou. Abra a versão publicada e revise novamente.", 409);
    return Response.json({ href: "/agentes?projeto=" + project });
  } catch {
    return error("Não foi possível confirmar a equipe no GitHub. A sala publicada continua disponível.", 502);
  }
}
