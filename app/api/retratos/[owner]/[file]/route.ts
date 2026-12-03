import { PORTRAIT_BUCKET } from "@/lib/portrait-upload";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase-project";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: RouteContext<"/api/retratos/[owner]/[file]">) {
  const { owner, file } = await context.params;
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  const empty = (status: number) => new Response(null, { status, headers });
  if (!/^[a-f0-9]{64}$/.test(owner) || !/^[a-f0-9]{64}\.webp$/.test(file)) return empty(404);
  const path = owner + "/" + file;
  try {
    const published = await fetch(SUPABASE_URL + "/rest/v1/rpc/mangaba_portrait_published", {
      method: "POST", headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ p_path: path }), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
    });
    if (!published.ok) return empty(503);
    if (await published.json() !== true) return empty(404);
    const secret = process.env.MANGABA_PORTRAIT_KEY;
    if (!secret) return empty(503);
    const asset = await fetch(SUPABASE_URL + "/storage/v1/object/authenticated/" + PORTRAIT_BUCKET + "/" + path, {
      headers: { apikey: secret }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000),
    });
    if (!asset.ok) return empty(asset.status === 404 ? 404 : 503);
    return new Response(asset.body, { headers: { ...headers, "Content-Type": "image/webp" } });
  } catch {
    return empty(503);
  }
}
