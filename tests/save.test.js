import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultSave, migrate, createStore, SAVE_VERSION } from "../src/core/save.js";

const memLocal = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)), m };
};
const fakeDb = (initial) => {
  const docs = new Map(initial ? Object.entries(initial) : []);
  const paths = [];
  return {
    docs, paths,
    doc: (p) => ({
      get: async () => { paths.push(p); const d = docs.get(p); return { exists: d !== undefined, data: () => Object.freeze({ ...d }) }; },
      set: async (o) => { docs.set(p, o); },
    }),
  };
};

test("migrate repairs garbage", () => {
  for (const raw of [null, "x", { version: 0, motes: "7" }, { motes: -5, unlocks: "a" }]) {
    const s = migrate(raw);
    assert.equal(s.version, SAVE_VERSION);
    assert.ok(Number.isInteger(s.motes) && s.motes >= 0);
    assert.ok(Array.isArray(s.unlocks));
  }
  assert.equal(migrate({ motes: "7" }).motes, 7);
  assert.equal(migrate({ motes: -5 }).motes, 0);
  assert.deepEqual(migrate({ unlocks: ["vitality", "bogus", "vitality"] }).unlocks, ["vitality"]);
  const st = migrate({ settings: { quality: "ultra", sens: 99, sound: "y", perf: 1, view: "side" } }).settings;
  assert.deepEqual(st, { quality: null, sens: 3, sound: true, perf: false, view: "third" });
});

test("migrate keeps good data", () => {
  const good = { version: 1, motes: 12, unlocks: ["deep_pool"], runs: 4, wins: 1,
    settings: { quality: "high", sens: 1.5, sound: false, perf: true, view: "top" } };
  assert.deepEqual(migrate(good), good);
});

test("save store falls back when db is null", async () => {
  const local = memLocal();
  const store = createStore({ getDb: async () => null, getUserId: async () => "u1", local });
  const s = { ...defaultSave(), motes: 5, runs: 2 };
  await store.save(s);
  assert.ok(local.m.has("drift-anchor-save"));
  assert.deepEqual(await store.load(), s);
});

test("load does not wait for slow db", async () => {
  const local = memLocal();
  local.setItem("drift-anchor-save", JSON.stringify({ ...defaultSave(), motes: 3 }));
  const store = createStore({ getDb: () => new Promise(() => {}), getUserId: async () => "u1", local, timeoutMs: 100 });
  const t = Date.now();
  const s = await store.load();
  assert.ok(Date.now() - t < 150);
  assert.equal(s.motes, 3);
});

test("store prefers db", async () => {
  const local = memLocal();
  local.setItem("drift-anchor-save", JSON.stringify({ ...defaultSave(), motes: 3 }));
  const db = fakeDb({ "data/users/u1/profile": { ...defaultSave(), motes: 9 } });
  const store = createStore({ getDb: async () => db, getUserId: async () => "u1", local });
  assert.equal((await store.load()).motes, 9);
  assert.deepEqual(db.paths, ["data/users/u1/profile"]);
});

test("higher runs wins, ties go to db", async () => {
  const local = memLocal();
  local.setItem("drift-anchor-save", JSON.stringify({ ...defaultSave(), motes: 3, runs: 5 }));
  const db = fakeDb({ "data/users/u1/profile": { ...defaultSave(), motes: 9, runs: 2 } });
  const store = createStore({ getDb: async () => db, getUserId: async () => "u1", local });
  assert.equal((await store.load()).motes, 3);
});

test("local throwing is tolerated", async () => {
  const local = { getItem() { throw new Error("x"); }, setItem() { throw new Error("y"); } };
  const store = createStore({ getDb: async () => null, getUserId: async () => null, local });
  assert.deepEqual(await store.load(), defaultSave());
  await store.save(defaultSave());
});

test("db writes: one in flight, latest queued wins, errors warned once", async () => {
  const writes = [];
  let release;
  const gate = new Promise((r) => (release = r));
  const db = { doc: () => ({ get: async () => ({ exists: false, data: () => ({}) }), set: async (o) => { writes.push(o.motes); await gate; } }) };
  const store = createStore({ getDb: async () => db, getUserId: async () => "u1", local: null });
  await store.save({ ...defaultSave(), motes: 1 });
  await store.save({ ...defaultSave(), motes: 2 });
  await store.save({ ...defaultSave(), motes: 3 });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(writes, [1]);
  release();
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(writes, [1, 3]);

  const warns = [];
  const w = console.warn; console.warn = (...a) => warns.push(a);
  try {
    const bad = { doc: () => ({ get: async () => ({ exists: false }), set: async () => { throw new Error("no"); } }) };
    const st = createStore({ getDb: async () => bad, getUserId: async () => "u1", local: null });
    for (let i = 0; i < 3; i++) { await st.save(defaultSave()); await new Promise((r) => setTimeout(r, 5)); }
  } finally { console.warn = w; }
  assert.equal(warns.length, 1);
});
