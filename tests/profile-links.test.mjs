import assert from "node:assert/strict";
import test from "node:test";
import { contactAddress, contactIdentity, contactLabel, makeLinkDrafts, socialKind } from "../lib/profile-links.ts";
import { profileSchema } from "../lib/profile.ts";

test("uma edição conserva títulos, ordem e contas extras da mesma rede", () => {
  const existing = [
    { label: "Meu trabalho", url: "https://br.linkedin.com/in/teste/" },
    { label: "Projetos", url: "https://github.com/teste" },
    { label: "Outro GitHub", url: "https://github.com/exemplo" },
    { label: "Portfólio", url: "https://github.com/exemplo/portfolio" },
    { label: "Comunidade", url: "https://example.org" },
  ];
  const drafts = makeLinkDrafts(existing);
  assert.deepEqual(drafts.map(link => link.slot), ["linkedin", "github", "custom", "portfolio", "custom", "instagram"]);
  assert.deepEqual(drafts.filter(link => link.url).map(link => ({
    label: contactLabel(link, link.url), url: contactAddress(link.slot, link.url),
  })), existing);
  assert.equal(new Set(drafts.map(link => link.key)).size, drafts.length);
});

test("endereços digitados e @nomes geram links identificáveis sem pedir título", () => {
  for (const [slot, typed, expected, label] of [
    ["github", "@teste", "https://github.com/teste", "GitHub"],
    ["instagram", "@perfil.teste", "https://www.instagram.com/perfil.teste", "Instagram"],
    ["linkedin", "um-perfil", "https://www.linkedin.com/in/um-perfil", "LinkedIn"],
    ["linkedin", "WWW.linkedin.com", "https://WWW.linkedin.com", "LinkedIn"],
    ["custom", "github.com/teste", "https://github.com/teste", "GitHub"],
    ["custom", "teste@example.org", "mailto:teste@example.org", "E-mail"],
    ["custom", "meusite.example/sobre", "https://meusite.example/sobre", "meusite.example"],
  ]) {
    const url = contactAddress(slot, typed);
    assert.equal(url, expected);
    assert.equal(contactLabel({ key: 0, slot, url, label: "" }, url), label);
    assert.ok(profileSchema.safeParse({ name: "Pessoa de teste", links: [{ label, url }] }).success);
  }
  assert.equal(socialKind({ label: "LinkedIn", url: "https://linkedin.com.example/perfil" }), "custom");
  assert.equal(contactIdentity("https://www.instagram.com/teste/"), contactIdentity("https://instagram.com/teste"));
  assert.notEqual(contactIdentity("https://site.example/?id=1"), contactIdentity("https://site.example/?id=2"));
  const url = contactAddress("custom", "javascript:alert(1)");
  assert.equal(profileSchema.safeParse({ name: "Pessoa de teste", links: [{ label: "Teste", url }] }).success, false);
});
