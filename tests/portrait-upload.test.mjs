import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { MAX_PHOTO_BYTES, portraitPath, readPortrait } from "../lib/portrait-upload.ts";

const request = (type, body) => new Request("https://example.org", {
  method: "POST", headers: { "Content-Type": type }, body,
});

test("retrato decodificado vira WebP pequeno, sem metadados pessoais", async () => {
  const source = sharp({ create: { width: 1000, height: 500, channels: 3, background: "pink" } });
  for (const format of ["jpeg", "png", "webp"]) {
    const input = await source.clone().withMetadata({ orientation: 6 }).toFormat(format).toBuffer();
    const photo = await readPortrait(request("image/" + format, input));
    const info = await sharp(photo).metadata();
    assert.equal(info.format, "webp");
    assert.equal(Math.max(info.height, info.width), 800);
    assert.equal(info.exif, undefined);
    assert.equal(info.orientation, undefined);
    assert.deepEqual(photo, await readPortrait(request("image/" + format, input)));
    assert.equal(portraitPath("uma-conta", photo), portraitPath("uma-conta", photo));
    assert.notEqual(portraitPath("outra-conta", photo), portraitPath("uma-conta", photo));
  }
});

test("upload rejeita formato disfarçado, arquivo truncado, corpo vazio e excesso de bytes", async () => {
  assert.equal((await readPortrait(request("image/svg+xml", "<svg/>"))).status, 415);
  assert.equal((await readPortrait(request("image/jpeg", "<svg/>"))).status, 415);
  assert.equal((await readPortrait(request("image/jpeg", Buffer.from([255, 216, 255, 1])))).status, 422);
  assert.equal((await readPortrait(request("image/webp", undefined))).status, 400);
  assert.equal((await readPortrait(request("image/png", new Uint8Array(MAX_PHOTO_BYTES + 1)))).status, 413);
});
