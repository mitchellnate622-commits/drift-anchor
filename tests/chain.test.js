import { test } from "node:test";
import assert from "node:assert/strict";
import { worldOrder, worldScale, runTokensChain } from "../src/core/chain.js";
import { createRng } from "../src/core/rng.js";

test("worldOrder: a deterministic shuffle of every world, both orders turn up", () => {
  const ids = ["medieval", "caves"], seen = new Set();
  for (let s = 0; s < 50; s++) {
    const o = worldOrder(createRng(s), ids);
    assert.deepEqual([...o].sort(), [...ids].sort());
    assert.deepEqual(worldOrder(createRng(s), ids), o);
    seen.add(o.join());
  }
  assert.equal(seen.size, 2);
});

test("worldOrder: a forced first world leads; an unknown one is ignored", () => {
  for (let s = 0; s < 10; s++) {
    assert.equal(worldOrder(createRng(s), ["medieval", "caves", "x"], "caves")[0], "caves");
    assert.equal(worldOrder(createRng(s), ["medieval", "caves"], "nope").length, 2);
  }
});

test("later worlds are harder: +1 enemy and +25% health per world after the first", () => {
  assert.deepEqual(worldScale(0), { extra: 0, hpMul: 1 });
  assert.deepEqual(worldScale(1), { extra: 1, hpMul: 1.25 });
  assert.deepEqual(worldScale(2), { extra: 2, hpMul: 1.5 });
});

test("tokens over a chained run: rooms, +5 per boss, +3 for a win", () => {
  assert.deepEqual(runTokensChain({ rooms: 9, bosses: 2, won: true }), { total: 22, rooms: 9, boss: 10, win: 3 });
  assert.deepEqual(runTokensChain({ rooms: 4, bosses: 0, won: false }), { total: 4, rooms: 4, boss: 0, win: 0 });
});
