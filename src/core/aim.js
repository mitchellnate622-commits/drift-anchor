export const isTopDown = (pitchDeg) => pitchDeg > 55;
export const clampDt = (dt) => Math.min(0.05, Math.max(0, dt));

const RAD = Math.PI / 180;

// Allocation-free: auto-targeting runs every frame to place the target marker.
export function pickTarget(hero, aimDir, enemies, topDown) {
  const al = Math.hypot(aimDir.x, aimDir.z);
  let fi = -1, fd = Infinity, ni = -1, nd = Infinity, ai = -1, aa = Infinity;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (!e.alive || e.immune) continue; // a burrower underground is not a target
    const dx = e.x - hero.x, dz = e.z - hero.z, d = Math.hypot(dx, dz);
    const ang = al && d ? Math.acos(Math.min(1, Math.max(-1, (dx * aimDir.x + dz * aimDir.z) / (d * al)))) : 0;
    if (!topDown) {
      if (d <= 15 && ang <= 12 * RAD + 1e-9 && ang < aa) { ai = i; aa = ang; }
    } else if (d <= 12) {
      if (d < nd) { ni = i; nd = d; }
      if (al && ang <= 45 * RAD + 1e-9 && d < fd) { fi = i; fd = d; }
    }
  }
  return topDown ? (fi >= 0 ? fi : ni) : ai;
}

// How far a straight shot from (x, z) along the unit (dx, dz), at height y, flies before a solid or the room's edge
// stops it (at most range). A low block (h) only stops shots below its top, as for arrows (projectiles.js).
export function rayToWall(x, z, dx, dz, range, solids, y = 1.2) {
  let t = range;
  for (const s of solids) {
    if (s.h !== undefined && y >= s.h) continue;
    let t0 = 0, t1 = Infinity;
    for (const [o, d, lo, hi] of [[x, dx, s.x0, s.x1], [z, dz, s.z0, s.z1]]) {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) t0 = Infinity; continue; }
      const a = (lo - o) / d, b = (hi - o) / d;
      t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
    }
    if (t0 <= t1 && t0 < t) t = t0;
  }
  for (const [o, d, lim] of [[x, dx, 9], [z, dz, 6]]) if (Math.abs(d) > 1e-9) t = Math.min(t, ((d > 0 ? lim : -lim) - o) / d);
  return Math.max(0, t);
}

// Living, hittable enemies whose body is within w of the segment from (x, z) along the unit (dx, dz) for len m, in
// front of the shooter, nearest first. Fills and returns out.
export function rayHits(x, z, dx, dz, len, list, w, out = []) {
  out.length = 0;
  for (const e of list) {
    if (!e.alive || e.immune) continue;
    const ex = e.x - x, ez = e.z - z, along = ex * dx + ez * dz;
    if (along < 0 || along > len + e.radius) continue;
    if (Math.abs(ex * dz - ez * dx) <= w + e.radius) out.push(e);
  }
  return out.sort((a, b) => ((a.x - x) * dx + (a.z - z) * dz) - ((b.x - x) * dx + (b.z - z) * dz));
}
