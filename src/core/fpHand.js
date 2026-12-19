// First-person hand: its own swing poses in camera space (x right, y up, -z forward), not the body's joints
// mirrored into view. Each move eases rest -> start (wind-up), sweeps start -> end through the hit, then
// eases back to rest. Writes [x, y, z, pitch, yaw, roll] into out; no allocation.
export const FP_REST = [0.3, -0.32, -0.5, 0, 0, 0];
const MOVES = [
  // combo 0: forehand slash, right to left across the view
  [[0.48, -0.18, -0.48, 0.1, 0.95, -0.35], [-0.38, -0.26, -0.55, 0, -0.95, 0.35]],
  // combo 1: backhand, left to right and rising
  [[-0.36, -0.3, -0.5, -0.1, -0.9, 0.55], [0.46, -0.12, -0.46, 0.25, 0.85, -0.5]],
  // combo 2: overhead, from above the view straight down in front
  [[0.12, 0.26, -0.38, 1.05, 0.05, -0.1], [0.04, -0.48, -0.62, -1.05, 0, 0]],
];
const SPIN = [[0.5, -0.2, -0.45, 0, 1.1, -0.3], [-0.5, -0.2, -0.45, 0, -1.1, 0.3]];
const ease = (u) => u * u * (3 - 2 * u);
const clamp01 = (u) => Math.min(1, Math.max(0, u));
const mix = (out, a, b, k) => { for (let i = 0; i < 6; i++) out[i] = a[i] + (b[i] - a[i]) * k; return out; };

export function fpHand(a, out) {
  const p = a.p ?? 0, h = Math.min(0.85, Math.max(0.15, a.hitFrac ?? 0.4));
  if (a.action === "swing" || a.action === "skill") {
    const [start, end] = a.action === "skill" ? SPIN : MOVES[(a.combo ?? 0) % 3];
    const s0 = h - 0.14, s1 = h + 0.08; // the fast sweep brackets the hit frame
    if (p < s0) return mix(out, FP_REST, start, ease(clamp01(p / s0)));
    if (p < s1) return mix(out, start, end, ease((p - s0) / (s1 - s0)));
    return mix(out, end, FP_REST, ease(clamp01((p - s1) / (1 - s1))));
  }
  mix(out, FP_REST, FP_REST, 0);
  if (a.action === "dash") { const k = Math.sin(Math.PI * clamp01(p)); out[1] -= 0.08 * k; out[2] += 0.1 * k; out[3] -= 0.3 * k; }
  return out;
}
