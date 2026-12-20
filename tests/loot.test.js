import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERKS, BASE_STATS, computeStats } from '../src/core/loot.js';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} !~ ${b}`);

test('13 distinct perks: 6 common, 7 rare, no two doing the same thing (Seer\'s Lens once-only)', () => {
  assert.equal(PERKS.length, 13);
  for (const x of PERKS) assert.ok(x.id && x.name && x.text && typeof x.apply === 'function');
  assert.equal(new Set(PERKS.map((p) => p.id)).size, 13);
  assert.deepEqual(PERKS.filter((p) => p.unique).map((p) => p.id), ['seer']);
  const rarity = (r) => PERKS.filter((p) => p.rarity === r).map((p) => p.id).sort();
  assert.deepEqual(rarity('common'), ['quickstep', 'second_wind', 'thick', 'thread', 'ward', 'whetstone']);
  assert.deepEqual(rarity('rare'), ['chain', 'coil', 'ember', 'lens', 'reach', 'seer', 'trail']);
  // Each stat is raised by one perk only (the old Swift, Sharpened, Burning and Spin repeated others).
  const moved = (p) => Object.entries(computeStats({ [p.id]: 1 })).filter(([k, v]) => BASE_STATS[k] !== v).map(([k]) => k).sort().join();
  const touched = PERKS.map(moved).filter(Boolean);
  assert.equal(new Set(touched).size, touched.length, `stats raised twice: ${touched}`);
});
test('no stacks gives base stats, base dash is 1', () => {
  assert.deepEqual(computeStats({}, []), BASE_STATS);
  assert.deepEqual(computeStats(), BASE_STATS);
  assert.equal(BASE_STATS.dashCharges, 1);
});
test('whetstone stacks additively', () => close(computeStats({ whetstone: 3 }).damageMul, 1.45));
test('burn chance caps at 1; Ember Rune is +20% a stack', () => { assert.equal(computeStats({ ember: 12 }).burnChance, 1); close(computeStats({ ember: 2 }).burnChance, 0.4); });
test('lens stacks multiply (15% faster a stack)', () => close(computeStats({ lens: 2 }).skillCdMul, 0.85 ** 2));
test('Quickstep is +10% move speed a stack, additive', () => close(computeStats({ quickstep: 2 }).moveSpeed, 5 * 1.2));
test('chain, thread, ward, coil', () => {
  const s = computeStats({ chain: 2, thread: 3, ward: 2, coil: 2 });
  close(s.arcChance, 0.16); assert.equal(s.arcTargets, 3);
  assert.equal(s.healOnKill, 3); assert.equal(s.maxHp, 140); close(s.attackSpeedMul, 1.2);
  assert.equal(computeStats({ chain: 20 }).arcChance, 1);
});
test('perks stack and compound', () => {
  const s = computeStats({ lens: 2, thick: 2, whetstone: 2, reach: 1, ember: 1, trail: 1, second_wind: 4 });
  close(s.skillCdMul, 0.85 ** 2); close(s.damageTakenMul, 0.81); close(s.damageMul, 1.3);
  close(s.rangeMul, 1.2); close(s.burnChance, 0.2); assert.equal(s.dashTrail, true);
  assert.equal(s.maxHp, 100);
});
test('boon twin_step applies with perks; a removed boon id does nothing', () => {
  const s = computeStats({ whetstone: 2 }, ['twin_step']);
  close(s.damageMul, 1.3); assert.equal(s.dashCharges, 2); assert.equal(s.maxHp, 100);
  assert.deepEqual(computeStats({}, ['iron_coat']), BASE_STATS);
});

test("boon stats: Rift Wings gives 2 jumps, Ember Blade burns on every hit", () => {
  assert.equal(computeStats({}, []).jumps, 1);
  assert.equal(computeStats({}, ["rift_wings"]).jumps, 2);
  const e = computeStats({}, ["ember_blade"]);
  assert.equal(e.burnChance, 1); assert.equal(e.emberBlade, true);
  assert.equal(computeStats({}, ["bulwark"]).bulwark, true);
  assert.equal(computeStats({}, ["echo_step"]).echoStep, true);
});
