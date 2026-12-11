import { facePhase } from "@/lib/face-vote";
import { hostedFaceSave } from "@/lib/hosted-face";
import { hostedOwner, hostedShowcaseEnabled } from "@/lib/hosted-showcase";
import { isLocalPreview, previewFaceMediaCount, previewProfile, previewViewer, savePreviewFaceEntry } from "@/lib/local-community";
import { sameOrigin } from "@/lib/request-origin";
import { z } from "zod";

export const runtime = "nodejs";

const entryInput = z.object({
  name: z.string().trim().min(2, "Dê um nome de 2 a 40 letras.").max(40, "Dê um nome de 2 a 40 letras."),
  tagline: z.string().trim().min(3, "Escreva uma frase curta sobre ele.").max(90, "A frase deve ter até 90 caracteres."),
  about: z.string().trim().max(1500, "A história deve ter até 1.500 caracteres."),
  accent: z.string().regex(/^#[0-9a-f]{6}$/i, "Escolha uma cor."),
});

// Um personagem por conta: salvar de novo atualiza o mesmo.
export async function PUT(request: Request) {
  const error = (message: string, status: number) => Response.json({ error: message }, { status });
  if (!sameOrigin(request)) return error("Reabra o site para enviar.", 403);
  if (facePhase() !== "aberta") return error("Os envios estão fechados.", 409);
  if (!isLocalPreview(request)) {
    if (!hostedShowcaseEnabled) return error("O envio está indisponível.", 503);
    const owner = await hostedOwner(request).catch(() => null);
    if (!owner) return error("Entre e salve seu perfil para enviar.", 401);
    const input = entryInput.safeParse(await request.json().catch(() => null));
    if (!input.success) return error(input.error.issues[0]?.message ?? "Confira os campos.", 400);
    try {
      return await hostedFaceSave(owner, input.data) ? new Response(null, { status: 204 })
        : error("Salve seu perfil e escolha a imagem principal do personagem.", 400);
    } catch {
      return error("Não foi possível salvar. Tente de novo.", 503);
    }
  }
  const owner = previewViewer(request);
  if (!owner || !previewProfile(owner)) return error("Entre e salve seu perfil para enviar.", 401);
  const input = entryInput.safeParse(await request.json().catch(() => null));
  if (!input.success) return error(input.error.issues[0]?.message ?? "Confira os campos.", 400);
  if (!previewFaceMediaCount(owner, "capa")) return error("Escolha a imagem principal do personagem.", 400);
  savePreviewFaceEntry(owner, input.data);
  return new Response(null, { status: 204 });
}
