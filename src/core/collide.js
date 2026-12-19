// Circle vs axis-aligned boxes in room space (x in [-9, 9], z in [-6, 6]). Mutates o.x / o.z.
const W = 9, D = 6, DOOR_HALF = 1.2, DOOR_DEPTH = 0.3;

function pushOut(o, r, x0, x1, z0, z1) {
  const cx = Math.max(x0, Math.min(o.x, x1)), cz = Math.max(z0, Math.min(o.z, z1));
  const dx = o.x - cx, dz = o.z - cz, d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return;
  if (d2 > 1e-12) {
    const d = Math.sqrt(d2), k = (r - d) / d;
    o.x += dx * k;
    o.z += dz * k;
    return;
  }
  // Center inside the box: leave through the nearest face.
  const l = o.x - x0, rt = x1 - o.x, t = o.z - z0, b = z1 - o.z, m = Math.min(l, rt, t, b);
  if (m === l) o.x = x0 - r;
  else if (m === rt) o.x = x1 + r;
  else if (m === t) o.z = z0 - r;
  else o.z = z1 + r;
}

// solids: [{x0, x1, z0, z1, wall, h}], doors: [{dir, x, z, isOpen}]. wallsOnly lets fliers pass over props.
// h: the top of a low block (none: too tall to clear); a body whose feet (o.y) are above it passes over.
export function collide(o, r, solids, doors, wallsOnly = false) {
  const y = o.y ?? 0;
  for (const s of solids) if ((!wallsOnly || s.wall) && !(s.h !== undefined && y >= s.h - 0.05)) pushOut(o, r, s.x0, s.x1, s.z0, s.z1);
  for (const d of doors) {
    if (d.isOpen) continue;
    const hx = d.dir === "n" || d.dir === "s" ? DOOR_HALF : DOOR_DEPTH, hz = hx === DOOR_HALF ? DOOR_DEPTH : DOOR_HALF;
    pushOut(o, r, d.x - hx, d.x + hx, d.z - hz, d.z + hz);
  }
  o.x = Math.max(-W + r, Math.min(W - r, o.x));
  o.z = Math.max(-D + r, Math.min(D - r, o.z));
}

// Moves by (dx, dz) in sub-steps of at most 0.3 m, colliding after each, so fast moves (a dash is
// ~1.1 m per 50 ms frame) cannot tunnel through thin props.
export function moveCollide(o, dx, dz, r, solids, doors, wallsOnly = false) {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.3));
  for (let i = 0; i < n; i++) {
    o.x += dx / n;
    o.z += dz / n;
    collide(o, r, solids, doors, wallsOnly);
  }
}

// The floor height under (x, z) for feet at y: the top of the highest low block under the body (its centre within
// EDGE of the block, so a landing half on still holds) that the feet are at or above, else 0.
const EDGE = 0.2;
export function groundAt(x, z, y, solids) {
  let g = 0;
  for (const s of solids) if (s.h !== undefined && s.h > g && s.h <= y + 0.05 && x > s.x0 - EDGE && x < s.x1 + EDGE && z > s.z0 - EDGE && z < s.z1 + EDGE) g = s.h;
  return g;
}
