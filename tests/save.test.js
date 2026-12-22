import { DEFAULT_KEYS } from "../src/core/keys.js";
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
  for (const raw of [null, "x", { version: 0, motes: "7" }, { tokens: -5, boons: "a" }]) {
    const s = migrate(raw);
    assert.equal(s.version, SAVE_VERSION);
    assert.ok(Number.isInteger(s.tokens) && s.tokens >= 0);
    assert.ok(Array.isArray(s.boons));
    assert.ok(!("motes" in s) && !("unlocks" in s));
  }
  assert.equal(SAVE_VERSION, 2);
  assert.equal(migrate({ version: 2, tokens: "7" }).tokens, 7);
  assert.equal(migrate({ version: 2, tokens: -5 }).tokens, 0);
  assert.equal(migrate({ version: 2, tokens: 2.7 }).tokens, 2);
  assert.deepEqual(migrate({ version: 2, boons: ["bulwark", "bogus", "bulwark", "rift_wings", "twin_step"] }).boons, ["bulwark", "rift_wings"]);
  const st = migrate({ settings: { quality: "ultra", sens: 99, sound: "y", perf: 1, view: "side" } }).settings;
  assert.deepEqual(st, { quality: null, sens: 3, sound: true, music: true, perf: false, view: "third", shiftLock: false, targeting: "auto", keys: DEFAULT_KEYS });
});

test("migrate converts v1 once", () => {
  const v1 = { version: 1, rev: 3, motes: 95, unlocks: ["vitality", "second_dash", "bogus"], runs: 2, wins: 1 };
  const a = migrate(v1);
  assert.equal(a.tokens, 18); assert.equal(a.version, 2);
  assert.ok(!("motes" in a) && !("unlocks" in a));
  assert.deepEqual([a.rev, a.runs, a.wins], [3, 2, 1]);
  assert.equal(migrate(a).tokens, 18);
  assert.equal(migrate(JSON.parse(JSON.stringify(a))).tokens, 18);
  assert.equal(migrate({ version: 1, motes: 5, unlocks: ["deep_pool"] }).tokens, 4);
  assert.equal(migrate({ motes: 25 }).tokens, 2); // no version: treated as v1
});

test("migrate keeps good data", () => {
  const good = { version: 2, rev: 9, tokens: 12, boons: ["lucky_coin"], runs: 4, wins: 1, bestiary: { knight: 4, deep_maw: 1 }, hero: "spear", colors: { spear: 2, mage: 1 }, endless: 5, name: "Nate",
    settings: { quality: "high", sens: 1.5, sound: false, music: true, perf: true, view: "top", shiftLock: true, targeting: "manual", keys: { ...DEFAULT_KEYS, dash: "e", camera: "q" } } };
  assert.deepEqual(migrate(good), good);
});

test("migrate drops colours no hero has and a broken Endless record", () => {
  const m = migrate({ version: 2, colors: { spear: 99, mage: "1", archer: -1, rogue: 1.5, nobody: 1, monk: 3 }, endless: "x" });
  assert.deepEqual([m.colors, m.endless], [{ monk: 3 }, 0]);
  assert.deepEqual(migrate({ version: 2, colors: [1, 2] }).colors, {});
});

test("every hero has four palettes, and each swaps colours its body really has", async () => {
  const { COLORS } = await import("../src/core/colors.js"), { KIT_IDS } = await import("../src/core/combat.js");
  const src = (await import("node:fs")).readFileSync(new URL("../src/world/models.js", import.meta.url), "utf8");
  assert.deepEqual(Object.keys(COLORS).sort(), [...KIT_IDS].sort());
  for (const [id, list] of Object.entries(COLORS)) {
    assert.equal(list.length, 4, id);
    assert.equal(new Set(list.map((c) => c.glow)).size, 4, `${id}: four different glows`);
    for (const c of list.slice(1)) for (const from of Object.keys(c.map)) assert.ok(src.includes(`"${from}"`), `${id} ${c.name}: ${from}`);
    assert.equal(list[0].map, undefined, `${id}: the first is its own look`);
  }
});

