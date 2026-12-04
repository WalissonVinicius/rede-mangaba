import assert from "node:assert/strict";
import test from "node:test";
import { officeAvatarAppearance, officeBounds, officeStation } from "../lib/office-seating.ts";

test("miniatura e sala reutilizam os assentos e a aparência do mesmo agente", () => {
  assert.deepEqual(officeStation(0), { x: -3.45, z: 0 });
  assert.deepEqual(officeStation(5), { x: 3.45, z: 3.25 });
  assert.equal(officeBounds([0, 5]).depth, 10.75);
  assert.deepEqual(officeAvatarAppearance("config:research_agent"), {
    shape: "lightbulb", color: "#d99247", row: 3, column: 0,
  });
  assert.equal(officeAvatarAppearance("config:WRITER_AGENT").shape, "chat");
  assert.equal(officeAvatarAppearance("config:review_agent").shape, "mug");
});
