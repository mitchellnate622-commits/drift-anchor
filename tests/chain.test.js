import { test } from "node:test";
import assert from "node:assert/strict";
import { worldOrder, worldScale, runTokensChain } from "../src/core/chain.js";

test("worldOrder: every run goes Keep, Hollow Deep, Verdant Ruin", () => {
  assert.deepEqual(worldOrder(["medieval", "caves", "ruin"]), ["medieval", "caves", "ruin"]);
  assert.deepEqual(worldOrder(["medieval", "caves", "ruin"], null), ["medieval", "caves", "ruin"]);
});

test("worldOrder: a forced first world leads, the rest keep their order; an unknown one is ignored", () => {
  assert.deepEqual(worldOrder(["medieval", "caves", "ruin"], "ruin"), ["ruin", "medieval", "caves"]);
  assert.deepEqual(worldOrder(["medieval", "caves"], "nope"), ["medieval", "caves"]);
});

test("later worlds are harder: +1 enemy and +25% health per world after the first; damage and Motes rise 15%", () => {
  assert.deepEqual(worldScale(0), { extra: 0, hpMul: 1, dmgMul: 1, motes: 1 });
  assert.deepEqual(worldScale(1), { extra: 1, hpMul: 1.25, dmgMul: 1.15, motes: 1.15 });
  assert.deepEqual(worldScale(3), { extra: 3, hpMul: 1.75, dmgMul: 1.45, motes: 1.45 });
});

test("Endless past the fourth world: damage keeps rising at the same rate, and rooms stop filling up; health never compounds", () => {
  let last = worldScale(3);
  assert.ok(worldScale(29).hpMul < 13);
  for (let w = 4; w < 12; w++) {
    const s = worldScale(w);
    assert.ok(s.hpMul > last.hpMul && s.dmgMul > last.dmgMul, `world ${w + 1}`);
    assert.equal(s.dmgMul, 1 + 0.15 * w);
    assert.equal(s.extra, Math.min(4, w));
    last = s;
  }
});

test("tokens over a chained run: rooms, +5 per boss, +3 for a win", () => {
  assert.deepEqual(runTokensChain({ rooms: 9, bosses: 2, won: true }), { total: 22, rooms: 9, boss: 10, win: 3 });
  assert.deepEqual(runTokensChain({ rooms: 4, bosses: 0, won: false }), { total: 4, rooms: 4, boss: 0, win: 0 });
});