test("a saved name is cleaned: control characters out, trimmed, 12 characters at most", () => {
  assert.equal(migrate({ name: "  Ana\u0007  " }).name, "Ana");
  assert.equal(migrate({ name: "Abcdefghijklmnop" }).name, "Abcdefghijkl");
  assert.equal(migrate({ name: 5 }).name, "");
});

test("save store falls back when db is null", async () => {
  const local = memLocal();
  const store = createStore({ getDb: async () => null, getUserId: async () => "u1", local });
  const s = { ...defaultSave(), tokens: 5, runs: 2 };
  await store.save(s);
  assert.ok(local.m.has("drift-anchor-save"));
  assert.deepEqual(await store.load(), s);
});

test("load does not wait for slow db", async () => {
  const local = memLocal();
  local.setItem("drift-anchor-save", JSON.stringify({ ...defaultSave(), tokens: 3 }));
  const store = createStore({ getDb: () => new Promise(() => {}), getUserId: async () => "u1", local, timeoutMs: 100 });
  const t = Date.now();
  const s = await store.load();
  assert.ok(Date.now() - t < 150);
  assert.equal(s.tokens, 3);
});

test("store prefers db", async () => {
  const local = memLocal();
  local.setItem("drift-anchor-save", JSON.stringify({ ...defaultSave(), tokens: 3 }));
  const db = fakeDb({ "data/users/u1/profile": { ...defaultSave(), tokens: 9 } });
  const store = createStore({ getDb: async () => db, getUserId: async () => "u1", local });
  assert.equal((await store.load()).tokens, 9);
  assert.deepEqual(db.paths, ["data/users/u1/profile"]);
});

test("higher rev wins, ties go to db", async () => {
  const local = memLocal();
  local.setItem("drift-anchor-save", JSON.stringify({ ...defaultSave(), tokens: 3, rev: 5 }));
  const db = fakeDb({ "data/users/u1/profile": { ...defaultSave(), tokens: 9, rev: 2 } });
  const store = createStore({ getDb: async () => db, getUserId: async () => "u1", local });
  assert.equal((await store.load()).tokens, 3);
  db.docs.set("data/users/u1/profile", { ...defaultSave(), tokens: 9, rev: 5 });
  assert.equal((await store.load()).tokens, 9);
});

