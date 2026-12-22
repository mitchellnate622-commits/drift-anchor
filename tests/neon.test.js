import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { ENEMIES, BOSSES } from "../src/core/combat.js";
import { MOBS } from "../src/core/bestiary.js";
register("./stubs/hooks.mjs", import.meta.url);
const { createEnemies } = await import("../src/game/enemies.js");
import * as pose from "../src/core/enemyPose.js";

// The Neon Sprawl's enemies and boss, played in node (as verdant.test.js): stub meshes, a bare room, a standing hero.
const room = { solids: [], doors: [] }, fx = new Proxy({}, { get: (o, k) => o[k] ?? (() => {}) });
function setup(kind, x, z, hx = 0, hz = 0) {
  const en = createEnemies({ add() {} });
  const shots = [], hero = { x: hx, z: hz, y: 0, floorY: 0, facing: 0, dead: false, taken: [], hit(n) { this.taken.push(n); return true; } };
  const projectiles = { fire(o) { shots.push(o); return true; } };
  const e = en.spawn(kind, x, z);
  const run = (s) => { for (let i = 0; i < Math.round(s * 60); i++) en.update(1 / 60, hero, room, projectiles, fx); };
  run(0.02);
  // Plays until the enemy is in this state (10 s at most).
  const until = (f) => { for (let i = 0; i < 600 && !f(); i++) run(1 / 60); assert.ok(f(), "it never happened"); };
  return { en, e, hero, shots, run, until };
}

test("the Neon Sprawl's enemies and boss have their Mob Info sheets, and drones come in twos", () => {
  for (const k of ["ganger", "gunner", "drone", "riot", "zero_day"]) assert.equal(MOBS[k].world, "The Neon Sprawl", k);
  const en = createEnemies({ add() {} });
  en.spawnSlot("drone", 0, 0);
  assert.deepEqual(en.list().map((e) => e.kind), ["drone", "drone"]);
});

test("a street blade dashes down its lane: it hits who stays on it once, and misses who steps off after it locks", () => {
  const a = setup("ganger", 0, 3); a.e.cd = 0; // at once, straight down the room
  a.until(() => a.e.state === "recover");
  assert.deepEqual(a.hero.taken, [ENEMIES.ganger.dmg]);
  assert.ok(a.e.z < -1, "it ran on past");
  const b = setup("ganger", 0, 3); b.e.cd = 0;
  b.until(() => b.e.state === "windup" && b.e.t < ENEMIES.ganger.lock);
  b.hero.x = 1.6;
  b.until(() => b.e.state === "recover");
  assert.deepEqual(b.hero.taken, []);
});

test("a gunner aims, then sweeps its burst across you, from the other side the next time; a stun stops it", () => {
  const { en, e, shots, until } = setup("gunner", 0, 4, 0, -2);
  until(() => shots.length === ENEMIES.gunner.n);
  const sweep = () => { const a = shots.map((s) => Math.atan2(s.dx, -s.dz)); return a[0] - a.at(-1); }, first = sweep();
  assert.ok(Math.abs(first) > 0.4 && shots[0].dx * shots.at(-1).dx < 0, "from one side of you to the other");
  shots.length = 0;
  until(() => shots.length === ENEMIES.gunner.n);
  assert.ok(sweep() * first < 0);
  shots.length = 0;
  until(() => e.state === "aim");
  en.hold(e, 1);
  assert.notEqual(e.state, "aim");
  assert.equal(shots.length, 0);
});

test("a drone fires down its lane from up high, then hangs low; a jump clears the beam", () => {
  const { e, hero, run, until } = setup("drone", 0, 4);
  e.cd = 1.6; run(1.5); // before its first shot
  assert.ok(e.y > 1.4 && e.flying);
  until(() => e.state === "recover");
  assert.deepEqual(hero.taken, [ENEMIES.drone.dmg]);
  run(0.8);
  assert.ok(e.y < 0.5, `low while it cools: ${e.y}`);
  hero.y = 1.5;
  until(() => e.state === "windup"); until(() => e.state === "recover");
  assert.equal(hero.taken.length, 1);
});

