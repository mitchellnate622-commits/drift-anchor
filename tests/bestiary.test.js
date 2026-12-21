import { test } from "node:test";
import assert from "node:assert/strict";
import { MOBS, MOB_IDS, recordKill } from "../src/core/bestiary.js";
import { ENEMIES, BOSSES } from "../src/core/combat.js";
import { migrate, defaultSave } from "../src/core/save.js";

test("every enemy and boss has a full Mob Info sheet", () => {
  assert.deepEqual([...MOB_IDS].sort(), [...Object.keys(ENEMIES), ...Object.keys(BOSSES)].sort());
  for (const [id, m] of Object.entries(MOBS)) {
    assert.ok(m.name && m.world && m.lore && m.tips.length, id);
    for (const k of ["hp", "dmg", "spd"]) assert.ok(Number.isInteger(m[k]) && m[k] >= 1 && m[k] <= 5, `${id} ${k}`);
  }
});

test("recordKill counts defeats and reports only the first as new", () => {
  const book = {};
  assert.equal(recordKill(book, "bat"), true);
  assert.equal(recordKill(book, "bat"), false);
  assert.equal(recordKill(book, "nope"), false);
  assert.deepEqual(book, { bat: 2 });
});

test("the save keeps a clean bestiary", () => {
  assert.deepEqual(defaultSave().bestiary, {});
  assert.deepEqual(migrate({ version: 2, bestiary: { knight: 3, bat: "2", bogus: 9, archer: -1, deep_maw: 0 } }).bestiary, { knight: 3, bat: 2 });
  assert.deepEqual(migrate({ version: 2, bestiary: ["knight"] }).bestiary, {});
});
