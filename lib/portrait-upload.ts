import { createHash } from "node:crypto";
import sharp from "sharp";

export const PORTRAIT_BUCKET = "retratos-membros";
export const PORTRAIT_BASE = "https://mangaba.walisson.dev/api/retratos/";
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;

export function imageType(bytes: Buffer) {
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (/^GIF8[79]a$/.test(bytes.toString("ascii", 0, 6))) return "image/gif";
  if (bytes.toString("ascii", 4, 8) === "ftyp" && /^avi[fs]$/.test(bytes.toString("ascii", 8, 12))) return "image/avif";
}

export async function readPortrait(request: Request) {
  const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  const error = (message: string, status: number) => Response.json({ error: message }, { status });
  if (!type || !["image/jpeg", "image/png", "image/webp"].includes(type)) {
    return error("Escolha uma imagem JPG, PNG ou WebP.", 415);
  }
  const tooLarge = () => error("A foto deve ter até 4 MB.", 413);
  if (Number(request.headers.get("content-length")) > MAX_PHOTO_BYTES) return tooLarge();
  const reader = request.body?.getReader();
  if (!reader) return error("Escolha uma foto para enviar.", 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_PHOTO_BYTES) {
        await reader.cancel();
        return tooLarge();
      }
      chunks.push(value);
    }
    const input = Buffer.concat(chunks);
    if (imageType(input) !== type) return error("O conteúdo da imagem não corresponde ao formato informado.", 415);
    return await sharp(input, { limitInputPixels: 50_000_000, failOn: "warning" })
      .rotate().resize(800, 800, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  } catch {
    return error("Não foi possível abrir a imagem. Escolha outra foto de até 50 megapixels.", 422);
  } finally {
    reader.releaseLock();
  }
}

export function portraitPath(userId: string, bytes: Uint8Array) {
  const namespace = createHash("sha256").update("retratos-membros/" + userId).digest("hex");
  const digest = createHash("sha256").update(bytes).digest("hex");
  return namespace + "/" + digest + ".webp";
}
