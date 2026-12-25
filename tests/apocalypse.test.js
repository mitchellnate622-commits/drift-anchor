import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { ENEMIES, BOSSES } from "../src/core/combat.js";
import { MOBS } from "../src/core/bestiary.js";
register("./stubs/hooks.mjs", import.meta.url);
const { createEnemies } = await import("../src/game/enemies.js");

// Apocalypse's enemies and boss, played in node (as neon.test.js): stub meshes, a bare room, a hero who does as told.
const room = { solids: [], doors: [] };
function setup(kind, x, z, hx = 0, hz = 0) {
  const en = createEnemies({ add() {} }), calls = [], fx = new Proxy({}, { get: (_, k) => (...a) => calls.push([k, ...a]) });
  const shots = [], hero = { x: hx, z: hz, y: 0, floorY: 0, facing: 0, dead: false, anim: { action: "none" }, taken: [], hit(n) { this.taken.push(n); return true; } };
  const projectiles = { fire(o) { shots.push(o); return true; } }, e = kind && en.spawn(kind, x, z);
  const run = (s, each = () => {}) => { for (let i = 0; i < Math.round(s * 60); i++) { each(); en.update(1 / 60, hero, room, projectiles, fx); } };
  run(0.02);
  const until = (f, each) => { for (let i = 0; i < 900 && !f(); i++) run(1 / 60, each); assert.ok(f(), "it never happened"); };
  return { en, e, hero, shots, run, until, calls };
}

test("Apocalypse's enemies and boss have their Mob Info sheets, and husks come in twos", () => {
  for (const k of ["husk", "listener", "puffer", "scavenger", "first_host"]) assert.equal(MOBS[k].world, "Apocalypse", k);
  const { en } = setup();
  en.spawnSlot("husk", 0, 0);
  assert.deepEqual(en.list().map((e) => e.kind), ["husk", "husk"]);
});

test("a husk sprints in and grabs once; a jump clears it", () => {
  const { e, hero, until, run } = setup("husk", 0, 5);
  until(() => e.state === "windup");
  run(0.7);
  assert.deepEqual(hero.taken, [ENEMIES.husk.dmg]);
  hero.y = 1.3;
  until(() => e.state === "strike"); until(() => e.state === "recover");
  assert.equal(hero.taken.length, 1);
});

test("a listener never finds a hero who stands still, comes for a noise, and strikes where it was", () => {
  const still = setup("listener", 0, 3);
  still.run(8);
  assert.ok(still.e.state === "move" && !still.hero.taken.length, "blind");
  const { e, hero, until } = setup("listener", 0, 5);
  hero.anim.action = "swing";
  until(() => e.state === "windup");
  assert.ok(Math.hypot(e.x, e.z) < ENEMIES.listener.range + 0.1, "right where the noise was");
  hero.anim.action = "none"; hero.x = 4; // gone, quietly
  until(() => e.state === "recover");
  assert.deepEqual(hero.taken, []);
  const near = setup("listener", 0, 5);
  near.until(() => near.hero.taken.length, () => { near.hero.x = near.hero.x > 0.5 ? -0.5 : near.hero.x + 0.06; }); // running on the spot
  assert.equal(near.hero.taken[0], ENEMIES.listener.dmg);
  const far = setup("listener", 0, 5, 0, -6);
  far.hero.anim.action = "swing";
  far.run(1);
  assert.ok(!(far.e.heard > 0), "out of earshot");
});

test("a puffer's sac bursts and leaves a cloud that hurts to stand in, then thins out; it leaves one where it falls", () => {
  const { en, e, hero, shots, until, run } = setup("puffer", 0, 5);
  until(() => shots.length);
  const G = ENEMIES.puffer;
  shots[0].land({ x: 9, z: 9 });
  assert.deepEqual(hero.taken, [G.sac.dmg], "in the ring it showed, wherever the sac itself ended up");
  hero.taken.length = 0;
  run(0.4); assert.deepEqual(hero.taken, [], "it spreads first");
  run(0.3); assert.ok(hero.taken.length && hero.taken.every((d) => d === G.dmg));
  hero.x = 3; hero.taken.length = 0;
  run(3); assert.deepEqual([hero.taken, en.clouds.length], [[], 0]);
  en.kill(e);
  assert.equal(en.clouds.length, 1);
  en.clear();
  assert.equal(en.clouds.length, 0);
});

test("a scavenger takes aim, fires one shot, then reloads", () => {
  const { e, shots, until, run } = setup("scavenger", 0, 7);
  until(() => e.state === "aim"); run(ENEMIES.scavenger.aim + 0.1);
  assert.equal(shots.length, 1);
  const { x, z, dx, dz, speed } = shots[0], d = Math.hypot(x, z);
  assert.ok((-x * dx - z * dz) / d / Math.hypot(dx, dz) > 0.99 && speed === ENEMIES.scavenger.shotSpeed, "straight at the hero"); // it sidles as it aims
  run(2); assert.equal(shots.length, 1);
});

test("the First Host uses every one of its moves, calls husks at half health, and its charge into a wall dazes it", () => {
  const H = BOSSES.first_host, seen = new Set();
  for (const [d, moves] of [[2, 3], [6, 2]]) for (let k = 0; k < moves; k++) {
    const { e, hero, run, until } = setup("first_host", 0, 0, 0, -d);
    if (d > 5) e.n = k; else e.moves = k - 1;
    e.moveCd = 0; e.sweepCd = e.slamCd = 99;
    run(1 / 30);
    const name = Object.keys(H.moves).find((q) => H.moves[q] === e.seq);
    seen.add(name);
    hero.x = 7; hero.z = 4; // out of its way
    until(() => e.state !== "step", name === "charge" ? () => { e.x = 0; e.z = 0; } : undefined); // held as if by a wall
    if (name === "charge") assert.equal(e.falterT > 2, true, "dazed");
  }
  assert.deepEqual([...seen].sort(), ["bloom", "charge", "combo", "leap", "stomp"]);
  const { en, e } = setup("first_host", 0, 0, 0, 5);
  en.damage(e, e.maxHp / 2 + 1);
  assert.equal(en.list().filter((q) => q.kind === "husk").length, 4);
});

test("its spores push up as rings, one under each hero, and hurt only inside them", () => {
  const { en, e, hero, run, calls } = setup("first_host", 0, 0, 3, 3), A = BOSSES.first_host.arena;
  e.idle = true; e.hp = e.maxHp * 0.4;
  run(0.1);
  const rings = calls.filter(([k]) => k === "warning").slice(-1 - A.extra);
  assert.deepEqual(rings[0].slice(1, 4), [3, 3, A.radius]);
  assert.equal(e.arena.marks.length, 1 + A.extra);
  e.arena.marks.length = 1;
  run(A.warn); assert.deepEqual(hero.taken, [A.dmg]);
  en.clear();
});
