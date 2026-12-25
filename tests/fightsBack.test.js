import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { BOSSES, ENEMIES, ELITE, eliteRoll } from "../src/core/combat.js";
import { worldScale } from "../src/core/chain.js";
import { computeStats } from "../src/core/loot.js";
import { createRng } from "../src/core/rng.js";
register("./stubs/hooks.mjs", import.meta.url);
const { createEnemies } = await import("../src/game/enemies.js");
const { createHero } = await import("../src/game/hero.js");
const { createRun } = await import("../src/game/run.js");

const room = { solids: [], doors: [] }, scene = { add() {} };
const standing = (x = 0, z = 0) => ({ x, z, y: 0, floorY: 0, facing: 0, dead: false, taken: [], hit(n) { this.taken.push(n); } });
const near = (n, want) => assert.ok(Math.abs(n - want) < 1e-6, `${n} vs ${want}`);
function setup(heroes = [standing()]) {
  const en = createEnemies(scene), calls = [], shots = [];
  const fx = new Proxy({}, { get: (_, k) => (...args) => calls.push([k, ...args]) });
  const projectiles = { fire(o) { shots.push(o); return true; } };
  const tick = (dt) => { calls.length = 0; en.update(dt, heroes, room, projectiles, fx); };
  const run = (s) => { for (let i = 0; i < Math.round(s * 60); i++) tick(1 / 60); };
  return { en, heroes, hero: heroes[0], fx, shots, tick, run, seen: (k) => calls.filter(([name]) => name === k) };
}
// Isolate the arena from the boss's own attacks and summons.
function arena(kind, heroes) {
  const s = setup(heroes), e = s.en.spawn(kind, 6, 4);
  e.idle = true; e.hp = e.maxHp / 2;
  s.tick(0);
  assert.ok(!e.arena);
  e.hp--; s.tick(0);
  return { ...s, e };
}

test("damage starts at base and grows by the same step into Endless", () => {
  for (const w of [0, 1, 3, 4, 10]) near(worldScale(w).dmgMul, 1 + w * 0.15);
});

test("boss health stacks with room scaling, summons stay ordinary, cooldowns shrink and tells and dazes stay intact", () => {
  for (const [kind, hp] of Object.entries({ hollow_regent: 840, deep_maw: 630, goblin_king: 868, zero_day: 980, first_host: 1092 })) {
    const { en } = setup();
    en.hpMul = 1.5;
    const e = en.spawn(kind, 0, 0);
    assert.equal(e.maxHp, hp * 1.5);
    e.immune = false; en.damage(e, e.hp / 2);
    assert.ok(en.list().length > 1);
    for (const add of en.list().slice(1)) {
      assert.equal(add.maxHp, ENEMIES[add.kind].hp * 1.5);
      assert.equal(add.elite, null);
    }
    near(e.slamCd, 1.6); near(e.sweepCd, 2.4);
  }
  const { hollow_regent: R, deep_maw: M, goblin_king: K, zero_day: Z } = BOSSES;
  near(R.moveCd, 2.8); near(R.slam.cd, 3.2); near(R.sweep.cd, 4.8);
  near(M.chase, 1.76); near(M.bite.cd, 1.76);
  near(K.moveCd, 2.88); near(K.cutCd, 1.44); near(K.bombCd, 2.88);
  near(Z.moveCd, 3.6); near(Z.cutCd, 1.6);
  assert.deepEqual([R.moves.leap[0].t, M.erupt.warn, M.bite.windup, M.spit.tell, K.moves.cuts[0].t, Z.laser.tell], [1.05, 1.2, 0.7, 0.8, 0.5, 0.7]);
  assert.deepEqual([M.stuck, K.moves.spin.at(-1).dizzy, K.moves.rush.at(-1).ram.dazed, Z.moves.laser[0].dizzy], [3, 2, 2, 2.4]);
});

