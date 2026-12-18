import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS, ECHOES, BASE_STATS, computeStats, rollItem, rollEchoes, itemPool } from '../src/core/loot.js';
import { createRng } from '../src/core/rng.js';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} !~ ${b}`);

test('data has 8 items and 8 echoes', () => {
  assert.equal(ITEMS.length, 8);
  assert.equal(ECHOES.length, 8);
  for (const x of [...ITEMS, ...ECHOES]) assert.ok(x.id && x.name && x.text);
});
test('no stacks gives base stats', () => {
  assert.deepEqual(computeStats({}, {}, []), BASE_STATS);
});
test('whetstone stacks additively', () => close(computeStats({ whetstone: 3 }, {}, []).damageMul, 1.45));
test('burn chance caps at 1', () => assert.equal(computeStats({ ember: 12 }, {}, []).burnChance, 1));
test('lens stacks multiply', () => close(computeStats({ lens: 2 }, {}, []).skillCdMul, 0.81));
test('moveSpeed bracket is additive across quickstep and swift', () => {
  close(computeStats({ quickstep: 2 }, { swift: 1 }, []).moveSpeed, 5 * (1 + 0.16 + 0.1));
});
test('chain, thread, ward, coil', () => {
  const s = computeStats({ chain: 2, thread: 3, ward: 2, coil: 2 }, {}, []);
  close(s.arcChance, 0.16); assert.equal(s.arcTargets, 3);
  assert.equal(s.healOnKill, 3); assert.equal(s.maxHp, 140); close(s.attackSpeedMul, 1.2);
  assert.equal(computeStats({ chain: 20 }, {}, []).arcChance, 1);
});
test('echoes stack and compound', () => {
  const s = computeStats({}, { spin: 2, thick: 2, sharpened: 2, reach: 1, burning: 1, trail: 1, second_wind: 4 }, []);
  close(s.skillCdMul, 0.64); close(s.damageTakenMul, 0.81); close(s.damageMul, 1.2);
  close(s.rangeMul, 1.2); close(s.burnChance, 0.25); assert.equal(s.dashTrail, true);
  assert.equal(s.maxHp, 100);
});
test('unlocks apply', () => {
  const s = computeStats({}, {}, ['vitality', 'second_dash']);
  assert.equal(s.maxHp, 115); assert.equal(s.dashCharges, 2);
});
test('itemPool hides deep_pool items until unlocked', () => {
  const a = itemPool([]), b = itemPool(['deep_pool']);
  assert.equal(a.length, 6); assert.equal(b.length, 8);
  assert.ok(!a.includes('chain') && !a.includes('thread') && b.includes('chain') && b.includes('thread'));
});
test('rollItem respects exclude, falls back to pool', () => {
  const rng = createRng(1), pool = ['a', 'b', 'c'];
  for (let i = 0; i < 30; i++) assert.notEqual(rollItem(rng, pool, ['a', 'b']), 'a');
  assert.equal(rollItem(rng, ['a'], ['a']), 'a');
});
test('rollEchoes gives 3 distinct ids', () => {
  for (let s = 0; s < 20; s++) {
    const r = rollEchoes(createRng(s));
    assert.equal(r.length, 3); assert.equal(new Set(r).size, 3);
    assert.ok(r.every((id) => ECHOES.some((e) => e.id === id)));
  }
});
