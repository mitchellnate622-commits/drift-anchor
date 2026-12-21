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
  for (const k of ["goblin", "mage", "golem", "beetle", "troll"]) assert.equal(MOBS[k].world, "The Verdant Ruin", k);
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

test("beetles nip close up", () => {
  const { hero, run } = setup("beetle", 0, 0.7);
  run(0.4);
  assert.deepEqual(hero.taken, [ENEMIES.beetle.dmg]);
});

test("archers and shardlings out of range wait with no drawn bow", () => {
  for (const kind of ["archer", "shardling"]) {
    const { e, shots, run } = setup(kind, 8, 5, -8, -5); // 19 m apart: it walks closer, but not within range in 1 s
    run(1);
    assert.ok(e.cd >= 0.65, kind);
    assert.equal(shots.length, 0, kind);
  }
});

test("the troll heals when left alone, and keeps its wounds while you keep hitting", () => {
  const { en, e, run } = setup("troll", 0, 5.5);
  en.damage(e, 100);
  run(2);
  assert.equal(e.hp, e.maxHp - 100);
  run(2.5);
  assert.ok(e.hp > e.maxHp - 100);
});

test("the troll throws a boulder from afar that lands on its ring and hits only a hero on the ground", () => {
  const { e, hero, shots, run } = setup("troll", 0, 5.5);
  e.slamCd = 0; e.sweepCd = 9;
  run(BOSSES.troll.rock.windup + 0.05);
  const rock = shots.find((s) => s.kind === "rock");
  assert.ok(rock && rock.g > 0);
  // Fly it: under gravity it comes down where it was aimed, after rock.flight s.
  let { x, z, y, slope } = rock, t = 0;
  while (y > 0.05 && t < 3) { x += rock.dx / Math.hypot(rock.dx, rock.dz) * rock.speed / 60; z += rock.dz / Math.hypot(rock.dx, rock.dz) * rock.speed / 60; y += slope * rock.speed / 60; slope -= rock.g / 60 / rock.speed; t += 1 / 60; }
  assert.ok(Math.abs(t - BOSSES.troll.rock.flight) < 0.05 && Math.hypot(x - hero.x, z - hero.z) < 0.2);
  rock.land({ x, z });
  assert.deepEqual(hero.taken, [BOSSES.troll.rock.dmg]);
  hero.y = 1;
  rock.land({ x, z });
  assert.equal(hero.taken.length, 1);
});

test("at half health the troll calls goblins and throws two boulders", () => {
  const { en, e, shots, run } = setup("troll", 0, 5.5);
  en.damage(e, e.maxHp / 2 + 1);
  assert.equal(en.list().filter((x) => x.kind === "goblin").length, 4);
  e.slamCd = 0; e.sweepCd = 9;
  run(BOSSES.troll.rock.windup + 0.05);
  assert.equal(shots.filter((s) => s.kind === "rock").length, 2);
});

test("kill() takes a golem facing the hero all the way down (its stone front turns hits, not a kill)", () => {
  const { en, e } = setup("golem", 0, 3);
  e.facing = Math.PI;
  en.kill(e);
  assert.equal(e.alive, false);
});