test("a boon pick (same runs, rev + 1) after a db read wins over the db", async () => {
  const db = fakeDb({ "data/users/u1/profile": { ...defaultSave(), tokens: 40, runs: 3, rev: 7 } });
  const adopted = [];
  const store = createStore({ getDb: async () => db, getUserId: async () => "u1", local: memLocal(), onRemoteNewer: (s) => adopted.push(s) });
  const s = await store.load();
  await store.save({ ...s, tokens: 34, boons: ["second_anchor"], rev: s.rev + 1 });
  await new Promise((r) => setTimeout(r, 30));
  const stored = db.docs.get("data/users/u1/profile");
  assert.deepEqual([stored.tokens, stored.boons, stored.runs, stored.rev], [34, ["second_anchor"], 3, 8]);
  assert.equal(adopted.length, 0);
  assert.equal((await store.load()).boons[0], "second_anchor");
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
  const db = { doc: () => ({ get: async () => ({ exists: false, data: () => ({}) }), set: async (o) => { writes.push(o.tokens); await gate; } }) };
  const store = createStore({ getDb: async () => db, getUserId: async () => "u1", local: null });
  await store.save({ ...defaultSave(), tokens: 1 });
  await store.save({ ...defaultSave(), tokens: 2 });
  await store.save({ ...defaultSave(), tokens: 3 });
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

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const quiet = async (f) => { const w = console.warn; console.warn = () => {}; try { await f(); } finally { console.warn = w; } };
// db whose reachability and content are controllable
const flakyDb = (stored) => {
  const st = { up: false, stored, sets: [] };
  st.db = { doc: () => ({
    get: () => (st.up ? Promise.resolve({ exists: !!st.stored, data: () => Object.freeze({ ...st.stored }) }) : new Promise(() => {})),
    set: async (o) => { st.sets.push(o); st.stored = o; },
  }) };
  return st;
};

test("failed db read at load never overwrites later-reachable db data (empty local)", async () => {
  await quiet(async () => {
    const f = flakyDb({ ...defaultSave(), tokens: 50, rev: 5 });
    const store = createStore({ getDb: async () => f.db, getUserId: async () => "u1", local: null, timeoutMs: 20 });
    const s = await store.load();
    assert.equal(s.rev, 0);
    f.up = true;
    await store.save(s);
    await tick();
    assert.equal(f.stored.rev, 5);
    assert.equal(f.stored.tokens, 50);
  });
});

test("stale local does not overwrite newer db after failed read", async () => {
  await quiet(async () => {
    const local = memLocal();
    local.setItem("drift-anchor-save", JSON.stringify({ ...defaultSave(), rev: 1 }));
    const f = flakyDb({ ...defaultSave(), tokens: 8, rev: 7 });
    const store = createStore({ getDb: async () => f.db, getUserId: async () => "u1", local, timeoutMs: 20 });
    await store.load();
    f.up = true;
    await store.save({ ...defaultSave(), rev: 2 });
    await tick();
    assert.equal(f.stored.rev, 7);
  });
});

test("hanging db set does not wedge later writes", async () => {
  await quiet(async () => {
    let sets = 0;
    const db = { doc: () => ({ get: async () => ({ exists: false }), set: () => { sets++; return new Promise(() => {}); } }) };
    const store = createStore({ getDb: async () => db, getUserId: async () => "u1", local: null, timeoutMs: 20 });
    await store.save({ ...defaultSave(), tokens: 1 });
    await tick(60);
    await store.save({ ...defaultSave(), tokens: 2 });
    await tick(60);
    assert.equal(sets, 2);
  });
});

test("write dropped while db unavailable is retried on next save", async () => {
  const warns = [];
  const w = console.warn; console.warn = (...a) => warns.push(a);
  try {
    let dbv = null;
    const written = [];
    const real = { doc: () => ({ get: async () => ({ exists: false }), set: async (o) => void written.push(o.tokens) }) };
    const store = createStore({ getDb: async () => dbv, getUserId: async () => "u1", local: null });
    await store.save({ ...defaultSave(), tokens: 1 });
    await tick();
    assert.equal(warns.length, 1);
    dbv = real;
    await store.save({ ...defaultSave(), tokens: 2 });
    await tick();
    assert.deepEqual(written, [2]);
  } finally { console.warn = w; }
});

test("save persists a copy, not the caller's object", async () => {
  const local = memLocal();
  const store = createStore({ getDb: async () => null, getUserId: async () => null, local });
  const s = { ...defaultSave(), tokens: 4 };
  await store.save(s);
  s.tokens = 99;
  assert.equal(JSON.parse(local.m.get("drift-anchor-save")).tokens, 4);
});

test("late-found newer db is adopted, never overwritten by stale saves", async () => {
  await quiet(async () => {
    const f = flakyDb({ ...defaultSave(), tokens: 50, rev: 5 });
    const adopted = [];
    const store = createStore({ getDb: async () => f.db, getUserId: async () => "u1", local: null, timeoutMs: 20, onRemoteNewer: (s) => adopted.push(s) });
    await store.load();
    f.up = true;
    await store.save({ ...defaultSave(), rev: 0 });
    await tick();
    await store.save({ ...defaultSave(), rev: 1 });
    await tick();
    assert.equal(f.stored.rev, 5);
    assert.equal(f.sets.length, 0);
    assert.equal(adopted.length, 1);
    assert.equal(adopted[0].rev, 5);
    // after adopting, same-rev save with changed tokens syncs
    await store.save({ ...adopted[0], tokens: 44 });
    await tick();
    assert.equal(f.stored.tokens, 44);
    assert.equal(f.stored.rev, 5);
  });
});

test("a boon pick is not reverted by a late-read db with the same runs and a lower rev", async () => {
  await quiet(async () => {
    const local = memLocal();
    local.setItem("drift-anchor-save", JSON.stringify({ ...defaultSave(), tokens: 40, runs: 3, rev: 3 }));
    const f = flakyDb({ ...defaultSave(), tokens: 40, runs: 3, rev: 2 });
    const adopted = [];
    const store = createStore({ getDb: async () => f.db, getUserId: async () => "u1", local, timeoutMs: 20, onRemoteNewer: (s) => adopted.push(s) });
    const s = await store.load();
    f.up = true;
    await store.save({ ...s, tokens: 34, boons: ["second_anchor"], rev: s.rev + 1 });
    await tick();
    assert.equal(adopted.length, 0);
    assert.deepEqual([f.stored.tokens, f.stored.boons, f.stored.rev], [34, ["second_anchor"], 4]);
  });
});

test("a snapshot served from the offline cache counts as a failed read: no db write, no adopt", async () => {
  await quiet(async () => {
    for (const cached of [null, { ...defaultSave(), tokens: 60, rev: 9 }, { ...defaultSave(), tokens: 1, rev: 1 }]) {
      const sets = [], adopted = [];
      const db = { doc: () => ({
        get: async () => ({ exists: !!cached, metadata: { fromCache: true }, data: () => ({ ...cached }) }),
        set: async (o) => void sets.push(o),
      }) };
      const local = memLocal();
      local.setItem("drift-anchor-save", JSON.stringify({ ...defaultSave(), tokens: 5, rev: 4 }));
      const store = createStore({ getDb: async () => db, getUserId: async () => "u1", local, onRemoteNewer: (s) => adopted.push(s) });
      assert.equal((await store.load()).tokens, 5, "load keeps the local save");
      await store.save({ ...defaultSave(), tokens: 6, rev: 5 });
      await tick();
      assert.deepEqual(sets, [], `no db write after a cached read (${JSON.stringify(cached)})`);
      assert.deepEqual(adopted, [], "nothing adopted from the cache");
    }
  });
});

test("migrate keeps a boolean shake and drops a non-boolean one", () => {
  assert.equal(migrate({ settings: { shake: false } }).settings.shake, false);
  assert.equal(migrate({ settings: { shake: true } }).settings.shake, true);
  for (const v of ["yes", 1, null, {}]) assert.equal(migrate({ settings: { shake: v } }).settings.shake, undefined);
  assert.equal(migrate({}).settings.shake, undefined);
});

test("migrate keeps shift lock and targeting, defaults them otherwise", () => {
  const ok = migrate({ settings: { shiftLock: true, targeting: "manual" } }).settings;
  assert.equal(ok.shiftLock, true);
  assert.equal(ok.targeting, "manual");
  const bad = migrate({ settings: { shiftLock: "yes", targeting: "aimbot" } }).settings;
  assert.equal(bad.shiftLock, false);
  assert.equal(bad.targeting, "auto");
});

test("removed boons are refunded once on load; kept boons stay picked", () => {
  const a = migrate({ version: 2, tokens: 1, boons: ["head_start", "twin_step"] });
  assert.equal(a.tokens, 4); assert.deepEqual(a.boons, ["twin_step"]);
  const b = migrate(JSON.parse(JSON.stringify(a)));
  assert.equal(b.tokens, 4, "no second refund"); assert.deepEqual(b.boons, ["twin_step"]);
  assert.equal(migrate({ version: 2, tokens: 0, boons: ["iron_coat", "head_start"] }).tokens, 7);
});

test("the picked hero is saved; an old save or an unknown hero is the Wanderer", () => {
  assert.equal(migrate({ version: 2, hero: "rogue" }).hero, "rogue");
  assert.equal(migrate({ version: 2 }).hero, "wanderer");
  assert.equal(migrate({ version: 2, hero: "dragon" }).hero, "wanderer");
  assert.equal(migrate({ version: 2, hero: { toString: () => "rogue" } }).hero, "wanderer");
});
