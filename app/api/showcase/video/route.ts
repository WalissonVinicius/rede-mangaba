import { isLocalPreview, ownPreviewProject, previewProfile, previewProjects, previewViewer, savePreviewProject } from "@/lib/local-community";
import { maxVideoBytes, mp4Duration, preparePreviewVideo } from "@/lib/preview-video";
import { sameOrigin } from "@/lib/request-origin";
import { hostedVideoLimit, projectInput } from "@/lib/showcase";
import { hostedOwner, hostedRpc, hostedService, hostedShowcase, hostedShowcaseEnabled, hostedVoter } from "@/lib/hosted-showcase";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { z } from "zod";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const error = (message: string, status: number) => Response.json({ error: message }, { status });
  if (!sameOrigin(request)) return error("Reabra a página para enviar o vídeo.", 403);
  if (!isLocalPreview(request)) {
    if (!hostedShowcaseEnabled) return error("O envio está indisponível.", 503);
    if (Number(request.headers.get("content-length")) > hostedVideoLimit + 280000) return error("Envie um vídeo de até 3 MB.", 413);
    try {
      const owner = await hostedOwner(request);
      if (!owner) return error("Entre para publicar o vídeo.", 401);
      const catalog = await hostedShowcase(owner);
      if (!catalog.profileId) return error("Salve seu perfil antes de publicar o vídeo.", 403);
      const form = await request.formData();
      const file = form.get("file"), cover = form.get("poster"), id = form.get("id");
      const project = projectInput.safeParse(JSON.parse(String(form.get("project"))));
      if (!project.success || !(file instanceof File) || !(cover instanceof File) || (id && !z.string().uuid().safeParse(id).success)) {
        return error("Confira o projeto e o vídeo.", 400);
      }
      if (id && !catalog.projects.some(item => item.id === id && item.mine)) return error("Somente o autor pode editar a capa.", 403);
      if (file.size > hostedVideoLimit || cover.size > 256000) return error("Envie um vídeo de até 3 MB.", 413);
      const bytes = Buffer.from(await file.arrayBuffer());
      const seconds = mp4Duration(bytes);
      if (!seconds || seconds > 60) return error("Envie um vídeo MP4 válido de até 60 segundos.", 422);
      const poster = sharp(Buffer.from(await cover.arrayBuffer()), { limitInputPixels: 3_000_000 });
      const info = await poster.metadata();
      if (info.format !== "jpeg") return error("Não consegui ler o vídeo. Escolha um quadro de capa.", 422);
      const webp = await poster.resize({ width: 640, height: 640, fit: "inside", withoutEnlargement: true }).webp().toBuffer();
      const storage = hostedService().storage.from("mangaba-videos");
      const version = randomUUID();
      const files = [version + ".mp4", version + ".webp"];
      let saved: string | null = null;
      try {
        const media = await storage.upload(files[0], bytes, { contentType: "video/mp4" });
        if (media.error) throw media.error;
        const image = await storage.upload(files[1], webp, { contentType: "image/webp" });
        if (image.error) throw image.error;
        saved = await hostedRpc<string | null>("save", { p_owner: owner, p_project: id || null,
          p_data: project.data, p_video: { version, duration: Math.ceil(seconds) }, p_remove_video: false });
      } finally {
        if (!saved) await storage.remove(files);
      }
      return saved ? Response.json({ id: saved, ...await hostedShowcase(owner, hostedVoter(request)) })
        : error("O projeto não está disponível.", 404);
    } catch { return error("Não consegui ler o vídeo. Confira o arquivo e tente novamente.", 422); }
  }
  const owner = previewViewer(request);
  const profile = previewProfile(owner);
  if (!owner || !profile) return error("Crie seu perfil antes de enviar o vídeo.", 401);
  const limit = maxVideoBytes + 16384;
  const body = request.body?.getReader();
  if (!body || Number(request.headers.get("content-length")) > limit) return error("Envie um vídeo de até 32 MB.", 413);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const next = await body.read();
      if (next.done) break;
      size += next.value.length;
      if (size > limit) {
        await body.cancel();
        return error("Envie um vídeo de até 32 MB.", 413);
      }
      chunks.push(next.value);
    }
    const form = await new Response(Buffer.concat(chunks), { headers: request.headers }).formData();
    const file = form.get("file");
    const id = form.get("id");
    const project = projectInput.safeParse(JSON.parse(String(form.get("project"))));
    if (!(file instanceof File) || !project.success || (id && typeof id !== "string")) return error("Confira o projeto e o arquivo de vídeo.", 400);
    if (id && !ownPreviewProject(owner, id)) return error("Somente o autor pode editar a capa.", 403);
    const frame = Number(form.get("frame")) || 0;
    const video = await preparePreviewVideo(file, frame);
    const saved = savePreviewProject(owner, project.data, id || undefined, video);
    if (!saved) return error("Esse projeto não está mais disponível.", 404);
    return Response.json({ id: saved, projects: previewProjects(owner), signedIn: true, preview: true, profileId: profile.id });
  } catch (cause) {
    return error(cause instanceof Error && /^(O vídeo|Envie um vídeo|Exporte o MP4)/.test(cause.message)
      ? cause.message : "Não consegui ler o vídeo. Tente exportar um novo MP4.", 422);
  } finally {
    body.releaseLock();
  }
}
