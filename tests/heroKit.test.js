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
function play(kind, foes, steps, facing = 0, perks = {}, boons = []) {
  const hits = [], shots = [], list = foes.map(([x, z, more]) => ({ x, z, y: 0, facing: 0, radius: 0.5, hp: 500, maxHp: 500, alive: true, immune: false, ...more }));
  const shoves = [], enemies = { shove(e, dx, dz, dmg) { shoves.push([list.indexOf(e), dx, dz, dmg]); }, list: () => list, slow(e, t) { e.slowT = t; }, damage(e, n, burn) { hits.push([list.indexOf(e), n]); if (burn) e.burning = true; e.hp -= n; if (e.hp <= 0) e.alive = false; } };
  const h = createHero({ add() {}, remove() {} }, computeStats(perks, boons, kind), { next: () => 0.99 }, kind);
  h.projectiles = { fire(o) { shots.push(o); return true; } };
  h.place(0, 0, facing); // 0: facing +z
  for (const [t, held = [], pressed = []] of steps) for (let i = 0; i < t * 60; i++)
    h.update(1 / 60, { move: { x: 0, y: 0 }, held: new Set(held), pressed: new Set(i ? [] : pressed) }, cam, room, enemies, fx);
  for (const s of [...shots]) s.hit?.(list[0], Object.assign(s, { x: list[0].x, z: list[0].z })); // the shots reach the first enemy
  return { h, hits, shots, list, shoves };
}

