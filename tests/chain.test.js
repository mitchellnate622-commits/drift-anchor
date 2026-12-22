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

test("later worlds are harder: +1 enemy and +25% health per world after the first", () => {
  assert.deepEqual(worldScale(0), { extra: 0, hpMul: 1, dmgMul: 1 });
  assert.deepEqual(worldScale(1), { extra: 1, hpMul: 1.25, dmgMul: 1 });
  assert.deepEqual(worldScale(2), { extra: 2, hpMul: 1.5, dmgMul: 1 });
});

test("Endless past the third world: enemies hit harder too, and rooms stop filling up", () => {
  let last = worldScale(2);
  for (let w = 3; w < 12; w++) {
    const s = worldScale(w);
    assert.ok(s.hpMul > last.hpMul && s.dmgMul > last.dmgMul, `world ${w + 1}`);
    assert.equal(s.extra, Math.min(4, w));
    last = s;
  }
});

test("tokens over a chained run: rooms, +5 per boss, +3 for a win", () => {
  assert.deepEqual(runTokensChain({ rooms: 9, bosses: 2, won: true }), { total: 22, rooms: 9, boss: 10, win: 3 });
  assert.deepEqual(runTokensChain({ rooms: 4, bosses: 0, won: false }), { total: 4, rooms: 4, boss: 0, win: 0 });
});
