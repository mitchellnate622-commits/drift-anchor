// Two-bone reach (shoulder s, target t, bone lengths l1 and l2): writes the elbow, then the hand, into out
// ([ex, ey, ez, hx, hy, hz]). Out of reach the arm points straight at t; the elbow bends toward pole.
// Pure: plain [x, y, z] arrays, no allocation.
export function twoBone(s, t, l1, l2, pole, out) {
  let dx = t[0] - s[0], dy = t[1] - s[1], dz = t[2] - s[2];
  const d = Math.hypot(dx, dy, dz), r = Math.min(Math.max(d, 0.05), l1 + l2 - 1e-3);
  if (d < 1e-9) { dx = 0; dy = -1; dz = 0; } // target at the shoulder: reach down
  else { dx /= d; dy /= d; dz /= d; }
  const a = (l1 * l1 - l2 * l2 + r * r) / (2 * r), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  // The pole's part across the arm line; parallel to it, any perpendicular will do.
  const k = pole[0] * dx + pole[1] * dy + pole[2] * dz;
  let px = pole[0] - k * dx, py = pole[1] - k * dy, pz = pole[2] - k * dz;
  let pl = Math.hypot(px, py, pz);
  if (pl < 1e-6) { // cross with +x (or +z when the arm runs along x)
    const ax = Math.abs(dx) < 0.9 ? 1 : 0, az = 1 - ax;
    px = dy * az; py = dz * ax - dx * az; pz = -dy * ax;
    pl = Math.hypot(px, py, pz);
  }
  px /= pl; py /= pl; pz /= pl;
  out[0] = s[0] + dx * a + px * h; out[1] = s[1] + dy * a + py * h; out[2] = s[2] + dz * a + pz * h;
  out[3] = s[0] + dx * r; out[4] = s[1] + dy * r; out[5] = s[2] + dz * r;
  return out;
}

// How firmly the second hand holds the grip at distance d from its shoulder: 1 within reach, easing to 0 over
// 30 cm past full stretch (the pose's own arm takes over, e.g. the Spin slash's spread arms) and below 25 cm, where
// a folded arm would flip its elbow from frame to frame.
const ease = (k) => { k = Math.min(1, Math.max(0, k)); return k * k * (3 - 2 * k); };
export const gripWeight = (d, l1, l2) => ease((d - 0.15) / 0.1) * ease((l1 + l2 + 0.3 - d) / 0.3);
