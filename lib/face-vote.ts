// Concurso do rosto da Mangaba: membros enviam personagens com material (imagens, vídeos, figurinhas)
// e cada perfil vota em um. Os 3 mais votados ganham; o 1º vira o personagem oficial.
export const faceVote = {
  opensAt: Date.parse("2026-12-10T00:00:00-03:00"),
  // Domingo, 13/12, à meia-noite no horário de Brasília (23h em Cuiabá).
  closesAt: Date.parse("2026-12-14T00:00:00-03:00"),
  resultDays: 7,
};

// Prêmios combinados com a equipe (Gabriel M., 10/12): iFood para os 3; o 1º leva também
// o posto de personagem oficial, um trial da Mangaba e networking com o Prof. Dheiver Santos.
// O 2º também leva um trial da Mangaba (13/12).
export const rewards = {
  oficial: "Personagem oficial",
  ifood: "R$ 100 no iFood",
  trial: "Trial da Mangaba",
  networking: "Networking com o Prof. Dheiver Santos",
} as const;
export type Reward = keyof typeof rewards;

export const prizes: { place: 1 | 2 | 3; rewards: Reward[] }[] = [
  { place: 1, rewards: ["oficial", "ifood", "trial", "networking"] },
  { place: 2, rewards: ["ifood", "trial"] },
  { place: 3, rewards: ["ifood"] },
];

export type FacePhase = "breve" | "aberta" | "encerrada" | "oculta";

export function facePhase(now = Date.now()): FacePhase {
  if (now < faceVote.opensAt) return "breve";
  if (now < faceVote.closesAt) return "aberta";
  return now < faceVote.closesAt + faceVote.resultDays * 86_400_000 ? "encerrada" : "oculta";
}

export const mediaKinds = ["capa", "imagem", "video", "figurinha"] as const;
export type MediaKind = (typeof mediaKinds)[number];
export type FaceMedia = { id: string; kind: MediaKind; src: string; poster?: string };

export type Candidate = {
  id: string;
  name: string;
  tagline: string;
  about: string;
  accent: string;
  cover: string;
  media: FaceMedia[];
  author?: string;
  createdAt: number;
  mine?: boolean;
};

// Personagem fixo da prévia; os demais chegam pelo formulário de envio.
export const seedCandidates: Candidate[] = [
  {
    id: "gabo", name: "Gabo", tagline: "A mangaba brasileira em pessoa.", accent: "#e8a628", cover: "/rosto/gabo.webp", createdAt: 0,
    about: "Gabo é inspirado na mangaba brasileira: fruta inteira, casca dourada com pintinhas e folhas naturais. " +
      "O desenho usa formas e cores de pôster retrô, sem elementos tecnológicos no personagem.",
    media: [
      { id: "gabo-prancha", kind: "imagem", src: "/rosto/gabo/prancha.webp" },
      { id: "gabo-figurinha", kind: "figurinha", src: "/rosto/gabo/figurinha.webp" },
    ],
  },
];

// Mais votos primeiro; no empate, ganha quem enviou antes.
export function rankCandidates(list: Candidate[], tally: Record<string, number>) {
  return [...list].sort((a, b) => (tally[b.id] ?? 0) - (tally[a.id] ?? 0) || a.createdAt - b.createdAt);
}

export type FaceVoteState = {
  phase: FacePhase;
  mine: string | null;
  signedIn: boolean;
  member: boolean;
  voters?: number;
  candidates: Candidate[];
  // Rascunho de quem está enviando: os arquivos já sobem antes de salvar o personagem.
  draft: { entry: Pick<Candidate, "name" | "tagline" | "about" | "accent"> | null; media: FaceMedia[] } | null;
  tally?: Record<string, number>;
  // No site hospedado, vídeos sobem direto do aparelho para o Storage e imagens grandes são reduzidas antes.
  hosted?: boolean;
};
