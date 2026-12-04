import assert from "node:assert/strict";
import test from "node:test";
import { matchesTerms, memberMatches, personEntry } from "../lib/community-search.ts";

test("a busca global e o diretório encontram os mesmos perfis por nome, competência ou colaboração", () => {
  const person = { id: "doc-09", name: "Lúcia Ramos", role: "Desenvolvimento", location: "Recife",
    organization: "", bio: "", skills: ["Python"], looking: "Mentoria", links: [{ label: "Portfólio", url: "https://example.org/" }] };
  const entry = personEntry(person);
  assert.equal(entry.href, "/pessoas#perfil/doc-09");
  for (const query of ["lucia", " python   RECIFE ", "mentoria ramos", "outra pessoa", "example.org"]) {
    assert.equal(matchesTerms(entry.terms, query), memberMatches(person, query));
  }
  assert.ok(memberMatches(person, "mentoria LUCIA python"));
  assert.equal(memberMatches(person, "example.org"), false);
});
