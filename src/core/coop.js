// Co-op rules, pure (no three, no DOM).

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
