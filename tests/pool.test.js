import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPool } from '../src/core/pool.js';

test('pool refuses past cap', () => {
  const p = createPool(2, () => ({}));
  const a = p.acquire(), b = p.acquire();
  assert.ok(a && b); assert.equal(p.active, 2);
  assert.equal(p.acquire(), null);
  p.release(a);
  assert.equal(p.active, 1);
  assert.ok(p.acquire()); assert.equal(p.active, 2);
});
test('release ignores inactive objects', () => {
  const p = createPool(2, () => ({}));
  const a = p.acquire();
  p.release(a); p.release(a); p.release({});
  assert.equal(p.active, 0);
});
