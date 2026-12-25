import { KIT_IDS } from "../src/core/combat.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { LUCKY_FREE, MOTE_DROPS, ROOM_CLEAR_MOTES, ALTAR, RARITY_PRICE, MAX_BOONS, BOONS, cacheMotes, perkPrice, rerollCost, rollOffers, runTokens, pickBoon, bargain, copiesOf, OFFERS, boonsFor, switchHero } from "../src/core/meta.js";
import { PERKS } from "../src/core/loot.js";
import { defaultSave } from "../src/core/save.js";
import { createRng } from "../src/core/rng.js";

test("constants", () => {
  assert.deepEqual(MOTE_DROPS, { knight: 3, gargoyle: 2, archer: 2, burrower: 3, shardling: 2, bat: 1, goblin: 2, mage: 2, golem: 4, beetle: 1, ganger: 3, gunner: 2, drone: 1, riot: 4, husk: 2, listener: 4, puffer: 3, scavenger: 3, boss: 15 });
  assert.equal(ROOM_CLEAR_MOTES, 4);
  assert.deepEqual(ALTAR, { hp: 20, motes: 15 });
  assert.deepEqual(RARITY_PRICE, { common: 8, rare: 13 });
  assert.equal(MAX_BOONS, 2);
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

test("rollOffers: length n, keeps slots, deterministic; repeats allowed", () => {
  let repeats = 0;
  for (let s = 0; s < 300; s++) {
    const r = rollOffers(createRng(s), 3);
    assert.equal(r.length, 3);
    assert.ok(r.every((id) => PERKS.some((p) => p.id === id)));
    if (new Set(r).size < 3) repeats++;
    const k = rollOffers(createRng(s), 3, [null, "ember", null]);
    assert.equal(k[1], "ember"); assert.ok(k.every(Boolean));
  }
  assert.ok(repeats > 0, "some rolls repeat a perk");
  assert.deepEqual(rollOffers(createRng(7), 4), rollOffers(createRng(7), 4));
  assert.equal(OFFERS, 3); // Lucky Coin no longer adds a 4th offer
});

test("Seer's Lens is once-only: at most one per roll, never once owned", () => {
  let seen = 0;
  for (let s = 0; s < 300; s++) {
    const r = rollOffers(createRng(s), 4);
    const n = r.filter((id) => id === "seer").length;
    assert.ok(n <= 1, `seed ${s}: ${n} lenses`);
    seen += n;
    assert.ok(!rollOffers(createRng(s), 4, [], { seer: 1 }).includes("seer"));
    assert.ok(!rollOffers(createRng(s), 3, ["seer", null, null]).slice(1).includes("seer"), "kept one, none added");
  }
  assert.ok(seen > 0, "it is offered");
});

test("repeat bargains: 2 on offer -25%, 3 on offer -50%", () => {
  assert.equal(bargain(1), 1); assert.equal(bargain(2), 0.75); assert.equal(bargain(3), 0.5);
  assert.equal(perkPrice("whetstone", 0, 2), 6);
  assert.equal(perkPrice("reach", 2, 3), Math.round(13 * 1.3 * 0.5));
  assert.equal(copiesOf(["a", "a", "b"], "a"), 2);
  assert.equal(copiesOf(["a", null, "b"], "c"), 0);
});

test("runTokens", () => {
  assert.deepEqual(runTokens({ rooms: 7, boss: true, won: true }), { total: 15, rooms: 7, boss: 5, win: 3 });
  assert.equal(runTokens({ rooms: 0, boss: false, won: false }).total, 0);
  assert.equal(runTokens({ rooms: 4, boss: false, won: false }).total, 4);
});

test("pickBoon rules", () => {
  const s = { ...defaultSave(), tokens: 25 };
  const a = pickBoon(s, "second_anchor");
  assert.equal(a.ok, true); assert.equal(a.save.tokens, 15); assert.deepEqual(a.save.boons, ["second_anchor"]);
  assert.equal(s.tokens, 25); assert.deepEqual(s.boons, []);
  const b = pickBoon(a.save, "rift_wings");
  assert.equal(b.ok, true); assert.equal(b.save.tokens, 5);
  const c = pickBoon(b.save, "bulwark");
  assert.equal(c.ok, false); assert.equal(c.save, b.save);
  const u = pickBoon(b.save, "second_anchor");
  assert.equal(u.ok, true); assert.equal(u.save.tokens, 15); assert.deepEqual(u.save.boons, ["rift_wings"]);
  assert.equal(b.save.tokens, 5);
  const poor = { ...defaultSave(), tokens: 9 };
  assert.equal(pickBoon(poor, "echo_step").ok, false);
  assert.equal(pickBoon(s, "head_start").ok, false, "a removed boon can't be picked");
  assert.equal(pickBoon(s, "nope").ok, false);
});

test("a hero's own perks are offered to that hero only", () => {
  const seen = new Set();
  for (let s = 0; s < 300; s++) for (const id of rollOffers(createRng(s), 3, [], {}, "mage")) seen.add(PERKS.find((p) => p.id === id).kit);
  assert.deepEqual([...seen].sort(), ["mage", undefined].sort());
});

test("each hero has one boon of its own: only that hero can pick it, and switching hero hands it back", () => {
  for (const k of KIT_IDS) assert.deepEqual([boonsFor(k).length, BOONS.filter((b) => b.kit === k).length], [k === "arsonist" ? 12 : 13, 1], k); // his weapon burns already
  const s = { ...defaultSave(), hero: "mage", tokens: 25 };
  assert.equal(pickBoon(s, "ricochet").ok, false);
  const got = pickBoon(pickBoon(s, "prism").save, "bulwark").save;
  const as = switchHero(got, "archer");
  assert.deepEqual([as.hero, as.boons, as.tokens, got.tokens], ["archer", ["bulwark"], 15, 5]);
  assert.deepEqual(switchHero(got, "mage"), got);
  const lit = switchHero({ ...s, boons: ["ember_blade", "bulwark"] }, "arsonist");
  assert.deepEqual([lit.boons, lit.tokens], [["bulwark"], 35], "and what does nothing for the new hero");
});

test("the boons for everyone, each 10 tokens, each changing how a run plays", () => {
  assert.deepEqual(BOONS.filter((b) => !b.kit).map((b) => b.id), ["second_anchor", "twin_step", "thunder_rite", "lucky_coin", "rift_wings", "ember_blade", "echo_step", "bulwark", "glass_cannon", "meteor_fall", "reaper", "overcharge"]);
  assert.ok(BOONS.every((b) => b.cost === 10 && b.name && b.text));
});

test("Mote Magnet: +25% Motes from kills a stack; a boss pays 15, and later worlds pay more", async () => {
  const { moteDrop } = await import("../src/core/meta.js");
  assert.equal(moteDrop("knight", { moteMul: 0 }), 3);
  assert.equal(moteDrop("knight", { moteMul: 0.5 }), 4.5);
  assert.equal(moteDrop("boss", { moteMul: 0 }), 15);
  assert.equal(moteDrop("bat", { moteMul: 0.25 }, 2), 2.5);
});

test("Lucky Coin: 1 in 3 perks bought come free", () => { assert.equal(LUCKY_FREE, 1 / 3); });

test("a favored perk turns up about four times as often, more for each time favored", () => {
  const rate = (favor) => { let n = 0; for (let s = 0; s < 6000; s++) if (rollOffers(createRng(s), 1, [], {}, "mage", favor)[0] === "thick") n++; return n / 6000; };
  const plain = rate({}), once = rate({ thick: 1 }), twice = rate({ thick: 2 });
  assert.ok(once / plain > 3.2 && once / plain < 5.5, `${plain} -> ${once}`);
  assert.ok(twice > once * 1.4, `${once} -> ${twice}`);
  assert.deepEqual(rollOffers(createRng(5), 3, [], {}, "mage", {}), rollOffers(createRng(5), 3, [], {}, "mage"));
  for (let s = 0; s < 200; s++) assert.ok(!rollOffers(createRng(s), 3, [], { seer: 1 }, "mage", { seer: 2 }).includes("seer"), "an owned once-only perk stays out");
});