test("every hero's basic attack lands, at the kit's own damage", () => {
  const first = { wanderer: 12, rogue: 6, spear: 12, monk: 8 };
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

test("the Rogue deals double from behind; the Spear reaches 3.2 m; the Martial Artist ends on a hard kick", () => {
  assert.equal(play("rogue", [[0, 1.3, { facing: 0 }]], [[0.2, ["attack"]]]).hits[0][1], 12); // it faces away
  assert.equal(play("spear", [[0, 3.4]], [[0.4, ["attack"]]]).hits[0][1], 17); // with the tip: 40% more
  assert.equal(play("spear", [[0, 1.5]], [[0.4, ["attack"]]]).hits[0][1], 12);
  assert.equal(play("wanderer", [[0, 3.4]], [[0.4, ["attack"]]]).hits.length, 0); // out of the blade's reach
  assert.deepEqual(play("monk", [[0, 1.3, { facing: Math.PI }]], [[2, ["attack"]]]).hits.slice(0, 5).map((x) => x[1]), [8, 8, 9, 10, 20]);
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
  assert.deepEqual([s.shots[0].kind, s.shots[0].pierce, s.hits[0][1]], ["spear", true, 28]); // thrown through it
  assert.equal(play("archer", [[0, 6]], [[0.2, [], ["skill"]]]).hits.length, 0); // Arrow Rain is still falling
});

const skill = (kind, foes, t = 1.2, perks, boons) => play(kind, foes, [[t, [], ["skill"]]], 0, perks, boons);
const sum = (hits, i) => hits.filter((h) => h[0] === i).reduce((n, h) => n + h[1], 0);

test("Shadow Flurry: four cuts from behind, one enemy after another, untouchable meanwhile", () => {
  const two = skill("rogue", [[0, 3], [3, 3]]);
  assert.deepEqual(two.hits.map((h) => h[0]), [0, 1, 0, 1]); // spread over both
  assert.ok(two.hits.every((h) => h[1] === 16));
  assert.equal(sum(skill("rogue", [[0, 5]]).hits, 0), 64); // alone, it takes all four
  const mid = skill("rogue", [[0, 3]], 0.2);
  mid.h.hit(30);
  assert.equal(mid.h.hp, mid.h.stats.maxHp);
  const none = skill("rogue", [[0, 20]], 0.2); // no one near: a leap out of trouble
  assert.ok(none.h.z > 3 && !none.hits.length);
});

test("the Marksman's rocket leaves the launcher after a moment and blasts everything near where it lands", () => {
  assert.equal(skill("marksman", [[0, 4]], 0.1).shots.length, 0);
  const r = skill("marksman", [[0, 4], [1.5, 4], [6, 4]]);
  assert.equal(r.shots.length, 1);
  assert.equal(r.shots[0].kind, "rocket");
  assert.equal(r.shots[0].land, r.shots[0].hit); // a wall sets it off too
  assert.deepEqual(r.hits, [[1, 70], [0, 70]]);
});

test("the Samurai: a rested blade is drawn in one long, heavy cut; the next cuts are the plain combo", () => {
  const { iai, combo } = KITS.samurai.melee, foe = [[0, 3.2, { facing: Math.PI }]];
  assert.deepEqual(play("samurai", foe, [[iai.after + 0.1], [0.5, ["attack"]]]).hits, [[0, iai.dmg]]);
  assert.deepEqual(play("samurai", [[0, 1.5]], [[1.1, ["attack"]]]).hits.map((x) => x[1]), [iai.dmg, combo[1], combo[2]]); // a new room finds it sheathed; then no rest
});

test("Still Water: a blow into the stance is turned and answered; an untouched stance ends in a lighter cut", () => {
  const K = KITS.samurai.skill, foes = [[0, 2], [3, 0]];
  const h = play("samurai", foes, [[0.3, [], ["skill"]]]);
  h.h.hit(30);
  assert.equal(h.h.hp, h.h.stats.maxHp);
  const list = h.list, hits = h.hits;
  h.h.update(1 / 60, { move: { x: 0, y: 0 }, held: new Set(), pressed: new Set() }, cam, room, { list: () => list, damage(e, n) { hits.push([list.indexOf(e), n]); } }, fx);
  assert.deepEqual(hits.map((x) => x[1]), [K.dmg, K.dmg]);
  assert.equal(skill("samurai", foes).hits[0][1], K.miss);
});

test("the Mage's orbs take turns: fire burns, frost slows, spark jumps on", () => {
  const m = play("mage", [[0, 5], [1, 6]], [[1.6, ["attack"]]]);
  assert.deepEqual(m.shots.slice(0, 3).map((s) => s.kind), ["fire", "frost", "spark"]);
  assert.ok(m.list[0].burning && m.list[0].slowT > 0);
  assert.ok(sum(m.hits, 1) > 0); // the spark's jump
});

test("Gravity Well drags enemies together, then bursts; bosses and golems stand fast", () => {
  const K = KITS.mage.skill, m = skill("mage", [[0, 5], [2.5, 5], [-2.5, 5, { kind: "golem" }]], 0.8);
  assert.ok(m.list[1].x < 1.2 && m.list[2].x === -2.5);
  assert.equal(m.hits.length, 0);
  assert.equal(sum(skill("mage", [[0, 5], [2.5, 5]], 1.6).hits, 1), K.dmg);
});

test("each hero's own perks and boon change that hero, and nobody else", () => {
  const hit = (kind, perk, n, foes, steps, f = 0) => play(kind, foes, steps, f, perk ? { [perk]: n } : {}).hits;
  const at = Math.PI;
  // Wanderer: the third slash's wave; the wider spin; the second spin
  assert.equal(sum(hit("wanderer", "rift_wave", 2, [[0, 1.3, { facing: at }], [0, 5]], [[1.6, ["attack"]]]), 1), 20);
  assert.equal(skill("wanderer", [[0, 3.9]]).hits.length, 0);
  assert.equal(skill("wanderer", [[0, 3.9]], 1, { wide_spin: 1 }).hits.length, 1);
  assert.equal(skill("wanderer", [[0, 2]], 1, {}, ["riftstorm"]).hits.length, 2);
  // Archer: more arrows; rain again; arrows that bounce
  assert.equal(play("archer", [[0, 8]], [[0.9, ["attack"]]], 0, { split_nock: 1 }).shots.length, 5); // 3 shots, the third splits
  assert.equal(skill("archer", [[0, 6]], 1.5, { long_rain: 1 }).hits.length, 2);
  assert.ok(sum(play("archer", [[0, 6], [2, 7]], [[0.3, ["attack"]]], 0, {}, ["ricochet"]).hits, 1) > 0);
  // Rogue: more cuts; a backstab shortens the wait; every first hit is a backstab
  assert.equal(skill("rogue", [[0, 3]], 1.2, { long_night: 2 }).hits.length, 6);
  const cd = (p) => play("rogue", [[0, 1.2]], [[0.7, [], ["skill"]], [0.7, ["attack"]]], 0, p).h.skillCooldown;
  assert.ok(cd({ opportunist: 1 }) < cd({}) - 0.4);
  assert.deepEqual(play("rogue", [[0, 1.3, { facing: at }]], [[0.6, ["attack"]]], 0, {}, ["first_blood"]).hits.slice(0, 2).map((x) => x[1]), [12, 6]);
  // Spear: a harder throw; harder at the tip; the leap readies the throw
  assert.equal(skill("spear", [[0, 4]], 0.3, { long_throw: 1 }).shots[0].dmg, 36);
  assert.equal(hit("spear", "keen_tip", 1, [[0, 3.2]], [[0.4, ["attack"]]])[0][1], 20);
  const leap = (boons) => play("spear", [[3, 0]], [[0.6, [], ["skill"]], [0.6, [], ["skill"]]], 0, {}, boons).h.skillCooldown;
  assert.ok(leap([]) > 3 && leap(["twin_charge"]) <= 0);
  // Martial Artist: more Flow; harder on what is in the air
  const up = [[0, 1.3, { facing: at, y: 0.8 }]];
  assert.deepEqual([hit("monk", null, 0, up, [[0.2, ["attack"]]])[0][1], hit("monk", "skyhook", 1, up, [[0.2, ["attack"]]])[0][1]], [12, 14]);
  assert.equal(computeStats({ deep_breath: 2 }, [], "monk").flowMax, 4);
  assert.equal(computeStats({ deep_breath: 2 }, [], "spear").flowMax, 0);
  // Marksman: farther shots; a bigger blast; bomblets
  assert.equal(hit("marksman", "long_barrel", 1, [[8.6, 0]], [[0.7, ["attack"]]], at / 2)[0][1], 34);
  assert.equal(skill("marksman", [[0, 4], [3.9, 4]], 1.2, { payload: 1 }).hits.length, 2);
  // Samurai: sooner; harder. Mage: longer frost; more jumps
  assert.equal(play("samurai", [[0, 1.5]], [[0.35, ["attack"]], [1.05], [0.3, ["attack"]]], 0, { patience: 1 }).hits.at(-1)[1], KITS.samurai.melee.iai.dmg);
  assert.ok(play("samurai", [[0, 3.2]], [[1.4], [0.5, ["attack"]]], 0, { sharp_focus: 1 }).hits[0][1] > KITS.samurai.melee.iai.dmg);
  assert.ok(play("mage", [[0, 5]], [[1.6, ["attack"]]], 0, { deep_frost: 1 }).list[0].slowT > play("mage", [[0, 5]], [[1.6, ["attack"]]]).list[0].slowT);
  const p = play("mage", [[0, 5], [1, 6]], [[0.3, ["attack"]]], 0, {}, ["prism"]);
  assert.ok(p.list[0].burning && p.list[0].slowT > 0 && sum(p.hits, 1) > 0); // one orb, all three
});

test("a combo survives a pause inside its window: the finisher that starts is the one that hits", () => {
  const tap = [[1 / 60, ["attack"]], [0.95 - 1 / 60]]; // one tap, then a pause (the window is 0.65 s after the swing)
  const { hits } = play("wanderer", [[0, 1.3, { facing: Math.PI }]], [...tap, ...tap, ...tap]);
  assert.deepEqual(hits.map((x) => x[1]), [12, 12, 20]);
});

test("hits push enemies away from the hero, blasts away from their middle", () => {
  const [i, dx, dz, dmg] = play("wanderer", [[0, 1.5]], [[0.5, ["attack"]]]).shoves[0];
  assert.deepEqual([i, dx, dmg], [0, 0, 12]);
  assert.ok(dz > 0);
  const boom = skill("marksman", [[0, 4], [1.5, 4]]).shoves.find((s) => s[0] === 1);
  assert.ok(boom[1] > 1 && Math.abs(boom[2]) < 0.8);
});

test("a perfect dodge: dashing through a blow makes the next hit deal half again as much, once", () => {
  const p = play("wanderer", [[0, 9]], [[0.02]]), H = p.h, dealt = [];
  const enemies = { list: () => p.list, damage(e, n) { dealt.push(n); } };
  const step = (held, pressed = []) => H.update(1 / 60, { move: { x: 0, y: 0 }, held: new Set(held), pressed: new Set(pressed) }, cam, room, enemies, fx);
  step([], ["dash"]); H.hit(20); H.hit(20);
  assert.equal(H.hp, H.stats.maxHp);
  for (let i = 0; i < 20; i++) step([]);
  Object.assign(p.list[0], { x: H.x + Math.sin(H.facing) * 1.4, z: H.z + Math.cos(H.facing) * 1.4 });
  for (let i = 0; i < 70; i++) step(["attack"]);
  assert.deepEqual(dealt.slice(0, 2), [18, 12]);
});

// ---- The counter stance and blade clashes.
const { GUARD } = await import("../src/core/combat.js");
// A hero facing one enemy at (0, 1.6); run(t, held, pressed) plays on.
function duel(kind = "wanderer") {
  const hits = [], stagger = [], met = [], shots = [], launched = [], e = { x: 0, z: 1.6, y: 0, facing: Math.PI, radius: 0.5, hp: 500, maxHp: 500, alive: true, kind: "knight" };
  const enemies = { list: () => [e], stagger: (q, t) => stagger.push(t), launch(q, v) { launched.push(v); }, shove() {}, slow(q, t) { q.slowT = t; }, damage(q, n) { hits.push(n); } };
  const h = createHero({ add() {}, remove() {} }, computeStats({}, [], kind), { next: () => 0.99 }, kind);
  h.projectiles = { fire(o) { shots.push(o); return true; } };
  h.onGuard = (how) => met.push(how);
  h.place(0, 0, 0);
  const run = (t, held = [], pressed = []) => { for (let i = 0; i < Math.round(t * 60); i++) h.update(1 / 60, { move: { x: 0, y: 0 }, held: new Set(held), pressed: new Set(i ? [] : pressed) }, cam, room, enemies, fx); };
  run(0.02);
  return { h, e, run, hits, stagger, met, shots, launched, lost: () => h.stats.maxHp - h.hp };
}

test("counter: a press just before a blow lands takes nothing, staggers the enemy and answers at once", () => {
  for (const [kind, K] of Object.entries(KITS)) {
    const p = duel(kind);
    p.run(0.1, [], ["guard"]); p.h.hit(20, p.e);
    assert.deepEqual([p.lost(), p.met, p.stagger], [0, ["parry"], [GUARD.stagger]], kind);
    p.run(0.02); // no other press
    if (K.counter.shots) assert.equal(p.shots.filter((s) => s.dmg === K.counter.dmg).length, 5, kind);
    else assert.deepEqual(p.hits, [K.counter.dmg], kind);
    if (K.counter.behind) assert.ok(p.h.z > p.e.z, "behind it");
    if (K.counter.slow) assert.equal(p.e.slowT, 3);
    if (K.counter.launch) assert.deepEqual(p.launched, [K.counter.launch]);
    p.run(0.5);
    assert.equal(p.hits.length + p.shots.length, K.counter.shots ? 5 : 1, `${kind}: once`);
  }
});

test("the stance is short, can't be held or mashed, catches a blow from any side, but not a burst from the floor", () => {
  const late = duel();
  late.run(GUARD.window + 0.05, ["guard"], ["guard"]); late.h.hit(20, late.e);
  assert.deepEqual([late.lost(), late.met], [20, []]);
  late.run(0.1, [], ["guard"]); // too soon after a miss
  assert.ok(!late.h.guarding);
  late.run(GUARD.again); late.run(0.05, [], ["guard"]);
  assert.ok(late.h.guarding);
  const b = duel();
  b.run(0.05, [], ["guard"]); b.h.hit(20);
  assert.equal(b.lost(), 20);
  const c = duel();
  c.run(0.05, [], ["guard"]); c.h.hit(20, { ...c.e, z: -3 });
  assert.equal(c.lost(), 0);
});

test("a caught blow leaves the next press ready, and a heavy one is answered harder", () => {
  const p = duel();
  p.run(0.05, [], ["guard"]); p.h.hit(20, p.e); p.run(0.4);
  p.run(0.05, [], ["guard"]); p.h.hit(20, { ...p.e, heavy: true }); p.run(0.02);
  const d = KITS.wanderer.counter.dmg;
  assert.deepEqual([p.lost(), p.hits], [0, [d, d * GUARD.heavy]]);
});

test("no attack and slow steps while the stance is open", () => {
  const p = duel();
  p.run(0.3, ["attack"], ["guard"]);
  assert.equal(p.hits.length, 0);
  assert.equal(p.h.anim.action, "guard");
});

test("a countered shot flies back, twice as hard", () => {
  const p = duel(), shot = { x: 0, z: 0.5, y: 1.2, dx: 0, dz: -1, speed: 12, dmg: 8, from: "enemy", home: 1, slope: 0, t: 1 };
  p.run(0.05, [], ["guard"]);
  assert.equal(p.h.hit(8, shot), true);
  assert.deepEqual([shot.from, shot.dmg, shot.dz, shot.home], ["hero", 16, 1, 0]);
});

// ---- The Martial Artist and the Spear.
test("the Martial Artist: attack out of a dash is a launching uppercut, tapped it is lightning", () => {
  const U = KITS.monk.melee.rising;
  for (const tap of [false, true]) {
    const p = duel("monk");
    p.e.z = 5;
    p.run(0.03, tap ? [] : ["attack"], ["dash"]); // toward it
    p.run(0.02, tap ? [] : ["attack"], tap ? ["attack"] : []);
    p.run(0.35, tap ? [] : ["attack"]);
    assert.equal(p.hits[0], tap ? U.zap : U.dmg, tap ? "tapped" : "held");
    assert.deepEqual(p.launched, [U.v]);
  }
});

test("a blow on something in the air keeps it up", () => {
  const p = duel("monk"), J = KITS.monk.melee.juggle;
  p.e.y = 0.9;
  p.run(0.2, ["attack"]);
  assert.deepEqual([p.hits, p.launched], [[8 * J.mul], [J.v]]);
});

test("being hit costs half the Flow, or none with Unbroken", () => {
  const flow = (boons) => { const p = play("monk", [[0, 1.3]], [[1.2, ["attack"]]], 0, {}, boons), was = p.h.flow; p.h.hit(10); return [was, p.h.flow]; };
  assert.deepEqual(flow([]), [5, 2]);
  assert.deepEqual(flow(["unbroken"]), [5, 5]);
});

test("the Spear's throw: stuck, it can be leapt to or called back, and comes back by itself", () => {
  const K = KITS.spear.skill;
  const go = play("spear", [[3, 0]], [[0.6, [], ["skill"]], [0.6, [], ["skill"]]]);
  assert.ok(go.h.z > 5, `leapt to it (${go.h.z})`); // the wall is 6 m off
  assert.equal(go.h.cooldowns[0] > 0, true, "in hand again");
  const near = play("spear", [[0, 3]], [[0.6, [], ["skill"]], [0.6, [], ["skill"]]]);
  assert.ok(near.hits.some((x) => x[1] === K.rush), "through it on the way");
  const back = play("spear", [[0, 3]], [[0.6, [], ["skill"]], [0.1, ["attack"], ["attack"]]]);
  assert.deepEqual(back.shots.map((s) => s.kind), ["spear", "stuck", "spear"]);
  assert.equal(back.shots[2].dmg, K.back);
  assert.equal(play("spear", [[0, 3]], [[0.4 + K.stay, [], ["skill"]]]).shots.length, 3, "by itself");
});

test("blades clash when a swing and a blow land together", () => {
  const at = (t) => { const p = duel(); p.run(t, ["attack"]); p.h.hit(20, p.e); return [p.met[0], p.lost()]; };
  assert.deepEqual(at(0.17), ["clash", 0]); // the slash hits at 0.18 s
  assert.deepEqual(at(0.05), [undefined, 20]);
});
