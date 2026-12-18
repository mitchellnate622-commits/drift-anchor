import test from "node:test";
import assert from "node:assert/strict";
import { createDynRes, createCapDetector } from "../src/core/perf.js";

test("dynres drops 0.1 after 30 slow frames (> 18.5 ms), rises 0.05 after 120 fast (< 17.5 ms), clamps", () => {
  const d = createDynRes({ min: 0.5, max: 1.5 });
  assert.equal(d.value, 1.5);
  for (let i = 0; i < 29; i++) d.update(25);
  assert.equal(d.value, 1.5);
  assert.equal(d.update(25), 1.4);
  for (let i = 0; i < 119; i++) d.update(10);
  assert.equal(d.value, 1.4);
  assert.equal(d.update(10), 1.45);
  for (let i = 0; i < 400; i++) d.update(30);
  assert.equal(d.value, 0.5);
  for (let i = 0; i < 3000; i++) d.update(8);
  assert.equal(d.value, 1.5);
  assert.equal(createDynRes({ start: 1 }).value, 1);
});
test("dynres recovers at a steady 60 Hz (16.7 ms) but not at 18 ms", () => {
  const d = createDynRes({ start: 1 });
  for (let i = 0; i < 120; i++) d.update(16.7);
  assert.equal(d.value, 1.05);
  const e = createDynRes({ start: 1 });
  for (let i = 0; i < 240; i++) e.update(18);
  assert.equal(e.value, 1);
});
test("dynres does not rise on a GPU-bound 16.7/33.3 ms mix", () => {
  const d = createDynRes({ start: 1 });
  for (let i = 0; i < 120; i++) d.update(i % 2 ? 33.3 : 16.7);
  assert.ok(d.value <= 1, `value ${d.value} <= 1`);
});
test("cap detector trips after 120 intervals in 32-35ms with work < 10, resets on 16ms", () => {
  const c = createCapDetector();
  for (let i = 0; i < 119; i++) c.add(33, 5);
  assert.equal(c.capped30, false);
  c.add(33, 5);
  assert.equal(c.capped30, true);
  c.add(16, 5);
  assert.equal(c.capped30, false);
  for (let i = 0; i < 119; i++) c.add(33, 5);
  c.add(33, 12); // heavy work resets count
  c.add(33, 5);
  assert.equal(c.capped30, false);
});
