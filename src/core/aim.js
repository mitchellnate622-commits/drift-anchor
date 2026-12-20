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
