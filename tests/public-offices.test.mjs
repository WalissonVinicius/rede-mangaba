import assert from "node:assert/strict";
import test from "node:test";
import { exampleRoomHref, publicOffices } from "../lib/public-offices.ts";

test("cada uma das três salas públicas referencia os agentes e uma revisão do próprio projeto", () => {
  assert.equal(publicOffices.length, 3);
  assert.equal(new Set(publicOffices.map(room => room.id)).size, 3);
  for (const { id, office, github } of publicOffices) {
    assert.match(office.commit, /^[a-f0-9]{40}$/);
    assert.ok(office.agents.length > 0);
    assert.ok(office.steps?.length);
    const ids = new Set(office.agents.map(agent => agent.id));
    assert.equal(ids.size, office.agents.length);
    assert.ok(office.steps.every(step => ids.has(step.agentId)));
    for (const { id: agentId, source } of office.agents) {
      assert.ok(source.startsWith(`${github}/blob/${office.commit}/`));
      const href = new URL(exampleRoomHref(id, agentId), "http://localhost");
      assert.equal(href.searchParams.get("exemplo"), id);
      assert.equal(href.searchParams.get("agente"), agentId);
      assert.equal(href.hash, "#escritorio");
    }
  }
});