test("closing dark shows the safe edge every frame, waits a second and ticks outside it every 1.4 s", () => {
  const { hero, heroes, run, seen } = arena("hollow_regent", [standing(8.2), standing(4.5), standing(0, 5)]);
  near(seen("boundary")[0][1], 8);
  run(0.98); assert.deepEqual(hero.taken, []);
  run(0.04); assert.deepEqual(hero.taken, [5]);
  run(1.35); assert.deepEqual(hero.taken, [5]);
  run(0.05); assert.deepEqual(hero.taken, [5, 5]);
  run(3.58); near(seen("boundary")[0][1], 6.25);
  run(6); near(seen("boundary")[0][1], 4.5);
  run(2); near(seen("boundary")[0][1], 4.5);
  assert.deepEqual(heroes[1].taken, []); assert.ok(heroes[2].taken.length);
});

test("cave-in locks one rock per living hero plus two, with one hit under overlapping rings", () => {
  const a = standing(3, 2), b = standing(3, 2), c = standing(-6, -4), down = standing();
  down.dead = true; c.y = c.floorY = 1;
  const { seen, run } = arena("deep_maw", [a, b, c, down]);
  const rings = seen("warning");
  assert.equal(rings.length, 5);
  assert.deepEqual(rings.slice(0, 3).map((r) => r.slice(1, 4)), [[3, 2, 1.4], [3, 2, 1.4], [-6, -4, 1.4]]);
  b.x = 8.5; b.z = 5.6; // beyond even the random spots
  run(1.18); assert.deepEqual(a.taken, []);
  run(0.05); assert.deepEqual([a.taken, b.taken, c.taken, down.taken], [[14], [], [14], []]);
  assert.equal(seen("warning").length, 0);
  run(2); assert.equal(seen("warning").length, 5);
});

test("powder crosses near a living hero, burns once even at the crossing, and leaves the ends safe", () => {
  const { hero, heroes, seen, run } = arena("goblin_king", [standing(), standing(), standing()]);
  const [a, b] = seen("lane");
  assert.deepEqual(a.slice(3, 6), [0, 14, 1]);
  assert.deepEqual(b.slice(3, 6), [Math.PI / 2, 14, 1]);
  near(a[1], b[1] + 7); near(b[2], a[2] + 7);
  assert.ok(Math.hypot(a[1], b[2]) < 1);
  hero.x = a[1]; hero.z = b[2];
  heroes[1].x = a[1] + 7.1; heroes[1].z = b[2];
  heroes[2].x = a[1] + 0.51; heroes[2].z = b[2] + 0.51;
  run(1.28); assert.deepEqual(hero.taken, []);
  run(0.05); assert.deepEqual(heroes.map((h) => h.taken), [[13], [], []]);
  run(2.6); assert.equal(seen("lane").length, 0);
  run(0.1); assert.equal(seen("lane").length, 2);
});

test("grid alternates three of six full strips, with 1.3 s to move or jump", () => {
  const heroes = Array.from({ length: 6 }, (_, i) => standing(i * 3 - 7.5, -5.5));
  const edge = standing(0, 0);
  const { seen, run } = arena("zero_day", [...heroes, edge]);
  const lit = () => seen("lane").map(([, x, z, f, len, w]) => { assert.deepEqual([z, f, len, w], [-6, 0, 12, 3]); return x; });
  assert.deepEqual(lit(), [-7.5, -1.5, 4.5]);
  heroes[0].floorY = 1; heroes[0].y = 1.5;
  run(1.28); assert.ok(heroes.every((h) => !h.taken.length));
  run(0.05); assert.deepEqual(heroes.map((h) => h.taken), [[], [], [14], [], [14], []]);
  run(2.3); assert.deepEqual(lit(), [-4.5, 1.5, 7.5]);
  run(1.35); assert.deepEqual(heroes.map((h) => h.taken), [[], [14], [14], [14], [14], [14]]);
  assert.deepEqual(edge.taken, [14], "a shared edge belongs to only one strip");
});

test("arena hits respect a real dash, Iron Skin and world harm", () => {
  const hero = createHero(scene, computeStats({ iron_skin: 1 }));
  hero.place(8.2, 0, 0); hero.harm = 1.4;
  const { en, fx, run } = arena("hollow_regent", [hero]);
  const move = (dash) => hero.update(1 / 60, { move: { x: 0, y: 0 }, held: new Set(), pressed: new Set(dash ? ["dash"] : []) }, { yaw: 0 }, room, en, fx);
  run(0.95); move(true); run(0.1);
  assert.equal(hero.hp, 100);
  for (let i = 0; i < 20; i++) move(false);
  run(1.4); assert.equal(hero.hp, 100);
  run(1.4); assert.equal(hero.hp, 90);
});

