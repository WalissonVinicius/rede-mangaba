import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase-project";
import { profileSchema } from "@/lib/profile";
import { sameOrigin } from "@/lib/request-origin";

export const dynamic = "force-dynamic";

function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
}

function writeDenied(request: Request) {
  if (!sameOrigin(request)) return json({ error: "Reabra a página para alterar seu perfil." }, 403);
  if (!request.headers.get("authorization")?.startsWith("Bearer ")) return json({ error: "Entre para alterar seu perfil." }, 401);
}

async function readProfile(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return json({ error: "Envie os dados em JSON." }, 415);
  }
  const reader = request.body?.getReader();
  if (!reader) return json({ error: "Envie os dados do perfil." }, 400);
  const decoder = new TextDecoder();
  let size = 0;
  let body = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 64 * 1024) {
        await reader.cancel();
        return json({ error: "Os dados do perfil são muito extensos." }, 413);
      }
      body += decoder.decode(chunk.value, { stream: true });
    }
    const parsed = profileSchema.safeParse(JSON.parse(body + decoder.decode()));
    if (parsed.success) return parsed.data;
    const message = parsed.error.issues.find(issue => issue.code === "custom" || issue.code === "too_big" || issue.code === "too_small")?.message;
    return json({ error: message ?? "Confira os campos do perfil." }, 400);
  } catch {
    return json({ error: "Os dados enviados não puderam ser lidos." }, 400);
  } finally {
    reader.releaseLock();
  }
}

async function rpc(request: Request, name: string, args: Record<string, unknown> = {}) {
  try {
    const headers = new Headers({ apikey: SUPABASE_KEY, "Content-Type": "application/json" });
    const bearer = request.headers.get("authorization");
    if (bearer) headers.set("Authorization", bearer);
    const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: "POST", headers, body: JSON.stringify(args), cache: "no-store",
    });
    if (response.ok) return json(await response.json());
    if (response.status === 401 || response.status === 403) return json({ error: "Entre com um e-mail confirmado para continuar." }, 401);
    if (response.status === 409) return json({ error: "Este perfil já foi vinculado a outra conta." }, 409);
    if (response.status === 400) return json({ error: "Confira os campos e os links do perfil." }, 400);
  } catch {
    // Uma falha de rede tem a mesma recuperação que indisponibilidade do banco.
  }
  return json({ error: "O diretório está temporariamente indisponível. Tente novamente." }, 503);
}

export function GET(request: Request) {
  return rpc(request, "mangaba_directory");
}

export async function PUT(request: Request) {
  const denied = writeDenied(request);
  if (denied) return denied;
  const profile = await readProfile(request);
  if (profile instanceof Response) return profile;
  return rpc(request, "mangaba_save_profile", { p_profile: profile });
}

export function DELETE(request: Request) {
  return writeDenied(request) ?? rpc(request, "mangaba_delete_profile");
}
