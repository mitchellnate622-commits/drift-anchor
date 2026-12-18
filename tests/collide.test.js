import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collide } from '../src/core/collide.js';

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
