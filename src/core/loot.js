export const BASE_STATS = {
  maxHp: 100, moveSpeed: 5, damageMul: 1, attackSpeedMul: 1, damageTakenMul: 1, rangeMul: 1,
  skillCdMul: 1, burnChance: 0, arcChance: 0, arcTargets: 0, healOnKill: 0, dashTrail: false, dashCharges: 1,
};

const MOVE = BASE_STATS.moveSpeed; // moveSpeed bonuses are additive in one bracket: base * (1 + sum)

export const ITEMS = [
  { id: 'whetstone', name: 'Whetstone Sigil', world: 'medieval', text: '+15% damage per stack.', apply: (s, n) => { s.damageMul += 0.15 * n; } },
  { id: 'ember', name: 'Ember Rune', world: 'medieval', text: '+10% chance to burn per stack.', apply: (s, n) => { s.burnChance += 0.1 * n; } },
  { id: 'quickstep', name: 'Quickstep Charm', world: 'overgrown', text: '+8% move speed per stack.', apply: (s, n) => { s.moveSpeed += MOVE * 0.08 * n; } },
  { id: 'ward', name: 'Ward Locket', world: 'medieval', text: '+20 max health per stack.', apply: (s, n) => { s.maxHp += 20 * n; } },
  { id: 'chain', name: 'Chain Spark', world: 'scifi', text: '+8% chance to arc to more foes per stack.', apply: (s, n) => { s.arcChance += 0.08 * n; s.arcTargets = 1 + n; } },
  { id: 'thread', name: 'Leech Thread', world: 'postapoc', text: 'Heal 1 on each kill per stack.', apply: (s, n) => { s.healOnKill += n; } },
  { id: 'lens', name: 'Echo Lens', world: 'scifi', text: 'Skills recharge 10% faster per stack.', apply: (s, n) => { s.skillCdMul *= 0.9 ** n; } },
  { id: 'coil', name: 'Glass Coil', world: 'scifi', text: '+10% attack speed per stack.', apply: (s, n) => { s.attackSpeedMul += 0.1 * n; } },
];

export const ECHOES = [
  { id: 'sharpened', name: 'Sharpened', text: '+10% damage.', apply: (s, n) => { s.damageMul += 0.1 * n; } },
  { id: 'burning', name: 'Burning', text: '+25% chance to burn.', apply: (s, n) => { s.burnChance += 0.25 * n; } },
  { id: 'trail', name: 'Trail', text: 'Dashing leaves a damaging trail.', apply: (s) => { s.dashTrail = true; } },
  { id: 'swift', name: 'Swift', text: '+10% move speed.', apply: (s, n) => { s.moveSpeed += MOVE * 0.1 * n; } },
  { id: 'thick', name: 'Thick', text: 'Take 10% less damage.', apply: (s, n) => { s.damageTakenMul *= 0.9 ** n; } },
  { id: 'second_wind', name: 'Second Wind', text: 'Heal 20 now.', apply: () => {} }, // heal is applied by the run
  { id: 'spin', name: 'Spin', text: 'Skills recharge 20% faster.', apply: (s, n) => { s.skillCdMul *= 0.8 ** n; } },
  { id: 'reach', name: 'Reach', text: '+20% attack range.', apply: (s, n) => { s.rangeMul += 0.2 * n; } },
];

const UNLOCKS = {
  vitality: (s) => { s.maxHp += 15; },
  second_dash: (s) => { s.dashCharges = 2; },
};

export function computeStats(items = {}, echoes = {}, unlocks = []) {
  const s = { ...BASE_STATS };
  for (const u of unlocks) UNLOCKS[u]?.(s);
  for (const [list, counts] of [[ITEMS, items], [ECHOES, echoes]]) {
    for (const e of list) if (counts[e.id] > 0) e.apply(s, counts[e.id]);
  }
  s.burnChance = Math.min(1, s.burnChance);
  s.arcChance = Math.min(1, s.arcChance);
  return s;
}

export function itemPool(unlocks = []) {
  const deep = unlocks.includes('deep_pool');
  return ITEMS.map((i) => i.id).filter((id) => deep || (id !== 'chain' && id !== 'thread'));
}

export function rollItem(rng, pool, exclude = []) {
  const left = pool.filter((id) => !exclude.includes(id));
  return rng.pick(left.length ? left : pool);
}

export function rollEchoes(rng, n = 3) {
  return rng.shuffle(ECHOES.map((e) => e.id)).slice(0, n);
}
