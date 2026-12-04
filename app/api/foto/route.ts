import { findPhotos, googlePhoto } from "@/lib/photo-discovery";
import { sameOrigin } from "@/lib/request-origin";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase-project";
import { isLocalPreview, previewViewer } from "@/lib/local-community";

export const runtime = "nodejs";
export const maxDuration = 30;

function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function readLinks(request: Request): Promise<string[] | Response> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return json({ error: "Envie os links em JSON." }, 415);
  }
  const reader = request.body?.getReader();
  if (reader) {
    try {
      const parts: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 65536) {
          await reader.cancel();
          return json({ error: "A lista de links é muito grande." }, 413);
        }
        parts.push(value);
      }
      const { links } = JSON.parse(Buffer.concat(parts).toString("utf8"));
      if (Array.isArray(links) && links.length <= 8 && links.every(v => typeof v === "string" && v.length > 0 && v.length <= 2048)) return links;
    } catch { /* A resposta abaixo também cobre JSON incompleto. */ }
    finally { reader.releaseLock(); }
  }
  return json({ error: "Informe até oito links de perfil." }, 400);
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: "Reabra o site e tente novamente." }, 403);
  if (isLocalPreview(request)) {
    if (!previewViewer(request)) return json({ error: "Entre na prévia para procurar sua foto." }, 401);
    const links = await readLinks(request);
    return links instanceof Response ? links : json({ candidates: await findPhotos(links) });
  }
  const token = request.headers.get("authorization");
  if (!token || !/^Bearer [\w.-]+$/.test(token) || token.length > 16384) return json({ error: "Entre para procurar sua foto." }, 401);
  let accountPhoto;
  try {
    const auth = await fetch(SUPABASE_URL + "/auth/v1/user", {
      headers: { apikey: SUPABASE_KEY, Authorization: token }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(4000),
    });
    if (auth.status === 401 || auth.status === 403) return json({ error: "Entre novamente para procurar sua foto." }, 401);
    if (!auth.ok) return json({ error: "Não foi possível verificar sua conta. Tente novamente." }, 503);
    const user = await auth.json();
    if (!user.id || !user.email_confirmed_at) return json({ error: "Confirme seu e-mail para procurar sua foto." }, 401);
    accountPhoto = googlePhoto(user);
  } catch {
    return json({ error: "Não foi possível verificar sua conta. Tente novamente." }, 503);
  }
  const links = await readLinks(request);
  if (links instanceof Response) return links;
  return json({ candidates: await findPhotos(links, accountPhoto) });
}
