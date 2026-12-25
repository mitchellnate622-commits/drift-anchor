import { hitCost } from "./hearts.js";
export const HERO = { dashDist: 4, dashTime: 0.18, iframes: 0.25, dashCd: 2 };
// at: blades clash when a hero's swing and an enemy's blow land together: the share of a swing on each side of its hit that
// meets it. glance: the share of a blow that gets through the Spear's spin.
export const CLASH = { at: 0.12, glance: 0.3 };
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
  archer: { id: "archer", name: "The Archer", role: "Ranged, keep moving", weapon: "bow", hp: 80, move: 1,
    shot: { dmg: 8, every: 0.35, range: 14, speed: 26, pierceEvery: 3 },
    skill: { kind: "rain", name: "Arrow Rain", dmg: 30, radius: 3, delay: 0.35, range: 14, cd: 7, text: "Arrow Rain: 30 to everything in a 3 m circle at your target." },
    text: "An arrow at your target every 0.35 s, up to 14 m away. Every third one goes through." },
  rogue: { id: "rogue", name: "The Rogue", role: "Fast and fragile", weapon: "daggers", hp: 80, move: 1.15,
    melee: { combo: [6, 6, 6, 14], swing: 0.25, comboWindow: 0.5, range: 1.6, arcDeg: 110, backstab: 2 },
    skill: { kind: "flurry", name: "Shadow Flurry", dmg: 8, hits: 4, every: 0.13, range: 8, iframes: 0.3, cd: 7, text: "Shadow Flurry: vanish, then cut 4 times from behind for 16, leaping from enemy to enemy within 8 m. Nothing can hit you meanwhile." },
    text: "A quick four-hit dagger combo. Hits from behind deal double." },
  // tip: a thrust that lands with its last stretch (more than `from` m off) deals `mul` as much. The spear itself can be
  // thrown (kind lance): it sticks for `stay` s, then flies back; pressed again, the hero leaps to it.
  spear: { id: "spear", name: "The Spear", role: "Long reach, throw and leap", weapon: "spear", hp: 120, move: 1,
    melee: { combo: [12, 12, 16, 26], swing: 0.46, comboWindow: 0.7, range: [3.2, 3.2, 2.8, 3.4], arcDeg: [40, 40, 200, 60], tip: { from: 2.1, mul: 1.4 } },
    skill: { kind: "lance", name: "Spear Throw", dmg: 28, dist: 9, speed: 26, stay: 2.5, back: 20, rush: 24, radius: 2.6, land: 24, width: 1.1, cd: 10,
      text: "Spear Throw: 28 to everything in its path. Then press Skill again to leap to it (24 on the way, 24 where you land), or attack to call it back for 20." },
    text: "Two thrusts, a wide sweep, then an overhead blow. Hits with the tip, over 2 m away, deal 40% more." },
  // step: each blow steps in up to so far. rising: Attack out of a dash is an uppercut that launches; tapped, not held, it
  // is the lightning one. juggle: what is in the air takes `mul`, and each blow keeps it up (v m/s, `max` times).
  monk: { id: "monk", name: "The Martial Artist", role: "Launch, juggle, finish", weapon: "fists", hp: 120, move: 1.08,
    melee: { combo: [8, 8, 9, 10, 20], swing: 0.28, comboWindow: 0.55, range: 1.9, arcDeg: 110, step: 1.4, flow: { per: 0.05, max: 5 },
      rising: { after: 0.35, dmg: 20, zap: 34, range: 2.4, arcDeg: 100, v: 8.2, jump: 8, n: 2, solid: 1.4 }, juggle: { mul: 1.5, v: 4.2, max: 7 } },
    // Dragon Kick: a flying kick at `speed` m/s; for `stay` s after it lands, Skill again is the star (a leap, as Anchorfall's).
    skill: { kind: "dragon", name: "Dragon Kick", dmg: 22, range: 8, speed: 24, radius: 1.7, up: 8.2, solid: 1.4, stay: 1.6, cd: 8,
      star: { kind: "leap", dmg: 34, radius: 3, range: 7, time: 0.42, all: true },
      text: "Dragon Kick: fly up to 8 m into an enemy for 22 and kick it into the air. Press again within 1.6 s: leap after it and slam down for 34 within 3 m." },
    text: "Dash, then attack: an uppercut that launches (20). Tap Attack instead of holding it and it strikes with lightning (34). Enemies in the air take 50% more. Each hit adds Flow: +5% speed, up to 5, halved when you're hit." },
  marksman: { id: "marksman", name: "The Marksman", role: "Slow, heavy shots", weapon: "rifle", hp: 80, move: 0.95,
    shot: { dmg: 24, every: 0.9, range: 18, hitscan: true, far: { dist: 8, mul: 1.25 } },
    skill: { kind: "deadeye", name: "Deadeye", dmg: 24, n: 4, range: 18, arcDeg: 200, wind: 0.35, every: 0.13, cd: 8, text: "Deadeye: stand still for a breath, then 4 quick shots, shared out among the enemies you can see. They never miss, for 24 each." },
    text: "A heavy shot every 0.9 s that goes through every enemy in a line. +25% damage past 8 m." },
  // iai: a blade left alone for `after` s is sheathed, and its next cut is the draw: one long heavy slash with a step in.
  samurai: { id: "samurai", name: "The Samurai", role: "Patience, then one cut", weapon: "katana", hp: 100, move: 1,
    melee: { combo: [11, 11, 18], swing: 0.4, comboWindow: 0.6, range: 2.3, arcDeg: 110, iai: { after: 1.2, dmg: 34, range: 3.6, arcDeg: 150, lunge: 9 } },
    skill: { kind: "guard", name: "Still Water", dmg: 45, radius: 4, miss: 20, missRadius: 3, time: 0.9, cd: 8, text: "Still Water: a 0.9 s stance. A blow that lands on it is turned aside and answered with 45 to everything within 4 m; if none comes, a lighter cut of 20." },
    text: "Three quick cuts. Hold back for 1.2 s and the blade is sheathed: your next cut is a long draw for 34." },
  // spells: the shots take turns. fire burns, frost slows for `slow` s, spark jumps to another enemy for `jump`.
  mage: { id: "mage", name: "The Mage", role: "Three elements in turn", weapon: "staff", hp: 80, move: 1,
    shot: { dmg: 10, every: 0.5, range: 12, speed: 16, spells: ["fire", "frost", "spark"], slow: 2, jump: 8 },
    skill: { kind: "well", name: "Gravity Well", dmg: 40, radius: 4.5, blast: 3, time: 1.1, pull: 4.5, range: 10, cd: 9, text: "Gravity Well: drags enemies within 4.5 m together, then bursts for 40." },
    text: "Orbs that take turns: fire burns, frost slows, spark jumps to another enemy." },
  // volt: the combo's last blow jumps on as lightning to `n` more. Overclock: `haste` faster, everyone else slowed.
  cyborg: { id: "cyborg", name: "The Cyborg", role: "Steel over flesh", weapon: "arm blades", hp: 100, move: 1.04,
    melee: { combo: [9, 9, 10, 18], swing: 0.32, comboWindow: 0.55, range: 2.1, arcDeg: 120, volt: { dmg: 9, n: 2 } },
    skill: { kind: "clock", name: "Overclock", dmg: 12, radius: 3, time: 3, range: 14, haste: 0.4, cd: 11, text: "Overclock: a pulse for 12, then for 3 s every enemy within 14 m moves at half speed while you move and strike 40% faster." },
    text: "Blades that fold out of both arms, four quick cuts. The last one jumps on as lightning to 2 more enemies for 9." },
  // A rush: each claw strike leaps up to `step` m (at `stepV` m/s) onto an enemy up to `pull` m away; the third gives back a
  // dash. rage: how much of the meter (to 100) a strike, the third one and being hurt fill; it quickens him up to `per`.
  wolf: { id: "wolf", name: "The Werewolf", role: "Rush in, tear apart", weapon: "claws", hp: 100, move: 1.1,
    melee: { combo: [7, 7, 14], swing: 0.3, comboWindow: 0.6, range: 1.8, arcDeg: 120, step: 3.4, stepV: 26, pull: 5.2, hunt: true, rage: { hit: 2, end: 4, hurt: 8, per: 0.12 } },
    skill: { kind: "maul", name: "Maul", dmg: 6, bites: 5, every: 0.12, fling: 14, radius: 2, range: 8, speed: 26, rage: 2, cd: 6,
      text: "Maul: rush low along the ground at an enemy up to 8 m away, seize it, tear it 5 times for 6, then hurl it down for 14 to everything within 2 m. If it dies, you go for the next." },
    text: "Every claw strike leaps at the next enemy, up to 5 m away. The third gives you back a dash. Fighting fills your Rage." },
  // lash: the arm has a will of its own: every `every` s it strikes the nearest enemy by itself, whatever the hero does.
  parasite: { id: "parasite", name: "The Parasite", role: "An arm that hunts for you", weapon: "living arm", hp: 100, move: 1.05,
    melee: { combo: [8, 8, 10, 18], swing: 0.38, comboWindow: 0.6, range: [3, 3, 3.6, 3.2], arcDeg: [110, 110, 50, 200], lash: { every: 1.1, dmg: 7, range: 4.5 } },
    skill: { kind: "devour", name: "Devour", dmg: 28, range: 7, arcDeg: 120, n: 1, hold: 0.9, bite: 0.42, low: 1 / 3, mul: 3, heal: 1, cd: 7,
      text: "Devour: seize an enemy up to 7 m away, drag it in and bite for 28, three times as hard below a third of its health. If the bite kills it, you get half a heart back." },
    text: "Long whipping cuts that reach over 3 m. The arm also lashes out by itself at the nearest enemy for 7, even while you run." },
  // stream: a cone of fire at every tick; whatever it touches burns.
  arsonist: { id: "arsonist", name: "The Arsonist", role: "Burn it all down", weapon: "flamethrower", hp: 100, move: 1,
    shot: { dmg: 4, every: 0.2, range: 5, arcDeg: 46, stream: true },
    skill: { kind: "molotov", name: "Molotov", dmg: 14, tick: 5, every: 0.5, time: 5, radius: 2.6, range: 9, flight: 0.5, cd: 8,
      text: "Molotov: a bottle that bursts for 14 and leaves a pool of fire, 2.6 m wide each way, that burns for 5 every half second for 5 s." },
    text: "Hold Attack for a jet of fire that reaches 5 m: 4 to everything in it five times a second, and it sets them alight." },
  // lob: a bomb thrown in an arc that lands `flight` s later on the enemy ahead; no wall or body stops it.
  bomber: { id: "bomber", name: "The Bomber", role: "Everything goes boom", weapon: "bombs", hp: 80, move: 1,
    shot: { dmg: 16, every: 0.75, range: 10, lob: true, flight: 0.45, radius: 1.9 },
    // Satchel: thrown at an enemy, else dropped at the feet; close to it when it blows, the hero is thrown up at `jump` m/s.
    skill: { kind: "satchel", name: "Satchel Charge", dmg: 50, radius: 3, range: 9, flight: 0.4, stay: 5, jump: 11, cd: 8,
      text: "Satchel Charge: throw it at an enemy, or drop it with none near. Press again to blow it up for 50 within 3 m. It can't hurt you: stand close and it throws you high into the air." },
    text: "Throws a bomb every 0.75 s that bursts for 16 within 1.9 m, over walls and heads, up to 10 m away." },
};
// More skills, for the heroes they fit: none, one or two each, with a button and a cooldown of their own. kind picks it in
// hero.js (cast); label: its button. hold: s an enemy stands fast.
for (const id in KITS) KITS[id].extra = [];
export const WINDUP = 0.15; // s before a thrown skill leaves the hand
const extra = (id, skill) => KITS[id].extra.push({ ...skill, text: `${skill.name}: ${skill.text}` });
extra("wanderer", { kind: "leap", label: "Leap", name: "Anchorfall", dmg: 35, radius: 2.8, range: 7, time: 0.6, cd: 10, text: "leap up to 7 m onto your target and slam for 35 within 2.8 m." });
// Tied together (time s), what the hero deals to one hurts the others too (share of it).
extra("archer", { kind: "bind", label: "Bind", name: "Binding Arrow", dmg: 18, radius: 4.5, n: 4, hold: 1.5, time: 5, share: 1 / 3, speed: 24, cd: 10, text: "ties the enemy it hits to 4 more within 4.5 m. They're held for 1.5 s, and for 5 s a third of what you deal to one hurts all the others." });
extra("rogue", { kind: "double", label: "Double", name: "Shadow Double", dmg: 30, radius: 2.5, time: 2, cd: 11, text: "enemies turn on a double for 2 s, then it bursts for 30. Your hits count as from behind meanwhile." });
extra("rogue", { kind: "pass", label: "Slip", name: "Silent Step", dmg: 30, dist: 7, width: 1.3, time: 0.16, delay: 0.5, cd: 9, text: "slip through everything within 7 m; a breath later each one is cut for 30." });
extra("spear", { kind: "whirl", label: "Whirl", name: "Spinning Wall", dmg: 9, radius: 2.8, time: 1.2, every: 0.2, cd: 10, lift: 6.5, text: "walk while you spin: 6 cuts of 9 within 2.8 m, and shots fly back. The last cut throws them into the air." });
extra("monk", { kind: "fists", label: "Fists", name: "Hundred Fists", dmg: 4, n: 10, every: 0.085, step: 2.5, range: 2.6, arcDeg: 100, hold: 0.25, last: 24, push: 80, cd: 9, text: "10 blows of 4 to everything in front of you, held fast, and one more for each Flow it spends. The last one, for 24, sends them flying." });
extra("marksman", { kind: "kickback", label: "Blast", name: "Point Blank", dmg: 30, range: 4.2, arcDeg: 75, push: 80, hold: 0.8, back: 4, speed: 20, cd: 8, text: "a shot from the hip that hits everything within 4 m ahead for 30 and flings it back. The kick throws you 4 m the other way." });
extra("mage", { kind: "blink", label: "Blink", name: "Flame Step", dmg: 20, width: 1.1, dist: 6, burst: 34, radius: 2.8, stay: 4, cd: 9, text: "blink 6 m the way you move, through enemies, for 20. A flame stays behind for 4 s: press again to swap back to it, and both ends burst for 34. Left alone, it bursts by itself." });
extra("mage", { kind: "ball", label: "Storm", name: "Ball Lightning", dmg: 7, speed: 2.6, time: 3, every: 0.3, range: 4, n: 2, cd: 12, text: "a slow ball of lightning that strikes the 2 nearest enemies within 4 m for 7, ten times." });
extra("cyborg", { kind: "beam", label: "Cannon", name: "Arm Cannon", dmg: 42, range: 16, width: 0.7, wind: 0.3, kick: 0.8, cd: 8, text: "your arm opens and burns a line 16 m long, through everything, for 42." });
extra("cyborg", { kind: "wire", label: "Wire", name: "Hook Wire", dmg: 14, range: 8, arcDeg: 80, n: 3, hold: 0.8, zip: 5, cd: 7, text: "hooks up to 3 enemies ahead within 8 m and reels them in for 14. What's too heavy to pull reels you in instead." });
// rage: needs the full meter in place of a cooldown; rest: s of rest for each second as the beast. The beast: `time` s, `mul` x the damage, `take` x the hurt, faster, and `heal` half hearts for each enemy it defeats.
extra("wolf", { kind: "moon", label: "Unleash", name: "Blood Moon", rage: true, dmg: 20, radius: 4.5, hold: 0.8, time: 10, rest: 0.8, mul: 1.5, take: 0.5, haste: 0.25, heal: 1, cd: 1, text: "with a full Rage meter, let the beast out: a howl for 20 that stuns, then 10 s of 50% more damage, 25% more speed, big hits cost you half, each enemy you defeat gives back half a heart, and Maul comes twice as often. Then you must rest: the longer the beast was out, the longer before Rage builds again." });
extra("parasite", { kind: "tendrils", label: "Tendrils", name: "Unfold", dmg: 7, radius: 4.5, n: 3, every: 0.35, time: 5, cd: 13, text: "tendrils burst from your back for 5 s and stab the 3 nearest enemies within 4.5 m, 7 each, about three times a second." });
extra("arsonist", { kind: "ignite", label: "Ignite", name: "Flashpoint", dmg: 30, near: 12, radius: 2.2, range: 14, cd: 7, text: "every burning enemy within 14 m bursts for 30, and for 12 to whatever stands within 2.2 m of it, which catches fire too." });
extra("bomber", { kind: "mines", label: "Mines", name: "Minefield", dmg: 24, radius: 1.9, n: 5, ring: 2.3, time: 12, cd: 12, text: "5 mines in a ring around you. Each bursts for 24 within 1.9 m under the first enemy to touch it, for 12 s." });
extra("bomber", { kind: "big", label: "Big One", name: "The Big One", dmg: 80, radius: 4.5, range: 9, flight: 0.6, fuse: 1.3, cd: 15, text: "one enormous bomb with a 1.3 s fuse: 80 to everything within 4.5 m." });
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
  // round itself after a `windup` s ring (jump it). Beetles come 3 to a slot, on the wing, and dive twice in a row.
  goblin: { hp: 18, dmg: 8, speed: 4.4, range: 1.3, windup: 0.35, flee: 1.4 },
  mage: { hp: 24, dmg: 10, orbSpeed: 5, home: 1.2, fireCd: 3, keepDist: 7, blinkAt: 2.5, blink: 6, blinkCd: 4, rune: { dmg: 12, radius: 1.7, warn: 1.1 } }, // rune: every other cast, a ring under you
  golem: { hp: 70, dmg: 16, speed: 1.8, radius: 2.2, windup: 0.9, cd: 2.5, shell: 0.5, punch: { dmg: 14, range: 2.6, arc: 80, windup: 0.7 } }, // punch: if you stand before it after a slam
  beetle: { hp: 10, dmg: 6, speed: 5.4, windup: 0.35, swoopCd: 2.4 },
  // The Neon Sprawl. lane: a line lit on the floor before the blow, `len` m by `w` m, its aim fixed for the last `lock` s:
  // leave it. A street blade dashes along it, now and then twice. A gunner aims for `aim` s, then sweeps `n` shots
  // across `spread` degrees. Drones come 2 to a slot, fire a beam from up high, then hang low and hot for `hot` s. A riot
  // unit's shield takes every hit from the front until it breaks (`shield` damage), which dazes it for `dazed` s.
  ganger: { hp: 32, dmg: 13, speed: 4.2, reach: 4, windup: 0.65, lock: 0.25, again: 0.45, lane: { len: 5, w: 0.9 }, dash: 0.18, rest: 1.1 },
  gunner: { hp: 26, dmg: 6, speed: 2.2, shotSpeed: 13, fireCd: 2.6, keepDist: 6.5, aim: 0.8, n: 6, every: 0.09, spread: 34 },
  drone: { hp: 14, dmg: 9, speed: 3.6, hover: 1.7, low: 0.3, fireCd: 2.4, windup: 0.95, lock: 0.35, lane: { len: 13, w: 0.7 }, hot: 1.6 },
  riot: { hp: 60, dmg: 15, speed: 2.1, shield: 40, dazed: 2.2, reach: 3, windup: 0.75, lock: 0.2, lane: { len: 3.6, w: 1.4 }, dash: 0.3, rest: 1.3 },
  // Apocalypse. Husks come 2 to a slot, sprint in and grab (a short spring at `spring` m/s). A listener is blind: it goes
  // for whoever runs, jumps or attacks within `hear` m, remembers the place for `keep` s, and otherwise shambles about. A
  // puffer lobs a sac that bursts and leaves a cloud (`cloud` s; it hurts to stand in), and leaves one where it falls. A
  // scavenger takes aim for `aim` s, then one fast shot.
  husk: { hp: 26, dmg: 10, speed: 4.7, range: 1.9, windup: 0.4, spring: 6.5, rest: 0.9 },
  listener: { hp: 54, dmg: 22, speed: 5.6, stroll: 1, hear: 10, keep: 1.1, range: 1.7, windup: 0.5, rest: 1.1 },
  puffer: { hp: 34, dmg: 10, speed: 1.7, fireCd: 3.2, keepDist: 6, sac: { dmg: 12, radius: 1.5, flight: 1, cloud: 3.5 } },
  scavenger: { hp: 28, dmg: 15, speed: 2.8, shotSpeed: 17, fireCd: 2.6, keepDist: 7, aim: 1.05, n: 1, every: 0.09, spread: 0 },
};
// Too heavy to be launched, dragged or knocked back.
export const heavy = (kind) => kind === "golem" || kind === "riot";
export const ELITE = {
  hp: 1.7, damage: 1.2, size: 1.2, motes: 3, cap: 2,
  colors: { volatile: "#ff7a2a", warded: "#4fa8ff", swift: "#ffe14d", splitting: "#6fe06a" },
  text: { volatile: "Volatile: it bursts after it falls", warded: "Warded: shields enemies near it", swift: "Swift: quicker than its kind", splitting: "Splitting: two more come out of it" }, // said the first time one shows up
  volatile: { warn: 0.9, radius: 2.6, dmg: 16 }, warded: { radius: 4, take: 0.5 },
  swift: { speed: 1.35, cooldown: 1.25 }, splitting: { hp: 0.4, size: 0.8 },
};
const twists = Object.keys(ELITE.colors);
// One roll per enemy in a combat room, sharing the cap even when a teammate joins late.
export function eliteRoll(rng, w) {
  const chance = Math.min(40, 10 + 5 * w) / 100;
  let left = ELITE.cap;
  return (kind) => {
    if (!left || !ENEMIES[kind] || ["bat", "beetle", "drone"].includes(kind) || rng.next() >= chance) return null;
    left--;
    return rng.pick(twists);
  };
}

