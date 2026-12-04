import assert from "node:assert/strict";
import test from "node:test";
import { findPhotos, googlePhoto, openGraphImages, photoMetadata, profileUrl, publicUrl } from "../lib/photo-discovery.ts";

test("Open Graph usa destinos HTTPS públicos, conserva a ordem e respeita noimageindex", () => {
  const base = new URL("https://example.org/projeto/");
  const html = '<meta property="og:image" content="http://example.org/sem-https.jpg">' +
    '<meta property="og:image" content="https://127.0.0.1/capa.jpg">' +
    '<meta property="og:image" content="capa.webp?x=1&amp;y=2">' +
    '<meta property="og:image:url" content="capa.webp?x=1&amp;y=2">' +
    '<meta property="og:image:secure_url" content="https://img.example.org/capa.png">' +
    '<meta name="twitter:image" content="https://img.example.org/twitter.png">';
  assert.deepEqual(openGraphImages(html, base), ["https://example.org/projeto/capa.webp?x=1&y=2", "https://img.example.org/capa.png"]);
  assert.deepEqual(openGraphImages(html + '<meta name="robots" content="noimageindex">', base), []);
});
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

test("aceita os formatos usados nos links de perfil e faz a visita por HTTPS", () => {
  for (const value of [" github.com//pessoa ", "http://github.com/pessoa", "https://github.com/pessoa?tab=repositories"]) {
    assert.equal(profileUrl(value)?.href, "https://github.com/pessoa");
  }
  assert.equal(profileUrl("meu-portfolio.example.org/perfil").href, "https://meu-portfolio.example.org/perfil");
  for (const value of ["mailto:oi@example.org", "127.0.0.1", "http://localhost", "https://github.com/org/repo", "linkedin.com/company/empresa"]) {
    assert.equal(profileUrl(value), null);
  }
});

test("seleciona as imagens declaradas como retrato e descarta a capa do site", () => {
  const html = `<meta property="og:image" content="/capa.webp?x=1&amp;y=2">
    <script type="application/ld+json">{"@graph":[
      {"@type":"Organization","image":"/marca.png"},
      {"@type":"ProfilePage","mainEntity":{"@type":"Person","image":{"@type":"ImageObject","contentUrl":"foto.webp"}}}
    ]}</script>
    <img alt="Foto de perfil de Ana" src="/ana.webp"><img alt="Logotipo da empresa" src="/marca.png">
    <meta property="og:image" content="foto.webp">`;
  assert.deepEqual(photoMetadata(html, profile), [
    "https://example.org/portfolio/foto.webp", "https://example.org/ana.webp",
  ]);
  assert.deepEqual(photoMetadata('<meta name="robots" content="noimageindex">' + html, profile), []);
});

test("Open Graph precisa identificar o retrato que descreve", () => {
  const html = `<meta property="og:image" content="/cover.jpg"><meta property="og:image:alt" content="Portfólio">
    <meta property="og:image" content="/eu.jpg"><meta property="og:image:alt" content="Portrait of Ana">`;
  assert.deepEqual(photoMetadata(html, profile), ["https://example.org/eu.jpg"]);
  assert.deepEqual(photoMetadata('<meta property="og:type" content="profile"><meta property="og:image" content="/logo.png">', profile), []);
});

test("GitHub confirma o perfil pessoal, o login e o avatar oficial na página pública", () => {
  const base = new URL("https://github.com/pessoa");
  const avatar = "https://avatars.githubusercontent.com/u/1234?v=4";
  const html = `<meta property="profile:username" content="Pessoa"><div itemscope itemtype="http://schema.org/Person">
    <a itemprop="image" href="${avatar}"></a></div>`;
  assert.deepEqual(photoMetadata(html, base), [avatar]);
  assert.deepEqual(photoMetadata(html.replace("schema.org/Person", "schema.org/Organization"), base), []);
  assert.deepEqual(photoMetadata(html.replace("Pessoa", "Outra"), base), []);
  assert.deepEqual(photoMetadata(html.replace("avatars.githubusercontent.com", "example.org"), base), []);
});

test("LinkedIn aceita apenas retratos públicos do perfil, sem sugestões laterais nem tela de login", () => {
  const base = new URL("https://www.linkedin.com/in/pessoa");
  const avatar = "https://media.licdn.com/dms/image/abc/profile-displayphoto-shrink_200_200/0/123";
  const html = `<img src="/inicial.svg" class="top-card-layout__entity-image" data-delayed-url="${avatar}">
    <img alt="Profile photo" src="https://media.licdn.com/dms/image/abc/profile-displayphoto/456">
    <meta property="og:image" content="https://static.licdn.com/brand.png">`;
  assert.deepEqual(photoMetadata(html, base), [avatar]);
  assert.deepEqual(photoMetadata(html, new URL("https://www.linkedin.com/authwall")), []);
});

test("pode encontrar a foto da identidade Google vinculada mesmo sem links", async () => {
  const url = "https://lh3.googleusercontent.com/a-/foto=s96-c";
  const identity = { provider: "google", identity_data: { picture: url } };
  const photo = googlePhoto({ identities: [identity] });
  assert.deepEqual(await findPhotos([], photo), [{ url, source: "Conta Google" }]);
  assert.equal(googlePhoto({ identities: [{ ...identity, provider: "email" }], user_metadata: { avatar_url: url } }), null);
  assert.equal(googlePhoto({ identities: [{ ...identity, identity_data: { picture: "https://example.org/logo.png" } }] }), null);
});

test("links sem perfil web elegível têm lista de sugestões vazia", async () => {
  assert.deepEqual(await findPhotos(["mailto:ola@example.org", "https://github.com/org/repo"]), []);
});