test("death, a room change or a wipe cancels every pending arena warning and hit", () => {
  for (const kind of Object.keys(BOSSES)) for (const end of ["kill", "clear", "down"]) {
    const { e, hero, en, run, seen } = arena(kind, [standing(-7.5, 5)]);
    run(0.8);
    if (end === "kill") en.kill(e);
    if (end === "clear") en.clear();
    if (end === "down") hero.dead = true;
    run(2);
    for (const k of ["warning", "lane", "boundary"]) assert.equal(seen(k).length, 0);
    if (end === "down") { hero.dead = false; run(0.7); } // a fresh warning, no leftover timer
    assert.deepEqual(hero.taken, [], kind);
  }
});

test("elite odds rise five points per world up to 40%, with two slots per fight and reproducible twists", () => {
  const roll = (w, n) => eliteRoll({ next: () => n, pick: (xs) => xs[0] }, w);
  for (const [w, p] of [[0, 0.1], [1, 0.15], [3, 0.25], [6, 0.4], [30, 0.4]]) {
    assert.equal(roll(w, p)("knight"), null);
    assert.equal(roll(w, p - 0.001)("knight"), "volatile");
  }
  const next = roll(0, 0);
  for (const kind of [...Object.keys(BOSSES), "bat", "beetle", "drone"]) assert.equal(next(kind), null);
  const { en } = setup();
  en.spawnSlot("goblin", 0, 0, next);
  for (const e of en.list()) { assert.equal(e.elite, "volatile"); en.kill(e); }
  assert.equal(next("knight"), null);
  const series = () => { const rng = createRng(52); return Array.from({ length: 200 }, () => eliteRoll(rng, 6)("riot")); };
  assert.deepEqual(series(), series());
  assert.deepEqual(new Set(series()), new Set([null, ...Object.keys(ELITE.colors)]));
});

test("a seeded run spares fight one, pays triple for the splitter and stays shut for both unpaid halves", () => {
  const { en, fx, seen } = setup();
  const hero = { ...standing(), kind: "wanderer", setStats(s) { this.stats = s; }, place() {} };
  const kit = { group: scene, enemies: en, fx, projectiles: { update() {}, clear() {} } };
  const run = createRun({ seed: 53, def: { enemies: ["knight"], boss: "hollow_regent" }, hero, kits: [kit], quality: "low" });
  const said = [];
  run.on("elite", (text) => said.push(text));
  assert.equal(hero.harm, 1);
  assert.ok(run.enterDoor("w"));
  for (const e of en.list()) { assert.equal(e.elite, null); en.kill(e); }
  run.update(0.55);
  assert.ok(run.enterDoor("e") && run.enterDoor("e"));
  const splitter = en.list().find((e) => e.elite === "splitting");
  assert.match(said.join(), /Splitting: two more/, "said when the first one shows up");
  assert.deepEqual([splitter.hp, splitter.s0], [68, 1.2]);
  for (const e of en.list()) if (e !== splitter) en.kill(e);
  const before = run.motesEarned;
  en.kill(splitter);
  assert.equal(en.aliveCount(), 2);
  run.update(0.55);
  assert.equal(run.state, "fight"); assert.ok(run.room().doors.every((d) => !d.isOpen));
  const bursts = seen("moteBurst");
  assert.ok(bursts.some((a) => a[3] === 9));
  for (const e of en.list()) {
    assert.deepEqual([e.kind, e.elite, e.hp, e.s0], ["knight", null, 16, 0.8]);
    en.kill(e);
  }
  assert.equal(run.motesEarned - before, 9);
  run.update(0.55); assert.equal(run.state, "clear");
  assert.deepEqual(seen("moteBurst"), bursts);
});

