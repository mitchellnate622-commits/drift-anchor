import test from "node:test";
import assert from "node:assert/strict";
import { createRng } from "../src/core/rng.js";
import { generateFloor } from "../src/core/floorgen.js";

const OPP = { n: "s", s: "n", e: "w", w: "e" };
const floor = (seed) => generateFloor(createRng(seed));
function bfs(f) {
  const dist = new Map([[f.startId, 0]]);
  for (const id of dist.keys())
    for (const n of Object.values(f.rooms[id].doors)) if (!dist.has(n)) dist.set(n, dist.get(id) + 1);
  return dist;
}
const seeds = Array.from({ length: 500 }, (_, i) => i + 1);

test("rng is deterministic and in range", () => {
  const a = createRng(7), b = createRng(7);
  for (let i = 0; i < 50; i++) {
    const x = a.next();
    assert.equal(x, b.next());
    assert.ok(x >= 0 && x < 1);
  }
  const r = createRng(1);
  for (let i = 0; i < 200; i++) { const v = r.int(2, 4); assert.ok(v >= 2 && v <= 4); }
  const arr = [1, 2, 3, 4];
  assert.deepEqual(createRng(3).shuffle(arr).sort(), arr);
  assert.deepEqual(arr, [1, 2, 3, 4]);
});

test("same seed gives same floor", () => {
  assert.deepEqual(floor(42), floor(42));
});

test("floor has 8 rooms with one each of start, treasure, shrine and boss, plus 4 combat rooms", () => {
  for (const s of seeds) {
    const f = floor(s);
    const c = {};
    for (const r of f.rooms) c[r.type] = (c[r.type] || 0) + 1;
    assert.deepEqual(c, { start: 1, treasure: 1, shrine: 1, boss: 1, combat: 4 }, `seed ${s}`);
    assert.equal(f.rooms.length, 8);
    assert.equal(f.rooms[f.startId].type, "start");
    assert.equal(f.rooms[f.bossId].type, "boss");
  }
});

test("every room is reachable from start", () => {
  for (const s of seeds) assert.equal(bfs(floor(s)).size, 8, `seed ${s}`);
});

test("doors are symmetric", () => {
  for (const s of seeds)
    for (const a of floor(s).rooms)
      for (const [d, id] of Object.entries(a.doors)) assert.equal(floor(s).rooms[id].doors[OPP[d]], a.id);
});

test("boss room has exactly one door, and it leads to a combat room", () => {
  for (const s of seeds) {
    const f = floor(s);
    const ids = Object.values(f.rooms[f.bossId].doors);
    assert.equal(ids.length, 1);
    assert.equal(f.rooms[ids[0]].type, "combat");
  }
});

test("boss is the farthest room from start by BFS", () => {
  for (const s of seeds) {
    const f = floor(s), d = bfs(f);
    for (const r of f.rooms) if (r.id !== f.bossId) assert.ok(d.get(r.id) < d.get(f.bossId), `seed ${s}`);
  }
});

test("no two rooms share a grid cell", () => {
  for (const s of seeds) {
    const cells = floor(s).rooms.map((r) => `${r.gx},${r.gy}`);
    assert.equal(new Set(cells).size, cells.length);
  }
});
