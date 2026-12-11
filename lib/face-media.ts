import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import type { MediaKind } from "./face-vote";
import { imageType } from "./portrait-upload";

const run = promisify(execFile);
const MB = 1024 * 1024;

// Quantos arquivos cada personagem pode ter e o tamanho máximo que chega do aparelho.
export const mediaLimits: Record<MediaKind, { count: number; bytes: number }> = {
  capa: { count: 1, bytes: 25 * MB },
  imagem: { count: 12, bytes: 25 * MB },
  figurinha: { count: 12, bytes: 10 * MB },
  video: { count: 3, bytes: 300 * MB },
};
export const maxVideoSeconds = 180;

export class MediaError extends Error {}

export async function readUpload(request: Request, limit: number) {
  const tooLarge = new MediaError(`O arquivo deve ter até ${Math.round(limit / MB)} MB.`);
  if (Number(request.headers.get("content-length")) > limit) throw tooLarge;
  const reader = request.body?.getReader();
  if (!reader) throw new MediaError("Escolha um arquivo para enviar.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw tooLarge;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (!size) throw new MediaError("O arquivo está vazio.");
  return Buffer.concat(chunks);
}

// Fotos do celular viram WebP leve e já giradas; figurinhas ficam 512×512 com fundo transparente,
// o formato das figurinhas do WhatsApp (GIF animado continua animado).
export async function prepareImage(kind: Exclude<MediaKind, "video">, bytes: Buffer) {
  if (!imageType(bytes)) throw new MediaError("Use uma imagem JPG, PNG, WebP ou GIF. Fotos HEIC do iPhone: exporte como JPG.");
  try {
    const image = sharp(bytes, { animated: kind === "figurinha", limitInputPixels: 80_000_000 }).rotate();
    const output = kind === "figurinha"
      ? image.resize(512, 512, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp({ quality: 86 })
      : image.resize(1800, 1800, { fit: "inside", withoutEnlargement: true }).webp({ quality: 84 });
    return { mime: "image/webp", bytes: await output.toBuffer() };
  } catch {
    throw new MediaError("Não foi possível abrir a imagem. Tente outro arquivo.");
  }
}

// Qualquer vídeo de celular (MOV do iPhone, HEVC, WebM) vira MP4 H.264 que toca em todo navegador.
// ponytail: converte na hora do envio, na própria máquina; no site hospedado isso iria para uma fila.
export async function prepareVideo(bytes: Buffer) {
  const folder = await mkdtemp(join(tmpdir(), "mangaba-rosto-"));
  try {
    const input = join(folder, "original");
    const output = join(folder, "video.mp4");
    const poster = join(folder, "capa.webp");
    await writeFile(input, bytes);
    let seconds = 0;
    try {
      const { stdout } = await run("ffprobe", ["-v", "error", "-protocol_whitelist", "file", "-select_streams", "v:0",
        "-show_entries", "format=duration", "-of", "csv=p=0", input], { timeout: 15000, windowsHide: true });
      seconds = Number(stdout.trim());
    } catch { /* tratado abaixo */ }
    if (!Number.isFinite(seconds) || seconds <= 0) throw new MediaError("Não reconheci esse vídeo. Tente outro arquivo.");
    if (seconds > maxVideoSeconds) throw new MediaError("O vídeo deve ter até 3 minutos.");
    const fit = "scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2";
    await run("ffmpeg", ["-v", "error", "-nostdin", "-protocol_whitelist", "file", "-i", input, "-map", "0:v:0", "-map", "0:a:0?",
      "-vf", fit, "-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", output], { timeout: 600000, windowsHide: true });
    await run("ffmpeg", ["-v", "error", "-nostdin", "-protocol_whitelist", "file", "-ss", String(Math.min(1, seconds / 2)),
      "-i", output, "-frames:v", "1", "-vf", "scale='min(900,iw)':-2", poster], { timeout: 30000, windowsHide: true });
    return { mime: "video/mp4", bytes: await readFile(output), poster: await readFile(poster) };
  } catch (cause) {
    throw cause instanceof MediaError ? cause : new MediaError("Não consegui converter o vídeo. Tente outro arquivo.");
  } finally {
    await rm(folder, { force: true, recursive: true });
  }
}
