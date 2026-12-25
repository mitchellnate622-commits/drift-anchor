import { kitOf, perHit } from "./combat.js";
import { HEART } from "./hearts.js";
export const BASE_STATS = {
  maxHp: 100, moveSpeed: 5, damageMul: 1, attackSpeedMul: 1, rangeMul: 1,
  skillCdMul: 1, burnChance: 0, arcChance: 0, arcTargets: 0, leechKills: 0, thick: false, dashTrail: false, dashCharges: 1,
  healthBars: false, jumps: 1, emberBlade: false, bulwark: false, echoStep: false,
  execMul: 0, critChance: 0, lastStandMul: 0, spiteDmg: 0, moteMul: 0, ironSkin: false, // the newer perks
  meteorDmg: 0, reaperDmg: 0, overcharge: false, thunder: false, // the newer boons
  // One hero's own (perks and boons with a kit)
  waveDmg: 0, spinR: 0, spinAgain: false, splitShots: 0, rainAgain: 0, ricochet: false, flurryHits: 0, backCd: 0, firstBlood: false,
  throwMore: 0, tipMul: 0, aftershock: false, flowMax: 0, juggleMul: 0, unbroken: false, farMul: 0, blastR: 0, moreRounds: 0, doubleTap: false,
  iaiSooner: 0, iaiMul: 0, mirrorSoul: false, frostT: 0, sparkJumps: 0, prism: false,
  clockMore: 0, voltMore: 0, twinBeam: false, rageMul: 0, moonMore: 0, moonborn: false,
  lashHaste: 0, tendrilMore: 0, manyMouths: false, poolMore: 0, flashMore: 0, wildfire: false, mineMore: 0, bounce: false,
};

const MOVE = BASE_STATS.moveSpeed; // moveSpeed bonuses are additive in one bracket: base * (1 + sum)

