import { coverVersion, isLocalPreview, previewProjectCover, savePreviewProjectCover } from "@/lib/local-community";
import { discoverProjectCover } from "@/lib/project-cover-discovery";
import { hostedShowcase } from "@/lib/hosted-showcase";

export const runtime = "nodejs";

const pending = new Map<string, Promise<Uint8Array | null>>();
const retryAfter = 60 * 60 * 1000;

function image(bytes: Uint8Array | null, hosted = false) {
  const cache = hosted ? "public, max-age=900, s-maxage=3600" : "private, no-store";
  return bytes ? new Response(new Uint8Array(bytes), {
    headers: { "Content-Type": "image/webp", "X-Content-Type-Options": "nosniff", "Cache-Control": cache },
  }) : new Response(null, { status: 404, headers: { "Cache-Control": cache } });
}

export async function GET(request: Request, { params }: RouteContext<"/api/showcase/cover/[id]">) {
  const preview = isLocalPreview(request);
  const { id } = await params;
  const version = new URL(request.url).searchParams.get("v") ?? "";
  const key = `${id}:${version}`;
  const hosted = preview ? undefined : (await hostedShowcase()).projects.find(item => item.id === id && item.ogCover?.startsWith("/api/"));
  if (!preview && (!hosted || coverVersion(hosted.url) !== version)) return image(null);

  while (!request.signal.aborted) {
    const project = preview ? previewProjectCover(id, version) : { url: hosted!.url, bytes: null, checked: null };
    if (!project) return image(null);
    if (project.bytes || (project.checked !== null && Date.now() - project.checked < retryAfter)) return image(project.bytes);

    const existing = pending.get(key);
    if (existing) return image(await existing, !preview);
    if (pending.size >= 6) {
      await Promise.race(pending.values()).catch(() => null);
      continue;
    }
    const job = discoverProjectCover(project.url)
      .then(bytes => !preview || savePreviewProjectCover(id, project.url, bytes) ? bytes : null)
      .finally(() => pending.delete(key));
    pending.set(key, job);
    return image(await job, !preview);
  }
  return image(null);
}
