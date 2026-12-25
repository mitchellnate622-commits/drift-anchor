import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERKS, BASE_STATS, computeStats, perksFor } from '../src/core/loot.js';
import { KIT_IDS } from '../src/core/combat.js';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} !~ ${b}`);

test('45 distinct perks: 19 for everyone, 2 for each hero, no two doing the same thing (Seer\'s Lens, Iron Skin and Thick once-only)', () => {
  const all = PERKS.filter((p) => !p.kit);
  assert.equal(all.length, 19);
  for (const k of KIT_IDS) assert.deepEqual([PERKS.filter((p) => p.kit === k).length, perksFor(k).length], [2, ['archer', 'spear', 'marksman', 'mage', 'parasite', 'arsonist', 'bomber'].includes(k) ? k === 'arsonist' ? 19 : 20 : 21], k); // no Reach for them; Ember Rune does nothing for the Arsonist
  for (const x of PERKS) assert.ok(x.id && x.name && x.text && typeof x.apply === 'function');
  assert.equal(new Set(PERKS.map((p) => p.id)).size, 45);
  assert.deepEqual(PERKS.filter((p) => p.unique).map((p) => p.id).sort(), ['iron_skin', 'seer', 'thick']);
  const rarity = (r) => all.filter((p) => p.rarity === r).map((p) => p.id).sort();
  assert.deepEqual(rarity('common'), ['last_stand', 'magnet', 'quickstep', 'second_wind', 'spite', 'thick', 'thread', 'ward', 'whetstone']);
  assert.deepEqual(rarity('rare'), ['chain', 'coil', 'ember', 'executioner', 'iron_skin', 'keen', 'lens', 'reach', 'seer', 'trail']);
  // Each stat is raised by one perk only (the old Swift, Sharpened, Burning and Spin repeated others).
  const moved = (p) => Object.entries(computeStats({ [p.id]: 1 }, [], p.kit)).filter(([k, v]) => computeStats({}, [], p.kit)[k] !== v).map(([k]) => k).sort().join();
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
  assert.equal(s.leechKills, 6); assert.equal(s.maxHp, 140); close(s.attackSpeedMul, 1.2);
  assert.equal(computeStats({ chain: 20 }).arcChance, 1);
});
test('perks stack and compound', () => {
  const s = computeStats({ lens: 2, thick: 2, whetstone: 2, reach: 1, ember: 1, trail: 1, second_wind: 4 });
  close(s.skillCdMul, 0.85 ** 2); assert.equal(s.thick, true); close(s.damageMul, 1.3);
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

test('the new perks, per stack', () => {
  const s = computeStats({ executioner: 2, keen: 3, last_stand: 2, spite: 2, magnet: 2, iron_skin: 1 });
  close(s.execMul, 0.8); close(s.critChance, 0.3); close(s.lastStandMul, 0.6);
  assert.equal(s.spiteDmg, 30); close(s.moteMul, 0.5); assert.equal(s.ironSkin, true);
  assert.equal(computeStats({ keen: 20 }).critChance, 1);
});
test('the new boons', () => {
  const g = computeStats({ ward: 1, whetstone: 1 }, ['glass_cannon']);
  close(g.damageMul, 2.3); // double what the perks add too
  assert.equal(g.maxHp, 80); // half of 5, rounded up, and 1
  const o = computeStats({ lens: 1 }, ['overcharge']);
  close(o.skillCdMul, 0.7 * 0.85); assert.equal(o.overcharge, true);
  assert.equal(computeStats({}, ['meteor_fall']).meteorDmg, 20);
  assert.equal(computeStats({}, ['reaper']).reaperDmg, 10);
});

test('each hero sets its own base health and speed; perks and boons apply on top', () => {
  assert.equal(computeStats({}, [], 'archer').maxHp, 80);
  close(computeStats({}, [], 'rogue').moveSpeed, 5.75);
  assert.equal(computeStats({}, [], 'spear').maxHp, 120);
  assert.equal(computeStats({}, ['glass_cannon'], 'spear').maxHp, 60); // half the hero's own health
  assert.equal(computeStats({ ward: 1 }, [], 'rogue').maxHp, 100);
  close(computeStats({ quickstep: 1 }, [], 'rogue').moveSpeed, 6.25);
  assert.deepEqual(computeStats({}, [], 'nobody'), BASE_STATS); // an unknown hero is the Wanderer
});
