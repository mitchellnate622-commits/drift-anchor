import { cleanKeys, DEFAULT_KEYS } from "./keys.js";
import { BOONS, MAX_BOONS } from "./meta.js";
import { MOB_IDS } from "./bestiary.js";
import { KIT_IDS } from "./combat.js";
import { cleanName } from "./coop.js";
import { cleanColor } from "./colors.js";

// Boons taken out of the game, with the tokens a save that had picked one gets back.
export const REMOVED_BOONS = { head_start: 3, iron_coat: 4, cluster: 10 };

const V1_UNLOCK_COST = { vitality: 30, second_dash: 60, deep_pool: 45 };

export const SAVE_VERSION = 2;
const KEY = "drift-anchor-save";

export const defaultSave = () => ({
  version: SAVE_VERSION, rev: 0, tokens: 0, boons: [], runs: 0, wins: 0, // rev: bumped by every save, orders saves
  bestiary: {}, // enemy kind -> times defeated (Mob Info sheets)
  hero: "wanderer", // the picked hero (core/combat KITS)
  colors: {}, // hero -> its picked palette (core/colors), when not its first
  endless: 0, // the furthest world reached in Endless (1: the first)
  name: "", // the player's name, shown to co-op teammates
  settings: { quality: null, sens: 1, sound: true, music: true, perf: false, view: "third", shiftLock: false, targeting: "auto", keys: { ...DEFAULT_KEYS } },
});

const nonNegInt = (v) => {
  const n = typeof v === "string" ? Number(v) : v;
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
};
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

export function migrate(raw) {
  const out = defaultSave();
  if (!isObj(raw)) return out;
  out.rev = nonNegInt(raw.rev);
  out.tokens = nonNegInt(raw.tokens);
  if (!(raw.version >= 2)) { // one-time v1 conversion: the old Motes and unlocks become tokens
    const owned = Array.isArray(raw.unlocks) ? [...new Set(raw.unlocks)] : [];
    out.tokens += Math.floor(nonNegInt(raw.motes) / 10) + owned.reduce((n, id) => n + Math.floor((V1_UNLOCK_COST[id] ?? 0) / 10), 0);
  }
  out.runs = nonNegInt(raw.runs);
  out.wins = nonNegInt(raw.wins);
  if (Array.isArray(raw.boons)) {
    const picked = [...new Set(raw.boons)];
    for (const id of picked) out.tokens += REMOVED_BOONS[id] ?? 0; // refunded once: the ids are dropped just below
    out.boons = picked.filter((id) => BOONS.some((b) => b.id === id)).slice(0, MAX_BOONS);
  }
  if (KIT_IDS.includes(raw.hero)) out.hero = raw.hero;
  if (isObj(raw.colors)) for (const id of KIT_IDS) { const c = cleanColor(id, raw.colors[id]); if (c) out.colors[id] = c; }
  out.endless = nonNegInt(raw.endless);
  out.name = cleanName(raw.name);
  if (isObj(raw.bestiary)) for (const id of MOB_IDS) { const n = nonNegInt(raw.bestiary[id]); if (n) out.bestiary[id] = n; }
  const s = isObj(raw.settings) ? raw.settings : {};
  const o = out.settings;
  if (s.quality === null || ["low", "medium", "high"].includes(s.quality)) o.quality = s.quality ?? null;
  if (typeof s.sens === "number" && Number.isFinite(s.sens)) o.sens = Math.min(3, Math.max(0.25, s.sens));
  if (typeof s.sound === "boolean") o.sound = s.sound;
  o.music = typeof s.music === "boolean" ? s.music : o.sound; // a save from before the music: quiet stays quiet
  if (typeof s.perf === "boolean") o.perf = s.perf;
  if (typeof s.shake === "boolean") o.shake = s.shake; // absent stays undefined: the app picks the default
  if (["third", "top", "first"].includes(s.view)) o.view = s.view;
  if (typeof s.shiftLock === "boolean") o.shiftLock = s.shiftLock;
  if (["auto", "manual"].includes(s.targeting)) o.targeting = s.targeting;
  o.keys = cleanKeys(s.keys);
  return out;
}

export function createStore({ getDb, getUserId, local, timeoutMs = 4000, onRemoteNewer = () => {} }) {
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

  const withTimeout = (p) => {
    let timer;
    const timeout = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error("timeout")), timeoutMs); });
    return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
  };

  // A db write must never replace a cloud profile we have not successfully read.
  let dbReadOk = false;
  let remoteRev = -1; // rev of the newest db save we have read or written

  // Returns { ok: true, save: Save|null } or { ok: false }.
  async function readDb(ref) {
    try {
      const snap = await withTimeout(ref.get());
      if (snap?.metadata?.fromCache === true) return { ok: false }; // an offline cache copy may be stale: not a read
      return { ok: true, save: snap && snap.exists ? migrate(snap.data()) : null };
    } catch (e) { return { ok: false }; }
  }

  async function load() {
    const l = readLocal();
    const ref = await docRef();
    const r = ref ? await readDb(ref) : { ok: false };
    if (r.ok) { dbReadOk = true; remoteRev = r.save ? r.save.rev : -1; }
    const d = r.save;
    if (d && (!l || d.rev >= l.rev)) return d;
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
          if (!ref) throw new Error("db unavailable");
          if (!dbReadOk) {
            const r = await readDb(ref);
            if (!r.ok) throw new Error("db read failed");
            dbReadOk = true;
            remoteRev = r.save ? r.save.rev : -1;
            if (r.save && r.save.rev >= s.rev) { onRemoteNewer(r.save); continue; } // db wins ties
          }
          if (s.rev < remoteRev) continue; // stale game state, never overwrite newer db data
          await withTimeout(ref.set(s));
          remoteRev = s.rev;
        } catch (e) {
          warn(e);
          queued = queued || s; // keep the latest for the next save
          break;
        }
      }
    } finally { inflight = false; }
  }

  async function save(s) {
    const c = migrate(s);
    try { if (local) local.setItem(KEY, JSON.stringify(c)); } catch (e) { /* local is best effort */ }
    queued = c;
    if (!inflight) pump();
  }

  return { load, save };
}
