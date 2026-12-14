// Concurso do rosto no site hospedado: as funções mangaba_face_* (migração 20261210120000) e o bucket privado mangaba-rosto.
import type { Candidate, FaceMedia, MediaKind } from "./face-vote";
import { hostedCall, hostedService } from "./hosted-showcase";
import type { FaceEntryInput } from "./local-community";

export const faceBucket = "mangaba-rosto";
// A Vercel recusa corpos acima de 4,5 MB: imagens maiores são reduzidas no aparelho e vídeos sobem direto ao Storage.
export const hostedImageBytes = 4 * 1024 * 1024;
export const hostedVideoBytes = 50 * 1024 * 1024;
export const videoTypes = ["video/mp4", "video/quicktime", "video/webm", "video/3gpp", "video/x-matroska"];

export type HostedFaceState = {
  member: boolean;
  mine: string | null;
  entries: Candidate[];
  draft: { entry: FaceEntryInput | null; media: FaceMedia[] } | null;
  votes: Record<string, number>;
};

export const hostedFaceState = (viewer: string | null) => hostedCall<HostedFaceState>("mangaba_face_state", { p_viewer: viewer });
export const hostedFaceVote = (voter: string, candidate: string) =>
  hostedCall<boolean>("mangaba_face_vote", { p_voter: voter, p_candidate: candidate });
export const hostedFaceSave = (owner: string, data: FaceEntryInput) => hostedCall<boolean>("mangaba_face_save", { p_owner: owner, p_data: data });
export const hostedFaceFile = (id: string) =>
  hostedCall<{ path: string; poster: string | null; mime: string } | null>("mangaba_face_media_file", { p_media: id });

export const faceStorage = () => hostedService().storage.from(faceBucket);

// Registra arquivos já gravados no Storage. Se a conta passou do limite ou não tem perfil, apaga o que subiu e diz o motivo.
export async function hostedFaceAdd(owner: string, kind: MediaKind, mime: string, path: string, poster: string | null, limit: number) {
  const files = poster ? [path, poster] : [path];
  let saved: { id?: string; removed?: string[]; error?: "perfil" | "limite" } | null = null;
  try {
    saved = await hostedCall("mangaba_face_media_add",
      { p_owner: owner, p_kind: kind, p_mime: mime, p_path: path, p_poster: poster, p_limit: limit });
  } finally {
    if (!saved?.id) await faceStorage().remove(files);
  }
  if (!saved?.id) return { error: saved?.error === "limite" ? `Cada personagem pode ter até ${limit} arquivos desse tipo.`
    : "Entre e salve seu perfil para enviar." };
  if (saved.removed?.length) await faceStorage().remove(saved.removed);
  const src = "/api/rosto/midia/" + saved.id;
  return { media: { id: saved.id, kind, src, poster: poster ? src + "?capa=1" : undefined } satisfies FaceMedia };
}

export async function hostedFaceRemove(owner: string, id: string) {
  const removed = await hostedCall<string[] | null>("mangaba_face_media_remove", { p_owner: owner, p_media: id });
  if (removed?.length) await faceStorage().remove(removed);
  return Boolean(removed);
}
