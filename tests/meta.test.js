import { test } from "node:test";
import assert from "node:assert/strict";
import { UNLOCKS, MOTE_DROPS, buy } from "../src/core/meta.js";
import { defaultSave } from "../src/core/save.js";

test("constants", () => {
  assert.deepEqual(UNLOCKS.map((u) => u.id), ["vitality", "second_dash", "deep_pool"]);
  assert.equal(MOTE_DROPS.boss, 40);
});

test("buy deducts and records", () => {
  const s = { ...defaultSave(), motes: 50 };
  const r = buy(s, "vitality");
  assert.equal(r.ok, true);
  assert.equal(r.save.motes, 20);
  assert.deepEqual(r.save.unlocks, ["vitality"]);
  assert.equal(s.motes, 50);
  assert.deepEqual(s.unlocks, []);
});

test("buy refuses when short or already owned", () => {
  const s = { ...defaultSave(), motes: 10 };
  const short = buy(s, "vitality");
  assert.equal(short.ok, false);
  assert.equal(short.save, s);
  const o = { ...defaultSave(), motes: 100, unlocks: ["vitality"] };
  const owned = buy(o, "vitality");
  assert.equal(owned.ok, false);
  assert.equal(owned.save, o);
  assert.equal(buy(o, "nope").ok, false);
});
