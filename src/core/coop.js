// Co-op rules, pure (no three, no DOM).
import { strideStep } from "./heroPose.js";

export const MAX_PLAYERS = 4;
export const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no I, L, O, 0 or 1
export const REVIVE = { range: 1.5, time: 2, hp: 0.3 };

// A typed player name: no control characters, trimmed, at most 12 characters ("" when none).
export const cleanName = (s) => (typeof s === "string" ? s.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 12) : "");

export const makeCode = (rand = Math.random) => Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(rand() * CODE_CHARS.length)]).join("");

// A typed code, upper-cased with separators and spaces dropped; null unless it is exactly 4 code characters.
export function normCode(s) {
  const c = String(s).toUpperCase().replace(/[\s-]/g, "");
  return c.length === 4 && [...c].every((ch) => CODE_CHARS.includes(ch)) ? c : null;
}

// n players: +1 enemy per combat room and +50% enemy and boss health for each beyond the first.
export const coopScale = (n) => ({ extra: n - 1, hpMul: 1 + 0.5 * (n - 1) });

// Revive progress for a downed hero: grows while a living teammate stands within range, else resets to 0.
// Revived once it reaches REVIVE.time.
export function reviveStep(t, dt, down, heroes) {
  for (const h of heroes) if (h !== down && !h.dead && Math.hypot(h.x - down.x, h.z - down.z) <= REVIVE.range) return t + dt;
  return 0;
}

// A teammate's pose. The host sends each hero's animation state (hero.anim) as plain numbers with every snapshot;
// a guest eases them on between snapshots and steps the legs itself, by the ground covered.
const ACTS = ["none", "swing", "airslash", "dash", "skill", "guard"];
const SENT = ["combo", "p", "hitFrac", "speed", "air", "vy", "ready", "hurtT", "landT", "deathP", "victoryP", "wingT"], EASED = new Set(["p", "speed", "air", "vy", "ready"]);
export const newAnim = (kit) => ({ kit, t: 0, phase: 0, turn: 0, action: "none", combo: 0, p: 0, hitFrac: 0.4, speed: 0, air: 0, vy: 0, ready: 0, hurtT: 9, landT: 9, deathP: -1, victoryP: -1, wingT: -1 });
export const packAnim = (a) => [Math.max(0, ACTS.indexOf(a.action)), ...SENT.map((k) => Math.round(Math.min(9, a[k]) * 100) / 100)]; // capped: JSON has no Infinity
export function easeAnim(m, s, dt, dist) {
  const n = (i) => (Number.isFinite(s?.[i]) ? s[i] : null), act = ACTS[n(0)] ?? "none", k = 1 - Math.exp(-25 * dt);
  const fresh = act !== m.action || n(1) !== m.combo || n(2) < m.p - 0.03; // another move: from where the host has it
  m.action = act;
  SENT.forEach((key, i) => {
    const v = n(i + 1);
    if (v !== null) m[key] = EASED.has(key) && !(key === "p" && fresh) ? m[key] + (v - m[key]) * k : v;
  });
  m.t += dt;
  if (m.air < 0.5 && act !== "dash") m.phase += strideStep(dist, m.speed);
}
