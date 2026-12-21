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
  const a = Math.max(hitFrac - 0.11, 0.05), b = hitFrac + 0.1;
  if (p < a) return -0.3 * smooth(p / a);
  if (p < b) return lerp(-0.3, 1, smooth((p - a) / (b - a)));
  return 1 - smooth((p - b) / (1 - b));
}

const act = createPose();

// Leg length (hip to sole, m) and the thigh swing at full run (rad). A planted foot sweeps from +amp to -amp under
// the hips: one step covers 2 * LEG * sin(amp), so the phase advances pi per that distance (strideStep) and the
// feet keep pace with the ground at any speed.
export const LEG = 0.92, STRIDE_AMP = 0.8;
export const strideStep = (dist, speed) => (dist * Math.PI) / (2 * LEG * Math.sin(Math.max(0.3, STRIDE_AMP * speed)));

function runLayer(q, t, ph, speed, turn) {
  const amp = STRIDE_AMP * speed, sw = Math.sin(ph) * amp;
  for (let i = 0; i < JOINTS.length; i++) { const j = q[JOINTS[i]]; j.x = j.y = j.z = 0; }
  q.y = 0.02 * Math.sin(t * 1.6) * (1 - speed) + 0.04 * Math.abs(Math.cos(ph)) * speed;
  q.lean = 0.25 * speed;
  q.tilt = clamp(turn * 0.1, -0.25, 0.25);
  q.lThigh.x = sw; q.rThigh.x = -sw;
  // +x swings a thigh back and folds a shin back behind the knee. A knee folds while its leg swings forward
  // (thigh.x falling: cos(ph) < 0 for the left) and the planted leg stays straight.
  q.lShin.x = Math.max(0, -Math.cos(ph)) * amp * 1.1; q.rShin.x = Math.max(0, Math.cos(ph)) * amp * 1.1;
  q.lArm.x = -sw * 0.7; q.lFore.x = -0.3 - 0.3 * speed;
  q.rArm.x = sw * 0.12 - 0.5; q.rArm.z = 0.35; q.rFore.x = -0.7; // two-handed middle guard: hands at the belly, blade up and forward
  q.spine.y = Math.sin(ph) * 0.12 * speed;
  q.spine.x = 0.02 * Math.sin(t * 1.6);
  q.head.x = -q.lean * 0.5;
  q.coat.x = 0.15 + 0.5 * speed + 0.1 * Math.sin(ph * 0.5);
  q.scarf.x = 0.2 + 0.9 * speed; q.scarf.z = 0.2 * Math.sin(t * 5);
  q.blade.x = 0; // the wrist cocked, so the hilt angles off the forearm and the left fist sits clearly on it
}

// Each hero's stance over the run layer (the Wanderer's two-handed guard is runLayer's own); sw: the stride swing.
function guard(kit, q, sw) {
  if (kit === "archer") { // bow low and forward in the left hand, the right arm free
    q.rArm.x = sw * 0.7; q.rArm.z = -0.05; q.rFore.x = -0.25; q.lArm.x = -0.45 + sw * 0.1; q.lArm.z = 0.05; q.lFore.x = -0.5;
  } else if (kit === "rogue") { // crouched, a dagger forward in each hand
    q.y -= 0.06; q.lean += 0.15; q.lThigh.x -= 0.15; q.rThigh.x -= 0.15; q.lShin.x += 0.3; q.rShin.x += 0.3;
    q.rArm.x = -0.5 + sw * 0.2; q.rArm.z = 0.15; q.rFore.x = -1.0; q.lArm.x = -0.5 - sw * 0.2; q.lArm.z = -0.15; q.lFore.x = -1.0; q.blade.x = 0;
  } else if (kit === "monk") { // fists up
    q.rArm.x = -0.75 + sw * 0.15; q.rArm.z = 0.3; q.rFore.x = -1.7; q.lArm.x = -0.85 - sw * 0.15; q.lArm.z = -0.3; q.lFore.x = -1.7; q.blade.x = 0;
  } else if (kit === "spear") q.blade.x = -0.35; // the spear level, point forward
  else if (kit === "marksman") { q.rArm.x = -0.35; q.rArm.z = 0.3; q.rFore.x = -1.1; q.blade.x = -0.55; } // the rifle across the body
}

