import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { computeStats } from "../src/core/loot.js";
import { KITS } from "../src/core/combat.js";
register("./stubs/hooks.mjs", import.meta.url);
const { createHero } = await import("../src/game/hero.js");

// The skills beyond each hero's first (combat.js extra), played in node with fake enemies.
const fx = new Proxy({}, { get: (o, k) => o[k] ?? (() => {}) }), room = { solids: [], doors: [] }, cam = { yaw: Math.PI, firstPerson: false };
function setup(kind, foes, mortal = false) {
  const hits = [], shots = [], held = [], ghosts = [];
  const list = foes.map(([x, z, more]) => ({ x, z, y: 0, facing: 0, radius: 0.5, hp: 500, maxHp: 500, alive: true, immune: false, ...more }));
  const enemies = { list: () => list, shove() {}, slow() {}, stagger() {}, launch(e) { e.up = 1; }, puppet: false, hold(e, t) { held.push([list.indexOf(e), t]); }, damage(e, n, burn) { hits.push([list.indexOf(e), n, !!burn]); if (mortal && (e.hp -= n) <= 0) e.alive = false; } };
  const h = createHero({ add() {}, remove() {} }, computeStats({}, [], kind), { next: () => 0.99 }, kind);
  h.projectiles = { fire(o) { shots.push(o); return o; } };
  h.onEcho = (...a) => ghosts.push(a);
  h.place(0, 0, 0); // facing +z
  const run = (t, pressed = [], on = [], move = { x: 0, y: 0 }) => { for (let i = 0; i < Math.round(t * 60); i++) h.update(1 / 60, { move, held: new Set(on), pressed: new Set(i ? [] : pressed) }, cam, room, enemies, fx); };
  return { h, hits, shots, held, ghosts, list, run };
}

test("heroes have as many skills as fit them: the Samurai one, the Rogue and the Mage three", () => {
  assert.deepEqual(Object.fromEntries(Object.values(KITS).map((k) => [k.id, 1 + k.extra.length])),
    { wanderer: 2, archer: 2, rogue: 3, spear: 2, monk: 2, marksman: 2, samurai: 1, mage: 3, cyborg: 3, wolf: 2, parasite: 2, arsonist: 2, bomber: 3 });
  const s = setup("samurai", [[0, 1.5]]);
  s.run(1, ["skill2", "skill3"]); // no such skills
  assert.equal(s.hits.length, 0);
  assert.equal(s.h.cooldowns.length, 1);
});

test("Anchorfall leaps onto a far enemy and slams; nothing hits the Wanderer on the way", () => {
  const { h, hits, run } = setup("wanderer", [[0, 6], [0, 30]]);
  run(0.3, ["skill2"]);
  assert.ok(h.y > 0.5 && !hits.length);
  h.hit(50);
  assert.equal(h.hp, 100);
  run(0.6);
  assert.deepEqual(hits, [[0, 35, false]]);
  assert.ok(h.z > 4 && h.y === 0);
  assert.ok(h.cooldowns[1] > 8 && h.cooldowns[0] <= 0, "a cooldown of its own");
});

test("a Binding Arrow ties whoever stands near, holds them, and passes on a third of what one is dealt", () => {
  const { h, hits, held, shots, list, run } = setup("archer", [[0, 6], [1, 7], [-2, 6], [0, -9]]);
  run(0.3, ["skill2"]);
  const a = shots[0];
  assert.ok(a.dx === 0 && a.dz === 1, "at the nearest");
  a.hit(list[0], { x: 0, z: 6, dx: 0, dz: 1 });
  assert.deepEqual([hits.map((x) => x.slice(0, 2)), held], [[[0, 18], [1, 18], [2, 18]], [[0, 1.5], [1, 1.5], [2, 1.5]]]);
});

test("Shadow Double leaves a ghost, makes every hit a backstab and bursts at the end", () => {
  const { hits, ghosts, run } = setup("rogue", [[0, 1.3, { facing: Math.PI }]]); // facing the Rogue
  run(0.5, ["skill2"], ["attack"]);
  assert.equal(ghosts.length, 1);
  assert.equal(hits[0][1], 12);
  run(1.7);
  assert.equal(hits.at(-1)[1], 30);
});

test("Silent Step slips through a line; each is cut a breath later", () => {
  const { h, hits, run } = setup("rogue", [[0, 2], [0.5, 4], [5, 2]]);
  run(0.3, ["skill3"]);
  assert.ok(h.z > 5.5 && !hits.length);
  run(0.5);
  assert.deepEqual(hits.map((x) => x.slice(0, 2)), [[0, 30], [1, 30]]);
});

