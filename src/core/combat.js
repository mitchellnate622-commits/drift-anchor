export const HERO = { dashDist: 4, dashTime: 0.18, iframes: 0.25, dashCd: 2 };
// Guard. A press parries any blade or shot that lands within `parry` s (`grace` more for a co-op guest, whose press
// arrives late); pressing again within `again` s only blocks. Held, it blocks from the front: `chip` of the damage gets
// through, at `move` of the walking speed. A parry staggers the attacker for `stagger` s and opens the hero's counter
// for `counterT` s; a boss staggers on every `posture`-th parry, for `bossStagger` s. clash: the share of a swing on
// each side of its hit in which it meets an enemy's blade. Ground attacks (the rings) can't be guarded: jump or dash.
export const GUARD = { parry: 0.25, grace: 0.12, again: 0.5, arcDeg: 200, chip: 0.3, move: 0.45, reach: 5, counterT: 1.5, stagger: 1.4, posture: 3, bossStagger: 2.2, clash: 0.12 };
// Jump: up at v m/s under gravity g (about 1.6 m high, 0.75 s in the air: clears the 1.1 m blocks with room). Attack in the air: one air slash per
// jump, a flat sweep that lunges forward (lunge m/s for lungeT s) and lifts the hero (vy at least lift); it hits
// fliers too (hits are judged flat).
// How high the feet must be to jump over a melee or ground attack (m): the boss's ground slam, its sweep and a
// knight's blade. A single jump peaks at 1.6 m, above all of them. Shots and swoops aim at the hero, mid-air too.
export const DODGE = { slam: 0.4, sweep: 0.9, blade: 1.1 };
export const HERO_H = 1.8, SHOT_Y = 1.2; // the hero's body height; the height enemies loose shots from
// A shot at height y meets the target's body (feet to head).
export const inBody = (target, y) => y >= (target.y ?? 0) && y <= (target.y ?? 0) + HERO_H;
export const clears = (target, h) => (target.y ?? 0) > h;
// Ground attacks (slam, eruption, shockwave) travel along whatever the target stands on: height above floorY (the
// ground under its feet, kept by the hero), so standing on a boulder is no escape; a jump still is.
export const clearsGround = (target, h) => (target.y ?? 0) - (target.floorY ?? 0) > h;
export const JUMP = { v: 8.8, g: 24, air: { dmg: 20, range: 2.6, arc: 160, swing: 0.42, lunge: 6, lungeT: 0.22, lift: 3 } };
// The rise per metre that carries a shot from fromY to the target's chest dist metres away. With the shot's speed it
// leads a target in the air: where its feet will be on arrival (rising or falling, under JUMP gravity), never below
// the ground under it.
export function aimSlope(fromY, target, dist, speed = 0) {
  if (dist <= 0.01) return 0;
  const t = speed > 0 ? dist / speed : 0, y0 = target.y ?? 0, vy = target.vy ?? 0;
  const feet = vy || y0 > (target.floorY ?? 0) ? Math.max(target.floorY ?? 0, y0 + vy * t - 0.5 * JUMP.g * t * t) : y0;
  return (feet + 1.0 - fromY) / dist;
}
export const RIFT_BLADE = { combo: [12, 12, 20], swing: 0.45, comboWindow: 0.65, range: 2.2, arcDeg: 100, skill: { name: "Spin slash", dmg: 25, radius: 3, cd: 6 } };
// The playable heroes. hp and move (x the base move speed) set the run's base stats (loot.js computeStats). A melee kit
// swings like the Rift Blade (range and arcDeg per combo hit when arrays); a shot kit looses one shot per `every` s
// at its aim (hitscan: instant, pierces a line to range, stopped by walls). skill.kind picks the skill in hero.js.
export const KITS = {
  wanderer: { id: "wanderer", name: "The Wanderer", role: "Balanced blade", weapon: "Rift Blade", hp: 100, move: 1, melee: RIFT_BLADE,
    skill: { kind: "spin", ...RIFT_BLADE.skill, text: "Spin slash: 25 to everything within 3 m." }, text: "Three heavy two-handed slashes, the last one hardest." },
  archer: { id: "archer", name: "The Archer", role: "Ranged, keep moving", weapon: "bow", hp: 85, move: 1,
    shot: { dmg: 8, every: 0.35, range: 14, speed: 26, pierceEvery: 3 },
    skill: { kind: "rain", name: "Arrow Rain", dmg: 30, radius: 3, delay: 0.35, range: 14, cd: 7, text: "Arrow Rain: 30 to everything in a 3 m circle at your target." },
    text: "An arrow at your target every 0.35 s, up to 14 m away. Every third one goes through." },
  rogue: { id: "rogue", name: "The Rogue", role: "Fast and fragile", weapon: "daggers", hp: 80, move: 1.15,
    melee: { combo: [6, 6, 6, 14], swing: 0.25, comboWindow: 0.5, range: 1.6, arcDeg: 110, backstab: 2 },
    skill: { kind: "flurry", name: "Shadow Flurry", dmg: 8, hits: 4, every: 0.13, range: 8, iframes: 0.3, cd: 7, text: "Shadow Flurry: vanish, then cut 4 times from behind for 16, leaping from enemy to enemy within 8 m. Nothing can hit you meanwhile." },
    text: "A quick four-hit dagger combo. Hits from behind deal double." },
  spear: { id: "spear", name: "The Spear", role: "Long reach", weapon: "spear", hp: 110, move: 0.95,
    melee: { combo: [12, 12, 22], swing: 0.55, comboWindow: 0.7, range: [3.2, 3.2, 2.6], arcDeg: [40, 40, 200] },
    skill: { kind: "charge", name: "Skewer Charge", dmg: 25, dist: 6, time: 0.3, width: 1.1, cd: 6, text: "Skewer Charge: lunge 6 m, 25 to every enemy on the way." },
    text: "Two long thrusts that reach 3.2 m, then a wide sweep." },
  monk: { id: "monk", name: "The Martial Artist", role: "Up close, gets faster", weapon: "fists", hp: 100, move: 1.05,
    melee: { combo: [7, 7, 8, 8, 16], swing: 0.3, comboWindow: 0.55, range: 1.7, arcDeg: 110, flow: { per: 0.05, max: 5 } },
    skill: { kind: "palm", name: "Palm Burst", dmg: 30, range: 4, arcDeg: 70, cd: 6, text: "Palm Burst: a shockwave, 30 to everything in a 4 m cone." },
    text: "A five-hit combo of punches and kicks. Each hit adds Flow: +5% attack and move speed, up to 5, lost when you're hit." },
  marksman: { id: "marksman", name: "The Marksman", role: "Slow, heavy shots", weapon: "rifle", hp: 90, move: 0.95,
    shot: { dmg: 24, every: 0.9, range: 18, hitscan: true, far: { dist: 8, mul: 1.25 } },
    skill: { kind: "rocket", name: "Rocket Launcher", dmg: 70, radius: 3, speed: 17, delay: 0.25, pose: 0.7, kick: 0.5, cd: 8, text: "Rocket Launcher: a rocket that blows up for 70 in a 3 m blast on the first thing it meets." },
    text: "A heavy shot every 0.9 s that goes through every enemy in a line. +25% damage past 8 m." },
  // iai: a blade left alone for `after` s is sheathed, and its next cut is the draw: one long heavy slash with a step in.
  samurai: { id: "samurai", name: "The Samurai", role: "Patience, then one cut", weapon: "katana", hp: 95, move: 1,
    melee: { combo: [11, 11, 18], swing: 0.4, comboWindow: 0.6, range: 2.3, arcDeg: 110, iai: { after: 1.2, dmg: 34, range: 3.6, arcDeg: 150, lunge: 9 } },
    skill: { kind: "guard", name: "Still Water", dmg: 45, radius: 4, miss: 20, missRadius: 3, time: 0.9, cd: 8, text: "Still Water: a 0.9 s stance. A blow that lands on it is turned aside and answered with 45 to everything within 4 m; if none comes, a lighter cut of 20." },
    text: "Three quick cuts. Hold back for 1.2 s and the blade is sheathed: your next cut is a long draw for 34." },
  // spells: the shots take turns. fire burns, frost slows for `slow` s, spark jumps to another enemy for `jump`.
  mage: { id: "mage", name: "The Mage", role: "Three elements in turn", weapon: "staff", hp: 75, move: 1,
    shot: { dmg: 10, every: 0.5, range: 12, speed: 16, spells: ["fire", "frost", "spark"], slow: 2, jump: 8 },
    skill: { kind: "well", name: "Gravity Well", dmg: 40, radius: 4.5, blast: 3, time: 1.1, pull: 4.5, range: 10, cd: 9, text: "Gravity Well: drags enemies within 4.5 m together, then bursts for 40." },
    text: "Orbs that take turns: fire burns, frost slows, spark jumps to another enemy." },
};
// Each hero's counter: Attack after a parry. dmg to everything within range and arcDeg of the hero, at once.
// lunge: the most it closes in first (m); behind: from behind the enemy; push: how hard it throws them (as that much
// damage would); slow: s of frost; shots: a fan of that many arrows instead; kick: m thrown back.
const counter = (id, name, text, move) => { KITS[id].counter = { name, text: `Parry, then attack. ${name}: ${text}`, ...move }; };
counter("wanderer", "Rift Cleave", "a great cut all round for 36.", { dmg: 36, range: 3.2, arcDeg: 360, lunge: 1.5 });
counter("archer", "Point-Blank Fan", "5 arrows at once, 14 each.", { dmg: 14, range: 14, arcDeg: 0, shots: 5, kick: 1.5 });
counter("rogue", "Shadowstep", "behind the enemy, a stab for 44.", { dmg: 44, range: 2, arcDeg: 90, behind: true });
counter("spear", "Impale", "a lunge through everything ahead for 40.", { dmg: 40, range: 5, arcDeg: 30, lunge: 2.5 });
counter("monk", "Iron Palm", "34, and the enemy is thrown back.", { dmg: 34, range: 2.6, arcDeg: 100, lunge: 1.5, push: 60 });
counter("marksman", "Hip Fire", "a blast for 45 to everything close ahead.", { dmg: 45, range: 4, arcDeg: 60, push: 60, kick: 1.2 });
counter("samurai", "Severing Draw", "one long cut for 50.", { dmg: 50, range: 3.6, arcDeg: 150, lunge: 2.5 });
counter("mage", "Frost Nova", "26 to everything within 3.5 m, slowed for 3 s.", { dmg: 26, range: 3.5, arcDeg: 360, slow: 3 });
export const KIT_IDS = Object.keys(KITS);
export const kitOf = (id) => KITS[id] ?? KITS.wanderer;
export const perHit = (v, i) => (Array.isArray(v) ? v[i] : v); // a melee number for combo hit i
// Rogue: the hero stands behind the enemy (more than ~70 degrees off its facing, which points along (sin f, cos f)).
export function behind(hero, e) {
  const dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz);
  return d > 1e-6 && (dx * Math.sin(e.facing ?? 0) + dz * Math.cos(e.facing ?? 0)) / d < -0.35;
}
export const ENEMIES = {
  knight: { hp: 40, dmg: 12, speed: 2.6, range: 1.6, windup: 0.5 },
  gargoyle: { hp: 25, dmg: 10, speed: 5, swoopCd: 2.5 },
  archer: { hp: 20, dmg: 8, arrowSpeed: 12, fireCd: 2, keepDist: 6 },
  // The Hollow Deep. A burrower tunnels under its target, warns (a ring) for `warn` s, erupts within `radius`, then
  // stays up (hittable) for `up` s. A shardling throws 3 shards `spread` degrees apart. Bats come 3 to a slot.
  burrower: { hp: 30, dmg: 14, speed: 3.4, warn: 0.8, radius: 1.0, up: 1.0, rest: 1.5 },
  shardling: { hp: 22, dmg: 7, shardSpeed: 10, fireCd: 2.4, keepDist: 6, spread: 15 },
  bat: { hp: 8, dmg: 6, speed: 6, swoopCd: 2.2 },
  // The Verdant Ruin. Goblins come 2 to a slot: dart in, stab after `windup` s, run off for `flee` s. A ruin mage keeps
  // its distance and looses a slow orb that turns toward its target (`home` rad/s); a hero within `blinkAt` m makes it
  // blink `blink` m away. A stone golem's front (its shell) takes `shell` of each hit; it slams a ring of `radius`
  // round itself after a `windup` s ring (jump it). Beetles come 3 to a slot, zigzag in and nip after a `windup` s rear.
  goblin: { hp: 18, dmg: 8, speed: 4.4, range: 1.3, windup: 0.35, flee: 1.4 },
  mage: { hp: 24, dmg: 10, orbSpeed: 5, home: 1.2, fireCd: 3, keepDist: 7, blinkAt: 2.5, blink: 6, blinkCd: 4 },
  golem: { hp: 70, dmg: 16, speed: 1.8, radius: 2.2, windup: 0.9, cd: 2.5, shell: 0.5 },
  beetle: { hp: 10, dmg: 5, speed: 4.6, range: 0.9, windup: 0.25, cd: 1.2 },
};
// Each world's boss. At summonAt of its health a boss calls `summon` slots of summonKind (a bat slot is 3 bats).
// The Deep Maw: burrows (chase s), erupts under a hero after a ring (warn s), stays up (up s) and spits 5 gems from
// its crystal crown at each time in spit.at (each after a `tell` s rear-back), then dives in an arc and sends a
// shockwave ring along the floor (jump it), and is stuck head-down in the floor for `stuck` s. Up, the crown takes
// only `crown` of each hit; stuck, the crown is cracked and it takes full damage.
export const BOSSES = {
  hollow_regent: { id: "hollow_regent", name: "The Hollow Regent", hp: 600, slam: { dmg: 20, radius: 3.5, cd: 4 }, sweep: { dmg: 15, range: 5, cd: 6 }, summonAt: 0.5, summon: 2, summonKind: "knight" },
  deep_maw: { id: "deep_maw", name: "The Deep Maw", hp: 450, chase: 2.2, speed: 5, erupt: { dmg: 22, radius: 1.6, warn: 1.2 }, up: 4,
    spit: { n: 5, spread: 40, dmg: 8, speed: 10, tell: 0.8, at: [0.8, 2.4] }, crown: 0.25, dive: { time: 1.3, height: 4, dmg: 18, ring: 6, speed: 7 }, stuck: 3, summonAt: 0.5, summon: 2, summonKind: "bat" },
  // The Mossback Troll: sweeps its club (wind-up `windup` s, jump it) when close, else throws a boulder that lands where
  // its ring was after `flight` s (two at once after it calls its goblins). Unhit for `regen.after` s, it heals `per`/s.
  troll: { id: "troll", name: "The Mossback Troll", hp: 650, speed: 2, sweep: { dmg: 18, range: 3.2, arc: 160, windup: 0.7, cd: 3.5 },
    rock: { dmg: 20, radius: 1.8, windup: 0.6, flight: 1.1, cd: 4.5 }, regen: { after: 3, per: 6 }, summonAt: 0.5, summon: 2, summonKind: "goblin" },
};
export const BOSS = BOSSES.hollow_regent; // the keep's (older callers)
export const isBoss = (kind) => kind in BOSSES;

