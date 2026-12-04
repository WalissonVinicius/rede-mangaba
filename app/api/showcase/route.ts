import { randomUUID } from "node:crypto";
import { isLocalPreview, previewCookie, previewProfile, previewProjects, previewSiteHeart, previewViewer, rememberedViewer, removePreviewProject, savePreviewProject, setPreviewHeart, siteHeartId } from "@/lib/local-community";
import { sameOrigin } from "@/lib/request-origin";
import { projectInput, systems } from "@/lib/showcase";
import { hostedOwner, hostedRpc, hostedShowcase, hostedShowcaseEnabled, hostedVoter, newHostedVoter } from "@/lib/hosted-showcase";
import { z } from "zod";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(value: unknown, status = 200, cookie?: string) {
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  if (cookie) headers.set("Set-Cookie", cookie);
  return Response.json(value, { status, headers });
}

export async function GET(request: Request) {
  const preview = isLocalPreview(request);
  if (!preview && hostedShowcaseEnabled) {
    try { return json(await hostedShowcase(await hostedOwner(request), hostedVoter(request))); }
    catch { return json({ error: "O catálogo está indisponível." }, 503); }
  }
  const viewer = preview ? previewViewer(request) : null;
  return json({ projects: preview ? previewProjects(viewer) : systems, signedIn: !!viewer, preview,
    profileId: previewProfile(viewer)?.id, siteHeart: preview ? previewSiteHeart(viewer ?? rememberedViewer(request)) : undefined });
}

export async function POST(request: Request) {
  const preview = isLocalPreview(request);
  if (!sameOrigin(request) || (!preview && !hostedShowcaseEnabled)) return json({ error: "Reabra o site para continuar." }, 403);
  if (Number(request.headers.get("content-length")) > 12000) return json({ error: "Envio muito longo." }, 413);
  const data = await request.json().catch(() => null);
  if (!data || typeof data !== "object") return json({ error: "Confira os dados enviados." }, 400);
  if (!preview) {
    try {
      const previous = hostedVoter(request);
      const newViewer = previous ? null : newHostedVoter();
      const voter = previous ?? newViewer!.voter;
      if (data.action === "site-heart" || data.action === "heart") {
        const target = data.action === "site-heart" ? siteHeartId : data.id;
        if (typeof target !== "string" || (data.action === "heart" && target === siteHeartId) || typeof data.liked !== "boolean") {
          return json({ error: "Confira a curtida." }, 400);
        }
        if (!await hostedRpc<boolean>("heart", { p_target: target, p_voter: voter, p_liked: data.liked })) {
          return json({ error: "O projeto não está disponível." }, 404);
        }
        const catalog = await hostedShowcase(data.action === "site-heart" ? null : await hostedOwner(request), voter);
        return json(data.action === "site-heart" ? catalog.siteHeart : catalog, 200, newViewer?.cookie);
      }
      const owner = await hostedOwner(request);
      if (!owner) return json({ error: "Entre para publicar ou editar projetos." }, 401);
      const id = z.string().uuid().safeParse(data.id);
      if (data.action === "remove" && id.success) {
        const removed = await hostedRpc<boolean>("remove", { p_owner: owner, p_project: id.data });
        return removed ? json({ removed: true }) : json({ error: "Somente quem criou pode remover o projeto." }, 403);
      }
      if (data.action === "save") {
        const project = projectInput.safeParse(data.project);
        if (!project.success || (data.id && !id.success)) return json({ error: "Confira os dados do projeto." }, 400);
        const saved = await hostedRpc<string | null>("save", {
          p_owner: owner, p_project: id.data ?? null, p_data: project.data, p_video: null, p_remove_video: data.removeVideo === true,
        });
        if (!saved) return json({ error: "Salve seu perfil ou abra um projeto seu para editar." }, 403);
        return json({ id: saved, ...await hostedShowcase(owner, previous) });
      }
      return json({ error: "Ação inválida." }, 400);
    } catch {
      return json({ error: "O catálogo está indisponível. Tente novamente." }, 503);
    }
  }
  const current = previewViewer(request);
  const viewer = current ?? rememberedViewer(request) ?? randomUUID();
  const newCookie = current ? undefined : previewCookie(viewer);
  if (data.action === "sign-in") return json({ signedIn: true }, 200, newCookie);
  if (data.action === "sign-out") return json({ signedIn: false }, 200, previewCookie(viewer, true));
  if (data.action === "site-heart" && typeof data.liked === "boolean") {
    setPreviewHeart(siteHeartId, viewer, data.liked);
    return json(previewSiteHeart(viewer), 200, current ? undefined : previewCookie(viewer, true));
  }
  if (data.action === "remove" && current && typeof data.id === "string") {
    if (!removePreviewProject(current, data.id)) return json({ error: "Somente quem criou pode remover o projeto." }, 403);
    return json({ removed: true });
  }
  if (data.action === "heart" && typeof data.id === "string" && data.id !== siteHeartId && typeof data.liked === "boolean") {
    if (!setPreviewHeart(data.id, viewer, data.liked)) return json({ error: "O projeto não está disponível." }, 404);
    return json({ projects: previewProjects(viewer), signedIn: true, preview: true, profileId: previewProfile(viewer)?.id }, 200, newCookie);
  }
  if (data.action === "save") {
    if (!current) return json({ error: "Entre na prévia e salve seu perfil primeiro." }, 401);
    const input = projectInput.safeParse(data.project);
    if (!input.success) return json({ error: "Confira o nome, a descrição e os endereços HTTPS." }, 400);
    const id = savePreviewProject(current, input.data, typeof data.id === "string" ? data.id : undefined, data.removeVideo === true ? null : undefined);
    if (!id) return json({ error: "Salve seu perfil para cadastrar um projeto ou abra um projeto seu para editá-lo." }, 403);
    return json({ id, projects: previewProjects(current), signedIn: true, preview: true, profileId: previewProfile(current)?.id });
  }
  return json({ error: "Ação inválida." }, 400);
}
