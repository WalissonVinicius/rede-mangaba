import sharp from "sharp";
import { openGraphImages, publicUrl, readPublicImage, readPublicPage } from "./photo-discovery";
import { imageType } from "./portrait-upload";

export async function discoverProjectCover(address: string) {
  const site = publicUrl(address);
  if (!site) return null;
  const signal = AbortSignal.timeout(4000);
  const page = await readPublicPage(site, signal).catch(() => null);
  if (!page) return null;

  for (const image of openGraphImages(page.body, page.url)) {
    try {
      const bytes = await readPublicImage(new URL(image), signal);
      if (!bytes || !imageType(bytes)) continue;
      return await sharp(bytes, { limitInputPixels: 16_000_000, failOn: "error" })
        .rotate().resize({ width: 1200, height: 800, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 82 }).timeout({ seconds: 2 }).toBuffer();
    } catch { /* A página pode oferecer outra imagem Open Graph. */ }
  }
  return null;
}
