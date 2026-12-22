import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { ENEMIES, BOSSES, TURNS, GUARD } from "../src/core/combat.js";
register("./stubs/hooks.mjs", import.meta.url);
const { createEnemies } = await import("../src/game/enemies.js");

// How enemies pick their moves (game/enemies.js) in node: stub meshes, a bare room, a hero that stands or runs.
const fx = new Proxy({}, { get: (o, k) => o[k] ?? (() => {}) });
function setup(spawns, hx = 0, hz = 0, solids = []) {
  const en = createEnemies({ add() {} }), shots = [], room = { solids, doors: [] };
  const hero = { x: hx, z: hz, y: 0, floorY: 0, facing: 0, dead: false, taken: [], hit(n, from) { this.taken.push([n, from]); this.on?.(from); } };
  const es = spawns.map((s) => en.spawn(...s)), projectiles = { fire(o) { shots.push(o); return true; } };
  const run = (s, each) => { for (let i = 0; i < Math.round(s * 60); i++) { each?.(); en.update(1 / 60, hero, room, projectiles, fx); } };
  return { en, es, hero, shots, run };
}

test("only so many knights strike at once; the rest circle out of reach", () => {
  const { es, run } = setup([0, 1, 2, 3, 4].map((i) => ["knight", i - 2, 4]));
  let most = 0, struck = new Set();
  run(12, () => { const w = es.filter((e) => e.state === "windup"); most = Math.max(most, w.length); w.forEach((e) => struck.add(e)); });
  assert.equal(most, TURNS);
  assert.ok(struck.size >= 3, "they take turns");
});

test("a knight's first blow is a plain cut; later ones vary, the heavy one marked heavy", () => {
  const { hero, run } = setup([["knight", 0, 1.5]]);
  const heavy = new Set();
  hero.on = (e) => heavy.add(`${hero.taken.at(-1)[0]}${e.heavy ? "h" : ""}`);
  run(60);
  assert.equal(hero.taken[0][0], ENEMIES.knight.dmg);
  assert.deepEqual([...heavy].sort(), ["12", "18h"]);
});

test("archers shoot ahead of a running hero, straight at a standing one", () => {
  const aim = (vx) => { const { es, hero, shots, run } = setup([["archer", 0, 5]], -2, 0); es[0].cd = 0.5; while (!shots.length) run(1 / 60, () => { hero.x += vx / 60; }); return es[0].x + shots[0].dx - hero.x; };
  assert.ok(Math.abs(aim(0)) < 0.1);
  assert.ok(aim(5) > 0.8);
});

test("a goblin hops back out of a swing", () => {
  const { es, hero, run } = setup([["goblin", 0, 2]]);
  hero.anim = { action: "swing", p: 0.1 };
  run(0.4);
  assert.ok(es[0].z > 2.4, `at ${es[0].z}`);
});

test("a ruin mage's second cast is a rune: it bursts under a hero who stays, and a jump clears it", () => {
  for (const y of [0, 1]) {
    const { es, hero, shots, run } = setup([["mage", 0, 5]]);
    es[0].n = 1; es[0].cd = 0;
    run(0.5); hero.y = y; run(1);
    assert.equal(shots.length, 0);
    assert.deepEqual(hero.taken.map((x) => x[0]), y ? [] : [ENEMIES.mage.rune.dmg]);
  }
});

test("a golem punches whoever stands before it after a slam, and a counter opens its stone front", () => {
  const { en, es: [g], hero, run } = setup([["golem", 0, 2]]);
  g.facing = Math.PI; g.n = 1; g.cd = 0;
  hero.on = (e) => { if (e) en.stagger(e, GUARD.stagger); };
  run(0.9);
  assert.deepEqual(hero.taken[0][0], ENEMIES.golem.punch.dmg);
  assert.ok(g.falterT > 0);
  en.damage(g, 20);
  assert.equal(g.maxHp - g.hp, 20, "all of it");
});

test("a snared enemy loses its wind-up and stands fast", () => {
  const { en, es: [k], hero, run } = setup([["knight", 0, 1.4]]);
  run(0.2);
  assert.equal(k.state, "windup");
  en.hold(k, 2);
  run(1.9);
  assert.deepEqual(hero.taken, []);
});

test("the Regent: three cuts up close, a lunge from further, a leap from afar, falling blades after half its health", () => {
  const first = (z, prep) => { const s = setup([["hollow_regent", 0, z]]); s.es[0].moveCd = 0; s.es[0].slamCd = 9; prep?.(s); s.run(0.05); return s; };
  const M = BOSSES.hollow_regent.moves;
  assert.equal(first(2).es[0].seq, M.chain);
  assert.equal(first(5).es[0].seq, M.lunge);
  const leap = first(-4.5, (s) => { s.hero.z = 4; });
  assert.equal(leap.es[0].seq, M.leap);
  leap.run(1.1);
  assert.deepEqual(leap.hero.taken.map((x) => x[0]), [18]);
  assert.ok(leap.es[0].y === 0 && leap.es[0].z > 1, "it lands on you");
  const rain = first(5, (s) => { s.es[0].summoned = true; });
  assert.equal(rain.es[0].seq, M.blades);
  rain.es[0].moveCd = 99; rain.es[0].sweepCd = 99;
  rain.run(4.5);
  assert.equal(rain.hero.taken.filter((x) => x[0] === 12).length, 6);
});

test("countering all three of the Regent's cuts breaks it open, and the last blow of a chain is a heavy one", () => {
  const { en, es: [b], hero, run } = setup([["hollow_regent", 0, 2]]);
  b.moveCd = 0; b.slamCd = 9;
  const heavies = [];
  hero.on = (e) => { heavies.push(e.heavy); en.stagger(e, GUARD.stagger); };
  run(2.4);
  assert.deepEqual(heavies, [false, false, true]);
  assert.ok(b.falterT > 1.5 && !b.seq);
});

test("the Goblin King's rush hits once, and into a wall he dazes himself", () => {
  const { es: [t], hero, run } = setup([["goblin_king", -5, 0]], 2, 0);
  Object.assign(t, { moveCd: 0, slamCd: 9, sweepCd: 9, n: 1 });
  run(1); // the wind-up
  hero.z = 4; // out of the way
  run(1.4);
  assert.deepEqual(hero.taken, []);
  const b = setup([["goblin_king", -7, 0]], 4, 0, [{ x0: 0, x1: 1, z0: -3, z1: 3 }]);
  Object.assign(b.es[0], { moveCd: 0, slamCd: 9, sweepCd: 9, n: 1 });
  b.run(2);
  assert.ok(b.es[0].falterT > 0, "stopped cold by a pillar");
  const c = setup([["goblin_king", -4, 0]], 2, 0);
  Object.assign(c.es[0], { moveCd: 0, slamCd: 9, sweepCd: 9, n: 1 });
  c.run(1.8);
  assert.deepEqual(c.hero.taken.map((x) => x[0]), [16]);
});

test("the Maw snaps at a hero in its face; a counter cracks its crown", () => {
  for (const parry of [false, true]) {
    const { en, es: [m], hero, run } = setup([["deep_maw", 0, 2]]);
    Object.assign(m, { state: "up", t: 4, spits: 2, immune: false, y: 1.6, biteCd: 0 });
    if (parry) hero.on = (e) => en.stagger(e, GUARD.stagger);
    run(0.8);
    assert.deepEqual(hero.taken.map((x) => x[0]), [16]);
    assert.equal(m.state, parry ? "stuck" : "up");
    en.damage(m, 40);
    assert.equal(m.maxHp - m.hp, parry ? 40 : 10);
  }
});
