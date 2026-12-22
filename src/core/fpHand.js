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
const SPIN_R = 0.55, SPIN_Y = -0.22, SPIN_FROM = 1.1; // the skill: the blade circles the camera once, right to left
const ease = (u) => u * u * (3 - 2 * u);
const clamp01 = (u) => Math.min(1, Math.max(0, u));
const mix = (out, a, b, k) => { for (let i = 0; i < 6; i++) out[i] = a[i] + (b[i] - a[i]) * k; return out; };

const circle = (out, phi) => { // hand on a ring around the camera, blade pointing along the ring's outward line
  out[0] = Math.sin(phi) * SPIN_R; out[1] = SPIN_Y; out[2] = -Math.cos(phi) * SPIN_R;
  out[3] = 0.15; out[4] = phi; out[5] = -0.35;
  return out;
};
const ringStart = [0, 0, 0, 0, 0, 0];
circle(ringStart, SPIN_FROM);

// The Archer's bow: carried low, raised near the middle of the view while shooting (hero.anim ready).
const BOW_REST = [0.3, -0.26, -0.62, 0.1, 0, -0.1], BOW_AIM = [0.13, -0.1, -0.66, 0, 0, 0.05];

const FP_GUARD = [0.1, -0.2, -0.48, 0.15, 0.85, -1.0]; // across the view

export function fpHand(a, out) {
  const p = a.p ?? 0, h = Math.min(0.85, Math.max(0.15, a.hitFrac ?? 0.4));
  if (a.action === "guard") return mix(out, a.kit === "archer" ? BOW_REST : FP_REST, FP_GUARD, ease(clamp01(p / 0.2)));
  if (a.kit === "archer") {
    const skill = a.action === "skill", hit = skill ? 0.45 : h, shot = skill || a.action === "swing";
    const up = Math.max(a.ready ?? 0, shot ? ease(clamp01(p / 0.2)) * ease(clamp01((1 - p) / 0.3)) : 0);
    mix(out, BOW_REST, BOW_AIM, up);
    if (skill) out[3] += 0.5 * up; // Arrow Rain: aimed high
    if (shot && p > hit) out[2] -= 0.05 * Math.sin(Math.min(1, (p - hit) / 0.3) * Math.PI); // the bow jumps forward as the string lets go
    if (a.action === "dash") out[1] -= 0.1 * Math.sin(Math.PI * clamp01(p));
    return out;
  }
  const slashes = a.action === "swing" && (a.kit === "rogue" || a.kit === "samurai" || (a.kit === "spear" && a.combo >= 2)); // these cut across like the blade
  if (a.kit && a.kit !== "wanderer" && a.kit !== "samurai" && !slashes && (a.action === "swing" || a.action === "skill")) { // the other heroes' own weapons
    mix(out, FP_REST, FP_REST, 0);
    if (a.kit === "marksman") { // aim, then the shot's kick
      const pull = p < h ? ease(p / h) : 0, kick = p > h ? Math.sin(Math.min(1, (p - h) / 0.3) * Math.PI) : 0;
      out[0] -= 0.2 * (1 - kick) * (p < h ? ease(p / h) : 1); out[2] += 0.06 * pull + 0.1 * kick; out[3] += 0.35 * kick;
    } else { // a thrust, a stab or a punch straight out; alternate hits come in from the left
      const k = Math.max(0, Math.sin(Math.PI * Math.min(1, p / (h + 0.15))));
      if (a.kit !== "spear" && (a.combo ?? 0) % 2) out[0] -= 0.4 * k;
      out[2] -= 0.3 * k; out[1] += 0.06 * k;
    }
    return out;
  }
  if (a.action === "skill" && a.kit === "samurai" && !a.combo) { // Still Water: the blade held level before the eyes
    mix(out, FP_REST, [0.1, -0.2, -0.5, 0.1, 0.9, -1.1], ease(clamp01(p / 0.15)));
    return out;
  }
  if (a.action === "skill") { // ease out onto the ring, one full turn (behind the view and back), ease home
    if (p < 0.15) return mix(out, FP_REST, ringStart, ease(p / 0.15));
    if (p < 0.85) return circle(out, SPIN_FROM - Math.PI * 2 * ease((p - 0.15) / 0.7));
    return mix(out, ringStart, FP_REST, ease(clamp01((p - 0.85) / 0.15)));
  }
  if (a.action === "swing" || a.action === "airslash") {
    const [start, end] = MOVES[a.kit === "spear" ? (a.combo === 3 ? 2 : 0) : a.combo === 3 ? 1 : // the Samurai's draw, from the left
       (a.combo ?? 0) % 3]; // the spear's sweep goes right to left
    const s0 = h - 0.14, s1 = h + 0.08; // the fast sweep brackets the hit frame
    if (p < s0) return mix(out, FP_REST, start, ease(clamp01(p / s0)));
    if (p < s1) {
      const k = (p - s0) / (s1 - s0);
      mix(out, start, end, ease(k));
      out[2] -= 0.12 * Math.sin(Math.PI * k); // lean into the cut
      return out;
    }
    return mix(out, end, FP_REST, ease(clamp01((p - s1) / (1 - s1))));
  }
  mix(out, FP_REST, FP_REST, 0);
  if (a.action === "dash") { const k = Math.sin(Math.PI * clamp01(p)); out[1] -= 0.08 * k; out[2] += 0.1 * k; out[3] -= 0.3 * k; }
  return out;
}
