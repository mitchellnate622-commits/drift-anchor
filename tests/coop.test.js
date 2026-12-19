import { test } from "node:test";
import assert from "node:assert/strict";
import { CODE_CHARS, makeCode, normCode, coopScale, reviveStep, REVIVE, MAX_PLAYERS } from "../src/core/coop.js";

test("codes are 4 characters without look-alikes", () => {
  for (const c of "IL01O") assert.ok(!CODE_CHARS.includes(c), c);
  let i = 0;
  const code = makeCode(() => (i++ * 0.37) % 1);
  assert.match(code, /^[A-Z2-9]{4}$/);
  for (const c of code) assert.ok(CODE_CHARS.includes(c));
});

test("typed codes are cleaned up, and only 4 valid characters pass", () => {
  assert.equal(normCode(" k7qx "), "K7QX");
  assert.equal(normCode("k7-qx"), "K7QX");
  assert.equal(normCode("K7Q"), null);
  assert.equal(normCode("K7QX9"), null);
  assert.equal(normCode("K7Q0"), null); // 0 is never in a code
});

test("each extra player adds an enemy and half the base health", () => {
  assert.deepEqual(coopScale(1), { extra: 0, hpMul: 1 });
  assert.deepEqual(coopScale(2), { extra: 1, hpMul: 1.5 });
  assert.deepEqual(coopScale(4), { extra: 3, hpMul: 2.5 });
  assert.equal(MAX_PLAYERS, 4);
});

test("a downed player is revived after 2 s with a living teammate within 1.5 m", () => {
  const down = { x: 0, z: 0, dead: true }, mate = { x: 1, z: 1, dead: false }, far = { x: 3, z: 0, dead: false };
  let t = 0;
  t = reviveStep(t, 0.5, down, [down, far]);
  assert.equal(t, 0, "nobody close: no progress");
  for (let k = 0; k < 3; k++) t = reviveStep(t, 0.5, down, [down, mate]);
  assert.equal(t, 1.5);
  assert.ok(t < REVIVE.time);
  t = reviveStep(t, 0.5, down, [down, mate]);
  assert.ok(t >= REVIVE.time, "revived at 2 s");
  assert.equal(reviveStep(1.2, 0.5, down, [down, { ...mate, dead: true }]), 0, "a downed teammate can't revive; progress resets");
});
