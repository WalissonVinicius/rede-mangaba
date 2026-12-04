import { getPreviewPortrait, isLocalPreview, previewViewer } from "@/lib/local-community";

export const runtime = "nodejs";

export async function GET(request: Request, context: RouteContext<"/api/showcase/portrait/[id]">) {
  const { id } = await context.params;
  if (!isLocalPreview(request) || !/^[a-f0-9]{64}$/.test(id)) return new Response(null, { status: 404 });
  const image = getPreviewPortrait(id, previewViewer(request));
  return image ? new Response(new Uint8Array(image), {
    headers: { "Content-Type": "image/webp", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store" },
  }) : new Response(null, { status: 404 });
}
