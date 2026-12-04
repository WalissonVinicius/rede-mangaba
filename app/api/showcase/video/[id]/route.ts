import { isLocalPreview, previewProjectVideo } from "@/lib/local-community";
import { videoSlice } from "@/lib/preview-video";
import { hostedService, hostedShowcase } from "@/lib/hosted-showcase";

export async function GET(request: Request, { params }: RouteContext<"/api/showcase/video/[id]">) {
  const { id } = await params;
  const query = new URL(request.url).searchParams;
  const poster = query.has("poster");
  if (!isLocalPreview(request)) {
    const version = query.get("v");
    const project = (await hostedShowcase()).projects.find(item => item.id === id);
    if (!version || project?.video?.version !== version) return new Response(null, { status: 404 });
    const { data } = await hostedService().storage.from("mangaba-videos").createSignedUrl(version + (poster ? ".webp" : ".mp4"), 300);
    return data ? new Response(null, { status: 307, headers: { Location: data.signedUrl, "Cache-Control": "private, max-age=60" } })
      : new Response(null, { status: 404 });
  }
  const stored = previewProjectVideo(id, query.get("v") ?? "", poster);
  if (!stored) return new Response(null, { status: 404 });
  const bytes = Buffer.from(stored.bytes);
  const headers = new Headers({
    "Content-Type": poster ? "image/webp" : "video/mp4",
    "Cache-Control": "private, max-age=300",
    "X-Content-Type-Options": "nosniff",
  });
  if (!poster) headers.set("Accept-Ranges", "bytes");
  const range = request.headers.get("range");
  if (!poster && range) {
    const part = videoSlice(range, bytes.length);
    if (!part) {
      headers.set("Content-Range", "bytes */" + bytes.length);
      return new Response(null, { status: 416, headers });
    }
    const [start, end] = part;
    headers.set("Content-Range", "bytes " + start + "-" + end + "/" + bytes.length);
    headers.set("Content-Length", String(end - start + 1));
    return new Response(bytes.subarray(start, end + 1), { status: 206, headers });
  }
  headers.set("Content-Length", String(bytes.length));
  return new Response(bytes, { headers });
}