const BOSS_HP = 1.4;
export const BOSS_GAP = 0.8; // time between moves, never a tell or a daze
// Each world's boss. At summonAt of its health a boss calls `summon` slots of summonKind (a bat slot is 3 bats).
// The Deep Maw: burrows (chase s), erupts under a hero after a ring (warn s), stays up (up s) and spits 5 gems from
// its crystal crown at each time in spit.at (each after a `tell` s rear-back), then dives in an arc and sends a
// shockwave ring along the floor (jump it), and is stuck head-down in the floor for `stuck` s. Up, the crown takes
// only `crown` of each hit; stuck, the crown is cracked and it takes full damage.
export const BOSSES = {
  hollow_regent: { id: "hollow_regent", name: "The Hollow Regent", hp: Math.round(600 * BOSS_HP), slam: { dmg: 20, radius: 3.5, cd: 4 * BOSS_GAP }, sweep: { dmg: 15, range: 5, cd: 6 * BOSS_GAP }, summonAt: 0.5, summon: 2, summonKind: "knight", moveCd: 3.5 * BOSS_GAP,
    arena: { warn: 1, every: 1.4, dmg: 5, start: 8, end: 4.5, shrink: 12, text: "The fire closes in: stay inside the ring!" },
    moves: {
      chain: [{ a: "sweep", t: 0.65, blade: { dmg: 12, range: 4.2, arc: 160 } }, { a: "sweep", t: 0.5, blade: { dmg: 12, range: 4.2, arc: 160 } }, { a: "slam", t: 0.85, blade: { dmg: 18, range: 4.6, arc: 60 }, rec: 1.1 }],
      lunge: [{ a: "slam", t: 0.95, rush: 0.26, speed: 17, blade: { dmg: 16, range: 3, arc: 110 }, rec: 0.9 }],
      leap: [{ a: "slam", t: 1.05, leap: 3, ground: { dmg: 18, radius: 3 }, rec: 0.9 }],
      blades: [{ a: "slam", t: 0.8, rain: { n: 6, every: 0.4, dmg: 12, radius: 1.5, warn: 0.9 }, rec: 0.5 }],
    } },
  deep_maw: { id: "deep_maw", name: "The Deep Maw", hp: Math.round(450 * BOSS_HP), chase: 2.2 * BOSS_GAP, speed: 5, erupt: { dmg: 22, radius: 1.6, warn: 1.2 }, up: 4,
    spit: { n: 5, spread: 40, dmg: 8, speed: 10, tell: 0.8, at: [0.8, 2.4] }, crown: 0.25, dive: { time: 1.3, height: 4, dmg: 18, ring: 6, speed: 7 }, stuck: 3, summonAt: 0.5, summon: 2, summonKind: "bat",
    arena: { warn: 1.2, every: 3.2, dmg: 14, radius: 1.4, extra: 2, x: 7.5, z: 4.5, text: "The roof is coming down: leave the rings!" },
    bite: { dmg: 16, range: 3.4, arc: 90, windup: 0.7, cd: 2.2 * BOSS_GAP }, rain: { n: 5, every: 0.35, dmg: 10, radius: 1.4, warn: 0.9 } },
  // The Goblin King: quick on his feet, hopping back out of swings. Two cleavers up close, bombs from afar (three at once
  // after he calls his goblins), and his moves: a flurry, a dizzying spin that comes after you, a pounce, a mad rush and
  // a vanishing trick that brings him out behind you.
  goblin_king: { id: "goblin_king", name: "Gnash, the Goblin King", hp: Math.round(620 * BOSS_HP), speed: 3.6, hop: 4 * BOSS_GAP, summonAt: 0.5, summon: 2, summonKind: "goblin", moveCd: 3.6 * BOSS_GAP,
    arena: { warn: 1.3, every: 4, dmg: 13, len: 14, w: 1, offset: 0.5, text: "Burning lines cross the room: step off them!" },
    cutCd: 1.8 * BOSS_GAP, bombCd: 3.6 * BOSS_GAP, bombs: { dmg: 14, radius: 1.6, flight: 0.95 },
    moves: {
      cuts: [{ a: "windup", t: 0.5, blade: { dmg: 11, range: 2.7, arc: 130 } }, { a: "sweep", t: 0.36, blade: { dmg: 11, range: 2.7, arc: 150 }, rec: 0.55, back: true }],
      bomb: [{ a: "draw", t: 0.5, bombs: 1, rec: 0.35 }],
      flurry: [{ a: "windup", t: 0.6, blade: { dmg: 9, range: 2.7, arc: 130 } }, { a: "sweep", t: 0.32, rush: 0.16, speed: 6, blade: { dmg: 9, range: 2.7, arc: 150 } }, { a: "windup", t: 0.32, rush: 0.16, speed: 6, blade: { dmg: 9, range: 2.7, arc: 130 } },
        { a: "slam", t: 0.75, rush: 0.2, speed: 9, blade: { dmg: 18, range: 3, arc: 90 }, rec: 1.1 }],
      spin: [{ a: "windup", t: 0.7 }, { a: "swoop", t: 2.4, spin: { speed: 4.3, every: 0.4, dmg: 9, range: 2.3 }, dizzy: 2 }],
      pounce: [{ a: "slam", t: 0.95, leap: 3.2, ground: { dmg: 16, radius: 2.4 }, rec: 0.7 }],
      rush: [{ a: "draw", t: 0.7 }, { a: "windup", t: 1.2, ram: { speed: 10, dmg: 16, dazed: 2 }, rec: 0.6 }],
      vanish: [{ a: "none", t: 0.7, vanish: 1.7 }, { a: "windup", t: 0.55, blade: { dmg: 16, range: 2.8, arc: 140 }, rec: 0.9 }],
    } },
  // The First Host: slow, and as heavy as it looks. Its club up close, spore sacs from afar that leave clouds, and its moves:
  // a combo, a stomp and a bloom of bursting spores up close; a charge (a wall stops it, dazed) and a leap from afar.
  first_host: { id: "first_host", name: "The First Host", hp: Math.round(780 * BOSS_HP), speed: 2.7, summonAt: 0.5, summon: 2, summonKind: "husk", moveCd: 4 * BOSS_GAP,
    arena: { warn: 1.3, every: 3.4, dmg: 12, radius: 1.5, extra: 3, x: 7.5, z: 4.5, text: "Spores are pushing up through the street: leave the rings!" },
    cutCd: 2 * BOSS_GAP, bombCd: 3.6 * BOSS_GAP, bombs: { dmg: 12, radius: 1.7, flight: 1, cloud: 3 },
    moves: {
      cuts: [{ a: "windup", t: 0.65, blade: { dmg: 14, range: 3.3, arc: 130 }, rec: 0.75 }],
      bomb: [{ a: "draw", t: 0.6, bombs: 1, rec: 0.4 }],
      combo: [{ a: "windup", t: 0.65, blade: { dmg: 14, range: 3.3, arc: 130 } }, { a: "sweep", t: 0.5, rush: 0.2, speed: 6, blade: { dmg: 14, range: 3.4, arc: 160 } }, { a: "slam", t: 0.95, rush: 0.22, speed: 9, blade: { dmg: 24, range: 3.6, arc: 90 }, rec: 1.3 }],
      stomp: [{ a: "slam", t: 0.95, ground: { dmg: 18, radius: 3.4 }, rec: 0.8 }],
      bloom: [{ a: "slam", t: 0.85, rain: { n: 6, every: 0.38, dmg: 12, radius: 1.5, warn: 1 }, rec: 0.6 }],
      charge: [{ a: "draw", t: 0.85 }, { a: "windup", t: 1.3, ram: { speed: 9.5, dmg: 20, dazed: 2.4 }, rec: 0.6 }],
      leap: [{ a: "slam", t: 1.1, leap: 3, ground: { dmg: 20, radius: 3.2 }, rec: 1 }],
    } },
  // Zero-Day: a blade for one arm, a cannon for the other. Cuts up close; its moves: a combo, three flash steps along lit
  // lines, a laser that sweeps the street (jump it; it overheats after, and is dazed), missiles and a shock landing.
  zero_day: { id: "zero_day", name: "Zero-Day, the Last Upgrade", hp: Math.round(700 * BOSS_HP), speed: 3.4, summonAt: 0.5, summon: 1, summonKind: "drone", moveCd: 4.5 * BOSS_GAP, cutCd: 2 * BOSS_GAP,
    arena: { warn: 1.3, every: 3.6, dmg: 14, n: 6, len: 12, w: 3, text: "The street lights up in strips: step off them, or jump!" },
    lane: { len: 9, w: 1.3 }, laser: { len: 17, w: 0.7, dmg: 16, arc: 150, tell: 0.7 },
    moves: {
      cuts: [{ a: "windup", t: 0.5, blade: { dmg: 12, range: 3, arc: 130 } }, { a: "sweep", t: 0.4, blade: { dmg: 12, range: 3, arc: 150 }, rec: 0.7 }],
      combo: [{ a: "windup", t: 0.6, blade: { dmg: 10, range: 3, arc: 130 } }, { a: "sweep", t: 0.36, rush: 0.18, speed: 8, blade: { dmg: 10, range: 3, arc: 150 } }, { a: "slam", t: 0.8, rush: 0.2, speed: 11, blade: { dmg: 20, range: 3.3, arc: 90 }, rec: 1.2 }],
      flash: [{ a: "draw", t: 0.85, lane: { dmg: 14, lock: 0.35 } }, { a: "draw", t: 0.6, lane: { dmg: 14, lock: 0.3 } }, { a: "draw", t: 0.6, lane: { dmg: 14, lock: 0.3 }, rec: 1.1 }],
      laser: [{ a: "swoop", t: 2.3, laser: true, dizzy: 2.4 }],
      laser2: [{ a: "swoop", t: 2.3, laser: true }, { a: "swoop", t: 2.3, laser: true, dizzy: 2.4 }], // after half its health: there and back
      missiles: [{ a: "slam", t: 0.8, rain: { n: 7, every: 0.3, dmg: 12, radius: 1.5, warn: 1 }, rec: 0.6 }],
      shock: [{ a: "slam", t: 1, leap: 3.2, ground: { dmg: 18, radius: 3 }, rec: 0.9 }],
    } },
};
// moves: a boss's longer attacks, one every moveCd s, picked by where you stand (enemies.js). Steps run in order, each a
// wind-up of t s in pose `a`, then its blow: blade, ground (a ring: jump or leave
// it), rain (a run of rings that follow you), ram (runs straight on; into a wall leaves it dazed), spin (comes after you,
// cutting all round), bombs (so many, 2 more after half its health), lane (a
// flash step along a lit line), laser (a beam swept across its front), vanish (gone, then so far behind you). rush: it bursts
// forward for the last `rush` s; leap: it jumps, so high, to where the ring is. rec: s it stands open at the end (dizzy:
// dazed; back: it springs away).
// After half its health it winds up faster, and the Regent and the Maw call down rain.
export const BOSS = BOSSES.hollow_regent; // the keep's (older callers)
export const isBoss = (kind) => kind in BOSSES;
export const launches = (e) => !e.flying && !isBoss(e.kind) && !heavy(e.kind); // can be knocked into the air
export const aloft = (e) => !e.flying && e.y > 0.3; // in the air, and not on wings

