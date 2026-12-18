// Pure hero pose math: state in, Euler angles out. No three, no DOM, no allocation.
export const JOINTS = ["hips", "spine", "head", "lThigh", "lShin", "rThigh", "rShin", "lArm", "lFore", "rArm", "rFore", "blade", "coat", "scarf"];

export function createPose() {
  const o = { y: 0, lean: 0, tilt: 0 };
  for (const j of JOINTS) o[j] = { x: 0, y: 0, z: 0 };
  return o;
}

const TAU = Math.PI * 2;
const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };

// 0 -> small wind-up dip -> fast strike peaking near hitFrac -> recovery to 0. Returns about -0.3..1.
function swingCurve(p, hitFrac) {
  const a = Math.max(hitFrac - 0.15, 0.05), b = hitFrac + 0.1;
  if (p < a) return -0.3 * smooth(p / a);
  if (p < b) return lerp(-0.3, 1, smooth((p - a) / (b - a)));
  return 1 - smooth((p - b) / (1 - b));
}

export function heroPose(s, out) {
  const { t, speed, turn } = s;
  const hurtT = s.hurtT ?? Infinity, deathP = s.deathP ?? -1, victoryP = s.victoryP ?? -1;
  const dead = deathP >= 0;
  const action = dead ? "none" : s.action ?? "none";
  const p = s.p ?? 0;
  for (const j of JOINTS) { const q = out[j]; q.x = q.y = q.z = 0; }
  out.y = out.lean = 0;

  // idle breath + run cycle
  const ph = t * (8 + 6 * speed), amp = 0.9 * speed, sw = Math.sin(ph) * amp;
  out.y = 0.02 * Math.sin(t * 1.6) * (1 - speed) + 0.04 * Math.abs(Math.cos(ph)) * speed;
  out.lean = 0.25 * speed;
  out.tilt = clamp(turn * 0.1, -0.25, 0.25);
  out.lThigh.x = sw; out.rThigh.x = -sw;
  out.lShin.x = Math.max(0, -Math.cos(ph)) * amp * 0.9; out.rShin.x = Math.max(0, Math.cos(ph)) * amp * 0.9;
  out.lArm.x = -sw * 0.7; out.lFore.x = -0.3 - 0.3 * speed;
  out.rArm.x = sw * 0.3 - 0.2; out.rFore.x = -0.5;
  out.spine.y = Math.sin(ph) * 0.12 * speed;
  out.spine.x = 0.02 * Math.sin(t * 1.6);
  out.head.x = -out.lean * 0.5;
  out.coat.x = 0.15 + 0.5 * speed + 0.1 * Math.sin(ph * 0.5);
  out.scarf.x = 0.2 + 0.9 * speed; out.scarf.z = 0.2 * Math.sin(t * 5);
  out.blade.x = 0.6;

  if (action === "swing") {
    const u = swingCurve(p, s.hitFrac), c = s.combo | 0;
    out.lean = 0.15 + 0.2 * u;
    out.lThigh.x = 0.5; out.rThigh.x = -0.4; out.lShin.x = 0.2;
    if (c === 0) { out.rArm.y = lerp(0.9, -0.9, u); out.rArm.x = -1.3; out.hips.y = lerp(-0.3, 0.4, u); }
    else if (c === 1) { out.rArm.y = lerp(-0.9, 0.9, u); out.rArm.x = -1.0; out.rArm.z = 0.5; out.hips.y = lerp(0.3, -0.4, u); }
    else { out.rArm.x = lerp(-2.6, 0.6, u); out.spine.x = lerp(-0.2, 0.5, u); out.hips.y = 0.2; out.lean = 0.3 * u; }
    out.rFore.x = -0.3; out.lArm.x = -0.6 - 0.4 * u; out.coat.x += 0.4 * u;
  } else if (action === "dash") {
    const k = Math.sin(Math.PI * clamp(p, 0, 1));
    out.y = -0.25 * k; out.spine.x = 0.7 * k; out.lean = 0.4 * k;
    out.lThigh.x = 1.0 * k; out.rThigh.x = -0.8 * k; out.lShin.x = 1.0 * k;
    out.lArm.x = 0.8 * k; out.rArm.x = 0.8 * k; out.scarf.x += 0.8 * k; out.coat.x += 0.6 * k;
  } else if (action === "skill") {
    out.hips.y = TAU * clamp(p, 0, 1);
    out.rArm.z = -1.5; out.lArm.z = 1.5; out.rArm.x = -0.2; out.lArm.x = -0.2;
    out.coat.z = 0.6; out.scarf.z = 0.8; out.lThigh.x = 0.2; out.rThigh.x = -0.2;
  }

  if (hurtT < 0.25) { const f = 1 - hurtT / 0.25; out.spine.x -= 0.5 * f; out.head.x -= 0.3 * f; out.lean -= 0.2 * f; }

  if (dead) {
    const e = smooth(deathP), k = 1 - e;
    for (const j of JOINTS) { const q = out[j]; q.x *= k; q.y *= k; q.z *= k; }
    out.y = out.y * k - 0.8 * e; out.lean = out.lean * k + 1.4 * e; out.tilt *= k;
    out.lThigh.x += 0.4 * e; out.rThigh.x -= 0.3 * e; out.lArm.z += 1.0 * e; out.rArm.z -= 1.0 * e;
    out.head.x += 0.3 * e;
  } else if (victoryP >= 0) {
    const v = smooth(victoryP);
    out.rArm.x = lerp(out.rArm.x, -2.4, v); out.rArm.z = lerp(out.rArm.z, -0.2, v); out.rFore.x = lerp(out.rFore.x, -0.2, v);
    out.spine.x = lerp(out.spine.x, -0.25, v); out.head.x = lerp(out.head.x, -0.2, v); out.lean = lerp(out.lean, -0.1, v);
  }
  return out;
}
