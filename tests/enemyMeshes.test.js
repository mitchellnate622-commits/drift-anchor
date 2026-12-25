import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { crc32 } from "node:zlib";
import { ENEMIES, BOSSES } from "../src/core/combat.js";

// assets/enemies.bin, as tools/blender/build.py packs it (the game reads it in world/enemyMeshes.js).
const raw = readFileSync(new URL("../assets/enemies.bin", import.meta.url)), at0 = 4 + raw.readUInt32LE(0), FILE = JSON.parse(raw.toString("utf8", 4, at0)), HEAD = FILE.kinds;
const PIVOTS = Function(`return ${readFileSync(new URL("../src/world/models.js", import.meta.url), "utf8").match(/ENEMY_PIVOTS = (\{[\s\S]*?\n\})/)[1]}`)();
const pad = (n) => n + (-n & 3);

test("every enemy has a body: its joints all exist, it stands on the floor, and it keeps to a phone's budget", () => {
  assert.deepEqual(Object.keys(HEAD).sort(), [...Object.keys(ENEMIES), ...Object.keys(BOSSES), "maw_segment"].sort());
  for (const [kind, h] of Object.entries(HEAD)) {
    const parts = at0 + h.at + pad(h.v * 6) + pad(h.v * 3) * 2, idx = parts + pad(h.v), used = new Set(raw.subarray(parts, parts + h.v));
    assert.ok(h.i / 3 <= (BOSSES[kind] ? 7500 : 4500), `${kind}: ${h.i / 3} triangles`);
    for (let k = 0; k < h.i; k++) assert.ok(raw.readUInt16LE(idx + k * 2) < h.v, `${kind}: index ${k}`);
    if (kind === "maw_segment") continue;
    assert.deepEqual([...new Set([...used].map((p) => p % 16))].sort((a, b) => a - b), PIVOTS[kind].map((_, i) => i), `${kind}'s joints`);
    assert.ok(h.lo[1] > -0.12 && h.hi[1] < 2.9, `${kind}: ${h.lo[1]} to ${h.hi[1]} m`);
  }
});

test("the loader asks for exactly this file, so no browser pairs new code with an old copy", () => {
  assert.equal(raw.length, at0 + FILE.size);
  assert.ok(readFileSync(new URL("../src/world/enemyMeshes.js", import.meta.url), "utf8").includes(`enemies.bin?v=${crc32(raw).toString(16).padStart(8, "0")}`), "run tools/blender/build.py");
});

test("the biggest crowds stay drawable on a phone: body, outline and shadow", () => {
  const SLOT = Function(`return ${readFileSync(new URL("../src/game/enemies.js", import.meta.url), "utf8").match(/const SLOT = (\{.*?\})/)[1]}`)();
  const slot = (k) => (HEAD[k].i / 3) * (SLOT[k] ?? 1) * 3;
  for (const kind of Object.keys(ENEMIES)) assert.ok(slot(kind) <= 13000, `${kind}: ${slot(kind)} triangles a slot`);
});
