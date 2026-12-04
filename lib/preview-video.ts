import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
export const maxVideoBytes = 32 * 1024 * 1024;

function mp4Box(bytes: Buffer, type: string, start = 0, end = bytes.length): Buffer | undefined {
  for (let cursor = start; cursor + 8 <= end;) {
    const size = bytes.readUInt32BE(cursor);
    if (size < 8 || cursor + size > end) return;
    if (bytes.toString("ascii", cursor + 4, cursor + 8) === type) return bytes.subarray(cursor + 8, cursor + size);
    cursor += size;
  }
}

export function mp4Duration(bytes: Buffer) {
  if (bytes.toString("ascii", 4, 8) !== "ftyp") return null;
  const movie = mp4Box(bytes, "moov");
  const header = movie && mp4Box(movie, "mvhd");
  if (!header || ![0, 1].includes(header[0]) || header.length < (header[0] ? 32 : 20)) return null;
  const seconds = header[0] ? Number(header.readBigUInt64BE(24)) / header.readUInt32BE(20)
    : header.readUInt32BE(16) / header.readUInt32BE(12);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

export async function preparePreviewVideo(file: File, frame: number) {
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.length < 24 || bytes.length > maxVideoBytes || bytes.toString("ascii", 4, 8) !== "ftyp") {
    throw new Error("Envie um vídeo MP4 de até 32 MB.");
  }
  const folder = await mkdtemp(join(tmpdir(), "mangaba-video-"));
  try {
    const input = join(folder, "video.mp4");
    const output = join(folder, "capa.webp");
    await writeFile(input, bytes);
    const { stdout } = await run("ffprobe", ["-v", "error", "-protocol_whitelist", "file", "-show_entries",
      "format=duration:stream=codec_name,codec_type", "-of", "json", input], { timeout: 10000, windowsHide: true });
    const data = JSON.parse(stdout) as { format?: { duration?: string }; streams?: { codec_type: string; codec_name: string }[] };
    const duration = Number(data.format?.duration);
    if (!Number.isFinite(duration) || duration <= 0 || duration > 60) throw new Error("O vídeo deve ter até 60 segundos.");
    if (!data.streams?.some(stream => stream.codec_type === "video" && stream.codec_name === "h264") ||
      data.streams.some(stream => stream.codec_type === "audio" && stream.codec_name !== "aac")) {
      throw new Error("Exporte o MP4 com vídeo H.264 e áudio AAC para funcionar no celular.");
    }
    const seek = Math.max(0, Math.min(frame, duration - 0.2));
    await run("ffmpeg", ["-v", "error", "-nostdin", "-protocol_whitelist", "file", "-ss", String(seek), "-i", input,
      "-map", "0:v:0", "-frames:v", "1", "-vf", "scale='min(900,iw)':-2", output], { timeout: 15000, windowsHide: true });
    return { bytes, poster: await readFile(output), duration: Math.ceil(duration) };
  } finally {
    await rm(folder, { force: true, recursive: true });
  }
}

export function videoSlice(range: string, length: number): [number, number] | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, length - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(length - 1, Number(match[2])) : length - 1;
  return Number.isSafeInteger(start) && start >= 0 && start <= end ? [start, end] : null;
}
