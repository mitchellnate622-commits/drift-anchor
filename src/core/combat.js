export const HERO = { dashDist: 4, dashTime: 0.18, iframes: 0.25, dashCd: 2 };
// Counter. A press opens a stance for `window` s (`grace` more for a co-op guest, whose press arrives late). A blade or a
// shot that lands in it does nothing, and the hero answers at once with its own counter (kit.counter); a heavy blow is
// answered `heavy` times as hard. A stance that catches nothing leaves the next press `again` s away. move: the walking
// speed meanwhile. A countered enemy staggers for `stagger` s; a boss on every `posture`-th counter, for `bossStagger` s.
// clash: the share of a swing on each side of its hit in which it meets an enemy's blade. glance: the share of a blow that
// gets through the Spear's spin. Ground attacks (the rings) can't be countered: jump or dash.
export const GUARD = { window: 0.4, grace: 0.12, again: 0.6, move: 0.45, heavy: 1.5, reach: 5, stagger: 1.4, posture: 3, bossStagger: 2.2, clash: 0.12, glance: 0.3 };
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
  // tip: a thrust that lands with its last stretch (more than `from` m off) deals `mul` as much. The spear itself can be
  // thrown (kind lance): it sticks for `stay` s, then flies back; pressed again, the hero leaps to it.
  spear: { id: "spear", name: "The Spear", role: "Long reach, throw and leap", weapon: "spear", hp: 115, move: 1,
    melee: { combo: [12, 12, 16, 26], swing: 0.46, comboWindow: 0.7, range: [3.2, 3.2, 2.8, 3.4], arcDeg: [40, 40, 200, 60], tip: { from: 2.1, mul: 1.4 } },
    skill: { kind: "lance", name: "Spear Throw", dmg: 28, dist: 9, speed: 26, stay: 2.5, back: 20, rush: 24, radius: 2.6, land: 24, width: 1.1, cd: 5,
      text: "Spear Throw: 28 to everything in its path. Then press Skill again to leap to it (24 on the way, 24 where you land), or attack to call it back for 20." },
    text: "Two thrusts, a wide sweep, then an overhead blow. Hits with the tip, over 2 m away, deal 40% more." },
  // step: each blow steps in up to so far. rising: Attack out of a dash is an uppercut that launches; tapped, not held, it
  // is the lightning one. juggle: what is in the air takes `mul`, and each blow keeps it up (v m/s, `max` times).
  monk: { id: "monk", name: "The Martial Artist", role: "Launch, juggle, finish", weapon: "fists", hp: 115, move: 1.08,
    melee: { combo: [8, 8, 9, 10, 20], swing: 0.28, comboWindow: 0.55, range: 1.9, arcDeg: 110, step: 1.4, flow: { per: 0.05, max: 5 },
      rising: { after: 0.35, dmg: 20, zap: 34, range: 2.4, arcDeg: 100, v: 8.2, jump: 8, n: 2, solid: 1.4 }, juggle: { mul: 1.5, v: 4.2, max: 7 } },
    skill: { kind: "sweep", name: "Reaping Sweep", dmg: 14, radius: 2.7, hold: 1.2, cd: 5, text: "Reaping Sweep: two low spinning kicks, 14 each within 2.7 m. Whatever they catch is tripped for 1.2 s." },
    text: "Dash, then attack: an uppercut that launches (20). Tap Attack instead of holding it and it strikes with lightning (34). Enemies in the air take 50% more. Each hit adds Flow: +5% speed, up to 5, halved when you're hit." },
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
// Each hero's counter, struck at once when a blow lands in the stance. dmg to everything within range and arcDeg of the hero.
// lunge: the most it closes in first (m); behind: from behind the enemy; push: how hard it throws them (as that much
// damage would); launch: up into the air at so many m/s; slow: s of frost; shots: a fan of that many arrows instead; kick: m thrown back.
const counter = (id, name, text, move) => { KITS[id].counter = { name, text: `Press it as a blow lands. ${name}: ${text}`, ...move }; };
counter("wanderer", "Rift Cleave", "a great cut all round for 36.", { dmg: 36, range: 3.2, arcDeg: 360, lunge: 1.5 });
counter("archer", "Point-Blank Fan", "5 arrows at once, 14 each.", { dmg: 14, range: 14, arcDeg: 0, shots: 5, kick: 1.5 });
counter("rogue", "Shadowstep", "behind the enemy, a stab for 44.", { dmg: 44, range: 2, arcDeg: 90, behind: true });
counter("spear", "Impale", "a lunge through everything ahead for 40.", { dmg: 40, range: 5, arcDeg: 30, lunge: 2.5 });
counter("monk", "Rising Thunder", "a lightning uppercut for 36 that launches.", { dmg: 36, range: 2.6, arcDeg: 100, lunge: 1.5, launch: 8.2 });
counter("marksman", "Hip Fire", "a blast for 45 to everything close ahead.", { dmg: 45, range: 4, arcDeg: 60, push: 60, kick: 1.2 });
counter("samurai", "Severing Draw", "one long cut for 50.", { dmg: 50, range: 3.6, arcDeg: 150, lunge: 2.5 });
counter("mage", "Frost Nova", "26 to everything within 3.5 m, slowed for 3 s.", { dmg: 26, range: 3.5, arcDeg: 360, slow: 3 });
// More skills, for the heroes they fit: none, one or two each, with a button and a cooldown of their own. kind picks it in
// hero.js (cast); label: its button. hold: s an enemy stands fast.
for (const id in KITS) KITS[id].extra = [];
const extra = (id, skill) => KITS[id].extra.push({ ...skill, text: `${skill.name}: ${skill.text}` });
extra("wanderer", { kind: "leap", label: "Leap", name: "Anchorfall", dmg: 35, radius: 2.8, range: 7, time: 0.6, cd: 10, text: "leap up to 7 m onto your target and slam for 35 within 2.8 m." });
extra("archer", { kind: "trap", label: "Snare", name: "Snare Trap", dmg: 20, radius: 2.4, trip: 1.1, arm: 0.4, life: 12, hold: 2, cd: 10, text: "the first enemy to step on it springs it: 20 to all within 2.4 m, held for 2 s." });
extra("rogue", { kind: "double", label: "Double", name: "Shadow Double", dmg: 30, radius: 2.5, time: 2, cd: 11, text: "enemies turn on a double for 2 s, then it bursts for 30. Your hits count as from behind meanwhile." });
extra("rogue", { kind: "pass", label: "Slip", name: "Silent Step", dmg: 30, dist: 7, width: 1.3, time: 0.16, delay: 0.5, cd: 9, text: "slip through everything within 7 m; a breath later each one is cut for 30." });
extra("spear", { kind: "whirl", label: "Whirl", name: "Spinning Wall", dmg: 9, radius: 2.8, time: 1.2, every: 0.2, cd: 10, lift: 6.5, text: "walk while you spin: 6 cuts of 9 within 2.8 m, and shots fly back. The last cut throws them into the air." });
extra("monk", { kind: "breaker", label: "Breaker", name: "Heaven Breaker", dmg: 40, per: 7, wind: 0.45, dist: 3, range: 2.8, arcDeg: 80, push: 80, cd: 9, text: "wind up, untouchable, then one great blow for 40, and 7 more for each Flow it spends." });
extra("marksman", { kind: "grenade", label: "Flash", name: "Flash Grenade", dmg: 12, radius: 3.2, range: 9, flight: 0.6, hold: 2, cd: 10, text: "12 to all within 3.2 m, stunned for 2 s." });
extra("mage", { kind: "blink", label: "Blink", name: "Flame Step", dmg: 22, radius: 2.6, dist: 5.5, cd: 8, text: "blink 5.5 m the way you move. Fire bursts where you stood: 22 within 2.6 m, and it burns." });
extra("mage", { kind: "ball", label: "Storm", name: "Ball Lightning", dmg: 7, speed: 2.6, time: 3, every: 0.3, range: 4, n: 2, cd: 12, text: "a slow ball of lightning that strikes the 2 nearest enemies within 4 m for 7, ten times." });
export const KIT_IDS = Object.keys(KITS);
export const kitOf = (id) => KITS[id] ?? KITS.wanderer;
export const perHit = (v, i) => (Array.isArray(v) ? v[i] : v); // a melee number for combo hit i
// Rogue: the hero stands behind the enemy (more than ~70 degrees off its facing, which points along (sin f, cos f)).
export function behind(hero, e) {
  const dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz);
  return d > 1e-6 && (dx * Math.sin(e.facing ?? 0) + dz * Math.cos(e.facing ?? 0)) / d < -0.35;
}
// At most TURNS melee enemies go for one hero at a time; the rest circle and wait for an opening.
export const TURNS = 2;
export const ENEMIES = {
  // After a first plain cut a knight also cuts twice (`again` s apart) or winds up a heavy blow: `rush` m forward, from up
  // to `reach` m away.
  knight: { hp: 40, dmg: 12, speed: 2.6, range: 1.6, windup: 0.5, again: 0.42, heavy: { dmg: 18, windup: 0.95, rush: 1.8, reach: 3.2 } },
  gargoyle: { hp: 25, dmg: 10, speed: 5, swoopCd: 2.5 },
  archer: { hp: 20, dmg: 8, arrowSpeed: 12, fireCd: 2, keepDist: 6 }, // every third shot is a pair, led at a running hero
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
  mage: { hp: 24, dmg: 10, orbSpeed: 5, home: 1.2, fireCd: 3, keepDist: 7, blinkAt: 2.5, blink: 6, blinkCd: 4, rune: { dmg: 12, radius: 1.7, warn: 1.1 } }, // rune: every other cast, a ring under you
  golem: { hp: 70, dmg: 16, speed: 1.8, radius: 2.2, windup: 0.9, cd: 2.5, shell: 0.5, punch: { dmg: 14, range: 2.6, arc: 80, windup: 0.7 } }, // punch: if you stand before it after a slam
  beetle: { hp: 10, dmg: 5, speed: 4.6, range: 0.9, windup: 0.25, cd: 1.2 },
};
// Each world's boss. At summonAt of its health a boss calls `summon` slots of summonKind (a bat slot is 3 bats).
// The Deep Maw: burrows (chase s), erupts under a hero after a ring (warn s), stays up (up s) and spits 5 gems from
// its crystal crown at each time in spit.at (each after a `tell` s rear-back), then dives in an arc and sends a
// shockwave ring along the floor (jump it), and is stuck head-down in the floor for `stuck` s. Up, the crown takes
// only `crown` of each hit; stuck, the crown is cracked and it takes full damage.
export const BOSSES = {
  hollow_regent: { id: "hollow_regent", name: "The Hollow Regent", hp: 600, slam: { dmg: 20, radius: 3.5, cd: 4 }, sweep: { dmg: 15, range: 5, cd: 6 }, summonAt: 0.5, summon: 2, summonKind: "knight", moveCd: 3.5,
    moves: {
      chain: [{ a: "sweep", t: 0.65, blade: { dmg: 12, range: 4.2, arc: 160 } }, { a: "sweep", t: 0.5, blade: { dmg: 12, range: 4.2, arc: 160 } }, { a: "slam", t: 0.85, blade: { dmg: 18, range: 4.6, arc: 60, heavy: true }, rec: 1.1 }],
      lunge: [{ a: "slam", t: 0.95, rush: 0.26, speed: 17, blade: { dmg: 16, range: 3, arc: 110 }, rec: 0.9 }],
      leap: [{ a: "slam", t: 1.05, leap: 3, ground: { dmg: 18, radius: 3 }, rec: 0.9 }],
      blades: [{ a: "slam", t: 0.8, rain: { n: 6, every: 0.4, dmg: 12, radius: 1.5, warn: 0.9 }, rec: 0.5 }],
    } },
  deep_maw: { id: "deep_maw", name: "The Deep Maw", hp: 450, chase: 2.2, speed: 5, erupt: { dmg: 22, radius: 1.6, warn: 1.2 }, up: 4,
    spit: { n: 5, spread: 40, dmg: 8, speed: 10, tell: 0.8, at: [0.8, 2.4] }, crown: 0.25, dive: { time: 1.3, height: 4, dmg: 18, ring: 6, speed: 7 }, stuck: 3, summonAt: 0.5, summon: 2, summonKind: "bat",
    bite: { dmg: 16, range: 3.4, arc: 90, windup: 0.7, cd: 2.2 }, rain: { n: 5, every: 0.35, dmg: 10, radius: 1.4, warn: 0.9 } },
  // The Goblin King: quick on his feet, hopping back out of swings. Two cleavers up close, bombs from afar (three at once
  // after he calls his goblins), and his moves: a flurry, a dizzying spin that comes after you, a pounce, a mad rush and
  // a vanishing trick that brings him out behind you.
  goblin_king: { id: "goblin_king", name: "Gnash, the Goblin King", hp: 620, speed: 3.6, hop: 4, summonAt: 0.5, summon: 2, summonKind: "goblin", moveCd: 3.6,
    cutCd: 1.8, bombCd: 3.6, bombs: { dmg: 14, radius: 1.6, flight: 0.95 },
    moves: {
      cuts: [{ a: "windup", t: 0.5, blade: { dmg: 11, range: 2.7, arc: 130 } }, { a: "sweep", t: 0.36, blade: { dmg: 11, range: 2.7, arc: 150 }, rec: 0.55, back: true }],
      bomb: [{ a: "draw", t: 0.5, bombs: 1, rec: 0.35 }],
      flurry: [{ a: "windup", t: 0.6, blade: { dmg: 9, range: 2.7, arc: 130 } }, { a: "sweep", t: 0.32, rush: 0.16, speed: 6, blade: { dmg: 9, range: 2.7, arc: 150 } }, { a: "windup", t: 0.32, rush: 0.16, speed: 6, blade: { dmg: 9, range: 2.7, arc: 130 } },
        { a: "slam", t: 0.75, rush: 0.2, speed: 9, blade: { dmg: 18, range: 3, arc: 90, heavy: true }, rec: 1.1 }],
      spin: [{ a: "windup", t: 0.7 }, { a: "swoop", t: 2.4, spin: { speed: 4.3, every: 0.4, dmg: 9, range: 2.3 }, dizzy: 2 }],
      pounce: [{ a: "slam", t: 0.95, leap: 3.2, ground: { dmg: 16, radius: 2.4 }, rec: 0.7 }],
      rush: [{ a: "draw", t: 0.7 }, { a: "windup", t: 1.2, ram: { speed: 10, dmg: 16, dazed: 2 }, rec: 0.6 }],
      vanish: [{ a: "none", t: 0.7, vanish: 1.7 }, { a: "windup", t: 0.55, blade: { dmg: 16, range: 2.8, arc: 140 }, rec: 0.9 }],
    } },
};
// moves: a boss's longer attacks, one every moveCd s, picked by where you stand (enemies.js). Steps run in order, each a
// wind-up of t s in pose `a`, then its blow: blade (can be countered), ground (a ring: jump or leave
// it), rain (a run of rings that follow you), ram (runs straight on; into a wall leaves it dazed), spin (comes after you,
// cutting all round), bombs (so many, 2 more after half its health), vanish (gone, then so far behind you). rush: it bursts
// forward for the last `rush` s; leap: it jumps, so high, to where the ring is. rec: s it stands open at the end (dizzy:
// dazed; back: it springs away).
// After half its health it winds up faster, and the Regent and the Maw call down rain. The Maw's bite, countered, cracks its crown.
export const BOSS = BOSSES.hollow_regent; // the keep's (older callers)
export const isBoss = (kind) => kind in BOSSES;
export const launches = (e) => !e.flying && !isBoss(e.kind) && e.kind !== "golem"; // can be knocked into the air
export const aloft = (e) => !e.flying && e.y > 0.3; // in the air, and not on wings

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