test("Spinning Wall cuts all round while the Spear walks, and turns shots back", () => {
  const { h, hits, list, run } = setup("spear", [[0, 1.5], [0, -1.5]]);
  run(0.5, ["skill2"], [], { x: 1, y: 0 });
  assert.ok(Math.abs(h.x) > 1, "walking");
  const shot = { from: "enemy", x: 0, z: 1, y: 1.2, dx: 0, dz: -1, speed: 10, dmg: 8, slope: 0 };
  assert.equal(h.hit(8, shot), true);
  assert.equal(shot.from, "hero");
  assert.equal(h.hp, h.stats.maxHp);
  run(1);
  assert.equal(hits.filter(([i]) => i === 0).length >= 3, true);
  assert.ok(list.every((e) => e.up || Math.hypot(e.x - h.x, e.z - h.z) > 3), "the last cut throws them up");
});

test("Dragon Kick flies into an enemy and throws it up; pressed again, the Martial Artist slams down on it", () => {
  const K = KITS.monk.skill, { h, hits, list, run } = setup("monk", [[0, 7], [0.8, 7.3], [0, -7]]);
  run(0.1, ["skill"]); h.hit(30);
  assert.deepEqual([h.hp, hits.length], [h.stats.maxHp, 0], "nothing hits him on the way");
  run(0.4);
  assert.ok(h.z > 4.5);
  assert.deepEqual(hits.map((x) => x.slice(0, 2)), [[0, K.dmg], [1, K.dmg]]);
  assert.ok(list[0].up && h.flow === 1);
  assert.equal(h.cooldowns[0], 0, "ready for the second");
  run(0.7, ["skill"]);
  assert.deepEqual(hits.slice(2).map((x) => x[1]), [K.star.dmg, K.star.dmg]);
  assert.ok(h.cooldowns[0] > 4);
  const late = setup("monk", [[0, 5]]);
  late.run(2.2, ["skill"]); late.run(1, ["skill"]);
  assert.equal(late.hits.length, 1, "too late");
});

test("Hundred Fists: ten blows and one for each Flow it spends, all held fast, then the one that sends them flying", () => {
  const K = KITS.monk.extra[0], { h, hits, held, run } = setup("monk", [[0, 2], [0.5, 2], [0, -2]]);
  run(1.5, ["skill2"]);
  const on = (i) => hits.filter((x) => x[0] === i).map((x) => x[1]);
  assert.deepEqual(on(0), [...Array(K.n).fill(K.dmg), K.last]);
  assert.deepEqual([on(1).length, on(2).length, held.length], [K.n + 1, 0, 2 * K.n]);
  const f = setup("monk", [[0, 1.3]]);
  f.run(1.2, [], ["attack"]); f.run(0.3);
  const flow = f.h.flow, n = f.hits.length;
  f.run(2, ["skill2"]);
  assert.ok(flow >= 3);
  assert.deepEqual([f.hits.length - n, f.h.flow], [K.n + 1 + flow, 0]);
  assert.ok(h.z < 2.5);
});

test("Deadeye shares its shots out among everyone ahead, however wide apart", () => {
  const { hits, run } = setup("marksman", [[3, 2], [-3, 2]]);
  run(1.2, ["skill"]);
  assert.deepEqual([0, 1].map((i) => hits.filter((x) => x[0] === i).length), [2, 2]);
});

test("what was thrown does nothing once its thrower has gone to another room", () => {
  const { h, hits, shots, run } = setup("bomber", [[0, 5]]);
  run(0.6, [], ["attack"]);
  const elsewhere = { solids: [], doors: [] }, still = { move: { x: 0, y: 0 }, held: new Set(), pressed: new Set() };
  h.update(1 / 60, still, cam, elsewhere, { list: () => [], damage() { throw new Error("hurt someone here"); } }, fx);
  shots[0].land({ x: 0, z: 5, dx: 0, dz: 1 });
  assert.equal(hits.length, 0);
});

test("Point Blank flings back what is ahead and throws the Marksman the other way", () => {
  const { h, hits, held, run } = setup("marksman", [[0, 3], [0, -3], [0, 8]]);
  run(0.5, ["skill2"]);
  assert.deepEqual([hits.map((x) => x.slice(0, 2)), held], [[[0, 30]], [[0, 0.8]]]);
  assert.ok(h.z < -3.5, `${h.z}`);
});

