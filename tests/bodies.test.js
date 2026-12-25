import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { crc32, gunzipSync } from "node:zlib";
import { ENEMIES, BOSSES, KIT_IDS } from "../src/core/combat.js";
import { COLORS } from "../src/core/colors.js";

// assets/*.bin, as tools/blender/build.py packs them (the game reads them in world/bodies.js).
const file = (f) => readFileSync(new URL(`../${f}`, import.meta.url)), text = (f) => file(f).toString("utf8");
function load(name) {
  const zip = file(`assets/${name}`), raw = gunzipSync(zip), start = 4 + raw.readUInt32LE(0), head = JSON.parse(raw.toString("utf8", 4, start));
  return { zip, raw, start, ...head };
}
const E = load("enemies.bin"), H = load("heroes.bin"), models = text("src/world/models.js");
const PIVOTS = Function(`return ${models.match(/ENEMY_PIVOTS = (\{[\s\S]*?\n\})/)[1]}`)();
const pad = (n) => n + (-n & 3);
const indexed = (raw, at, i, v, what) => { for (let k = 0; k < i; k++) assert.ok(raw.readUInt16LE(at + k * 2) < v, `${what}: index ${k}`); };

test("the loader asks for exactly these files, so no browser pairs new code with an old copy", () => {
  for (const [name, f] of [["enemies.bin", E], ["heroes.bin", H]]) {
    assert.equal(f.raw.length, f.start + f.size);
    assert.ok(text("src/world/bodies.js").includes(`${name}?v=${crc32(f.zip).toString(16).padStart(8, "0")}`), "run tools/blender/build.py");
  }
});

test("every enemy has a body: its joints all exist, it stands on the floor, and it keeps to a phone's budget", () => {
  assert.deepEqual(Object.keys(E.kinds).sort(), [...Object.keys(ENEMIES), ...Object.keys(BOSSES), "maw_segment"].sort());
  for (const [kind, h] of Object.entries(E.kinds)) {
    const parts = E.start + h.at + pad(h.v * 6) + pad(h.v * 3) * 2, used = new Set(E.raw.subarray(parts, parts + h.v));
    assert.ok(h.i / 3 <= (BOSSES[kind] ? 7500 : 4500), `${kind}: ${h.i / 3} triangles`);
    indexed(E.raw, parts + pad(h.v), h.i, h.v, kind);
    if (kind === "maw_segment") continue;
    assert.deepEqual([...new Set([...used].map((p) => p % 16))].sort((a, b) => a - b), PIVOTS[kind].map((_, i) => i), `${kind}'s joints`);
    assert.ok(h.lo[1] > -0.12 && h.hi[1] < 2.9, `${kind}: ${h.lo[1]} to ${h.hi[1]} m`);
  }
});

test("the biggest crowds stay drawable on a phone: body, outline and shadow", () => {
  const SLOT = Function(`return ${text("src/game/enemies.js").match(/const SLOT = (\{.*?\})/)[1]}`)();
  const slot = (k) => (E.kinds[k].i / 3) * (SLOT[k] ?? 1) * 3;
  for (const kind of Object.keys(ENEMIES)) assert.ok(slot(kind) <= 13000, `${kind}: ${slot(kind)} triangles a slot`);
});

test("every hero has a body on the rig's joints, soles on the floor, and every palette still finds the colours it swaps", () => {
  const JOINTS = ["hips", "spine", "head", "scarf", "coat", "blade", "main", "alt", ...["l", "r"].flatMap((s) => ["Arm", "Fore", "Thigh", "Shin"].map((j) => s + j))];
  assert.deepEqual(Object.keys(H.kinds), KIT_IDS);
  for (const [kind, { pal, parts }] of Object.entries(H.kinds)) {
    for (const form of parts.some((p) => p.j.startsWith("b_")) ? ["m_", "b_"] : [""]) { // the most drawn at once
      const tris = parts.filter((p) => !/^[mb]_/.test(p.j) || p.j.startsWith(form)).reduce((n, p) => n + p.i / 3, 0);
      assert.ok(tris <= 11000, `${kind} ${form}: ${tris} triangles`);
      for (const limb of JOINTS.slice(-8)) { // the dash's afterimage has all of its limbs
        const p = parts.find((q) => !q.m && q.j === form + limb), a = H.start + p.at + pad(p.v * 6) + pad(p.v * 3);
        const y = [...Array(p.v).keys()].filter((k) => H.raw[a + k * 4 + 3]).map((k) => H.raw.readInt16LE(H.start + p.at + k * 6 + 2)); // over the box, -32768 to 32767
        assert.ok(Math.max(...y) - Math.min(...y) > 0.7 * 65535, `${kind} ${form}${limb}: most of it is missing from the afterimage`);
      }
    }
    for (const p of parts) {
      assert.ok(JOINTS.includes(p.j.replace(/^[mb]_/, "")), `${kind}: ${p.j}`);
      const a = H.start + p.at + pad(p.v * 6) + pad(p.v * 3);
      indexed(H.raw, a + p.v * 4, p.i, p.v, `${kind} ${p.j}`);
      if (!p.m) for (let k = 0; k < p.v; k++) assert.ok(H.raw[a + k * 4] < pal.length, `${kind} ${p.j}: palette`);
      if (p.j.endsWith("Shin") && !p.m) assert.ok(Math.abs(p.lo[1] + 0.48) < 0.01, `${kind} ${p.j}: the sole at ${p.lo[1]}`); // models.js bootLow
    }
    for (const c of COLORS[kind]) for (const from of Object.keys(c.map ?? {})) assert.ok(pal.includes(from), `${kind} ${c.name}: no ${from} on the body`);
  }
});
