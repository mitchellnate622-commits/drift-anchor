import test from "node:test";
import assert from "node:assert/strict";
import { isTopDown, pickTarget, clampDt } from "../src/core/aim.js";

const H = { x: 0, z: 0 };
const E = (x, z, alive = true) => ({ x, z, alive });

test("isTopDown", () => {
  assert.equal(isTopDown(60), true);
  assert.equal(isTopDown(30), false);
  assert.equal(isTopDown(55), false);
});
test("pickTarget top-down: nearest in front cone within 12m, else nearest overall, ignores dead", () => {
  const aim = { x: 0, z: 1 };
  // idx0 behind & close, idx1 in front far-ish, idx2 in front dead & closest
  assert.equal(pickTarget(H, aim, [E(0, -2), E(0, 8), E(0, 3, false)], true), 1);
  // none in front -> nearest overall
  assert.equal(pickTarget(H, aim, [E(0, -5), E(0, -2)], true), 1);
  // beyond 12m ignored
  assert.equal(pickTarget(H, aim, [E(0, 13)], true), -1);
  // outside 45 degrees isn't "in front"; nearest overall wins
  assert.equal(pickTarget(H, aim, [E(5, 0.5), E(-9, 0.5)], true), 0);
  // zero aim skips cone
  assert.equal(pickTarget(H, { x: 0, z: 0 }, [E(0, 5), E(0, -2)], true), 1);
  assert.equal(pickTarget(H, aim, [], true), -1);
});
test("pickTarget third-person: smallest angle within 12deg and 15m", () => {
  const aim = { x: 0, z: 1 };
  assert.equal(pickTarget(H, aim, [E(1, 10), E(0.5, 10), E(0, -3)], false), 1);
  assert.equal(pickTarget(H, aim, [E(5, 5)], false), -1);
  assert.equal(pickTarget(H, aim, [E(0, 16)], false), -1);
  assert.equal(pickTarget(H, aim, [E(0, 5, false)], false), -1);
});
test("clampDt", () => {
  assert.equal(clampDt(2), 0.05);
  assert.equal(clampDt(-1), 0);
  assert.equal(clampDt(0.016), 0.016);
});