test("the Parasite's arm strikes by itself, even on the run; its tendrils stab three at a time", () => {
  const M = KITS.parasite.melee.lash, { hits, run } = setup("parasite", [[0, 3], [0, 9]]);
  run(1.5, [], [], { x: 0.1, y: 0 });
  assert.deepEqual(hits, [[0, M.dmg, false], [0, M.dmg, false]]);
  const t = setup("parasite", [[3, 0], [-3, 0], [0, -3], [0, 4], [0, 9]]);
  t.run(0.5, ["skill2"]);
  assert.equal(t.hits.filter((x) => x[0] < 3 && x[1] === 7).length >= 3, true);
  assert.ok(!t.hits.some((x) => x[0] === 4));
  t.run(6);
  const n = t.hits.filter((x) => x[0] === 1).length;
  t.run(1);
  assert.ok(t.hits.filter((x) => x[0] === 1).length <= n, "gone after 5 s");
});

test("Devour drags its prey in and bites, three times as hard when it is nearly dead; a kill feeds the Parasite", () => {
  const K = KITS.parasite.skill, bites = (s) => s.hits.filter((x) => x[1] >= K.dmg).map((x) => x.slice(0, 2));
  const a = setup("parasite", [[0, 6], [0.5, 6]]);
  a.run(0.6, ["skill"]);
  assert.deepEqual(bites(a), [[0, K.dmg]]);
  assert.ok(a.list[0].z < 2.5 && a.list[1].z === 6);
  const low = setup("parasite", [[0, 6, { hp: 100 }]]);
  low.h.hp = 50;
  low.run(0.6, ["skill"]);
  assert.deepEqual([bites(low), low.h.hp], [[[0, K.dmg * 3]], 50], "it lives: no meal");
  const boss = setup("parasite", [[0, 5, { kind: "golem" }]]);
  boss.run(0.6, ["skill"]);
  assert.ok(boss.h.z > 2 && boss.list[0].z === 5, "too heavy: he goes to it");
  const many = setup("parasite", [[0, 6], [0.5, 6], [-0.5, 6]]);
  many.h.setStats(computeStats({}, ["many_mouths"], "parasite"));
  many.run(0.6, ["skill"]);
  assert.equal(bites(many).length, 3);
});

test("a kill by the bite gives half a heart back", () => {
  const s = setup("parasite", [[0, 4, { hp: 10 }]], true);
  s.h.hp = 50;
  s.run(0.6, ["skill"]);
  assert.deepEqual([s.list[0].alive, s.h.hp], [false, 60]);
});

test("the Arsonist's jet burns everything in its cone, not behind a wall", () => {
  const S = KITS.arsonist.shot, foes = [[0, 3], [1, 4], [0, 7], [0, -2]], { hits, run } = setup("arsonist", foes);
  run(1, [], ["attack"]);
  assert.ok(hits.length >= 8 && hits.every((x) => x[0] < 2 && x[1] === S.dmg && x[2]), JSON.stringify(hits));
  room.solids.push({ x0: -2, x1: 2, z0: 1, z1: 1.5 });
  try { const w = setup("arsonist", foes); w.run(1, [], ["attack"]); assert.equal(w.hits.length, 0); } finally { room.solids.length = 0; }
});

test("a Molotov leaves a pool that burns for 5 s; Flashpoint bursts whoever is alight", () => {
  const K = KITS.arsonist.skill, { hits, run } = setup("arsonist", [[0, 5], [1.5, 5], [0, -5], [0, 5, { flying: true, y: 2 }]]);
  run(0.4, ["skill"]);
  assert.equal(hits.length, 0, "still in the air");
  run(0.35);
  assert.deepEqual(hits.map((x) => x.slice(1)), [[14, true], [14, true], [14, true]]);
  hits.length = 0;
  run(7);
  assert.deepEqual([hits.filter((x) => x[0] === 0).length, hits.some((x) => x[0] > 1)], [K.time / K.every, false], "nothing on the wing, nothing outside");
  const f = setup("arsonist", [[0, 5, { burnT: 2 }], [1, 5], [0, 9]]);
  f.run(0.5, ["skill2"]);
  assert.deepEqual(f.hits, [[0, 30, true], [1, 12, true]]);
});

test("Wildfire: what dies burning sets its neighbours alight", () => {
  const { h, hits, run } = setup("arsonist", [[0, 5], [0, 12]]);
  h.setStats(computeStats({}, ["wildfire"], "arsonist"));
  run(0.05);
  h.slain({ x: 0, z: 3, burning: false }); assert.equal(hits.length, 0);
  h.slain({ x: 0, z: 3, burning: true });
  assert.deepEqual(hits, [[0, 5, true]]);
});