// ctx: the target's health fraction and whether the hero is on the last heart, for Executioner and Last Stand (both in the
// damageMul bracket).
// The blade's height band: a flier hovering more than 0.5 m above the hero's feet is over a ground swing (it comes
// down when it swoops); an air slash reaches 1 m above the feet. Ground enemies are always in reach.
export const reachY = (e, heroY, air) => !e.flying || e.y - heroY <= (air ? 1 : 0.5);

export function hitDamage(base, stats, rng, ctx = {}) {
  const mul = stats.damageMul + (ctx.targetFrac < 0.3 ? stats.execMul ?? 0 : 0) + (ctx.last ? stats.lastStandMul ?? 0 : 0);
  const burn = rng.next() < stats.burnChance; // both rolls always consumed
  const arc = rng.next() < stats.arcChance;
  const crit = stats.critChance > 0 && rng.next() < stats.critChance; // Keen Edge's roll only with Keen Edge
  return { dmg: Math.max(1, Math.round(base * mul)) * (crit ? 2 : 1), burn, arc, crit };
}

export function takeDamage(hp, dmg, stats, invulnerable) {
  if (invulnerable) return hp;
  return Math.max(0, hp - hitCost(dmg, stats.thick));
}

export function inSwing(hero, target, range, arcDeg) {
  const dx = target.x - hero.x, dz = target.z - hero.z;
  const d = Math.hypot(dx, dz);
  if (d > range) return false;
  if (d === 0) return true;
  const cos = (dx * Math.sin(hero.facing) + dz * Math.cos(hero.facing)) / d;
  return Math.acos(Math.min(1, Math.max(-1, cos))) <= (arcDeg / 2) * Math.PI / 180 + 1e-9;
}
