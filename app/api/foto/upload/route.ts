import { PORTRAIT_BASE, PORTRAIT_BUCKET, portraitPath, readPortrait } from "@/lib/portrait-upload";
import { sameOrigin } from "@/lib/request-origin";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase-project";
import { isLocalPreview, previewPortrait, previewViewer } from "@/lib/local-community";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const error = (message: string, status: number) => Response.json({ error: message }, { status });
  if (!sameOrigin(request)) return error("Reabra o site e tente novamente.", 403);
  if (isLocalPreview(request)) {
    const viewer = previewViewer(request);
    if (!viewer) return error("Entre na prévia para enviar sua foto.", 401);
    const bytes = await readPortrait(request);
    if (bytes instanceof Response) return bytes;
    return Response.json({ photo: "/api/showcase/portrait/" + previewPortrait(viewer, bytes) });
  }
  const bearer = request.headers.get("authorization");
  if (!bearer || bearer.length > 16384 || !/^Bearer [\w.-]+$/.test(bearer)) return error("Entre para enviar sua foto.", 401);
  try {
    const auth = await fetch(SUPABASE_URL + "/auth/v1/user", {
      headers: { apikey: SUPABASE_KEY, Authorization: bearer }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
    });
    if ([401, 403].includes(auth.status)) return error("Entre novamente para enviar sua foto.", 401);
    if (!auth.ok) return error("Não foi possível verificar sua conta. Tente novamente.", 503);
    const user = await auth.json();
    if (!user.id || !user.email_confirmed_at) return error("Confirme seu e-mail para enviar sua foto.", 401);

    const bytes = await readPortrait(request);
    if (bytes instanceof Response) return bytes;
    const secret = process.env.MANGABA_PORTRAIT_KEY;
    if (!secret) return error("O envio de fotos está temporariamente indisponível.", 503);
    const path = portraitPath(user.id, bytes);
    const upload = await fetch(SUPABASE_URL + "/storage/v1/object/" + PORTRAIT_BUCKET + "/" + path, {
      method: "POST", headers: { apikey: secret, "Content-Type": "image/webp", "cache-control": "0" },
      body: new Uint8Array(bytes), redirect: "error", signal: AbortSignal.timeout(12000),
    });
    if (!upload.ok) {
      const failure = await upload.json();
      if (!["Duplicate", "ResourceAlreadyExists", "KeyAlreadyExists"].includes(failure.error)) {
        return error("Não foi possível guardar sua foto. Tente novamente.", 503);
      }
    }
    return Response.json({ photo: PORTRAIT_BASE + path }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return error("Não foi possível enviar sua foto. Confira a conexão e tente novamente.", 503);
  }
}
