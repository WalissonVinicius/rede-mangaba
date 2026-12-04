import assert from "node:assert/strict";
import test from "node:test";
import { advanceOfficeClock, officeWalk, stepDuration } from "../app/agentes/office-playback.ts";

test("o trajeto e a etapa avançam a partir do mesmo relógio", () => {
  const elapsed = advanceOfficeClock(800, 380, 3);
  const paused = advanceOfficeClock(elapsed, 0, 3);
  assert.equal(paused, 1180);
  assert.deepEqual(officeWalk(paused), officeWalk(elapsed));
  assert.ok(officeWalk(advanceOfficeClock(paused, 640, 3)).distance > officeWalk(paused).distance);
  assert.deepEqual(officeWalk(stepDuration), officeWalk(0));
  assert.equal(officeWalk(stepDuration / 2).distance, 1);
  assert.ok(officeWalk(stepDuration * .83).returnTrip);
  assert.equal(advanceOfficeClock(3 * stepDuration - 40, 200, 3), 160);
});
