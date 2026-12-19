import { test } from "node:test";
import assert from "node:assert/strict";
import { MOTE_DROPS, ROOM_CLEAR_MOTES, ALTAR, RARITY_PRICE, MAX_BOONS, BOONS, cacheMotes, perkPrice, rerollCost, rollOffers, runTokens, pickBoon } from "../src/core/meta.js";
import { PERKS } from "../src/core/loot.js";
import { defaultSave } from "../src/core/save.js";
import { createRng } from "../src/core/rng.js";

test("constants", () => {
  assert.deepEqual(MOTE_DROPS, { knight: 3, gargoyle: 2, archer: 2, boss: 0 });
  assert.equal(ROOM_CLEAR_MOTES, 4);
  assert.deepEqual(ALTAR, { hp: 20, motes: 15 });
  assert.deepEqual(RARITY_PRICE, { common: 8, rare: 13 });
  assert.equal(MAX_BOONS, 2);
  assert.deepEqual(BOONS.map((b) => [b.id, b.cost]), [["second_anchor", 6], ["twin_step", 5], ["thunder_rite", 6], ["head_start", 3], ["iron_coat", 4], ["lucky_coin", 4]]);
  for (const b of BOONS) assert.ok(b.name && b.text);
});

test("cacheMotes", () => { assert.equal(cacheMotes(2), 16); assert.equal(cacheMotes(0), 10); });

test("perkPrice scales with perks bought", () => {
  assert.equal(perkPrice("whetstone", 0), 8);
  assert.equal(perkPrice("ember", 0), 13);
  assert.equal(perkPrice("whetstone", 2), 10);
  assert.equal(perkPrice("ember", 2), 17);
});

test("rerollCost", () => {
  assert.deepEqual([0, 1, 2].map((u) => rerollCost(u)), [3, 5, 7]);
  assert.deepEqual([0, 1].map((u) => rerollCost(u, true)), [0, 5]);
});

test("rollOffers: distinct, length n, keeps slots, deterministic", () => {
  for (let s = 0; s < 30; s++) {
    const r = rollOffers(createRng(s), 4);
    assert.equal(r.length, 4); assert.equal(new Set(r).size, 4);
    assert.ok(r.every((id) => PERKS.some((p) => p.id === id)));
    const k = rollOffers(createRng(s), 4, [null, "ember", null, "ward"]);
    assert.equal(k[1], "ember"); assert.equal(k[3], "ward");
    assert.equal(new Set(k).size, 4); assert.ok(k.every(Boolean));
  }
  assert.deepEqual(rollOffers(createRng(7), 5), rollOffers(createRng(7), 5));
  assert.deepEqual(rollOffers(createRng(1), 4, ["ember"]).slice(0, 1), ["ember"]);
  assert.equal(rollOffers(createRng(1), 5, ["ember", null, null, null]).length, 5);
});

test("runTokens", () => {
  assert.deepEqual(runTokens({ rooms: 7, boss: true, won: true }), { total: 15, rooms: 7, boss: 5, win: 3 });
  assert.equal(runTokens({ rooms: 0, boss: false, won: false }).total, 0);
  assert.equal(runTokens({ rooms: 4, boss: false, won: false }).total, 4);
});

test("pickBoon rules", () => {
  const s = { ...defaultSave(), tokens: 12 };
  const a = pickBoon(s, "second_anchor");
  assert.equal(a.ok, true); assert.equal(a.save.tokens, 6); assert.deepEqual(a.save.boons, ["second_anchor"]);
  assert.equal(s.tokens, 12); assert.deepEqual(s.boons, []);
  const b = pickBoon(a.save, "head_start");
  assert.equal(b.ok, true); assert.equal(b.save.tokens, 3);
  const c = pickBoon(b.save, "iron_coat");
  assert.equal(c.ok, false); assert.equal(c.save, b.save);
  const u = pickBoon(b.save, "second_anchor");
  assert.equal(u.ok, true); assert.equal(u.save.tokens, 9); assert.deepEqual(u.save.boons, ["head_start"]);
  assert.equal(b.save.tokens, 3);
  const poor = { ...defaultSave(), tokens: 2 };
  assert.equal(pickBoon(poor, "head_start").ok, false);
  assert.equal(pickBoon(s, "nope").ok, false);
});