test("volatile warns past the crumble, bursts just once on nearby heroes and spares enemies", () => {
  const heroes = [standing(2.6), standing(2.61), standing(), standing()];
  heroes[2].y = 1; heroes[3].dead = true;
  const { en, run, seen } = setup(heroes);
  const other = en.spawn("knight", 1, 0); other.idle = true;
  en.kill(en.spawn("knight", 0, 0, "volatile"));
  run(1 / 60); assert.deepEqual(seen("warning")[0], ["warning", 0, 0, 2.6, 0]);
  run(0.88);
  assert.deepEqual(heroes[0].taken, []);
  run(1); assert.deepEqual(heroes.map((h) => h.taken), [[16], [], [], []]);
  assert.equal(other.hp, 40);
  en.kill(en.spawn("knight", 0, 0, "volatile")); en.clear(); run(1);
  assert.deepEqual(heroes[0].taken, [16]);
});

test("wards halve damage out to four metres, never stack or shield other wards, and end on death", () => {
  const { en } = setup(), spawn = (x, elite) => en.spawn("knight", x, 0, elite);
  const a = spawn(0, "warded"), b = spawn(1, "warded"), near = spawn(-3), far = spawn(-4.01), edge = spawn(-4);
  for (const e of en.list()) en.damage(e, 10);
  assert.deepEqual([a.hp, b.hp, near.hp, far.hp, edge.hp], [58, 58, 35, 30, 35]);
  en.damage(a, 58); en.damage(edge, 10);
  assert.equal(edge.hp, 25);
});

test("swift moves faster and recovers sooner with the full melee windup, ranged draw and rune warning", () => {
  const s = setup(), k = s.en.spawn("knight", 0, 4, "swift");
  s.tick(0.1); near(k.z, 4 - 2.6 * 1.35 * 0.1);
  k.z = 1.4; s.tick(0); s.run(0.48); assert.deepEqual(s.hero.taken, []);
  s.run(0.05); near(s.hero.taken[0], 12 * 1.2);
  k.t = 0.5; s.tick(0.1); near(k.t, 0.375);
  const a = setup(), archer = a.en.spawn("archer", 0, 5, "swift");
  archer.cd = 2; a.tick(0.2); near(archer.cd, 1.75);
  archer.cd = 0.6; a.run(0.58); assert.equal(a.shots.length, 0);
  a.run(0.05); near(a.shots[0].dmg, 8 * 1.2);
  const m = setup(), mage = m.en.spawn("mage", 0, 6, "swift");
  mage.n = 1; mage.cd = 0; m.tick(0);
  m.run(1.08); assert.deepEqual(m.hero.taken, []);
  m.run(0.05); near(m.hero.taken[0], 12 * 1.2);
});

test("a swift charge keeps its full warning and stops at the end of the marked lane even on a slow phone", () => {
  for (const fps of [20, 30, 60]) {
    const { en, tick, hero } = setup(), e = en.spawn("ganger", 0, 3, "swift");
    e.cd = 0;
    let warning = 0;
    for (let i = 0; i < fps && e.state !== "recover"; i++) {
      tick(1 / fps);
      if (e.state === "windup") warning += 1 / fps;
    }
    assert.ok(warning >= ENEMIES.ganger.windup);
    near(3 - e.z, ENEMIES.ganger.lane.len);
    assert.deepEqual(hero.taken, [ENEMIES.ganger.dmg * 1.2]);
  }
});

test("puppets draw the host's arena, volatile warning and coloured rings at the right size without simulating hits", () => {
  const host = arena("zero_day"), guest = setup([standing(-7.5)]);
  guest.en.puppet = true;
  const e = guest.en.spawn("zero_day", 0, 0);
  e.arena = structuredClone(host.e.arena);
  guest.en.bursts = [{ x: -7.5, z: 0, t: 0.5 }];
  for (const key of Object.keys(ELITE.colors)) assert.equal(guest.en.spawn("knight", 0, 0, key).s0, 1.2);
  assert.equal(guest.en.spawn("knight", 0, 0, null, true).s0, 0.8);
  guest.run(2);
  assert.deepEqual(guest.seen("lane"), host.seen("lane"));
  assert.deepEqual(guest.seen("elite").map((a) => a.at(-1)), ["#ff7a2a", "#4fa8ff", "#ffe14d", "#6fe06a"]);
  assert.equal(guest.seen("warning").length, 1);
  assert.deepEqual(guest.hero.taken, []);
});
