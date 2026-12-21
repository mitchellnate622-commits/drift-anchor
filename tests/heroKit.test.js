import { test } from "node:test";
import assert from "node:assert/strict";
import { rayToWall, rayHits } from "../src/core/aim.js";

test("a straight shot stops at a box, flies over a low block, and ends at the room's edge", () => {
  const box = { x0: 2, x1: 3, z0: -1, z1: 1 }, low = { x0: 2, x1: 3, z0: -1, z1: 1, h: 0.6 };
  assert.equal(rayToWall(0, 0, 1, 0, 18, [box]), 2);
  assert.equal(rayToWall(0, 0, 1, 0, 18, [low]), 9); // over it, to the east wall
  assert.equal(rayToWall(0, 0, 0, 1, 18, []), 6);
  assert.equal(rayToWall(0, 0, 1, 0, 1.5, [box]), 1.5);
  assert.equal(rayToWall(0, 5, 1, 0, 18, [box]), 9); // passes beside it
});

test("rayHits: enemies on the line, nearest first; none behind, beside or underground", () => {
  const e = (x, z, more = {}) => ({ x, z, radius: 0.5, alive: true, ...more });
  const far = e(8, 0), near = e(3, 0.3), list = [far, near, e(-2, 0), e(5, 3), e(4, 0, { immune: true }), e(6, 0, { alive: false })];
  assert.deepEqual(rayHits(0, 0, 1, 0, 18, list, 0.3), [near, far]);
  assert.deepEqual(rayHits(0, 0, 1, 0, 5, list, 0.3), [near]); // the line ends at 5 m
});
