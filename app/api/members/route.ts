import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase-project";
import { personEntry } from "@/lib/community-search";
import { localProfileSchema, profileSchema } from "@/lib/profile";
import { sameOrigin } from "@/lib/request-origin";
import { isLocalPreview, previewProfile, previewProfiles, previewViewer, removePreviewProfile, savePreviewProfile } from "@/lib/local-community";
import { homePortraits, latestMembers } from "@/lib/member-order";
import { googlePhoto } from "@/lib/photo-discovery";
import type { Member } from "../../member-types";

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
    const schema = isLocalPreview(request) ? localProfileSchema : profileSchema;
    const parsed = schema.safeParse(JSON.parse(body + decoder.decode()));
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
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    if (name === "mangaba_directory" && isLocalPreview(request)) return json({ members: [] });
    return json({ error: "O diretório está sem conexão com o Supabase." }, 503);
  }
  try {
    const headers = new Headers({ apikey: SUPABASE_KEY, "Content-Type": "application/json" });
    const bearer = request.headers.get("authorization");
    if (bearer && !isLocalPreview(request)) headers.set("Authorization", bearer);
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

export async function GET(request: Request) {
  const preview = isLocalPreview(request);
  const params = new URL(request.url).searchParams;
  const sample = params.get("amostra");
  if (sample === "conta") {
    const token = request.headers.get("authorization");
    const viewer = preview ? previewViewer(request) : null;
    const local = previewProfile(viewer);
    if (preview) return json({ account: viewer ? { id: local?.id ?? viewer, name: local?.name, photo: local?.photo } : null });
    if (!token?.startsWith("Bearer ")) return json({ account: null });
    const directory = await rpc(request, "mangaba_directory");
    if (!directory.ok) return directory;
    const { members, mine, signedIn } = await directory.json() as { members: Member[]; mine: string | null; signedIn: boolean };
    if (!signedIn) return json({ account: null });
    const member = members.find(person => person.id === mine);
    if (member?.photo) return json({ account: { id: member.id, name: member.name, photo: member.photo } });
    const auth = await fetch(SUPABASE_URL + "/auth/v1/user", {
      headers: { apikey: SUPABASE_KEY, Authorization: token }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(4000),
    }).then(response => response.ok ? response.json() : null).catch(() => null);
    return json({ account: {
      id: member?.id ?? auth?.id ?? "conta",
      name: member?.name ?? (typeof auth?.user_metadata?.name === "string" ? auth.user_metadata.name.slice(0, 100) : undefined),
      photo: auth ? googlePhoto(auth)?.url : undefined,
    } });
  }
  const response = await rpc(request, "mangaba_directory");
  if (sample === "retratos" || sample === "busca") {
    const data = response.ok ? await response.json() as { members: Member[] } : { members: [] };
    const members = preview ? [...data.members, ...previewProfiles()] : data.members;
    if (sample === "busca") {
      if (!response.ok && !members.length) return response;
      return json({ entries: latestMembers(members).map(personEntry), partial: !response.ok });
    }
    return json({ members: homePortraits(members, params.get("reservas") === "1" ? members.length : 3) });
  }
  if (preview) {
    const publicData = response.ok ? await response.json() as { members: Member[] } : { members: [] };
    const viewer = previewViewer(request);
    return json({ members: latestMembers([...publicData.members, ...previewProfiles()]), mine: previewProfile(viewer)?.id ?? null, signedIn: !!viewer, preview: true });
  }
  return response;
}

export async function PUT(request: Request) {
  if (isLocalPreview(request)) {
    const viewer = previewViewer(request);
    if (!viewer || !sameOrigin(request)) return json({ error: "Entre na prévia para salvar." }, 401);
    const parsed = await readProfile(request);
    if (parsed instanceof Response) return parsed;
    return json({ member: savePreviewProfile(viewer, { ...parsed, photo: parsed.photo ?? undefined }) });
  }
  const denied = writeDenied(request);
  if (denied) return denied;
  const profile = await readProfile(request);
  if (profile instanceof Response) return profile;
  return rpc(request, "mangaba_save_profile", { p_profile: profile });
}

export function DELETE(request: Request) {
  if (isLocalPreview(request)) {
    const viewer = previewViewer(request);
    if (!viewer || !sameOrigin(request)) return json({ error: "Entre na prévia para excluir." }, 401);
    removePreviewProfile(viewer);
    return json({ removed: true });
  }
  return writeDenied(request) ?? rpc(request, "mangaba_delete_profile");
}
