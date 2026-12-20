import { test } from "node:test";
import assert from "node:assert/strict";
import { HEART, heartQuarters } from "../src/core/hearts.js";

test("1 heart is 20 health; full health is all full hearts", () => {
  assert.equal(HEART, 20);
  assert.deepEqual(heartQuarters(100, 100), [4, 4, 4, 4, 4]);
});

test("a part-full heart shows quarters, rounded up so a living hero never shows empty", () => {
  assert.deepEqual(heartQuarters(90, 100), [4, 4, 4, 4, 2]);
  assert.deepEqual(heartQuarters(1, 100), [1, 0, 0, 0, 0]);
  assert.deepEqual(heartQuarters(0, 100), [0, 0, 0, 0, 0]);
  assert.deepEqual(heartQuarters(130, 140), [4, 4, 4, 4, 4, 4, 2]);
});

test("max health off the 20 grid adds a last heart; out-of-range hp is clamped", () => {
  assert.deepEqual(heartQuarters(110, 110), [4, 4, 4, 4, 4, 2]);
  assert.deepEqual(heartQuarters(-5, 40), [0, 0]);
  assert.deepEqual(heartQuarters(70, 40), [4, 4]);
});