test("the Bomber's bombs land on the enemy ahead and burst round it, twice with Bouncing Bombs", () => {
  const S = KITS.bomber.shot;
  for (const boons of [[], ["bouncing"]]) {
    const { h, hits, shots, run } = setup("bomber", [[0, 6], [1.2, 6], [0, -3]]);
    h.setStats(computeStats({}, boons, "bomber"));
    run(0.6, [], ["attack"]);
    const b = shots[0], d = Math.hypot(b.dx, b.dz);
    assert.ok(Math.abs(d - 6) < 0.2 && b.g > 0);
    b.land({ x: 0, z: 6, dx: 0, dz: 1 });
    run(0.5);
    assert.deepEqual(hits.map((x) => x[1]).sort((a, b) => b - a), boons.length ? [S.dmg, S.dmg, S.dmg / 2, S.dmg / 2] : [S.dmg, S.dmg]);
  }
});

test("a Satchel Charge goes off when pressed again, and throws the Bomber up unhurt", () => {
  const K = KITS.bomber.skill, far = setup("bomber", [[0, 6], [2, 6]]);
  far.run(1, ["skill"]);
  assert.equal(far.hits.length, 0);
  assert.equal(far.h.cooldowns[0], 0);
  far.run(0.1, ["skill"]);
  assert.deepEqual([far.hits.map((x) => x[1]), far.h.y], [[K.dmg, K.dmg], 0]);
  const near = setup("bomber", []);
  near.run(0.6, ["skill"]); near.run(0.4, ["skill"]);
  assert.ok(near.h.y > 1.5 && near.h.hp === near.h.stats.maxHp);
  const eager = setup("bomber", [[0, 6]]);
  eager.run(0.2, ["skill"]); eager.run(0.6, ["skill"]);
  assert.equal(eager.hits.length, 1, "pressed while it flies, it goes off as it lands");
  const down = setup("bomber", []);
  down.run(0.7, ["skill"]);
  const shot = down.shots.at(-1);
  down.h.hit(1000); down.h.hp = 0; down.h.hit(1000);
  assert.deepEqual([down.h.dead, shot.t], [true, 99], "gone with its owner");
  const left = setup("bomber", [[0, 6]]);
  left.run(6, ["skill"]);
  assert.equal(left.hits.length, 1, "left alone it goes off by itself");
});

test("Minefield lays five that burst under the first to touch them; the Big One takes its time", () => {
  const { hits, shots, list, run } = setup("bomber", [[0, 2.4], [0, 7]]);
  run(0.1, ["skill2"]);
  assert.equal(shots.length, 5);
  assert.ok(shots.every((m) => m.kind === "mine" && m.speed === 0 && !m.pierce && Math.abs(Math.hypot(m.x, m.z) - 2.3) < 0.01));
  shots[0].hit(list[0], { x: 0, z: 2.3, dx: 0, dz: 1 });
  assert.deepEqual(hits, [[0, 24, false]]);
  const big = setup("bomber", [[0, 6], [3.5, 6]]);
  big.run(1.7, ["skill3"]); assert.equal(big.hits.length, 0);
  big.run(0.4); assert.deepEqual(big.hits.map((x) => x[1]), [80, 80]);
});

test("after the beast comes a rest, longer the longer it was out, however many Long Moons", () => {
  const share = (perks, boons) => { // of a minute of nothing but fighting, how much as the beast
    const { h, run } = setup("wolf", [[0, 1.5, { hp: 1e9, maxHp: 1e9 }]]);
    h.setStats(computeStats(perks, boons, "wolf"));
    let beast = 0;
    for (let i = 0; i < 600; i++) { run(0.1, h.rage >= 100 ? ["skill2"] : [], ["attack"]); if (h.beastT > 0) beast++; }
    return beast / 600;
  };
  const plain = share({}, []), all = share({ long_moon: 5, bloodlust: 5 }, ["moonborn"]);
  assert.ok(all > plain && all < 0.65, `${plain} ${all}`);
});