// ctx: the target's and the hero's health fractions, for Executioner and Last Stand (both in the damageMul bracket).
// The blade's height band: a flier hovering more than 0.5 m above the hero's feet is over a ground swing (it comes
// down when it swoops); an air slash reaches 1 m above the feet. Ground enemies are always in reach.
export const reachY = (e, heroY, air) => !e.flying || e.y - heroY <= (air ? 1 : 0.5);

export function hitDamage(base, stats, rng, ctx = {}) {
  const mul = stats.damageMul + (ctx.targetFrac < 0.3 ? stats.execMul ?? 0 : 0) + (ctx.heroFrac < 0.3 ? stats.lastStandMul ?? 0 : 0);
  const burn = rng.next() < stats.burnChance; // both rolls always consumed
  const arc = rng.next() < stats.arcChance;
  const crit = stats.critChance > 0 && rng.next() < stats.critChance; // Keen Edge's roll only with Keen Edge
  return { dmg: Math.max(1, Math.round(base * mul)) * (crit ? 2 : 1), burn, arc, crit };
}

export function takeDamage(hp, dmg, stats, invulnerable) {
  if (invulnerable) return hp;
  return Math.max(0, hp - Math.round(dmg * stats.damageTakenMul));
}

export function inSwing(hero, target, range, arcDeg) {
  const dx = target.x - hero.x, dz = target.z - hero.z;
  const d = Math.hypot(dx, dz);
  if (d > range) return false;
  if (d === 0) return true;
  const cos = (dx * Math.sin(hero.facing) + dz * Math.cos(hero.facing)) / d;
  return Math.acos(Math.min(1, Math.max(-1, cos))) <= (arcDeg / 2) * Math.PI / 180 + 1e-9;
}
