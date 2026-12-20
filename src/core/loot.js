export const BASE_STATS = {
  maxHp: 100, moveSpeed: 5, damageMul: 1, attackSpeedMul: 1, damageTakenMul: 1, rangeMul: 1,
  skillCdMul: 1, burnChance: 0, arcChance: 0, arcTargets: 0, healOnKill: 0, dashTrail: false, dashCharges: 1,
  healthBars: false, jumps: 1, emberBlade: false, bulwark: false, echoStep: false,
};

const MOVE = BASE_STATS.moveSpeed; // moveSpeed bonuses are additive in one bracket: base * (1 + sum)

export const PERKS = [
  { id: 'whetstone', name: 'Whetstone Sigil', rarity: 'common', text: '+15% damage per stack.', apply: (s, n) => { s.damageMul += 0.15 * n; } },
  { id: 'ember', name: 'Ember Rune', rarity: 'rare', text: '+10% chance to burn per stack.', apply: (s, n) => { s.burnChance += 0.1 * n; } },
  { id: 'quickstep', name: 'Quickstep Charm', rarity: 'common', text: '+8% move speed per stack.', apply: (s, n) => { s.moveSpeed += MOVE * 0.08 * n; } },
  { id: 'ward', name: 'Ward Locket', rarity: 'common', text: '+20 max health per stack.', apply: (s, n) => { s.maxHp += 20 * n; } },
  { id: 'chain', name: 'Chain Spark', rarity: 'rare', text: '+8% chance to arc to more foes per stack.', apply: (s, n) => { s.arcChance += 0.08 * n; s.arcTargets = 1 + n; } },
  { id: 'thread', name: 'Leech Thread', rarity: 'common', text: 'Heal 1 on each kill per stack.', apply: (s, n) => { s.healOnKill += n; } },
  { id: 'lens', name: 'Echo Lens', rarity: 'rare', text: 'Skills recharge 10% faster per stack.', apply: (s, n) => { s.skillCdMul *= 0.9 ** n; } },
  { id: 'coil', name: 'Glass Coil', rarity: 'rare', text: '+10% attack speed per stack.', apply: (s, n) => { s.attackSpeedMul += 0.1 * n; } },
  { id: 'sharpened', name: 'Sharpened', rarity: 'common', text: '+10% damage.', apply: (s, n) => { s.damageMul += 0.1 * n; } },
  { id: 'burning', name: 'Burning', rarity: 'rare', text: '+25% chance to burn.', apply: (s, n) => { s.burnChance += 0.25 * n; } },
  { id: 'trail', name: 'Trail', rarity: 'rare', text: 'Dashing leaves a damaging trail.', apply: (s) => { s.dashTrail = true; } },
  { id: 'swift', name: 'Swift', rarity: 'common', text: '+10% move speed.', apply: (s, n) => { s.moveSpeed += MOVE * 0.1 * n; } },
  { id: 'thick', name: 'Thick', rarity: 'common', text: 'Take 10% less damage.', apply: (s, n) => { s.damageTakenMul *= 0.9 ** n; } },
  { id: 'second_wind', name: 'Second Wind', rarity: 'common', text: 'Heal 20 now.', apply: () => {} }, // heal is applied by the run
  { id: 'spin', name: 'Spin', rarity: 'rare', text: 'Skills recharge 20% faster.', apply: (s, n) => { s.skillCdMul *= 0.8 ** n; } },
  { id: 'reach', name: 'Reach', rarity: 'rare', text: '+20% attack range.', apply: (s, n) => { s.rangeMul += 0.2 * n; } },
  { id: 'seer', name: "Seer's Lens", rarity: 'rare', unique: true, text: "See every enemy's health. Once only.", apply: (s) => { s.healthBars = true; } },
];

const BOON_STATS = {
  twin_step: (s) => { s.dashCharges = 2; },
  rift_wings: (s) => { s.jumps = 2; },
  ember_blade: (s) => { s.burnChance = 1; s.emberBlade = true; },
  bulwark: (s) => { s.bulwark = true; },
  echo_step: (s) => { s.echoStep = true; },
};

export function computeStats(perks = {}, boons = []) {
  const s = { ...BASE_STATS };
  for (const b of boons) BOON_STATS[b]?.(s);
  for (const p of PERKS) if (perks[p.id] > 0) p.apply(s, perks[p.id]);
  s.burnChance = Math.min(1, s.burnChance);
  s.arcChance = Math.min(1, s.arcChance);
  return s;
}
