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
const E = load("enemies.bin"), H = load("heroes.bin"), W = load("props.bin"), models = text("src/world/models.js");
const PIVOTS = Function(`return ${models.match(/ENEMY_PIVOTS = (\{[\s\S]*?\n\})/)[1]}`)();
const pad = (n) => n + (-n & 3);
const indexed = (raw, at, i, v, what) => { for (let k = 0; k < i; k++) assert.ok(raw.readUInt16LE(at + k * 2) < v, `${what}: index ${k}`); };

test("the loader asks for exactly these files, so no browser pairs new code with an old copy", () => {
  for (const [name, f] of [["enemies.bin", E], ["heroes.bin", H], ["props.bin", W]]) {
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
  const JOINTS = ["hips", "spine", "head", "scarf", "coat", "blade", "main", "alt", "back", ...["l", "r"].flatMap((s) => ["Arm", "Fore", "Thigh", "Shin"].map((j) => s + j))];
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

test("the worlds' pieces: each one a room asks for exists, and none is left over", () => {
  const src = ["world/room", "world/medieval", "world/caves", "world/ruin", "world/neon", "world/apocalypse", "game/hub"].map((f) => text(`src/${f}.js`)).join("\n"), names = Object.keys(W.kinds);
  const asked = new Set([...src.matchAll(/["`]([a-z]+(?:_[a-z0-9]+)*(?:_\$\{.*?\}(?:_[a-z]+)?)?)["`]/g)].map((m) => m[1].replace(/\$\{.*\}/, "*")));
  const used = (n) => [...asked].some((a) => new RegExp(`^${a.replace("*", "[0-9]")}(_[lr])?$`).test(n));
  assert.deepEqual(names.filter((n) => !used(n)), []);
  for (const m of src.matchAll(/put\("([a-z0-9_]+)"/g)) assert.ok(names.includes(m[1]), m[1]);
  for (const m of src.matchAll(/(?:put|piece)\((?:\w+, )?`([a-z_]+)\$\{[^`]*\}([a-z_]*)`/g)) assert.ok(names.includes(`${m[1]}0${m[2]}`), m[0]);
});

test("the worlds' pieces keep to their place: floors under the warnings, cover as big as what stops a hero, budgets kept", () => {
  const box = (n) => { const p = W.kinds[n].parts, at = (k, f, i) => f(...p.map((q) => q[k][i])); return [0, 1, 2].map((i) => [at("lo", Math.min, i), at("hi", Math.max, i)]); };
  for (const [name, { pal, parts }] of Object.entries(W.kinds)) {
    const tris = parts.reduce((n, p) => n + p.i / 3, 0);
    assert.ok(tris <= (name === "isle" ? 4500 : 1500), `${name}: ${tris} triangles`);
    for (const p of parts) {
      const a = W.start + p.at + pad(p.v * 6) + pad(p.v * 3);
      indexed(W.raw, a + p.v * 4, p.i, p.v, name);
      for (let k = 0; k < p.v; k++) assert.ok(W.raw[a + k * 4] < pal.length, `${name}: palette`);
    }
    if (/_(floor|slab|flag|ring|pebbles|rim)(_|$)/.test(name) && name !== "flower_ring") assert.ok(box(name)[1][1] <= 0.03, `${name} stands ${box(name)[1][1]} m high: warnings are drawn from 0.035 up`);
  }
  // [what a hero bumps into: half width, height, half depth] of what one can jump onto
  for (const [n, hw, h, hd] of [["crate", 0.45, 0.9, 0.45], ["barrel", 0.45, 0.9, 0.45], ["keep_block", 0.6, 1.1, 0.6], ["keep_lowwall", 0.25, 1, 1.5], ["stump", 0.5, 0.85, 0.5], ["ruin_column", 1.1, 0.7, 0.35], ["tech_crate", 0.55, 0.8, 0.5], ["car_0", 1.25, 0.84, 0.58], ["wreck_0", 1.25, 0.84, 0.58], ["wreck_1", 1.25, 0.84, 0.58], ["supply_crate", 0.55, 0.8, 0.5]]) {
    const [x, y, z] = box(n);
    assert.ok(Math.abs(y[1] - h) < 0.14, `${n} is ${y[1]} m high, stood on at ${h}`);
    assert.ok(x[1] - x[0] > hw * 1.6 && z[1] - z[0] > hd * 1.6, `${n}: ${x} ${z}`);
  }
});
