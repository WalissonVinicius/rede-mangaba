import assert from "node:assert/strict";
import test from "node:test";
import { localizeOffice } from "../lib/office-language.ts";

test("traduz os textos importados e conserva o identificador e a fonte", async context => {
  const source = { owner: "exemplo", repo: "lab", ref: "main", folder: "writing-team" };
  const agent = { id: "config:writer", name: "Copywriter", role: "Writes product descriptions.", source: "https://github.com/exemplo/lab/blob/main/crew.py" };
  const dictionary = {
    Copywriter: "Redator",
    "Writes product descriptions.": "Escreve descrições de produtos.",
    "writing team": "Equipe de redação",
  };
  context.mock.method(globalThis, "fetch", async url => {
    assert.equal(url.origin, "https://api.mymemory.translated.net");
    assert.equal(url.searchParams.get("langpair"), "autodetect|pt-BR");
    return Response.json({ responseStatus: 200, responseData: { translatedText: dictionary[url.searchParams.get("q")] } });
  });
  const office = await localizeOffice({ source, commit: "a".repeat(40), teams: [], agents: [agent], incomplete: false });
  assert.equal(office.title, "Equipe de redação");
  assert.deepEqual(office.agents[0], { ...agent, name: "Redator", role: "Escreve descrições de produtos." });
});

test("mantém a ficha em português quando o serviço de tradução falha", async context => {
  context.mock.method(globalThis, "fetch", async () => new Response(null, { status: 503 }));
  const original = { id: "config:builder", name: "Builder", role: "Builds prototypes.", source: "https://github.com/e/l" };
  const result = await localizeOffice({ source: { owner: "e", repo: "l", ref: "main", folder: "" },
    commit: "b".repeat(40), teams: [], agents: [original], incomplete: false });
  assert.equal(result.agents[0].name, "Agente 1");
  assert.match(result.agents[0].role, /em português indisponível/);
  assert.equal(result.agents[0].source, original.source);
});
