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
// Health won back in 3 s of Ball Lightning among three enemies.
function healed(stacks) {
  const { h, run } = setup("mage", { thread: stacks }, [], [[0, 2], [1, 2], [-1, 2]]);
  let sum = 0;
  const heal = h.heal;
  h.heal = (n) => { sum += n; heal(n); };
  h.hp = 1;
  run(3, (t) => (t === 0 ? ["skill3"] : []));
  return sum;
}

test("Leech Thread: many small hits can't outheal a fight, and more stacks still help", () => {
  const one = healed(1), five = healed(5);
  assert.ok(one >= 2 && one <= 7, `1 stack: ${one}`);
  assert.ok(five > one && five <= 14, `5 stacks: ${five}`);
});

test("the Spear's throw waits as long as Spinning Wall, Aftershock or not, however fast it is pressed", () => {
  assert.equal(KITS.spear.skill.cd, KITS.spear.extra[0].cd);
  for (const boons of [[], ["twin_charge"]]) {
    const { run, shots } = setup("spear", {}, boons, [[0, 30]]);
    run(15, () => ["skill"], []);
    assert.equal(shots.filter((s) => s.kind === "spear" && !s.ghost).length, 2, boons.join());
  }
});
