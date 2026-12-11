import { facePhase, seedCandidates, type FacePhase, type FaceVoteState } from "@/lib/face-vote";
import { hostedFaceState, hostedFaceVote } from "@/lib/hosted-face";
import { hostedOwner, hostedShowcaseEnabled } from "@/lib/hosted-showcase";
import {
  isLocalPreview, previewFaceDraft, previewFaceEntries, previewFaceTally, previewFaceVote, previewProfile, previewViewer, setPreviewFaceVote,
} from "@/lib/local-community";
import { sameOrigin } from "@/lib/request-origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
}

// Na prévia, ?fase=aberta|encerrada simula o período para ver as duas telas.
function phaseOf(request: Request): FacePhase {
  const forced = isLocalPreview(request) ? new URL(request.url).searchParams.get("fase") : null;
  return forced === "aberta" || forced === "encerrada" ? forced : facePhase();
}

const sum = (tally: Record<string, number>) => Object.values(tally).reduce((total, count) => total + count, 0);

// A conta de quem pede: o cookie da prévia no computador ou a sessão do Supabase no site hospedado.
async function viewerOf(request: Request) {
  return isLocalPreview(request) ? previewViewer(request) : await hostedOwner(request);
}

async function state(request: Request, phase: FacePhase, viewer: string | null): Promise<FaceVoteState> {
  // O placar fica escondido até o fim para ninguém votar só em quem já está ganhando.
  if (!isLocalPreview(request)) {
    const hosted = await hostedFaceState(viewer);
    return {
      phase, mine: hosted.mine, signedIn: Boolean(viewer), member: hosted.member, voters: sum(hosted.votes),
      candidates: [...seedCandidates, ...hosted.entries], draft: hosted.member ? hosted.draft : null,
      tally: phase === "encerrada" ? hosted.votes : undefined, hosted: true,
    };
  }
  const member = Boolean(previewProfile(viewer));
  const tally = previewFaceTally();
  return {
    phase, mine: previewFaceVote(viewer), signedIn: Boolean(viewer), member, voters: sum(tally),
    candidates: [...seedCandidates, ...previewFaceEntries(viewer)],
    draft: member ? previewFaceDraft(viewer) : null,
    tally: phase === "encerrada" ? tally : undefined,
  };
}

const available = (request: Request) => isLocalPreview(request) || hostedShowcaseEnabled;

export async function GET(request: Request) {
  if (!available(request)) return json({ error: "O concurso ainda não está disponível." }, 503);
  try {
    return json(await state(request, phaseOf(request), await viewerOf(request)));
  } catch {
    return json({ error: "Não foi possível carregar o concurso." }, 503);
  }
}

export async function POST(request: Request) {
  if (!available(request) || !sameOrigin(request)) return json({ error: "Reabra o site para votar." }, 403);
  const phase = phaseOf(request);
  if (phase !== "aberta") return json({ error: "A votação está fechada." }, 409);
  try {
    const viewer = await viewerOf(request);
    if (!viewer) return json({ error: "Entre e salve seu perfil para votar." }, 401);
    const data = await request.json().catch(() => null);
    const candidate = typeof data?.candidate === "string" ? data.candidate : "";
    const current = await state(request, phase, viewer);
    if (!current.member) return json({ error: "Entre e salve seu perfil para votar." }, 401);
    if (!current.candidates.some(item => item.id === candidate)) return json({ error: "Escolha um dos personagens." }, 400);
    if (isLocalPreview(request)) setPreviewFaceVote(viewer, candidate);
    else if (!await hostedFaceVote(viewer, candidate)) return json({ error: "Entre e salve seu perfil para votar." }, 401);
    return json(await state(request, phase, viewer));
  } catch {
    return json({ error: "Não foi possível registrar o voto." }, 503);
  }
}
