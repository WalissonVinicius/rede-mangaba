import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { MediaError, mediaLimits, prepareImage, prepareVideo, readUpload } from "@/lib/face-media";
import { facePhase, mediaKinds, type MediaKind } from "@/lib/face-vote";
import { faceStorage, hostedFaceAdd, hostedFaceState, hostedImageBytes, hostedVideoBytes, videoTypes } from "@/lib/hosted-face";
import { hostedOwner, hostedShowcaseEnabled } from "@/lib/hosted-showcase";
import { addPreviewFaceMedia, isLocalPreview, previewFaceMediaCount, previewProfile, previewViewer } from "@/lib/local-community";
import { sameOrigin } from "@/lib/request-origin";

export const runtime = "nodejs";

const error = (message: string, status: number) => Response.json({ error: message }, { status });
const uuid = /^[a-f0-9-]{36}$/;
const MB = 1024 * 1024;

// Recebe um arquivo por vez, cru no corpo (?tipo=capa|imagem|video|figurinha). O tipo real é
// descoberto pelo conteúdo, então tanto faz o nome ou a extensão que o celular mandar.
export async function POST(request: Request) {
  if (!sameOrigin(request)) return error("Reabra o site para enviar.", 403);
  if (facePhase() !== "aberta") return error("Os envios estão fechados.", 409);
  const kind = new URL(request.url).searchParams.get("tipo") as MediaKind;
  if (!mediaKinds.includes(kind)) return error("Tipo de arquivo inválido.", 400);
  if (!isLocalPreview(request)) return hosted(request, kind);
  const owner = previewViewer(request);
  if (!owner || !previewProfile(owner)) return error("Entre e salve seu perfil para enviar.", 401);
  const limit = mediaLimits[kind];
  if (kind !== "capa" && previewFaceMediaCount(owner, kind) >= limit.count) {
    return error(`Cada personagem pode ter até ${limit.count} arquivos desse tipo.`, 409);
  }
  try {
    const bytes = await readUpload(request, limit.bytes);
    const file = kind === "video" ? await prepareVideo(bytes) : { ...await prepareImage(kind, bytes), poster: undefined };
    return Response.json(addPreviewFaceMedia(owner, kind, file.mime, file.bytes, file.poster));
  } catch (cause) {
    return error(cause instanceof MediaError ? cause.message : "Não foi possível enviar o arquivo.", 422);
  }
}

// Site hospedado. Imagens chegam aqui (até 4 MB, já reduzidas no aparelho) e viram WebP no Storage.
// Vídeos não passam pela Vercel: ?etapa=assinar devolve um link de envio direto ao Storage, e depois
// ?arquivo=<id> recebe a capa do vídeo (um quadro tirado no aparelho) e registra o arquivo.
async function hosted(request: Request, kind: MediaKind) {
  if (!hostedShowcaseEnabled) return error("O envio está indisponível.", 503);
  const params = new URL(request.url).searchParams;
  const limit = mediaLimits[kind].count;
  try {
    const owner = await hostedOwner(request);
    if (!owner) return error("Entre e salve seu perfil para enviar.", 401);
    if (kind !== "video") {
      const image = await prepareImage(kind, await readUpload(request, hostedImageBytes));
      const path = `${owner}/${randomUUID()}.webp`;
      const upload = await faceStorage().upload(path, image.bytes, { contentType: image.mime });
      if (upload.error) throw upload.error;
      const saved = await hostedFaceAdd(owner, kind, image.mime, path, null, limit);
      return saved.media ? Response.json(saved.media) : error(saved.error, 409);
    }
    if (params.get("etapa") === "assinar") {
      const input = await request.json().catch(() => null);
      if (!videoTypes.includes(input?.type) || !(input?.size > 0)) return error("Use um vídeo MP4, MOV ou WebM.", 422);
      if (input.size > hostedVideoBytes) return error(`O vídeo deve ter até ${hostedVideoBytes / MB} MB.`, 413);
      const state = await hostedFaceState(owner);
      if (!state.member) return error("Entre e salve seu perfil para enviar.", 401);
      if ((state.draft?.media ?? []).filter(item => item.kind === "video").length >= limit) {
        return error(`Cada personagem pode ter até ${limit} vídeos.`, 409);
      }
      const id = randomUUID();
      const { data, error: failure } = await faceStorage().createSignedUploadUrl(`${owner}/${id}.video`);
      if (failure || !data) throw failure;
      return Response.json({ id, url: data.signedUrl });
    }
    const id = params.get("arquivo") ?? "";
    if (!uuid.test(id)) return error("Envie o vídeo de novo.", 400);
    const path = `${owner}/${id}.video`;
    const video = await inspectVideo(path);
    if (!video) return error("Não reconheci esse vídeo. Use MP4, MOV ou WebM.", 422);
    const frame = await sharp(await readUpload(request, 3 * MB), { limitInputPixels: 40_000_000 })
      .resize(900, 900, { fit: "inside", withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
    const poster = `${owner}/${id}.webp`;
    const upload = await faceStorage().upload(poster, frame, { contentType: "image/webp" });
    if (upload.error) {
      await faceStorage().remove([path]);
      throw upload.error;
    }
    const saved = await hostedFaceAdd(owner, "video", video.mime, path, poster, limit);
    return saved.media ? Response.json(saved.media) : error(saved.error, 409);
  } catch (cause) {
    return error(cause instanceof MediaError ? cause.message : "Não foi possível enviar o arquivo. Tente de novo.", 422);
  }
}

// Confere o que chegou ao Storage sem baixar tudo: o tamanho e os primeiros bytes (MP4/MOV têm "ftyp"; WebM/MKV, 1A45DFA3).
// Um arquivo que não é vídeo é apagado.
async function inspectVideo(path: string) {
  const { data } = await faceStorage().createSignedUrl(path, 60);
  if (!data) return null;
  const response = await fetch(data.signedUrl, { headers: { Range: "bytes=0-31" }, cache: "no-store", signal: AbortSignal.timeout(8000) });
  const head = response.status === 206 ? new Uint8Array(await response.arrayBuffer()) : null;
  if (response.status !== 206) await response.body?.cancel();
  const size = Number(response.headers.get("content-range")?.split("/")[1]);
  const mime = response.headers.get("content-type")?.split(";")[0] ?? "";
  const known = head && (String.fromCharCode(...head.subarray(4, 8)) === "ftyp"
    || (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3));
  if (known && size > 0 && size <= hostedVideoBytes && videoTypes.includes(mime)) return { mime };
  await faceStorage().remove([path]);
  return null;
}