test("Flame Step burns what it passes through; again, it swaps back and both ends burst", () => {
  const { h, hits, run } = setup("mage", [[0, -3], [0, -6.5], [1.5, 0], [6, 6]]);
  run(0.3, ["skill2"], [], { x: 0, y: 1 }); // the camera looks along -z... whichever way, it goes 6 m
  const far = Math.hypot(h.x, h.z);
  assert.ok(far > 5, `${far}`);
  assert.equal(h.cooldowns[1], 0, "ready to swap back");
  const n = hits.length;
  run(0.3, ["skill2"]);
  assert.ok(Math.hypot(h.x, h.z) < 0.7, "back at the flame");
  assert.ok(hits.slice(n).some(([i, d, burn]) => i === 2 && d === 34 && burn), JSON.stringify(hits));
  assert.ok(h.cooldowns[1] > 6);
  const { hits: left, run: wait } = setup("mage", [[2.5, 0]]);
  wait(4.4, ["skill2"], [], { x: 0, y: 1 });
  assert.deepEqual(left, [[0, 34, true]], "left alone it bursts by itself");
});

test("Ball Lightning strikes two at a time", () => {
  const b = setup("mage", [[0, 3], [2, 3], [-2, 4], [0, 20]]);
  b.run(3.2, ["skill3"]);
  assert.ok(b.hits.length >= 14 && b.hits.every(([i, n]) => i < 3 && n === 7), JSON.stringify(b.hits));
});

test("the Cyborg: the last cut jumps on, Overclock slows the room and hastens him, the beam goes through, the wire reels in", () => {
  const cut = setup("cyborg", [[0, 1.4], [3, 3]]);
  cut.run(2, [], ["attack"]);
  assert.deepEqual(cut.hits.slice(0, 5).map((x) => x.slice(0, 2)), [[0, 9], [0, 9], [0, 10], [0, 18], [1, 9]]);
  const blows = (press) => { const s = setup("cyborg", [[0, 1.4]]); s.run(0.1, press); s.hits.length = 0; s.run(2, [], ["attack"]); return s.hits.length; };
  assert.ok(blows(["skill"]) > blows([]), "faster while it lasts");
  const beam = setup("cyborg", [[0, 3], [0, 5.5], [3, 3]]);
  beam.run(0.6, ["skill2"]);
  assert.deepEqual(beam.hits.map((x) => x.slice(0, 2)), [[0, 42], [1, 42]]);
  assert.ok(beam.h.z < 0, "the kick");
  const wire = setup("cyborg", [[0, 5], [1, 5]]);
  wire.run(0.6, ["skill3"]);
  assert.ok(wire.list.every((e) => Math.hypot(e.x, e.z) < 2) && wire.hits.length === 2 && wire.h.z === 0);
  const heavy = setup("cyborg", [[0, 5, { kind: "golem" }]]);
  heavy.run(0.6, ["skill3"]);
  assert.ok(heavy.h.z > 2.5 && heavy.list[0].z === 5, "it reels him in instead");
});

test("the Werewolf rushes from enemy to enemy; a full Rage meter lets the beast out for a while", () => {
  const { h, hits, run } = setup("wolf", [[0, 4.5], [0, 8]]);
  run(0.5, [], ["attack"]);
  assert.ok(h.z > 2, "each strike leaps at the enemy");
  assert.equal(hits[0]?.[1], 7);
  assert.ok(h.rage > 0 && h.meter.v === h.rage && !h.meter.beast);
  run(0.1, ["skill2"]);
  assert.equal(h.beastT, 0, "not before it is full");
  const was = h.rage;
  h.hit(10);
  assert.ok(h.rage > was && h.cooldowns[1] > 0);
  h.rage = 100;
  assert.equal(h.cooldowns[1], 0);
  run(0.7, ["skill2"]);
  assert.ok(h.beastT > 8 && h.rage === 0 && h.meter.beast);
  hits.length = 0; h.hp = 50;
  run(1.2, [], ["attack"]);
  assert.ok(hits.length && hits.every((x) => x[1] === 11 || x[1] === 21), JSON.stringify(hits)); // half again as hard
  assert.equal(h.hp, 50);
  h.slain();
  assert.equal(h.hp, 60, "it feeds on what it defeats");
  h.hit(20);
  assert.equal(h.hp, 50, "a big hit costs it half");
  run(10);
  assert.equal(h.beastT, 0);
  h.reset(computeStats({}, [], "wolf"));
  assert.deepEqual([h.rage, h.beastT], [0, 0]);
});

