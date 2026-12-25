import { test } from "node:test";
import assert from "node:assert/strict";
import { heartHalves, heartText, hitCost, halvesUp } from "../src/core/hearts.js";
import { KITS } from "../src/core/combat.js";
import { computeStats } from "../src/core/loot.js";

test("a row of hearts, full, half or empty; a living hero never shows an empty row", () => {
  assert.deepEqual(heartHalves(100, 100), [2, 2, 2, 2, 2]);
  assert.deepEqual(heartHalves(90, 100), [2, 2, 2, 2, 1]);
  assert.deepEqual(heartHalves(1, 60), [1, 0, 0]);
  assert.deepEqual(heartHalves(-5, 40), [0, 0]);
  assert.deepEqual(heartHalves(70, 40), [2, 2]);
});

test("every hero has whole hearts, with Glass Cannon and Ward Locket too", () => {
  for (const k in KITS) for (const [p, b] of [[{}, []], [{ ward: 1 }, []], [{}, ["glass_cannon"]]]) {
    const { maxHp } = computeStats(p, b, k);
    assert.ok(maxHp >= 40 && maxHp % 20 === 0, `${k}: ${maxHp}`);
  }
});

test("costs and words", () => {
  assert.deepEqual([1, 14, 15, 24, 25].map((d) => hitCost(d)), [10, 10, 20, 20, 30]);
  assert.deepEqual([10, 20, 30].map((d) => hitCost(d, true)), [10, 10, 20]);
  assert.equal(halvesUp(36), 40);
  assert.deepEqual([10, 20, 30, 40].map(heartText), ["half a heart", "1 heart", "1\u00bd hearts", "2 hearts"]);
});