test("a riot unit's shield takes hits from the front, breaks and leaves it dazed; its back is open", () => {
  const { en, e, hero } = setup("riot", 0, 3), S = ENEMIES.riot.shield;
  e.facing = Math.PI; // facing the hero
  en.damage(e, S - 5);
  assert.equal(e.hp, e.maxHp);
  hero.z = 6; // behind it
  en.damage(e, 10);
  assert.equal(e.hp, e.maxHp - 10);
  hero.z = 0;
  en.damage(e, 10); // breaks the shield; the rest of the hit is spent on it
  assert.equal(e.hp, e.maxHp - 10);
  assert.ok(e.broken && e.falterT >= ENEMIES.riot.dazed);
  en.damage(e, 10);
  assert.equal(e.hp, e.maxHp - 20);
});

const Z = BOSSES.zero_day;
function boss(d, moves) { const s = setup("zero_day", 0, d); Object.assign(s.e, { moveCd: 0, sweepCd: 99, moves: moves - 1 }); s.run(0.03); return s; }

test("Zero-Day flash steps three times along its lanes", () => {
  const { e, hero, until } = boss(-4.4, 3); // up close the fourth move is the flash steps
  assert.equal(e.seq, Z.moves.flash);
  until(() => e.state === "recover");
  assert.equal(hero.taken.length, 3);
  assert.ok(hero.taken.every((n) => n === Z.moves.flash[0].lane.dmg));
});

test("Zero-Day's laser sweeps across you once, a jump clears it, and it overheats after", () => {
  const { e, hero, until } = boss(4, 1);
  assert.equal(e.seq, Z.moves.laser);
  const side = e.side;
  until(() => e.falterT > 0);
  assert.deepEqual(hero.taken, [Z.laser.dmg]);
  assert.ok(e.falterT > 2, "dazed");
  const b = boss(4, 1);
  b.hero.y = 1.5;
  b.until(() => b.e.falterT > 0);
  assert.deepEqual(b.hero.taken, []);
  assert.equal(b.e.side, side);
});

test("Zero-Day calls drones at half its health, and then its laser comes back the other way", () => {
  const { en, e, hero, run } = setup("zero_day", 0, 4);
  hero.hit = () => true;
  en.damage(e, Z.hp * 0.55);
  assert.equal(en.list().filter((q) => q.kind === "drone").length, 2);
  e.falterT = 0; e.staggerT = 0; e.seq = null; e.state = "move";
  Object.assign(e, { moveCd: 0, sweepCd: 99, moves: 0, x: 0, z: 4 });
  run(0.03);
  assert.equal(e.seq, Z.moves.laser2);
});

test("Zero-Day shows its whole move list even to a hero who never leaves its side", () => {
  const { e, run } = setup("zero_day", 0, 2), seen = new Set();
  for (let i = 0; i < 40 * 60; i++) { run(1 / 60); if (e.seq) seen.add(Object.keys(Z.moves).find((k) => Z.moves[k] === e.seq)); }
  for (const k of ["cuts", "combo", "laser", "shock", "flash"]) assert.ok(seen.has(k), k);
});

test("co-op: a fallen enemy lies in one of the two poses, about as often each, then bursts; alone it crumbles as before", () => {
  const { enemyPose, ACTIONS, LIE } = pose, seen = { [ACTIONS.flop]: 0, [ACTIONS.curl]: 0 }, out = [0, 0, 0, 0];
  for (let i = 0; i < 400; i++) {
    const { en, e } = setup("goblin", 0, 4);
    en.lying = true;
    en.damage(e, 9999);
    enemyPose(e, 1, out);
    seen[out[1]]++;
  }
  assert.ok(Math.abs(seen[ACTIONS.flop] - 200) < 70 && seen[ACTIONS.flop] + seen[ACTIONS.curl] === 400, JSON.stringify(seen));
  const co = setup("goblin", 0, 4), alone = setup("goblin", 0, 4);
  co.en.lying = true;
  for (const s of [co, alone]) { s.en.damage(s.e, 9999); s.run(0.5); }
  assert.equal(co.en.list().length, 1);
  assert.equal(alone.en.list().length, 0);
  co.run(LIE - 0.4);
  assert.equal(co.en.list().length, 0);
});