// The other heroes' attacks and skills on the action layer q (u: the swing curve, c: the combo hit). Returns false
// for what they share with the Wanderer (the dash, the air slash, Thunder Strike's spin).
function kitAction(kit, q, action, p, c, h) {
  const u = swingCurve(p, h);
  if (action === "swing") {
    if (kit === "archer") { // draw to the cheek, loose at the hit frame, the string hand flies back
      const draw = p < h ? smooth(p / h) : 1 - smooth((p - h) / 0.25);
      q.lArm.x = -1.55; q.lArm.z = 0; q.lFore.x = -0.05; q.rArm.x = -1.5; q.rArm.z = 0.35; q.rFore.x = -2.3 * draw; q.spine.y = -0.25; q.head.y = 0.2;
    } else if (kit === "marksman") aimKick(q, p, h, 1);
    else if (kit === "rogue") {
      if (c === 3) { // both daggers across
        q.rArm.x = -1.3; q.lArm.x = -1.3; q.rArm.y = lerp(-0.9, 1.0, u); q.lArm.y = lerp(0.9, -1.0, u); q.rFore.x = q.lFore.x = -0.2; q.lean = 0.35;
      } else if (c === 1) { q.lArm.x = lerp(-0.5, -1.55, u); q.lFore.x = lerp(-1.2, -0.05, u); q.hips.y = lerp(-0.2, 0.3, u); q.lean = 0.25 + 0.1 * u; }
      else { q.rArm.x = lerp(-0.5, -1.55, u); q.rFore.x = lerp(-1.2, -0.05, u); q.hips.y = lerp(0.2, -0.3, u); q.lean = 0.25 + 0.1 * u; }
    } else if (kit === "spear") {
      if (c < 2) { // a lunging thrust
        const k = c ? -1 : 1;
        q.lean = 0.15 + 0.3 * u; q.lThigh.x = -0.6 * Math.max(0, u); q.rThigh.x = 0.4 * Math.max(0, u); q.lShin.x = 0.3 * Math.max(0, u);
        q.rArm.x = lerp(-0.2, -1.3, u); q.rFore.x = lerp(-1.3, -0.1, u); q.blade.x = -0.35; q.hips.y = k * lerp(0.3, -0.2, u);
      } else { // the wide sweep
        q.rArm.x = -1.4; q.rArm.y = lerp(-1.2, 1.7, u); q.rFore.x = -0.15; q.blade.x = 0.5; q.hips.y = lerp(-0.6, 0.7, u); q.spine.y = lerp(-0.4, 0.4, u);
      }
    } else if (kit === "monk") {
      if (c === 0 || c === 1) { // jabs, right then left
        const [arm, fore, k] = c ? [q.lArm, q.lFore, -1] : [q.rArm, q.rFore, 1];
        arm.x = lerp(-0.8, -1.6, u); fore.x = lerp(-1.7, -0.05, u); q.hips.y = k * lerp(0.2, -0.35, u); q.lean = 0.2;
      } else if (c === 2) { q.rArm.x = -1.35; q.rArm.y = lerp(-1.0, 0.9, u); q.rFore.x = -0.9; q.hips.y = lerp(-0.5, 0.6, u); q.spine.y = lerp(-0.3, 0.4, u); } // hook
      else if (c === 3) { q.rThigh.x = lerp(0.2, -1.6, u); q.rShin.x = lerp(1.4, 0.05, u); q.lThigh.x = 0.15; q.lShin.x = 0.1; q.lean = -0.15; } // front kick
      else { const k = Math.max(0, u); q.hips.y = lerp(-0.9, 1.0, u); q.lThigh.x = 0.1; q.rThigh.x = -1.4 * k; q.rThigh.z = -0.7 * k; q.rShin.x = 0.3; q.lean = -0.2; q.spine.y = lerp(0.3, -0.4, u); } // roundhouse
    } else return false;
    return true;
  }
  if (action !== "skill" || kit === "rogue") return false; // Smoke Step spins like the Spin slash
  if (kit === "archer") { // Arrow Rain: loosed high
    const draw = p < 0.45 ? smooth(p / 0.45) : 1 - smooth((p - 0.45) / 0.2);
    q.lArm.x = -2.5; q.lFore.x = 0; q.rArm.x = -2.4; q.rArm.z = 0.3; q.rFore.x = -2.0 * draw; q.spine.x = -0.3; q.lean = -0.2;
  } else if (kit === "marksman") aimKick(q, p, 0.4, 1.8);
  else if (kit === "spear") { q.rArm.x = -1.35; q.rFore.x = -0.1; q.blade.x = -0.25; q.lean = 0.55; q.spine.x = 0.2; q.scarf.x = 1.2; } // Skewer Charge
  else if (kit === "monk") { // Palm Burst: both palms out
    const v = swingCurve(p, 0.45);
    q.rArm.x = q.lArm.x = lerp(-0.6, -1.55, v); q.rArm.z = 0.4; q.lArm.z = -0.4; q.rFore.x = q.lFore.x = lerp(-1.6, -0.05, v);
    q.lean = 0.3 * v; q.lThigh.x = -0.5; q.rThigh.x = 0.4;
  } else return false;
  return true;
}
// The Marksman's aim and the kick of the shot (k: how hard).
function aimKick(q, p, h, k) {
  const r = p > h ? Math.sin(Math.min(1, (p - h) / 0.3) * Math.PI) * k : 0;
  q.rArm.x = -1.25 + 0.35 * r; q.rArm.z = 0.4; q.rFore.x = -0.35; q.blade.x = -0.25 - 0.3 * r; q.spine.x = -0.25 * r; q.head.x = 0.05;
}

