import { UNLOCKS } from "./meta.js";

export const SAVE_VERSION = 1;
const KEY = "drift-anchor-save";

export const defaultSave = () => ({
  version: SAVE_VERSION, motes: 0, unlocks: [], runs: 0, wins: 0,
  settings: { quality: null, sens: 1, sound: true, perf: false, view: "third" },
});

const nonNegInt = (v) => {
  const n = typeof v === "string" ? Number(v) : v;
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
};
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

export function migrate(raw) {
  const out = defaultSave();
  if (!isObj(raw)) return out;
  out.motes = nonNegInt(raw.motes);
  out.runs = nonNegInt(raw.runs);
  out.wins = nonNegInt(raw.wins);
  if (Array.isArray(raw.unlocks)) {
    out.unlocks = [...new Set(raw.unlocks)].filter((id) => UNLOCKS.some((u) => u.id === id));
  }
  const s = isObj(raw.settings) ? raw.settings : {};
  const o = out.settings;
  if (s.quality === null || ["low", "medium", "high"].includes(s.quality)) o.quality = s.quality ?? null;
  if (typeof s.sens === "number" && Number.isFinite(s.sens)) o.sens = Math.min(3, Math.max(0.25, s.sens));
  if (typeof s.sound === "boolean") o.sound = s.sound;
  if (typeof s.perf === "boolean") o.perf = s.perf;
  if (["third", "top", "first"].includes(s.view)) o.view = s.view;
  return out;
}

export function createStore({ getDb, getUserId, local, timeoutMs = 4000 }) {
  let warned = false;
  const warn = (e) => { if (!warned) { warned = true; console.warn("drift-anchor: db save failed", e); } };

  // Resolves to a doc ref, or null if db/user is missing, errors, or is too slow.
  async function docRef() {
    let timer;
    const timeout = new Promise((r) => { timer = setTimeout(() => r(null), timeoutMs); });
    try {
      return await Promise.race([
        (async () => {
          const db = await getDb();
          const uid = db && (await getUserId());
          return uid ? db.doc(`data/users/${uid}/profile`) : null;
        })(),
        timeout,
      ]);
    } catch (e) { return null; } finally { clearTimeout(timer); }
  }

  function readLocal() {
    try {
      const t = local && local.getItem(KEY);
      return t ? migrate(JSON.parse(t)) : null;
    } catch (e) { return null; }
  }

  async function readDb() {
    let timer;
    try {
      const ref = await docRef();
      if (!ref) return null;
      // shortcut: a get() that hangs after docRef resolved waits on the full timeout, then falls back to local.
      const timeout = new Promise((r) => { timer = setTimeout(() => r(null), timeoutMs); });
      const snap = await Promise.race([ref.get(), timeout]);
      return snap && snap.exists ? migrate(snap.data()) : null;
    } catch (e) { return null; } finally { clearTimeout(timer); }
  }

  async function load() {
    const l = readLocal();
    const d = await readDb();
    if (d && (!l || d.runs >= l.runs)) return d;
    return l || defaultSave();
  }

  let inflight = false;
  let queued = null;
  async function pump() {
    inflight = true;
    try {
      while (queued) {
        const s = queued; queued = null;
        try {
          const ref = await docRef();
          if (ref) await ref.set(s);
        } catch (e) { warn(e); }
      }
    } finally { inflight = false; }
  }

  async function save(s) {
    try { if (local) local.setItem(KEY, JSON.stringify(s)); } catch (e) { /* local is best effort */ }
    queued = s;
    if (!inflight) pump();
  }

  return { load, save };
}
