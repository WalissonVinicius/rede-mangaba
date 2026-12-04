import assert from "node:assert/strict";
import test from "node:test";
import { filterOfficeDirectory } from "../lib/community-search.ts";

const rooms = [
  { id: "carrossel", origin: "exemplo", title: "Fábrica de carrosséis", author: "Renato", description: "Edição de conteúdo", repository: "opensquad", thumbnail: "",
    agents: [{ id: "pesquisa", name: "Ângela", role: "Curadoria de notícias" }, { id: "design", name: "Davi", role: "Design de carrosséis" }] },
  { id: "solar", origin: "publicado", title: "Operação Solar", author: "Rede", description: "Monitoramento fotovoltaico", repository: "empresa/solar", thumbnail: "",
    agents: [{ id: "operador", name: "Operador", role: "Triagem de chamados" }] },
];

test("encontra escritórios e agentes por papel, finalidade, equipe e origem", () => {
  const defaults = { query: "", team: "", origin: "" };
  assert.deepEqual(filterOfficeDirectory(rooms, defaults).map(({ agents }) => agents.length), [0, 0]);
  assert.deepEqual(filterOfficeDirectory(rooms, { ...defaults, origin: "publicado" }).map(({ room }) => room.id), ["solar"]);
  const [match] = filterOfficeDirectory(rooms, { ...defaults, query: "carrosseis noticias" });
  assert.equal(match.room.id, "carrossel");
  assert.deepEqual(match.agents.map(agent => agent.id), ["pesquisa"]);
  assert.equal(filterOfficeDirectory(rooms, { ...defaults, query: "fotovoltaico" })[0].room.id, "solar");
  assert.equal(filterOfficeDirectory(rooms, { ...defaults, query: "empresa/solar" })[0].room.id, "solar");
  assert.deepEqual(filterOfficeDirectory(rooms, { ...defaults, origin: "exemplo", query: "fotovoltaico" }), []);
  assert.deepEqual(filterOfficeDirectory(rooms, { ...defaults, team: "solar" })[0].agents.map(agent => agent.id), ["operador"]);
  assert.deepEqual(filterOfficeDirectory(rooms, { ...defaults, query: "inexistente" }), []);
});
