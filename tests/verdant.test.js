import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { ENEMIES, BOSSES } from "../src/core/combat.js";
import { MOBS } from "../src/core/bestiary.js";
register("./stubs/hooks.mjs", import.meta.url);
const { createEnemies } = await import("../src/game/enemies.js");

// The Verdant Ruin's enemies, played in node: game/enemies.js with stub meshes, a bare room and a standing hero.
const room = { solids: [], doors: [] }, fx = new Proxy({}, { get: (o, k) => o[k] ?? (() => {}) }); // every effect a no-op
function setup(kind, x = 0, z = 3, hx = 0, hz = 0) {
  const en = createEnemies({ add() {} });
  const shots = [], hero = { x: hx, z: hz, y: 0, floorY: 0, dead: false, taken: [], hit(n) { this.taken.push(n); } };
  const projectiles = { fire(o) { shots.push(o); return true; } };
  const e = en.spawn(kind, x, z);
  const run = (s) => { for (let i = 0; i < s * 60; i++) en.update(1 / 60, hero, room, projectiles, fx); };
  run(0); en.update(0, hero, room, projectiles, fx); // the hero joins
  return { en, e, hero, shots, run };
}

test("the Verdant Ruin's enemies and boss have their Mob Info sheets", () => {
  for (const k of ["goblin", "mage", "golem", "beetle", "goblin_king"]) assert.equal(MOBS[k].world, "The Verdant Ruin", k);
});

test("goblins come two to a slot and beetles three", () => {
  const en = createEnemies({ add() {} });
  en.spawnSlot("goblin", 0, 0);
  en.spawnSlot("beetle", 3, 0);
  en.spawnSlot("golem", -3, 0);
  assert.deepEqual(en.list().map((e) => e.kind), ["goblin", "goblin", "beetle", "beetle", "beetle", "golem"]);
});

test("a goblin stabs once, then runs off", () => {
  const { e, hero, run } = setup("goblin", 0, 3);
  run(1.2);
  assert.deepEqual(hero.taken, [ENEMIES.goblin.dmg]);
  assert.equal(e.state, "flee");
  const d0 = Math.hypot(e.x, e.z);
  run(0.6);
  assert.ok(Math.hypot(e.x, e.z) > d0 + 1);
});

test("a stone golem's front takes half; its back takes it all", () => {
  const { en, e, hero } = setup("golem", 0, 3);
  e.facing = Math.PI; // facing the hero at the origin
  en.damage(e, 20);
  assert.equal(e.maxHp - e.hp, 10);
  e.facing = 0; // its back to the hero
  en.damage(e, 20);
  assert.equal(e.maxHp - e.hp, 30);
  hero.x = 3; hero.z = 3; // beside it
  en.damage(e, 20);
  assert.equal(e.maxHp - e.hp, 50);
});

test("a golem slams the ring round it, and a jump clears it", () => {
  const { e, hero, run } = setup("golem", 0, 1.5);
  e.facing = Math.PI; e.cd = 0;
  run(1.2);
  assert.deepEqual(hero.taken, [ENEMIES.golem.dmg]);
  const b = setup("golem", 0, 1.5);
  b.e.facing = Math.PI; b.e.cd = 0;
  b.run(0.85);
  b.hero.y = 1;
  b.run(0.2);
  assert.deepEqual(b.hero.taken, []);
});

test("a ruin mage's orb turns toward you, and it blinks away when you close in", () => {
  const { e, shots, hero, run } = setup("mage", 0, 4, 0, -3);
  e.cd = 0;
  run(0.05);
  assert.equal(shots[0].kind, "orb");
  assert.ok(shots[0].home > 0);
  hero.z = 2; // it would blink into the wall behind it: it goes to a side instead
  run(0.05);
  assert.ok(Math.hypot(e.x - hero.x, e.z - hero.z) > 4, "blinked away");
});

test("a beetle flies: it hovers out of a sword's reach, then dives twice in a row", () => {
  const { e, hero, run } = setup("beetle", 0, 4);
  e.cd = 1.5;
  run(1);
  assert.ok(e.flying && e.y > 1, `hovering at ${e.y}`);
  const dives = [];
  let was = e.state, t = 0;
  for (let i = 0; i < 900 && dives.length < 4; i++) { run(1 / 60); t += 1 / 60; if (e.state === "swoop" && was !== "swoop") { assert.equal(was, "windup", "it rears back first"); dives.push(t); } was = e.state; }
  const gaps = dives.slice(1).map((d, i) => d - dives[i]).sort((a, b) => a - b);
  assert.ok(gaps[0] < 1.8 && gaps.at(-1) > 2.4, `two close together, then a pause: ${gaps}`);
  assert.ok(hero.taken.length && hero.taken.every((d) => d === ENEMIES.beetle.dmg));
});

