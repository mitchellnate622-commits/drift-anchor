import { kitOf } from "./combat.js";
export const BASE_STATS = {
  maxHp: 100, moveSpeed: 5, damageMul: 1, attackSpeedMul: 1, damageTakenMul: 1, rangeMul: 1,
  skillCdMul: 1, burnChance: 0, arcChance: 0, arcTargets: 0, healOnHit: 0, dashTrail: false, dashCharges: 1,
  healthBars: false, jumps: 1, emberBlade: false, bulwark: false, echoStep: false,
  execMul: 0, critChance: 0, lastStandMul: 0, spiteDmg: 0, moteMul: 0, ironSkin: false, // the newer perks
  meteorDmg: 0, reaperDmg: 0, skillHpCost: 0, // the newer boons
};

const MOVE = BASE_STATS.moveSpeed; // moveSpeed bonuses are additive in one bracket: base * (1 + sum)

export const PERKS = [
  { id: 'whetstone', name: 'Whetstone Sigil', rarity: 'common', text: '+15% damage per stack.', apply: (s, n) => { s.damageMul += 0.15 * n; } },
  { id: 'ember', name: 'Ember Rune', rarity: 'rare', text: '+20% chance to burn per stack.', apply: (s, n) => { s.burnChance += 0.2 * n; } },
  { id: 'quickstep', name: 'Quickstep Charm', rarity: 'common', text: '+10% move speed per stack.', apply: (s, n) => { s.moveSpeed += MOVE * 0.1 * n; } },
  { id: 'ward', name: 'Ward Locket', rarity: 'common', text: '+20 max health per stack.', apply: (s, n) => { s.maxHp += 20 * n; } },
  { id: 'chain', name: 'Chain Spark', rarity: 'rare', text: '+8% chance to arc to more foes per stack.', apply: (s, n) => { s.arcChance += 0.08 * n; s.arcTargets = 1 + n; } },
  { id: 'thread', name: 'Leech Thread', rarity: 'common', text: 'Heal 1 for each enemy you hit, per stack.', apply: (s, n) => { s.healOnHit += n; } },
  { id: 'lens', name: 'Echo Lens', rarity: 'rare', text: 'Skills recharge 15% faster per stack.', apply: (s, n) => { s.skillCdMul *= 0.85 ** n; } },
  { id: 'coil', name: 'Glass Coil', rarity: 'rare', text: '+10% attack speed per stack.', apply: (s, n) => { s.attackSpeedMul += 0.1 * n; } },
  { id: 'trail', name: 'Trail', rarity: 'rare', text: 'Dashing leaves a damaging trail.', apply: (s) => { s.dashTrail = true; } },
  { id: 'thick', name: 'Thick', rarity: 'common', text: 'Take 10% less damage.', apply: (s, n) => { s.damageTakenMul *= 0.9 ** n; } },
  { id: 'second_wind', name: 'Second Wind', rarity: 'common', text: 'Heal 20 now.', apply: () => {} }, // heal is applied by the run
  { id: 'reach', name: 'Reach', rarity: 'rare', text: '+20% attack range.', apply: (s, n) => { s.rangeMul += 0.2 * n; } },
  { id: 'seer', name: "Seer's Lens", rarity: 'rare', unique: true, text: "See every enemy's health. Once only.", apply: (s) => { s.healthBars = true; } },
  { id: 'executioner', name: 'Executioner', rarity: 'rare', text: '+40% damage to enemies below 30% health, per stack.', apply: (s, n) => { s.execMul += 0.4 * n; } },
  { id: 'keen', name: 'Keen Edge', rarity: 'rare', text: '10% chance per stack to hit for double damage.', apply: (s, n) => { s.critChance += 0.1 * n; } },
  { id: 'last_stand', name: 'Last Stand', rarity: 'common', text: '+30% damage per stack while below 30% health.', apply: (s, n) => { s.lastStandMul += 0.3 * n; } },
  { id: 'spite', name: 'Spite', rarity: 'common', text: 'When hit, burst for 15 damage per stack around you.', apply: (s, n) => { s.spiteDmg += 15 * n; } },
  { id: 'magnet', name: 'Mote Magnet', rarity: 'common', text: '+25% Motes from kills per stack.', apply: (s, n) => { s.moteMul += 0.25 * n; } },
  { id: 'iron_skin', name: 'Iron Skin', rarity: 'rare', unique: true, text: 'The first hit you take in each room does nothing. Once only.', apply: (s) => { s.ironSkin = true; } },
];

const BOON_STATS = {
  twin_step: (s) => { s.dashCharges = 2; },
  rift_wings: (s) => { s.jumps = 2; },
  ember_blade: (s) => { s.burnChance = 1; s.emberBlade = true; },
  bulwark: (s) => { s.bulwark = true; },
  echo_step: (s) => { s.echoStep = true; },
  glass_cannon: (s) => { s.damageMul = 2; s.maxHp = Math.round(s.maxHp / 2); }, // before the perks: Whetstone and Ward add on top
  meteor_fall: (s) => { s.meteorDmg = 20; },
  reaper: (s) => { s.reaperDmg = 10; },
  overcharge: (s) => { s.skillCdMul *= 0.5; s.skillHpCost = 10; },
};

export function computeStats(perks = {}, boons = [], kit = "wanderer") {
  const k = kitOf(kit), s = { ...BASE_STATS, maxHp: k.hp, moveSpeed: BASE_STATS.moveSpeed * k.move }; // the hero's own base
  for (const b of boons) BOON_STATS[b]?.(s);
  for (const p of PERKS) if (perks[p.id] > 0) p.apply(s, perks[p.id]);
  s.burnChance = Math.min(1, s.burnChance);
  s.arcChance = Math.min(1, s.arcChance);
  s.critChance = Math.min(1, s.critChance);
  return s;
}
