import assert from "node:assert/strict";
import test from "node:test";
import { findPhotos, photoMetadata, publicUrl } from "../lib/photo-discovery.ts";
import { sameOrigin } from "../lib/request-origin.ts";

const profile = new URL("https://example.org/portfolio/");

test("a origem é comparada com o Host público do pedido recebido pelo Next", () => {
  const headers = { host: "mangaba.example.org", origin: "https://mangaba.example.org", "x-forwarded-proto": "https" };
  assert.equal(sameOrigin(new Request("http://localhost:3000/api/foto", { headers })), true);
  assert.equal(sameOrigin(new Request("http://localhost:3000/api/foto", { headers: { ...headers, origin: "https://outro.example.org" } })), false);
});

test("normaliza páginas e fotos HTTPS em domínios públicos", () => {
  assert.equal(publicUrl("https://example.org/perfil#sobre").href, "https://example.org/perfil");
  assert.equal(publicUrl("retratos/eu.webp", profile).href, "https://example.org/portfolio/retratos/eu.webp");
  for (const address of ["http://example.org/", "mailto:ola@example.org", "https://127.0.0.1/", "https://[::1]/", "https://example.org:8000/"]) {
    assert.equal(publicUrl(address), null);
  }
});

test("prioriza a foto da pessoa e oferece Open Graph como alternativa", () => {
  const html = `<meta property="og:image" content="/capa.webp?x=1&amp;y=2">
    <script type="application/ld+json">{"@graph":[
      {"@type":"Organization","image":"/marca.png"},
      {"@type":"ProfilePage","mainEntity":{"@type":"Person","image":{"@type":"ImageObject","contentUrl":"foto.webp"}}}
    ]}</script>
    <meta property="og:image" content="foto.webp">`;
  assert.deepEqual(photoMetadata(html, profile), [
    "https://example.org/portfolio/foto.webp", "https://example.org/capa.webp?x=1&y=2",
  ]);
  assert.deepEqual(photoMetadata('<meta name="robots" content="noimageindex">' + html, profile), []);
});

test("links sem perfil web elegível têm lista de sugestões vazia", async () => {
  assert.deepEqual(await findPhotos(["mailto:ola@example.org", "https://github.com/org/repo"]), []);
});