test("three beetles with a second dive still to come don't wait for each other for ever", () => {
  const { en, e, hero, run } = setup("beetle", 0, 4);
  en.spawn("beetle", 1, 4); en.spawn("beetle", -1, 4);
  for (const q of en.list()) Object.assign(q, { state: "move", twice: true, cd: 0.1 });
  run(8);
  assert.ok(hero.taken.length > 0);
});

test("archers and shardlings out of range wait with no drawn bow", () => {
  for (const kind of ["archer", "shardling"]) {
    const { e, shots, run } = setup(kind, 8, 5, -8, -5); // 19 m apart: it walks closer, but not within range in 1 s
    run(1);
    assert.ok(e.cd >= 0.65, kind);
    assert.equal(shots.length, 0, kind);
  }
});

const seqOf = (name) => BOSSES.goblin_king.moves[name];
// The Goblin King d m off, about to start his longer move number n.
function king(d, n = 0) { const s = setup("goblin_king", 0, d); Object.assign(s.e, { moveCd: 0, slamCd: 99, sweepCd: 99, moves: n - 1 }); s.run(0.03); return s; }

test("the Goblin King picks his moves by where you stand", () => {
  for (const [d, n, name] of [[2, 0, "flurry"], [2, 1, "spin"], [2, 2, "vanish"], [5.5, 0, "pounce"]]) assert.equal(king(d, n).e.seq, seqOf(name), name);
  const c = setup("goblin_king", 0, 2); Object.assign(c.e, { moveCd: 99, sweepCd: 0 }); c.run(1);
  assert.deepEqual(c.hero.taken, [11, 11]);
});

test("his spin comes after you, and leaves him dizzy", () => {
  const { e, hero, run } = king(4, 1);
  run(2.9);
  assert.ok(hero.taken.length >= 3 && hero.taken.every((n) => n === 9), String(hero.taken));
  run(0.4);
  assert.ok(e.falterT > 1);
});

test("he vanishes, can't be hit meanwhile, and strikes from behind", () => {
  const { en, e, hero, run } = king(2, 2);
  hero.facing = 0;
  run(0.3);
  en.damage(e, 50);
  assert.deepEqual([e.hp, e.immune], [e.maxHp, true]);
  run(0.5);
  assert.ok(e.z < -1 && e.y === 0 && !e.immune, "behind a hero facing +z");
  run(0.6);
  assert.deepEqual(hero.taken, [16]);
});

test("his bombs land on their rings and spare a hero in the air; at half health he calls goblins and throws three", () => {
  const { en, e, hero, shots, run } = setup("goblin_king", 0, 4);
  Object.assign(e, { moveCd: 99, slamCd: 0 });
  run(0.6);
  const b = shots[0], B = BOSSES.goblin_king.bombs, T = B.flight, d = Math.hypot(b.dx, b.dz);
  assert.deepEqual([shots.length, b.kind], [1, "bomb"]);
  assert.ok(Math.abs(b.y + b.slope * d - 0.5 * b.g * T * T) < 0.05 && Math.abs(b.speed * T - d) < 1e-6 && Math.hypot(b.x + b.dx, b.z + b.dz) < 0.3);
  b.land({ x: 0, z: 0 }); hero.y = 1; b.land({ x: 0, z: 0 });
  assert.deepEqual(hero.taken, [B.dmg]);
  en.damage(e, e.maxHp / 2 + 1);
  assert.equal(en.list().filter((x) => x.kind === "goblin").length, 4);
  e.x = 0; e.z = 4.4; e.slamCd = 0; e.state = "move"; e.seq = null; run(0.6);
  assert.equal(shots.length, 4);
});

test("kill() takes a golem facing the hero all the way down (its stone front turns hits, not a kill)", () => {
  const { en, e } = setup("golem", 0, 3);
  e.facing = Math.PI;
  en.kill(e);
  assert.equal(e.alive, false);
});