export const PERKS = [
  { id: 'whetstone', name: 'Whetstone Sigil', rarity: 'common', text: '+15% damage per stack.', apply: (s, n) => { s.damageMul += 0.15 * n; } },
  { id: 'ember', name: 'Ember Rune', rarity: 'rare', text: '+20% chance to burn per stack.', fits: (k) => !k.shot?.stream, apply: (s, n) => { s.burnChance += 0.2 * n; } },
  { id: 'quickstep', name: 'Quickstep Charm', rarity: 'common', text: '+10% move speed per stack.', apply: (s, n) => { s.moveSpeed += MOVE * 0.1 * n; } },
  { id: 'ward', name: 'Ward Locket', rarity: 'common', text: '+1 heart per stack.', apply: (s, n) => { s.maxHp += HEART * n; } },
  { id: 'chain', name: 'Chain Spark', rarity: 'rare', text: '+8% chance to arc to more foes per stack.', apply: (s, n) => { s.arcChance += 0.08 * n; s.arcTargets = 1 + n; } },
  { id: 'thread', name: 'Leech Thread', rarity: 'common', text: 'Every 8th enemy you defeat gives back half a heart. 1 sooner per further stack.', apply: (s, n) => { s.leechKills = Math.max(3, 9 - n); } },
  { id: 'lens', name: 'Echo Lens', rarity: 'rare', text: 'Skills recharge 15% faster per stack.', apply: (s, n) => { s.skillCdMul *= 0.85 ** n; } },
  { id: 'coil', name: 'Glass Coil', rarity: 'rare', text: '+10% attack speed per stack.', apply: (s, n) => { s.attackSpeedMul += 0.1 * n; } },
  { id: 'trail', name: 'Trail', rarity: 'rare', text: 'Dashing leaves a damaging trail.', apply: (s) => { s.dashTrail = true; } },
  { id: 'thick', name: 'Thick', rarity: 'common', unique: true, text: 'Hits that cost a whole heart or more cost half a heart less. Once only.', apply: (s) => { s.thick = true; } },
  { id: 'second_wind', name: 'Second Wind', rarity: 'common', text: 'Heal 1 heart now.', apply: () => {} }, // heal is applied by the run
  { id: 'reach', name: 'Reach', rarity: 'rare', text: '+20% attack range.', fits: (k) => !!k.melee && perHit(k.melee.range, 0) < 3, apply: (s, n) => { s.rangeMul += 0.2 * n; } },
  { id: 'seer', name: "Seer's Lens", rarity: 'rare', unique: true, text: "See every enemy's health. Once only.", apply: (s) => { s.healthBars = true; } },
  { id: 'executioner', name: 'Executioner', rarity: 'rare', text: '+40% damage to enemies below 30% health, per stack.', apply: (s, n) => { s.execMul += 0.4 * n; } },
  { id: 'keen', name: 'Keen Edge', rarity: 'rare', text: '10% chance per stack to hit for double damage.', apply: (s, n) => { s.critChance += 0.1 * n; } },
  { id: 'last_stand', name: 'Last Stand', rarity: 'common', text: '+30% damage per stack while on your last heart.', apply: (s, n) => { s.lastStandMul += 0.3 * n; } },
  { id: 'spite', name: 'Spite', rarity: 'common', text: 'When hit, burst for 15 damage per stack around you.', apply: (s, n) => { s.spiteDmg += 15 * n; } },
  { id: 'magnet', name: 'Mote Magnet', rarity: 'common', text: '+25% Motes from kills per stack.', apply: (s, n) => { s.moteMul += 0.25 * n; } },
  { id: 'iron_skin', name: 'Iron Skin', rarity: 'rare', unique: true, text: 'The first hit you take in each room does nothing. Once only.', apply: (s) => { s.ironSkin = true; } },
  // Each hero's own two (kit): offered to that hero only.
  { id: 'rift_wave', kit: 'wanderer', name: 'Rift Wave', rarity: 'rare', text: 'Your third slash sends a wave 7 m ahead for 10 per stack.', apply: (s, n) => { s.waveDmg += 10 * n; } },
  { id: 'wide_spin', kit: 'wanderer', name: 'Wide Spin', rarity: 'common', text: 'Spin slash reaches 0.7 m further per stack.', apply: (s, n) => { s.spinR += 0.7 * n; } },
  { id: 'split_nock', kit: 'archer', name: 'Split Nock', rarity: 'rare', text: 'Every third shot looses 2 more arrows per stack, fanned out.', apply: (s, n) => { s.splitShots += 2 * n; } },
  { id: 'long_rain', kit: 'archer', name: 'Long Rain', rarity: 'rare', text: 'Arrow Rain falls once more per stack, for half damage.', apply: (s, n) => { s.rainAgain += n; } },
  { id: 'long_night', kit: 'rogue', name: 'Long Night', rarity: 'rare', text: 'Shadow Flurry cuts once more per stack.', apply: (s, n) => { s.flurryHits += n; } },
  { id: 'opportunist', kit: 'rogue', name: 'Opportunist', rarity: 'common', text: 'Each dagger hit from behind takes 0.4 s off your skill per stack.', apply: (s, n) => { s.backCd += 0.4 * n; } },
  { id: 'long_throw', kit: 'spear', name: 'Long Throw', rarity: 'common', text: 'Your thrown spear flies 1.5 m further and hits for 8 more per stack.', apply: (s, n) => { s.throwMore += n; } },
  { id: 'keen_tip', kit: 'spear', name: 'Keen Tip', rarity: 'rare', text: 'Hits with the tip of your spear deal 25% more per stack.', apply: (s, n) => { s.tipMul += 0.25 * n; } },
  { id: 'deep_breath', kit: 'monk', name: 'Deep Breath', rarity: 'rare', text: 'Flow builds 2 higher per stack.', apply: (s, n) => { s.flowMax += 2 * n; } },
  { id: 'skyhook', kit: 'monk', name: 'Skyhook', rarity: 'common', text: 'Enemies in the air take 25% more from you per stack.', apply: (s, n) => { s.juggleMul += 0.25 * n; } },
  { id: 'long_barrel', kit: 'marksman', name: 'Long Barrel', rarity: 'rare', text: '+15% damage past 8 m per stack.', apply: (s, n) => { s.farMul += 0.15 * n; } },
  { id: 'spare_rounds', kit: 'marksman', name: 'Spare Rounds', rarity: 'common', text: 'Deadeye fires 1 more shot per stack.', apply: (s, n) => { s.moreRounds += n; } },
  { id: 'patience', kit: 'samurai', name: 'Patience', rarity: 'common', text: 'Your blade is sheathed 0.3 s sooner per stack.', apply: (s, n) => { s.iaiSooner += 0.3 * n; } },
  { id: 'sharp_focus', kit: 'samurai', name: 'Sharp Focus', rarity: 'rare', text: 'The draw cut deals 35% more per stack.', apply: (s, n) => { s.iaiMul += 0.35 * n; } },
  { id: 'deep_frost', kit: 'mage', name: 'Deep Frost', rarity: 'common', text: 'Frost slows for 1 s longer per stack.', apply: (s, n) => { s.frostT += n; } },
  { id: 'conduit', kit: 'mage', name: 'Conduit', rarity: 'rare', text: 'Sparks jump to 1 more enemy per stack.', apply: (s, n) => { s.sparkJumps += n; } },
  { id: 'coolant', kit: 'cyborg', name: 'Coolant Loop', rarity: 'common', text: 'Overclock lasts 0.7 s longer per stack.', apply: (s, n) => { s.clockMore += 0.7 * n; } },
  { id: 'live_wire', kit: 'cyborg', name: 'Live Wire', rarity: 'rare', text: 'Your last cut jumps to 1 more enemy per stack, 3 harder.', apply: (s, n) => { s.voltMore += n; } },
  { id: 'bloodlust', kit: 'wolf', name: 'Bloodlust', rarity: 'common', text: 'Rage builds 25% faster per stack.', apply: (s, n) => { s.rageMul += 0.25 * n; } },
  { id: 'long_moon', kit: 'wolf', name: 'Long Moon', rarity: 'rare', text: 'You stay the beast 2 s longer per stack.', apply: (s, n) => { s.moonMore += 2 * n; } },
  { id: 'restless', kit: 'parasite', name: 'Restless Arm', rarity: 'common', text: 'Your arm lashes out by itself 25% more often per stack.', apply: (s, n) => { s.lashHaste += 0.25 * n; } },
  { id: 'more_limbs', kit: 'parasite', name: 'More Limbs', rarity: 'rare', text: 'Your tendrils stab 1 more enemy per stack, 2 harder.', apply: (s, n) => { s.tendrilMore += n; } },
  { id: 'big_bottle', kit: 'arsonist', name: 'Big Bottle', rarity: 'common', text: 'Molotov leaves a pool 0.5 m wider that burns 1 s longer per stack.', apply: (s, n) => { s.poolMore += n; } },
  { id: 'accelerant', kit: 'arsonist', name: 'Accelerant', rarity: 'rare', text: 'Flashpoint bursts for 10 more per stack.', apply: (s, n) => { s.flashMore += 10 * n; } },
  { id: 'big_bang', kit: 'bomber', name: 'Big Bang', rarity: 'common', text: 'Everything you blow up reaches 0.3 m further per stack.', apply: (s, n) => { s.blastR += 0.3 * n; } },
  { id: 'spare_mines', kit: 'bomber', name: 'Spare Mines', rarity: 'rare', text: 'Minefield lays 2 more mines per stack.', apply: (s, n) => { s.mineMore += 2 * n; } },
];
// What a hero can be offered. fits: not for a hero it would do nothing for (Reach only helps those who fight close).
export const perksFor = (kit) => PERKS.filter((p) => (!p.kit || p.kit === kit) && (!p.fits || p.fits(kitOf(kit))));