test("Maul: a low rush, untouchable on the way; five bites and a throw; when the prey dies, on to the next", () => {
  const { h, hits, run } = setup("wolf", [[0, 5.5]]);
  run(0.1, ["skill"]);
  h.hit(30);
  assert.ok(h.hp === 100 && h.y === 0 && h.z > 1.5, "along the ground, no leap");
  run(1.2);
  assert.deepEqual(hits.map((x) => x[1]), [6, 6, 6, 6, 6, 14]);
  assert.equal(h.rage, 10);
  const two = setup("wolf", [[0, 3], [1.5, 4.5]]);
  two.run(0.3, ["skill"]);
  assert.ok(two.hits.length >= 1 && two.hits.every((x) => x[0] === 0));
  two.list[0].alive = false;
  two.run(1.2);
  assert.equal(two.hits.at(-1)[0], 1);
  assert.equal(two.hits.length, 6);
  const none = setup("wolf", []);
  none.run(0.5, ["skill"]);
  assert.ok(none.h.z > 3 && none.h.cooldowns[0] > 5);
});

test("Maul: claws while it tears; a wall in the way or being revived ends it", () => {
  const seen = new Set(), a = setup("wolf", [[0, 4]]);
  for (let i = 0; i < 50; i++) { a.run(1 / 60, i ? [] : ["skill"]); if (a.hits.length > 1 && a.hits.length < 6) seen.add(a.h.anim.action); }
  assert.deepEqual([...seen], ["swing"]);
  const b = setup("wolf", [[0, 5.5]]);
  room.solids.push({ x0: -3, x1: 3, z0: 2, z1: 3 });
  b.run(0.4, ["skill"]);
  room.solids.length = 0;
  assert.equal(b.hits.length, 0);
  b.run(0.5, [], [], { x: 0, y: -1 });
  assert.ok(b.h.z < 1.4, `free to walk off: ${b.h.z}`);
  const c = setup("wolf", [[0, 5]]);
  c.run(0.35, ["skill"]);
  c.h.dead = true; c.run(0.1); c.h.revive(50); c.list[0].z = -5;
  const z = c.h.z, n = c.hits.length;
  c.run(1);
  assert.ok(Math.abs(c.h.z - z) < 0.01 && c.hits.length === n);
});

test("Overcharge: every skill holds two charges, for no health", () => {
  const { h, run } = setup("cyborg", [[0, 6]]);
  h.setStats(computeStats({}, ["overcharge"], "cyborg"));
  const hp = h.hp;
  run(0.8, ["skill2"]);
  assert.equal(h.cooldowns[1], 0, "one charge left");
  run(0.8, ["skill2"]);
  assert.ok(h.cooldowns[1] > 3.5 && h.cooldowns[1] < 5.6, `${h.cooldowns[1]}`);
  const c = h.cooldowns[1];
  run(0.8, ["skill2"]);
  assert.ok(h.cooldowns[1] < c, "no third");
  assert.equal(h.hp, hp);
  // One skill never blocks another's second charge, and a second Gravity Well waits for the first to burst.
  const y = setup("cyborg", [[0, 6]]), m = setup("mage", [[0, 5]]);
  y.h.setStats(computeStats({}, ["overcharge"], "cyborg")); m.h.setStats(computeStats({}, ["overcharge"], "mage"));
  y.run(1, ["skill2"]); y.run(0.45, ["skill3"]);
  const beams = y.hits.filter((x) => x[1] === 42).length;
  y.run(0.8, ["skill2"]);
  assert.equal(y.hits.filter((x) => x[1] === 42).length, beams + 1);
  m.run(0.7, ["skill"]);
  assert.ok(m.h.cooldowns[0] > 0, "still pulling");
  m.run(0.6, ["skill"]);
  assert.equal(m.h.cooldowns[0], 0);
  m.run(1.5, ["skill"]);
  assert.equal(m.hits.filter((x) => x[1] === 40).length, 2);
});

test("Thunder Rite: a hero keeps every skill, and each one also calls lightning on the 3 nearest", () => {
  const { h, hits, held, run } = setup("mage", [[0, 9], [2, 9], [-2, 9], [0, 11.9]]);
  h.setStats(computeStats({}, ["thunder_rite"], "mage"));
  run(0.3, ["skill"]);
  assert.deepEqual(hits.map((x) => x.slice(0, 2)), [[0, 20], [1, 20], [2, 20]]);
  assert.deepEqual(held.map((x) => x[1]), [0.5, 0.5, 0.5]);
  run(1.2);
  assert.ok(hits.some((x) => x[1] === 40), "Gravity Well still bursts");
  hits.length = 0;
  run(0.3, ["skill3"]);
  assert.equal(hits.filter((x) => x[1] === 20).length, 3);
});
