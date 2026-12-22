import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { coopScale } from "../src/core/coop.js";
register("./stubs/hooks.mjs", import.meta.url);
const { createEnemies } = await import("../src/game/enemies.js");
const { createRun } = await import("../src/game/run.js");

// game/run.js in node: stub rooms (tests/stubs/runDeps.js), real enemies, heroes that stand where they are put.
const noop = new Proxy({}, { get: (o, k) => o[k] ?? (() => {}) });
const kit = () => ({ group: { add(o) { o.parent = this; } }, enemies: createEnemies({ add() {} }), projectiles: noop, fx: noop, decoys: null });
const mkHero = () => ({ x: 0, y: 0, z: 0, floorY: 0, facing: 0, dead: false, hp: 100, stats: { maxHp: 100 }, kind: "wanderer",
  update() {}, animate() {}, hit() {}, heal() {}, setStats(s) { this.stats = s; }, revive(hp) { this.dead = false; this.hp = hp; },
  place(x, z, f) { this.x = x; this.z = z; this.facing = f; } });
const world = (id) => ({ id, enemies: ["knight"], boss: "hollow_regent" });
const IDLE = { move: { x: 0, y: 0 }, held: new Set(), pressed: new Set() }, CAM = { yaw: 0 };
function setup(n = 2, worlds = [world("a"), world("b")]) {
  const heroes = Array.from({ length: n }, mkHero), kits = heroes.map(kit);
  const run = createRun({ seed: 7, worlds, hero: heroes[0], kits, quality: "low", guests: heroes.slice(1).map((hero, i) => ({ id: `g${i}`, hero, boons: [] })) });
  for (const p of run.players.slice(1)) run.setInput(p.id, IDLE, CAM);
  const tick = (s = 0.1) => run.update(s, IDLE, CAM);
  return { run, heroes, kits, tick };
}
// The door out of a room toward room id `to`.
const doorTo = (run, from, to) => Object.entries(run.rooms[from].doors).find(([, n]) => n === to)[0];
const firstCombat = (run) => Number(Object.values(run.rooms[0].doors).find((n) => run.rooms[n].type === "combat"));
const clearRoom = (run, p, tick) => { const en = run.simOf(p).kit.enemies; for (const e of [...en.list()]) en.kill(e); tick(2); };

test("solo: a fight shuts the doors until its last enemy falls", () => {
  const { run, tick } = setup(1);
  const c = firstCombat(run);
  assert.equal(run.state, "clear");
  assert.ok(run.enterDoor(doorTo(run, 0, c)));
  assert.equal(run.roomId, c);
  assert.equal(run.state, "fight");
  assert.ok(run.room().doors.every((d) => !d.isOpen));
  assert.ok(run.kit.enemies.aliveCount() > 0);
  assert.equal(run.enterDoor(doorTo(run, c, 0)), false);
  clearRoom(run, run.players[0], tick);
  assert.equal(run.state, "clear");
  assert.ok(run.enterDoor(doorTo(run, c, 0)));
});

test("co-op: players walk into rooms of their own, each run by its own kit", () => {
  const { run, heroes, tick } = setup(2);
  const [host, guest] = run.players, c = firstCombat(run);
  heroes[1].place(2, 2, 0);
  run.enterDoor(doorTo(run, 0, c));
  tick();
  assert.equal(run.simOf(host).id, c);
  assert.equal(run.simOf(guest).id, 0); // not pulled along
  assert.deepEqual([heroes[1].x, heroes[1].z], [2, 2]);
  assert.notEqual(run.simOf(host).kit, run.simOf(guest).kit);
  assert.equal(run.sims().length, 2);
  assert.equal(run.state, "fight");
  assert.equal(run.simOf(guest).state, "clear");
});

test("co-op: a teammate who walks into a fight is shut in too, and the fight grows for two", () => {
  const { run, tick } = setup(2);
  const [host, guest] = run.players, c = firstCombat(run);
  run.enterDoor(doorTo(run, 0, c));
  const en = run.kit.enemies, before = en.list().length, hp = en.list()[0].maxHp;
  assert.ok(run.enterDoor(doorTo(run, 0, c), guest));
  assert.equal(run.simOf(guest), run.simOf(host));
  assert.equal(run.sims().length, 1); // the start room closed when its last player left
  assert.ok(en.list().length > before);
  assert.equal(en.list()[0].maxHp, hp * coopScale(2).hpMul);
  assert.equal(run.enterDoor(doorTo(run, c, 0), guest), false);
  clearRoom(run, host, tick);
  assert.ok(run.enterDoor(doorTo(run, c, 0), guest));
});

