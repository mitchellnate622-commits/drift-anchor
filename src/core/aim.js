export const isTopDown = (pitchDeg) => pitchDeg > 55;
export const clampDt = (dt) => Math.min(0.05, Math.max(0, dt));

const RAD = Math.PI / 180;

export function pickTarget(hero, aimDir, enemies, topDown) {
  const al = Math.hypot(aimDir.x, aimDir.z);
  const cand = [];
  enemies.forEach((e, i) => {
    if (!e.alive) return;
    const dx = e.x - hero.x, dz = e.z - hero.z, d = Math.hypot(dx, dz);
    const ang = al && d ? Math.acos(Math.min(1, Math.max(-1, (dx * aimDir.x + dz * aimDir.z) / (d * al)))) : 0;
    cand.push({ i, d, ang });
  });
  const best = (list, key) => list.reduce((b, c) => (!b || c[key] < b[key] ? c : b), null)?.i ?? -1;
  if (!topDown) return best(cand.filter((c) => c.d <= 15 && c.ang <= 12 * RAD + 1e-9), "ang");
  const near = cand.filter((c) => c.d <= 12);
  if (al) {
    const front = near.filter((c) => c.ang <= 45 * RAD + 1e-9);
    if (front.length) return best(front, "d");
  }
  return best(near, "d");
}
