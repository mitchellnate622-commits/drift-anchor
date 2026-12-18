import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collide, moveCollide } from '../src/core/collide.js';

const box = { x0: -1, x1: 1, z0: -1, z1: 1, wall: false };

test('circle slides along a box face, keeping its tangent position', () => {
  const o = { x: 0.5, z: 1.2 };
  collide(o, 0.4, [box], []);
  assert.equal(o.x, 0.5);
  assert.ok(Math.abs(o.z - 1.4) < 1e-9);
});
test('center inside a box exits through the nearest face', () => {
  const o = { x: 0.9, z: 0 };
  collide(o, 0.4, [box], []);
  assert.ok(Math.abs(o.x - 1.4) < 1e-9);
});
test('fliers ignore props but not walls', () => {
  const o = { x: 0, z: 0.9 };
  collide(o, 0.4, [box], [], true);
  assert.deepEqual(o, { x: 0, z: 0.9 });
  collide(o, 0.4, [{ ...box, wall: true }], [], true);
  assert.ok(Math.abs(o.z - 1.4) < 1e-9);
});
test('everything stays inside the room', () => {
  const o = { x: 20, z: -20 };
  collide(o, 0.5, [], [{ dir: 'n', x: 0, z: -6.3, isOpen: true }]);
  assert.deepEqual(o, { x: 8.5, z: -5.5 });
});
test('a dash-sized step does not tunnel through a 0.5 m low wall when sub-stepped', () => {
  const wall = { x0: -0.25, x1: 0.25, z0: -1.5, z1: 1.5, wall: false };
  const once = { x: -0.7, z: 0 };
  once.x += 1.11;
  collide(once, 0.4, [wall], []);
  assert.ok(once.x > 0.25, 'a single collide pushes it out the far side (the bug)');
  const o = { x: -0.7, z: 0 };
  moveCollide(o, 1.11, 0, 0.4, [wall], []);
  assert.ok(Math.abs(o.x + 0.65) < 1e-9, `stays on the near side, got ${o.x}`);
});