test("co-op: the rift waits for every living player in the boss room", () => {
  const { run, heroes, tick } = setup(2);
  const [host, guest] = run.players, waits = [];
  run.on("waiting", (id, away) => waits.push([id, away]));
  // The host fights its way to the boss along the shortest path.
  const prev = new Map([[0, null]]);
  for (const id of prev.keys()) for (const n of Object.values(run.rooms[id].doors)) if (!prev.has(n)) prev.set(n, id);
  const boss = run.rooms.find((r) => r.type === "boss").id, path = [];
  for (let id = boss; id !== null; id = prev.get(id)) path.unshift(id);
  for (let i = 1; i < path.length; i++) {
    assert.ok(run.enterDoor(doorTo(run, path[i - 1], path[i])), `door ${i}`);
    if (run.state === "fight") clearRoom(run, host, tick);
  }
  assert.equal(run.state, "boss");
  clearRoom(run, host, tick);
  assert.ok(run.riftOpen);
  heroes[0].place(5, 0); tick(); // step clear of the rift, then into it
  heroes[0].place(0, 0); tick(4);
  assert.equal(run.worldIndex, 0);
  assert.deepEqual(waits[0], ["host", [guest.id]]);
  assert.equal(run.simOf(guest).id, 0);
  heroes[1].dead = true; tick(); // only living players are waited for
  assert.equal(run.worldIndex, 1);
  assert.equal(run.simOf(host), run.simOf(guest));
  assert.equal(heroes[1].dead, false);
});

test("the start room's doors are open, and so are a cleared room's when it is walked back into", () => {
  const { run, tick } = setup(1);
  assert.ok(run.room().doors.every((d) => d.isOpen));
  const c = firstCombat(run);
  run.enterDoor(doorTo(run, 0, c));
  clearRoom(run, run.players[0], tick);
  assert.ok(run.enterDoor(doorTo(run, c, 0)));
  assert.ok(run.enterDoor(doorTo(run, 0, c))); // a fresh sim for the cleared room
  assert.ok(run.room().doors.every((d) => d.isOpen));
});

test("a shove slides an enemy back and a heavy one makes it falter; bosses and golems stand fast", () => {
  const en = createEnemies({ add() {} }), room = { solids: [], doors: [] }, far = { x: 0, z: -30, y: 0, dead: false, stats: { maxHp: 100 } };
  const [k, g, b] = ["knight", "golem", "hollow_regent"].map((q, i) => Object.assign(en.spawn(q, i * 4 - 4, 0), { idle: true }));
  for (const e of [k, g, b]) en.shove(e, 0, 1, 40);
  for (let i = 0; i < 40; i++) en.update(1 / 60, far, room, noop, noop);
  assert.ok(k.z > 0.6 && k.z < 1.6, `knight slid ${k.z}`);
  assert.ok(Math.abs(g.z) < 0.01 && Math.abs(b.z) < 0.01);
  k.idle = false; k.x = 0; k.z = 0;
  en.shove(k, 0, 0.001, 40);
  const x0 = k.z; en.update(1 / 60, { ...far, x: 5, z: 0 }, room, noop, noop);
  assert.equal(k.x, 0); // faltering: no step toward the hero
});

test("a countered enemy stands open; a boss only on every third counter", () => {
  const en = createEnemies({ add() {} });
  const k = en.spawn("knight", 0, 0), b = en.spawn("hollow_regent", 5, 0);
  en.stagger(k, 1.4); en.stagger(b, 1.4); en.stagger(b, 1.4);
  assert.equal(k.falterT, 1.4);
  assert.ok(!(b.falterT > 0));
  en.stagger(b, 1.4);
  assert.ok(b.falterT > 2);
});

test("launched, an enemy hangs helpless, comes down stunned, and only so many blows keep it up; bosses and golems stand", () => {
  const room = { solids: [], doors: [] }, en = createEnemies({ add() {} }), k = en.spawn("knight", 0, 0), far = { x: 0, z: 1.4, y: 0, hp: 1, dead: false, hit(d) { this.t = (this.t ?? 0) + d; } };
  for (const kind of ["golem", "hollow_regent", "bat"]) assert.equal(en.launch(en.spawn(kind, 6, 3), 8), false, kind);
  en.list().splice(1);
  const step = (s) => { let top = 0; for (let i = 0; i < s * 60; i++) { en.update(1 / 60, far, room, noop, noop); top = Math.max(top, k.y); } return top; };
  assert.ok(en.launch(k, 8.2));
  assert.ok(step(0.6) > 1.5);
  for (let i = 0; i < 20; i++) { en.launch(k, 4.2, 7); step(0.1); }
  assert.ok(step(1) >= 0 && k.y === 0, "down in the end");
  assert.equal(far.t ?? 0, 0, "it never got a blow in");
});