const BOON_STATS = {
  twin_step: (s) => { s.dashCharges = 2; },
  rift_wings: (s) => { s.jumps = 2; },
  ember_blade: (s) => { s.burnChance = 1; s.emberBlade = true; },
  bulwark: (s) => { s.bulwark = true; },
  echo_step: (s) => { s.echoStep = true; },
  glass_cannon: (s) => { s.maxHp = Math.ceil(s.maxHp / 2 / HEART) * HEART; }, // before the perks: Ward adds on top. Its double damage is counted last (computeStats)
  meteor_fall: (s) => { s.meteorDmg = 20; },
  reaper: (s) => { s.reaperDmg = 10; },
  overcharge: (s) => { s.overcharge = true; s.skillCdMul *= 0.7; },
  thunder_rite: (s) => { s.thunder = true; },
};
// Each hero's own boon (meta.js BOONS with a kit) is one switch.
const KIT_BOONS = { riftstorm: ["wanderer", "spinAgain"], ricochet: ["archer", "ricochet"], first_blood: ["rogue", "firstBlood"], twin_charge: ["spear", "aftershock"],
  unbroken: ["monk", "unbroken"], double_tap: ["marksman", "doubleTap"], mirror_soul: ["samurai", "mirrorSoul"], prism: ["mage", "prism"], twin_beam: ["cyborg", "twinBeam"], moonborn: ["wolf", "moonborn"],
  many_mouths: ["parasite", "manyMouths"], wildfire: ["arsonist", "wildfire"], bouncing: ["bomber", "bounce"] };

export function computeStats(perks = {}, boons = [], kit = "wanderer") {
  const k = kitOf(kit), s = { ...BASE_STATS, maxHp: k.hp, moveSpeed: BASE_STATS.moveSpeed * k.move }; // the hero's own base
  for (const b of boons) { BOON_STATS[b]?.(s); if (KIT_BOONS[b]?.[0] === k.id) s[KIT_BOONS[b][1]] = true; }
  for (const p of perksFor(k.id)) if (perks[p.id] > 0) p.apply(s, perks[p.id]);
  if (boons.includes("glass_cannon")) s.damageMul *= 2; // after the perks: doubles what they add too
  s.burnChance = Math.min(1, s.burnChance);
  s.arcChance = Math.min(1, s.arcChance);
  s.critChance = Math.min(1, s.critChance);
  return s;
}
