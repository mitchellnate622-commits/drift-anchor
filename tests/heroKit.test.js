import { test } from "node:test";
import assert from "node:assert/strict";
import { rayToWall, rayHits } from "../src/core/aim.js";

test("a straight shot stops at a box, flies over a low block, and ends at the room's edge", () => {
  const box = { x0: 2, x1: 3, z0: -1, z1: 1 }, low = { x0: 2, x1: 3, z0: -1, z1: 1, h: 0.6 };
  assert.equal(rayToWall(0, 0, 1, 0, 18, [box]), 2);
  assert.equal(rayToWall(0, 0, 1, 0, 18, [low]), 9); // over it, to the east wall
  assert.equal(rayToWall(0, 0, 0, 1, 18, []), 6);
  assert.equal(rayToWall(0, 0, 1, 0, 1.5, [box]), 1.5);
  assert.equal(rayToWall(0, 5, 1, 0, 18, [box]), 9); // passes beside it
});

test("rayHits: enemies on the line, nearest first; none behind, beside or underground", () => {
  const e = (x, z, more = {}) => ({ x, z, radius: 0.5, alive: true, ...more });
  const far = e(8, 0), near = e(3, 0.3), list = [far, near, e(-2, 0), e(5, 3), e(4, 0, { immune: true }), e(6, 0, { alive: false })];
  assert.deepEqual(rayHits(0, 0, 1, 0, 18, list, 0.3), [near, far]);
  assert.deepEqual(rayHits(0, 0, 1, 0, 5, list, 0.3), [near]); // the line ends at 5 m
});

// ---- Each hero, played in node: game/hero.js with stub models, a bare room and fake enemies.
import { register } from "node:module";
import { computeStats } from "../src/core/loot.js";
import { KITS } from "../src/core/combat.js";
register("./stubs/hooks.mjs", import.meta.url);
const { createHero } = await import("../src/game/hero.js");
const fx = new Proxy({}, { get: (o, k) => o[k] ?? (() => {}) }); // every effect is a no-op
const room = { solids: [], doors: [] }, cam = { yaw: Math.PI, firstPerson: false };
function play(kind, foes, steps, facing = 0) {
  const hits = [], shots = [], list = foes.map(([x, z, more]) => ({ x, z, y: 0, facing: 0, radius: 0.5, hp: 500, maxHp: 500, alive: true, immune: false, ...more }));
  const enemies = { list: () => list, damage(e, n) { hits.push([list.indexOf(e), n]); e.hp -= n; if (e.hp <= 0) e.alive = false; } };
  const h = createHero({ add() {}, remove() {} }, computeStats({}, [], kind), { next: () => 0.99 }, kind);
  h.projectiles = { fire(o) { shots.push(o); return true; } };
  h.place(0, 0, facing); // 0: facing +z
  for (const [t, held = [], pressed = []] of steps) for (let i = 0; i < t * 60; i++)
    h.update(1 / 60, { move: { x: 0, y: 0 }, held: new Set(held), pressed: new Set(i ? [] : pressed) }, cam, room, enemies, fx);
  for (const s of shots) s.hit?.(list[0], s); // the arrows reach the first enemy
  return { h, hits, shots, list };
}

test("every hero's basic attack lands, at the kit's own damage", () => {
  const first = { wanderer: 12, rogue: 6, spear: 12, monk: 7 };
  for (const kind of ["wanderer", "rogue", "spear", "monk"]) {
    const { hits } = play(kind, [[0, 1.3, { facing: Math.PI }]], [[1.8, ["attack"]]]);
    assert.equal(hits[0]?.[1], first[kind], kind);
    assert.ok(hits.length >= 3, kind); // the combo goes on
  }
  const a = play("archer", [[0, 8]], [[1, ["attack"]]]);
  assert.ok(a.shots.length >= 2 && a.shots[0].kind === "bolt");
  assert.equal(a.hits[0][1], 8);
  assert.ok(a.shots.some((s) => s.pierce) === a.shots.length >= 3); // every third arrow pierces
});

test("the Rogue deals double from behind; the Spear reaches 3.2 m; the Martial Artist kicks on the fourth hit", () => {
  assert.equal(play("rogue", [[0, 1.3, { facing: 0 }]], [[0.2, ["attack"]]]).hits[0][1], 12); // it faces away
  assert.equal(play("spear", [[0, 3.4]], [[0.4, ["attack"]]]).hits[0][1], 12);
  assert.equal(play("wanderer", [[0, 3.4]], [[0.4, ["attack"]]]).hits.length, 0); // out of the blade's reach
  assert.deepEqual(play("monk", [[0, 1.3, { facing: Math.PI }]], [[2, ["attack"]]]).hits.slice(0, 5).map((x) => x[1]), [7, 7, 8, 8, 16]);
});

test("the Marksman's shot goes through a line, harder past 8 m, and stops at a wall", () => {
  const line = [[3, 0], [8.6, 0]], E = Math.PI / 2; // along +x, the room's long way
  assert.deepEqual(play("marksman", line, [[0.7, ["attack"]]], E).hits, [[0, 24], [1, 30]]);
  room.solids.push({ x0: 5, x1: 6, z0: -1, z1: 1 });
  try { assert.deepEqual(play("marksman", line, [[0.7, ["attack"]]], E).hits, [[0, 24]]); } finally { room.solids.length = 0; }
});

test("every hero's skill lands", () => {
  const near = [[0, 2, { facing: 0 }]];
  for (const kind of Object.keys(KITS)) {
    const { hits, h } = play(kind, near, [[0.6, [], ["skill"]], [0.3, ["attack"]]]);
    assert.ok(hits.length > 0, kind);
    assert.ok(h.skillCooldown > 0, kind);
  }
  const s = play("spear", [[0, 4]], [[0.5, [], ["skill"]]]);
  assert.ok(s.h.z > 5 && s.hits[0][1] === 25); // charged through it
  const r = play("rogue", [[0, 5, { facing: 0 }]], [[0.1, [], ["skill"]]]);
  assert.ok(r.h.z < 5 && r.h.z > 3.5); // behind it (it faces +z, away from where the Rogue stood)
  assert.equal(play("archer", [[0, 6]], [[0.2, [], ["skill"]]]).hits.length, 0); // Arrow Rain is still falling
  assert.equal(play("marksman", [[0, 3]], [[0.1, [], ["skill"]]]).hits[0][1], 60);
});

test("a combo survives a pause inside its window: the finisher that starts is the one that hits", () => {
  const tap = [[1 / 60, ["attack"]], [0.95 - 1 / 60]]; // one tap, then a pause (the window is 0.65 s after the swing)
  const { hits } = play("wanderer", [[0, 1.3, { facing: Math.PI }]], [...tap, ...tap, ...tap]);
  assert.deepEqual(hits.map((x) => x[1]), [12, 12, 20]);
});