// phase: caller-accumulated run phase (rad); falls back to t*8 so speed changes never jump it.
export function heroPose(s, out) {
  const t = s.t ?? 0, speed = s.speed ?? 0, turn = s.turn ?? 0, phase = s.phase ?? t * 8;
  const hitFrac = clamp(s.hitFrac ?? 0.4, 0.1, 0.85);
  const hurtT = s.hurtT ?? Infinity, deathP = s.deathP ?? -1, victoryP = s.victoryP ?? -1;
  const action = s.action ?? "none", p = s.p ?? 0, kit = s.kit ?? "wanderer", sw = Math.sin(phase) * STRIDE_AMP * speed;
  runLayer(out, t, phase, speed, turn);
  guard(kit, out, sw);

  let slashW = 0; // how much an air slash owns the legs
  if (action !== "none") {
    const q = act, c = s.combo | 0;
    runLayer(q, t, phase, speed, turn);
    guard(kit, q, sw);
    const posed = kit !== "wanderer" && kitAction(kit, q, action, p, c, hitFrac); // the hero's own move
    // The rest start from the one-handed arm their poses were tuned on (the left hand still finds the grip).
    if (!posed) { q.rArm.x = sw * 0.3 - 0.2; q.rArm.z = 0; q.rFore.x = -0.5; q.blade.x = 0.6; }
    if (posed) { /* done */ } else if (action === "swing") {
      const u = swingCurve(p, hitFrac);
      q.lean = 0.15 + 0.2 * u;
      q.lThigh.x = 0.5; q.rThigh.x = -0.4; q.lShin.x = 0.2; q.coat.x += 0.4 * u;
      if (c === 0) { // forehand: wide and flat at chest height, right to left (+y), blade in line with the arm
        q.rArm.x = -1.45; q.rArm.y = lerp(-0.6, 1.6, u); q.rFore.x = -0.15; q.blade.x = 0.95; // rArm.y ~0.2 at the hit offsets the blade's outward rest yaw
        q.hips.y = lerp(-0.4, 0.5, u); q.spine.y = lerp(-0.3, 0.3, u); q.lArm.x = 0.5; q.lArm.z = 0.5;
      } else if (c === 1) { // backhand: arm across the chest, left to right, elbow bent, blade rising
        q.rArm.x = -1.1; q.rArm.z = 0.5; q.rArm.y = lerp(1.3, -1.1, u); q.rFore.x = -0.6; q.blade.x = 0.4;
        q.hips.y = lerp(0.5, -0.5, u); q.spine.y = lerp(0.3, -0.3, u); q.lArm.x = -0.9; q.lArm.z = 0.3;
      } else { // overhead slam: both arms up behind the head, down through the shoulder line, landing in front
        q.rArm.x = lerp(-2.6, -0.1, u); q.rFore.x = lerp(-0.6, 0, u); q.blade.x = lerp(-0.2, 1.4, u); // forearm still above the shoulder at the hit
        q.rArm.z = 0.35; // down the middle, so the left hand keeps the grip
        q.lArm.x = lerp(-2.4, -0.4, u); q.lArm.z = -0.3;
        q.spine.x = lerp(-0.5, 0.45, u); q.hips.y = 0.1; q.lean = 0.35 * u;
      }
    } else if (action === "airslash") { // a lunging sweep: body forward, blade flat right to left, knees tucked behind
      const u = swingCurve(p, hitFrac);
      q.lean = 0.5; q.spine.x = 0.25; q.head.x = -0.3;
      q.rArm.x = -1.5; q.rArm.y = lerp(-1.3, 1.9, u); q.rFore.x = -0.05; q.blade.x = 1.15;
      q.hips.y = lerp(-0.6, 0.6, u); q.spine.y = lerp(-0.45, 0.45, u);
      q.lArm.x = 0.7; q.lArm.z = 1.0; // the off arm flung back for balance
      q.lThigh.x = 0.25; q.lShin.x = 1.5; q.rThigh.x = -0.3; q.rShin.x = 1.25;
      q.coat.x = 0.9; q.scarf.x = 1.4;
    } else if (action === "dash") {
      const k = Math.sin(Math.PI * clamp(p, 0, 1));
      q.y = -0.25 * k; q.spine.x = 0.7 * k; q.lean = 0.4 * k;
      q.lThigh.x = k; q.rThigh.x = -0.8 * k; q.lShin.x = k;
      q.lArm.x = 0.8 * k; q.rArm.x = 0.8 * k; q.scarf.x += 0.8 * k; q.coat.x += 0.6 * k;
    } else if (action === "skill") {
      q.hips.y = TAU * clamp(p, 0, 1);
      q.rArm.z = -1.5; q.lArm.z = 1.5; q.rArm.x = -0.2; q.lArm.x = -0.2;
      q.coat.z = 0.6; q.scarf.z = 0.8; q.lThigh.x = 0.2; q.rThigh.x = -0.2;
    }
    // envelope: action layer fades in/out over the run layer (slow enough to keep the strike the fastest segment)
    const w = smooth(p / 0.2) * smooth((1 - p) / 0.3);
    if (action === "airslash") slashW = w;
    const hipsY = q.hips.y;
    out.y = lerp(out.y, q.y, w); out.lean = lerp(out.lean, q.lean, w); out.tilt = lerp(out.tilt, q.tilt, w);
    for (let i = 0; i < JOINTS.length; i++) {
      const a = out[JOINTS[i]], b = q[JOINTS[i]];
      a.x = lerp(a.x, b.x, w); a.y = lerp(a.y, b.y, w); a.z = lerp(a.z, b.z, w);
    }
    if (action === "skill" && !(kit === "archer" || kit === "spear" || kit === "monk" || kit === "marksman")) out.hips.y = hipsY; // full turns: 2*pi is the same facing as 0
  }

  // Airborne (air 0..1, vy: vertical speed over the jump speed): rising, the lead knee drives up and the trail leg
  // hangs back; falling, both legs open and reach for the floor; the coat and scarf lift. An air slash keeps its legs.
  const air = (s.air ?? 0) * (1 - slashW);
  if (air > 0) {
    const up = clamp(s.vy ?? 0, 0, 1), down = clamp(-(s.vy ?? 0), 0, 1), mid = 1 - up - down;
    out.lThigh.x = lerp(out.lThigh.x, -1.1 * up - 0.7 * mid - 0.35 * down, air);
    out.lShin.x = lerp(out.lShin.x, 1.3 * up + 0.9 * mid + 0.3 * down, air);
    out.rThigh.x = lerp(out.rThigh.x, 0.35 * up + 0.1 * mid - 0.15 * down, air);
    out.rShin.x = lerp(out.rShin.x, 0.5 * up + 0.6 * mid + 0.2 * down, air);
    out.lean = lerp(out.lean, 0.15 * up + 0.05 * mid - 0.05 * down, air);
    out.lArm.z += 0.6 * air; out.lArm.x -= 0.3 * up * air;
    out.coat.x += (0.2 + 0.5 * down) * air; out.scarf.x += (0.4 + 0.6 * down) * air;
  }
  const landT = s.landT ?? Infinity; // a short squash as the feet hit the floor
  if (landT < 0.18) {
    const k = Math.sin((Math.PI * landT) / 0.18);
    out.y -= 0.16 * k; out.lean += 0.15 * k;
    out.lThigh.x -= 0.55 * k; out.rThigh.x -= 0.55 * k; out.lShin.x += 0.8 * k; out.rShin.x += 0.8 * k;
  }

  if (hurtT < 0.25) { const f = 1 - hurtT / 0.25; out.spine.x -= 0.5 * f; out.head.x -= 0.3 * f; out.lean -= 0.2 * f; }

  if (deathP >= 0) {
    const e = smooth(deathP), k = 1 - e;
    for (let i = 0; i < JOINTS.length; i++) { const q = out[JOINTS[i]]; q.x *= k; q.y *= k; q.z *= k; }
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

export function copyPose(src, dst) {
  dst.y = src.y; dst.lean = src.lean; dst.tilt = src.tilt;
  for (let i = 0; i < JOINTS.length; i++) {
    const a = src[JOINTS[i]], b = dst[JOINTS[i]];
    b.x = a.x; b.y = a.y; b.z = a.z;
  }
  return dst;
}

// Pulls `out` back toward `from` by smooth(k), k = 1 at an action switch falling to 0 (hides the snap).
// hips.y takes the short way round, so the Spin slash's 2*pi never unwinds.
export function crossfade(from, out, k) {
  const w = smooth(k);
  out.y += w * (from.y - out.y); out.lean += w * (from.lean - out.lean); out.tilt += w * (from.tilt - out.tilt);
  for (let i = 0; i < JOINTS.length; i++) {
    const a = from[JOINTS[i]], b = out[JOINTS[i]];
    let dy = a.y - b.y;
    if (i === 0) dy -= Math.round(dy / TAU) * TAU; // JOINTS[0] is hips
    b.x += w * (a.x - b.x); b.y += w * dy; b.z += w * (a.z - b.z);
  }
  return out;
}
