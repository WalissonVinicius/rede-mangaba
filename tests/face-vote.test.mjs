import assert from "node:assert/strict";
import test from "node:test";
import { faceVote, facePhase, rankCandidates, seedCandidates } from "../lib/face-vote.ts";

test("o concurso abre, fecha domingo à meia-noite de Brasília e some depois", () => {
  assert.equal(new Date(faceVote.closesAt).toISOString(), "2026-12-14T03:00:00.000Z");
  assert.equal(facePhase(faceVote.opensAt - 1), "breve");
  assert.equal(facePhase(faceVote.opensAt), "aberta");
  assert.equal(facePhase(faceVote.closesAt - 1), "aberta");
  assert.equal(facePhase(faceVote.closesAt), "encerrada");
  assert.equal(facePhase(faceVote.closesAt + faceVote.resultDays * 86_400_000), "oculta");
});

test("cada personagem fixo tem id único e imagem principal", () => {
  assert.equal(new Set(seedCandidates.map(item => item.id)).size, seedCandidates.length);
  assert.ok(seedCandidates.every(item => item.cover));
});

test("placar: mais votos primeiro e, no empate, quem enviou antes", () => {
  const entry = (id, createdAt) => ({ id, createdAt });
  const ranked = rankCandidates([entry("tarde", 30), entry("cedo", 10), entry("lider", 20), entry("zero", 5)],
    { tarde: 2, cedo: 2, lider: 5 });
  assert.deepEqual(ranked.map(item => item.id), ["lider", "cedo", "tarde", "zero"]);
});
