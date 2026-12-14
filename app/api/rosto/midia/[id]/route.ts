import { facePhase } from "@/lib/face-vote";
import { faceStorage, hostedFaceFile, hostedFaceRemove } from "@/lib/hosted-face";
import { hostedOwner, hostedShowcaseEnabled } from "@/lib/hosted-showcase";
import { isLocalPreview, previewFaceMediaFile, previewViewer, removePreviewFaceMedia } from "@/lib/local-community";
import { videoSlice } from "@/lib/preview-video";
import { sameOrigin } from "@/lib/request-origin";

export const runtime = "nodejs";

const uuid = /^[a-f0-9-]{36}$/;

export async function GET(request: Request, { params }: RouteContext<"/api/rosto/midia/[id]">) {
  const { id } = await params;
  const poster = new URL(request.url).searchParams.has("capa");
  // No site hospedado, o arquivo vem do Storage privado por um link assinado (que já responde por partes ao iPhone).
  if (!isLocalPreview(request)) {
    if (!hostedShowcaseEnabled || !uuid.test(id)) return new Response(null, { status: 404 });
    try {
      const file = await hostedFaceFile(id);
      const path = poster ? file?.poster : file?.path;
      if (!path) return new Response(null, { status: 404 });
      const { data } = await faceStorage().createSignedUrl(path, 3600);
      if (!data) return new Response(null, { status: 404 });
      return new Response(null, { status: 302, headers: { Location: data.signedUrl, "Cache-Control": "private, max-age=1800" } });
    } catch {
      return new Response(null, { status: 503 });
    }
  }
  const stored = uuid.test(id) ? previewFaceMediaFile(id) : undefined;
  const source = poster ? stored?.poster : stored?.bytes;
  if (!stored || !source) return new Response(null, { status: 404 });
  const bytes = Buffer.from(source);
  const video = !poster && stored.mime === "video/mp4";
  const headers = new Headers({
    "Content-Type": poster ? "image/webp" : stored.mime, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff",
  });
  // O Safari do iPhone só toca vídeo se o servidor responder por partes (Range).
  const range = video ? request.headers.get("range") : null;
  if (video) headers.set("Accept-Ranges", "bytes");
  if (range) {
    const part = videoSlice(range, bytes.length);
    if (!part) {
      headers.set("Content-Range", "bytes */" + bytes.length);
      return new Response(null, { status: 416, headers });
    }
    const [start, end] = part;
    headers.set("Content-Range", `bytes ${start}-${end}/${bytes.length}`);
    headers.set("Content-Length", String(end - start + 1));
    return new Response(bytes.subarray(start, end + 1), { status: 206, headers });
  }
  headers.set("Content-Length", String(bytes.length));
  return new Response(bytes, { headers });
}

export async function DELETE(request: Request, { params }: RouteContext<"/api/rosto/midia/[id]">) {
  const { id } = await params;
  if (!sameOrigin(request) || (!isLocalPreview(request) && !hostedShowcaseEnabled)) return Response.json({ error: "Reabra o site." }, { status: 403 });
  if (facePhase() !== "aberta") return Response.json({ error: "Os envios estão fechados." }, { status: 409 });
  try {
    const owner = isLocalPreview(request) ? previewViewer(request) : await hostedOwner(request);
    const removed = owner && uuid.test(id) && (isLocalPreview(request) ? removePreviewFaceMedia(owner, id) : await hostedFaceRemove(owner, id));
    return removed ? new Response(null, { status: 204 }) : Response.json({ error: "Arquivo não encontrado." }, { status: 404 });
  } catch {
    return Response.json({ error: "Não foi possível remover o arquivo." }, { status: 503 });
  }
}
