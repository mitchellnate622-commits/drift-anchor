import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { computeStats } from "../src/core/loot.js";
import { KITS } from "../src/core/combat.js";
register("./stubs/hooks.mjs", import.meta.url);
const { createHero } = await import("../src/game/hero.js");

// Reported by players: things that broke the game's balance, played in node with fake enemies that never die.
const fx = new Proxy({}, { get: (o, k) => o[k] ?? (() => {}) }), room = { solids: [], doors: [] }, cam = { yaw: Math.PI, firstPerson: false };
function setup(kind, perks, boons, foes) {
  const list = foes.map(([x, z]) => ({ x, z, y: 0, facing: 0, radius: 0.5, hp: 1e6, maxHp: 1e6, alive: true, immune: false }));
  const enemies = { list: () => list, damage() {} }, shots = [];
  const h = createHero({ add() {}, remove() {} }, computeStats(perks, boons, kind), { next: () => 0.99 }, kind);
  h.projectiles = { fire(o) { shots.push(o); return o; } };
  h.place(0, 0, 0);
  const run = (t, press = () => [], on = ["attack"]) => { for (let i = 0; i < Math.round(t * 60); i++) h.update(1 / 60, { move: { x: 0, y: 0 }, held: new Set(on), pressed: new Set(press(i / 60)) }, cam, room, enemies, fx); };
  return { h, run, shots };
}

test("Leech Thread: half a heart for every 8th enemy defeated, sooner with more stacks, never for a full row", () => {
  const { h } = setup("rogue", { thread: 1 }, [], []);
  h.hp = 40;
  for (let i = 0; i < 7; i++) h.slain();
  assert.equal(h.hp, 40);
  h.slain();
  assert.equal(h.hp, 50);
  h.setStats(computeStats({ thread: 3 }, [], "rogue"));
  for (let i = 0; i < 6; i++) h.slain();
  assert.equal(h.hp, 60);
  assert.equal(computeStats({ thread: 40 }).leechKills, 3);
  h.hp = h.stats.maxHp;
  for (let i = 0; i < 6; i++) h.slain();
  assert.equal(h.hp, 80);
});

test("a hit costs whole halves and buys a moment's mercy", () => {
  const { h, run } = setup("wanderer", {}, [], []);
  h.hit(6); assert.equal(h.hp, 90, "never less than half a heart");
  h.hit(20); assert.equal(h.hp, 90, "nothing hurts right after");
  run(0.75, () => [], []);
  h.hit(20); assert.equal(h.hp, 70);
  run(0.75, () => [], []);
  h.setStats(computeStats({ thick: 1 }));
  h.hit(20); assert.equal(h.hp, 60, "Thick: a big hit costs half a heart less");
  run(0.75, () => [], []);
  h.hit(12); assert.equal(h.hp, 50, "and a small one what it always does");
});

test("the Spear's throw waits as long as Spinning Wall, Aftershock or not, however fast it is pressed", () => {
  assert.equal(KITS.spear.skill.cd, KITS.spear.extra[0].cd);
  for (const boons of [[], ["twin_charge"]]) {
    const { run, shots } = setup("spear", {}, boons, [[0, 30]]);
    run(15, () => ["skill"], []);
    assert.equal(shots.filter((s) => s.kind === "spear" && !s.ghost).length, 2, boons.join());
  }
});
