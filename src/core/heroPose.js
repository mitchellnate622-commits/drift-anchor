// Pure hero pose math: state in, Euler angles out. No three, no DOM, no allocation.
export const JOINTS = ["hips", "spine", "head", "lThigh", "lShin", "rThigh", "rShin", "lArm", "lFore", "rArm", "rFore", "blade", "coat", "scarf"];

// The pose's plain numbers. aimX, aimY, aimW: a two-handed weapon's pitch and yaw off the hero's facing (up and left
// are -x and +y) and how firmly it holds them, whatever the arms do; slide: how far the left hand moves along the shaft.
// alt: the second weapon is out (the Marksman's launcher). pull, grab: how far the Archer's string is drawn (m) and how firmly the right hand is on it.
const NUMS = ["y", "lean", "tilt", "aimX", "aimY", "aimW", "slide", "pull", "grab", "alt"];
export function createPose() {
  const o = {};
  for (const n of NUMS) o[n] = 0;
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
  const held = b + (1 - b) * 0.25; // a beat at the end of the cut, for its weight
  return 1 - smooth((p - held) / (1 - held));
}

const act = createPose();

// Puts a fist at (x, y, z) in the spine's frame (x left, y up from the belt, z forward) by turning the arm: the elbow
// bends below the line. Out of reach, the arm points at it. Shoulders and bones as in world/models.js.
const SHOULDER_X = 0.26, SHOULDER_Y = 0.43, UPPER = 0.3, FORE = 0.29;
function fist(q, side, x, y, z) {
  const arm = q[side + "Arm"], dx = x - (side === "l" ? SHOULDER_X : -SHOULDER_X), dy = y - SHOULDER_Y;
  const r = Math.hypot(dx, z), D = clamp(Math.hypot(r, dy), 0.05, UPPER + FORE - 1e-3), to = Math.atan2(-r, -dy);
  const a = Math.acos(clamp((UPPER * UPPER + D * D - FORE * FORE) / (2 * UPPER * D), -1, 1));
  const b = Math.acos(clamp((FORE * FORE + D * D - UPPER * UPPER) / (2 * FORE * D), -1, 1));
  arm.x = to + a; arm.y = Math.atan2(dx, z); arm.z = 0;
  q[side + "Fore"].x = -(a + b);
}
const aim = (q, x, y) => { q.aimX = x; q.aimY = y; q.aimW = 1; };
const turnTo = (q, y) => { q.spine.y = y; q.head.y = -y; }; // the chest turned, the eyes ahead

// Leg length (hip to sole, m) and the thigh swing at full run (rad). A planted foot sweeps from +amp to -amp under
// the hips: one step covers 2 * LEG * sin(amp), so the phase advances pi per that distance (strideStep) and the
// feet keep pace with the ground at any speed.
export const LEG = 0.92, STRIDE_AMP = 0.8;
export const strideStep = (dist, speed) => (dist * Math.PI) / (2 * LEG * Math.sin(Math.max(0.3, STRIDE_AMP * speed)));

function runLayer(q, t, ph, speed, turn) {
  const amp = STRIDE_AMP * speed, sw = Math.sin(ph) * amp;
  for (let i = 0; i < JOINTS.length; i++) { const j = q[JOINTS[i]]; j.x = j.y = j.z = 0; }
  for (let i = 0; i < NUMS.length; i++) q[NUMS[i]] = 0;
  q.y = 0.02 * Math.sin(t * 1.6) * (1 - speed) + 0.04 * Math.abs(Math.cos(ph)) * speed;
  q.lean = 0.25 * speed;
  q.tilt = clamp(turn * 0.1, -0.25, 0.25);
  q.lThigh.x = sw; q.rThigh.x = -sw;
  // +x swings a thigh back and folds a shin back behind the knee. A knee folds while its leg swings forward
  // (thigh.x falling: cos(ph) < 0 for the left) and the planted leg stays straight.
  q.lShin.x = Math.max(0, -Math.cos(ph)) * amp * 1.1; q.rShin.x = Math.max(0, Math.cos(ph)) * amp * 1.1;
  q.lArm.x = -sw * 0.7; q.lFore.x = -0.3 - 0.3 * speed;
  q.rArm.x = sw * 0.12 - 0.5; q.rArm.z = 0.35; q.rFore.x = -0.7; // two-handed middle guard: hands at the belly, blade up and forward
  q.hips.y = -0.1 * Math.sin(ph) * speed; q.hips.z = 0.05 * Math.cos(ph) * speed; // the hips roll over the planted leg, the chest turns against them
  q.spine.y = Math.sin(ph) * 0.22 * speed; q.spine.z = -q.hips.z;
  q.spine.x = 0.035 * Math.sin(t * 1.6);
  q.head.x = -q.lean * 0.5;
  q.coat.x = 0.15 + 0.5 * speed + 0.1 * Math.sin(ph * 0.5);
  q.scarf.x = 0.2 + 0.9 * speed; q.scarf.z = 0.2 * Math.sin(t * 5);
  q.blade.x = 0; // the wrist cocked, so the hilt angles off the forearm and the left fist sits clearly on it
}

// Each hero's stance over the run layer (the Wanderer's two-handed guard is runLayer's own); sw: the stride swing.
// ready (0..1): a ranged hero who just shot keeps the weapon up, so shots in a row never drop it.
function guard(kit, q, sw, ready) {
  if (kit === "archer") { // the bow low in the left hand, the right arm free; ready: the bow up
    q.rArm.x = sw * 0.7; q.rArm.z = -0.05; q.rFore.x = -0.25; q.lArm.x = -0.45 + sw * 0.1; q.lArm.z = 0.05; q.lFore.x = -0.5;
    if (ready > 0) { bowDraw(alt, 0, 0); mixUpper(q, alt, ready); }
  } else if (kit === "rogue") { // crouched, a dagger forward in each hand
    q.y -= 0.06; q.lean += 0.15; q.lThigh.x -= 0.15; q.rThigh.x -= 0.15; q.lShin.x += 0.3; q.rShin.x += 0.3;
    q.rArm.x = -0.5 + sw * 0.2; q.rArm.z = 0.15; q.rFore.x = -1.0; q.lArm.x = -0.5 - sw * 0.2; q.lArm.z = -0.15; q.lFore.x = -1.0; q.blade.x = 0;
  } else if (kit === "monk") { // fists up
    q.rArm.x = -0.75 + sw * 0.15; q.rArm.z = 0.3; q.rFore.x = -1.7; q.lArm.x = -0.85 - sw * 0.15; q.lArm.z = -0.3; q.lFore.x = -1.7; q.blade.x = 0;
  } else if (kit === "spear" && ready > 0.5) { // the spear is thrown: empty hands, up and open (alt: nothing in them)
    q.rArm.x = -0.55 + sw * 0.3; q.rArm.z = 0.2; q.rFore.x = -1.2; q.lArm.x = -0.6 - sw * 0.3; q.lArm.z = -0.2; q.lFore.x = -1.2; q.alt = 1;
  } else if (kit === "spear") { // the shaft along the right hip, point forward
    turnTo(q, -0.5 + q.spine.y * 0.5); fist(q, "r", -0.27, 0.06 - sw * 0.03, 0.14); aim(q, -0.18, 0.28);
  } else if (kit === "marksman") { // the rifle across the chest, muzzle up and left; ready: shouldered
    turnTo(q, -0.2 + q.spine.y * 0.5); fist(q, "r", -0.14, 0.08 - sw * 0.03, 0.3); aim(q, -0.6, 0.75);
    if (ready > 0) { rifleAim(alt, 0); mixUpper(q, alt, ready); }
  } else if (kit === "samurai") { // sheathed: the hand on the hilt at the left hip, the blade back along it; ready: drawn, middle guard
    turnTo(q, 0.35 + q.spine.y * 0.5); q.y -= 0.05; q.lThigh.x -= 0.12; q.rThigh.x -= 0.12; q.lShin.x += 0.24; q.rShin.x += 0.24;
    sheath(q);
    if (ready > 0) { turnTo(alt, -0.3 + sw * 0.05); katana(alt, 0.02, 0.1, 0.34, -0.55, 0.08); mixUpper(q, alt, ready); }
  } else if (kit === "mage") { // the staff upright in the right hand, the left hand low and open; ready: the staff toward the target
    q.lArm.x = -0.35 - sw * 0.4; q.lArm.z = 0.18; q.lFore.x = -0.7;
    fist(q, "r", -0.34, 0.14 - sw * 0.03, 0.24); aim(q, -1.4 + 0.1 * speedLean(q), -0.1);
    if (ready > 0) { staffAim(alt, 0); mixUpper(q, alt, ready); }
  } else if (kit === "cyborg") { // side on and low, the left blade out ahead, the right one drawn back
    turnTo(q, -0.35 + q.spine.y * 0.5); q.y -= 0.07; q.lean += 0.12; q.lThigh.x -= 0.3 * (1 - speedLean(q)); q.rThigh.x += 0.12; q.lShin.x += 0.4; q.rShin.x += 0.3;
    q.lArm.x = -0.75 - sw * 0.2; q.lArm.z = -0.1; q.lFore.x = -0.75; q.rArm.x = 0.15 + sw * 0.25; q.rArm.z = -0.35; q.rFore.x = -1.35; q.blade.x = 0;
  } else if (kit === "wolf") { // hunched, the claws hanging wide; ready: the beast, lower still, its arms out
    const b = ready > 0.5 ? 1 : 0;
    q.alt = b; q.y -= 0.07 + 0.07 * b; q.lean += 0.22 + 0.12 * b; q.spine.x += 0.14 + 0.1 * b; q.head.x -= 0.3 + 0.24 * b;
    q.lThigh.x -= 0.3 + 0.15 * b; q.rThigh.x -= 0.16 + 0.15 * b; q.lShin.x += 0.5 + 0.2 * b; q.rShin.x += 0.42 + 0.2 * b;
    q.rArm.x = -0.45 + sw * 0.5; q.lArm.x = -0.5 - sw * 0.5; q.rArm.z = -0.28 - 0.2 * b; q.lArm.z = 0.28 + 0.2 * b; q.rFore.x = q.lFore.x = -0.75; q.blade.x = 0;
    q.coat.x += 0.15; q.coat.z = 0.16 * Math.sin(q.scarf.z * 8); // the tail sways
  } else if (kit === "parasite") { // slouched, the living arm held away from the body as if it were someone else's; ready: the tendrils out
    q.alt = ready > 0.5 ? 1 : 0; q.lean += 0.1 + 0.12 * q.alt; q.spine.x += 0.1; q.head.x -= 0.14; q.head.z = 0.1; q.y -= 0.03 + 0.05 * q.alt;
    turnTo(q, -0.25 + q.spine.y * 0.5); q.rArm.x = -0.35 + sw * 0.15 + 0.1 * Math.sin(q.scarf.z * 6); q.rArm.z = -0.42; q.rFore.x = -0.95 + 0.18 * Math.sin(q.scarf.z * 9); q.lArm.x = -0.05 - sw * 0.5; q.lArm.z = 0.12; q.lFore.x = -0.3; q.blade.x = 0;
    q.lThigh.x -= 0.1; q.lShin.x += 0.18; q.rShin.x += 0.12;
  } else if (kit === "arsonist") { // the thrower low across the body, the tank on the back; ready: levelled from the hip
    turnTo(q, -0.25 + q.spine.y * 0.5); fist(q, "r", -0.17, 0.05 - sw * 0.03, 0.22); aim(q, -0.1, 0.6);
    if (ready > 0) { nozzle(alt, 0); mixUpper(q, alt, ready); }
  } else if (kit === "bomber") { // bouncing on the toes, a bomb weighed in the right hand
    q.rArm.x = -0.5 + sw * 0.25; q.rArm.z = 0.05; q.rFore.x = -1.35; q.lArm.x = -0.15 - sw * 0.6; q.lArm.z = 0.2; q.lFore.x = -0.6; q.blade.x = 0; q.spine.y -= 0.12;
    if (ready > 0) { q.rArm.x = lerp(q.rArm.x, -1.9, ready); q.rArm.z = lerp(q.rArm.z, -0.4, ready); q.rFore.x = lerp(q.rFore.x, -1.7, ready); q.lArm.x = lerp(q.lArm.x, -1.1, ready); q.lFore.x = lerp(q.lFore.x, -0.25, ready); }
  }
}
// The flamethrower levelled at the target, both hands on it; k: the shake of the jet.
function nozzle(q, k) { turnTo(q, -0.42); q.spine.x = 0.06 - 0.04 * k; q.head.x = q.pull = q.grab = q.slide = q.alt = 0; fist(q, "r", -0.08, 0.12 + 0.012 * k, 0.2 - 0.02 * k); aim(q, -0.02 - 0.03 * k, 0.02 * k); }
// Something flung overarm with the right hand: far back over the shoulder, then through.
function fling(q, v, high = 0) {
  q.rArm.x = lerp(-3.0, -0.85, v); q.rArm.y = lerp(-0.35, 0.45, v); q.rArm.z = 0; q.rFore.x = lerp(-1.5, -0.08, v); q.lArm.x = lerp(-1.5, 0.45, v); q.lArm.y = 0; q.lArm.z = 0.3; q.lFore.x = -0.4;
  turnTo(q, lerp(-0.75, 0.55, v)); q.spine.x = lerp(-0.3 - high, 0.2, v); q.lean = 0.28 * v; q.lThigh.x = lerp(-0.7, -0.5, v); q.lShin.x = 0.45; q.rThigh.x = lerp(0.1, 0.55, v); q.y = lerp(0.03, -0.09, v);
}
const speedLean = (q) => q.lean * 2;
const katana = (q, x, y, z, ax, ay) => { fist(q, "r", x, y, z); aim(q, ax, ay); q.spine.x = q.head.x = q.pull = q.grab = q.slide = q.alt = 0; };
// The blade home in its scabbard: the hilt at the left hip, forward; the blade points back and a little down.
function sheath(q) { fist(q, "r", 0.17, 0.05, 0.3); aim(q, 0.2, 2.85); q.slide = 0.32; q.alt = 1; } // alt: the blade out of sight; the left hand at its mouth
// The staff's head thrust at the target (k: how far), the free hand drawing back.
function staffAim(q, k) {
  turnTo(q, -0.45 + 0.35 * k); q.spine.x = q.head.x = q.pull = q.grab = q.slide = q.alt = 0;
  fist(q, "r", -0.16 + 0.06 * k, 0.26 + 0.08 * k, 0.26 + 0.22 * k); aim(q, -0.75 + 0.6 * k, 0.05);
  q.lArm.x = -0.9 + 0.7 * k; q.lArm.y = 0; q.lArm.z = 0.5; q.lFore.x = -1.1;
}
// Eases everything above the hips from q toward b.
const UPPER_BODY = ["spine", "head", "lArm", "lFore", "rArm", "rFore", "blade"], alt = createPose();
function mixUpper(q, b, k) {
  for (let i = 0; i < UPPER_BODY.length; i++) {
    const a = q[UPPER_BODY[i]], c = b[UPPER_BODY[i]];
    a.x = lerp(a.x, c.x, k); a.y = lerp(a.y, c.y, k); a.z = lerp(a.z, c.z, k);
  }
  for (let i = 3; i < NUMS.length; i++) q[NUMS[i]] = lerp(q[NUMS[i]], b[NUMS[i]], k); // not y, lean, tilt
}
// The bow up at the target (rise: radians above level), side on. d: 0 the bow arm bent, the string hand coming to the
// string; 1 full draw, the bow pushed out straight and the hand back at the cheek. The forearm, so the bow, stays level.
function bowDraw(q, d, rise) {
  turnTo(q, -0.95);
  q.spine.x = -0.35 * rise;
  q.lArm.x = lerp(-0.75, -1.5, d) - rise; q.lFore.x = lerp(-0.82, -0.07, d); q.lArm.y = 0.95; q.lArm.z = 0;
  q.rArm.x = -1.0; q.rArm.y = 0.7; q.rArm.z = 0; q.rFore.x = -1.4;
  q.pull = 0.36 * smooth((d - 0.15) / 0.85); q.grab = smooth(d / 0.3);
}
// The rifle at the shoulder, level at the target; r: the kick, up and back.
function rifleAim(q, r) {
  turnTo(q, -0.7);
  q.spine.x = -0.12 * r; q.head.x = 0.05; q.pull = q.grab = q.slide = 0;
  fist(q, "r", 0.08, 0.35 + 0.03 * r, 0.34 - 0.08 * r);
  aim(q, -0.3 * r, 0);
}
const kick = (p, h) => (p > h ? Math.sin(Math.min(1, (p - h) / 0.3) * Math.PI) : 0);

// The other heroes' own attacks, skills and moves on the action layer q (u: the swing curve, c: the combo hit).
// Returns false for what they share with the Wanderer.
function kitAction(kit, q, action, p, c, h) {
  const u = swingCurve(p, h), f = Math.max(0, u);
  if (kit === "archer") {
    if (action !== "swing" && action !== "skill") return false;
    const sk = action === "skill", hit = sk ? 0.45 : h, d = p < hit ? smooth(p / hit) : 0; // Arrow Rain: loosed high
    bowDraw(q, p < hit ? d : 1 - smooth((p - hit - 0.2) / 0.3), sk && c !== 2 ? 0.95 : 0); // the Binding Arrow flies level
    if (p >= hit) { // the string snaps back and the hand flies past the ear
      const k = 1 - smooth((p - hit - 0.2) / 0.3);
      q.pull = q.grab = 0;
      q.rArm.x = lerp(-1.0, -1.3, k); q.rArm.y = lerp(0.7, -0.4, k); q.rFore.x = lerp(-1.4, -2.0, k);
    }
    return true;
  }
  if (kit === "marksman") {
    if (action === "swing") rifleAim(q, kick(p, h));
    else if (action === "skill" && c === 2) { // Point Blank: from the hip, and the kick lifts him off his feet
      const r = p < 0.2 ? -0.25 * smooth(p / 0.16) : 1 - smooth((p - 0.2) / 0.6); // set, then the kick at the very shot
      rifleAim(q, 0); turnTo(q, -0.5); fist(q, "r", -0.16, 0.1 + 0.12 * r, 0.3 - 0.16 * r); aim(q, -0.5 * r, 0); q.lean = -0.55 * r; q.head.x = 0.3 * r; q.lThigh.x = -0.9 * r - 0.1; q.lShin.x = 0.5 * r; q.rThigh.x = -0.5 * r + 0.2; q.rShin.x = 0.9 * r; q.coat.x = -0.5 * r;
    }
    else if (action === "skill") { // Deadeye: down on one knee's bend, dead still, then shot upon shot
      const g = smooth(p / 0.2), shot = p > 0.31 && p < 0.8 ? Math.max(0, 1 - 2.2 * ((p * 8.6) % 1)) : 0;
      rifleAim(q, 0.8 * shot); q.y = -0.2 * g; q.lThigh.x = -0.95 * g; q.lShin.x = 1.05 * g; q.rThigh.x = 0.35 * g; q.rShin.x = 0.75 * g; q.lean = 0.08 * g; q.scarf.x = 0.6;
    }
    else return action === "dash" && crouchDash(q, p);
    return true;
  }
  if (kit === "spear") {
    if (action === "dash") return crouchDash(q, p);
    if (action === "skill" && c === 2) { // Spinning Wall: the spear level at arm's length, round and round
      q.hips.y = TAU * 3 * p; q.lean = 0.1; q.y = -0.08; q.head.y = 0;
      fist(q, "r", -0.02, 0.28, 0.42); q.slide = -0.2; aim(q, 0, 1.5); q.lThigh.x = -0.4; q.rThigh.x = 0.35; q.lShin.x = 0.3; q.rShin.x = 0.25; q.coat.z = 0.5; q.scarf.z = 0.6;
      return true;
    }
    if (action === "skill" && c === 0) { // the throw: the arm whips over and down, the body after it
      const w = smooth(p / 0.45);
      q.rArm.x = lerp(-2.9, -0.9, w); q.rArm.y = lerp(-0.3, 0.4, w); q.rArm.z = 0; q.rFore.x = lerp(-0.9, -0.05, w); q.lArm.x = lerp(-1.4, 0.4, w); q.lArm.z = 0.3; q.lFore.x = -0.4;
      turnTo(q, lerp(-0.7, 0.6, w)); q.lean = 0.35 * w; q.lThigh.x = -0.7 * w; q.lShin.x = 0.5 * w; q.rThigh.x = 0.55 * w; q.y = -0.1 * w; q.alt = 1;
      return true;
    }
    if (action === "skill") { // the leap to it: stretched out flat, reaching
      q.lean = 0.95; q.head.x = -0.6; q.rArm.x = -2.7; q.rArm.z = 0; q.rFore.x = -0.1; q.lArm.x = 0.7; q.lArm.z = 0.3; q.lFore.x = -0.3;
      q.lThigh.x = 0.5; q.rThigh.x = 0.15; q.lShin.x = 0.5; q.rShin.x = 0.8; q.coat.x = 1; q.scarf.x = 1.5; q.y = 0.15; q.alt = 1;
      return true;
    }
    if (action === "swing" && c === 3) { // the overhead: up behind the head, down into the floor ahead
      const w = (u + 0.3) / 1.3;
      turnTo(q, 0); fist(q, "r", -0.06, lerp(0.86, 0.14, w), lerp(0.08, 0.46, w)); aim(q, lerp(-2.3, 0.22, w), 0); q.slide = -0.4;
      q.spine.x = lerp(-0.35, 0.35, w); q.lean = 0.1 + 0.25 * f; q.lThigh.x = -0.7 * f; q.lShin.x = 0.7 * f; q.rThigh.x = 0.5 * f; q.y = 0.1 * (1 - w) - 0.16 * f;
      return true;
    }
    if (action === "swing" && c < 2) { // a lunging thrust
      const w = f;
      q.lean = 0.12 + 0.2 * w; q.y = -0.1 * w;
      q.lThigh.x = -0.85 * w; q.lShin.x = 0.75 * w; q.rThigh.x = 0.6 * w; q.rShin.x = 0.1 * w;
      turnTo(q, lerp(-0.75, -0.15, w)); q.spine.x = 0; q.head.x = -q.lean * 0.7;
      fist(q, "r", lerp(-0.3, -0.1, w), lerp(0.12, 0.2, w) + (c ? 0.08 : 0), lerp(0.02, 0.4, w));
      q.slide = -0.34 * w; aim(q, 0.02, 0.02);
      return true;
    }
    if (action !== "swing" && action !== "airslash") return false;
    // The wide sweep, right to left, both hands close together; in the air, knees tucked.
    turnTo(q, lerp(-0.7, 0.75, (u + 0.3) / 1.3)); q.hips.y = lerp(-0.35, 0.45, f); q.head.y *= 0.6; q.lean = 0.2;
    fist(q, "r", -0.02, 0.2, 0.38);
    q.slide = -0.46; aim(q, 0.05, lerp(-1.1, 1.5, (u + 0.3) / 1.3));
    q.lThigh.x = -0.35; q.rThigh.x = 0.35; q.lShin.x = 0.25; q.coat.x += 0.3 * f;
    if (action === "airslash") tuck(q);
    return true;
  }
  if (kit === "rogue") {
    q.lean = 0.3; q.lThigh.x = -0.5 * f - 0.1; q.rThigh.x = 0.45 * f; q.lShin.x = 0.4; q.rShin.x = 0.2;
    if (action === "swing" && c === 0) { slashArm(q, "r", -1, u); q.lean += 0.1 * f; } // right dagger, right to left
    else if (action === "swing" && c === 1) { slashArm(q, "l", 1, u); q.lean += 0.1 * f; } // left dagger, left to right
    else if (action === "swing" && c === 2) { // the right one again, driven down from over the shoulder
      q.rArm.x = lerp(-2.7, -1.0, f); q.rArm.y = lerp(-0.3, 0.5, f); q.rArm.z = 0; q.rFore.x = lerp(-1.4, -0.05, f); q.spine.y = lerp(-0.5, 0.5, f); q.lean += 0.15 * f;
    } else if (action === "swing" || action === "airslash" || action === "skill") { // both daggers across: out wide, then crossed
      const v = action === "skill" ? swingCurve(p, 0.5) : u, w = (v + 0.3) / 1.3;
      q.rArm.x = q.lArm.x = -1.4; q.rArm.z = q.lArm.z = 0; q.rArm.y = lerp(-1.3, 0.95, w); q.lArm.y = lerp(1.3, -0.95, w);
      q.rFore.x = q.lFore.x = lerp(-0.5, -0.1, w); q.spine.x = 0.25 * Math.max(0, v);
      if (action === "skill") { q.y = -0.22; q.lean = 0.45; q.lThigh.x = -0.9; q.lShin.x = 1.1; q.rThigh.x = 0.3; q.rShin.x = 0.9; } // Smoke Step: out of the smoke in a crouch
      if (action === "airslash") tuck(q);
    } else return false;
    return true;
  }
  if (kit === "samurai") {
    if (action === "dash") return crouchDash(q, p);
    q.alt = q.slide = 0; // drawn
    const w = (u + 0.3) / 1.3; // 0 wound up .. 1 cut through
    q.lThigh.x = -0.55 * f - 0.15; q.rThigh.x = 0.5 * f + 0.1; q.lShin.x = 0.45 * f + 0.2; q.rShin.x = 0.15; q.y = -0.08; q.lean = 0.15 + 0.12 * f;
    if (action === "skill" && c === 0) { // Still Water: low and still, the blade drawn level at the eyes
      const k = smooth(p / 0.12);
      turnTo(q, lerp(0, -0.6, k)); katana(q, -0.2, lerp(0.1, 0.52, k), 0.3, 0.02, 0.35); turnTo(q, lerp(0, -0.6, k));
      q.lThigh.x = -0.75; q.lShin.x = 0.85; q.rThigh.x = 0.6; q.rShin.x = 0.25; q.y = -0.2; q.lean = 0.12;
    } else if (action === "skill" || c === 3) { // the answer, and the draw: from the left hip out and across to the right
      const v = action === "skill" ? smooth(p / 0.45) : w;
      turnTo(q, lerp(0.75, -0.85, v)); q.hips.y = lerp(0.3, -0.35, v);
      fist(q, "r", lerp(0.17, -0.34, v), lerp(0.05, 0.38, v), lerp(0.28, 0.38, v)); aim(q, lerp(0.2, -0.05, Math.min(1, v * 2)), lerp(2.85, -1.5, v));
      q.slide = 0; q.lThigh.x = -0.95 * f - 0.2; q.lShin.x = 0.8 * f + 0.2; q.rThigh.x = 0.75 * f; q.lean = 0.35 * f + 0.1; q.scarf.x += 0.6 * f;
    } else if (action === "airslash" || c < 2) { // two diagonal cuts, down to the left, then back up to the right
      const s = c === 1 && action !== "airslash" ? -1 : 1;
      turnTo(q, s * lerp(-0.6, 0.6, w)); q.hips.y = s * lerp(-0.3, 0.35, w);
      fist(q, "r", s * lerp(-0.2, 0.12, w), lerp(0.5, 0.16, s > 0 ? w : 1 - w), 0.36); aim(q, lerp(-0.7, 0.35, s > 0 ? w : 1 - w), s * lerp(-1.2, 1.3, w));
      if (action === "airslash") tuck(q);
    } else { // the third: straight down from over the head
      turnTo(q, 0); fist(q, "r", -0.03, lerp(0.85, 0.12, w), lerp(0.05, 0.42, w)); aim(q, lerp(-2.4, 0.3, w), 0); q.spine.x = lerp(-0.3, 0.3, w); q.lean += 0.1 * f;
    }
    return true;
  }
  if (kit === "cyborg") {
    if (action === "dash") return crouchDash(q, p);
    const w = (u + 0.3) / 1.3;
    q.lean = 0.22 + 0.1 * f; q.lThigh.x = -0.6 * f - 0.15; q.rThigh.x = 0.5 * f; q.lShin.x = 0.45; q.rShin.x = 0.2; q.y = -0.08;
    if (action === "swing" && c === 0) slashArm(q, "r", -1, u);
    else if (action === "swing" && c === 1) slashArm(q, "l", 1, u);
    else if (action === "swing" && c === 3) { // both blades up overhead, then down through the floor line
      q.rArm.x = q.lArm.x = lerp(-3.0, -0.75, w); q.rArm.y = q.lArm.y = 0; q.rArm.z = 0.12; q.lArm.z = -0.12; q.rFore.x = q.lFore.x = lerp(-0.8, -0.1, w); turnTo(q, 0);
      q.spine.x = lerp(-0.4, 0.4, w); q.y = lerp(0.12, -0.2, w); q.lean = 0.35 * f;
    } else if (action === "swing" || action === "airslash") { // out wide, then crossed
      q.rArm.x = q.lArm.x = -1.4; q.rArm.z = q.lArm.z = 0; q.rArm.y = lerp(-1.3, 0.95, w); q.lArm.y = lerp(1.3, -0.95, w); q.rFore.x = q.lFore.x = lerp(-0.5, -0.1, w); turnTo(q, 0);
      if (action === "airslash") tuck(q);
    } else if (action === "skill" && c === 2) { // Arm Cannon: the right arm straight out, held up by the left; the kick throws it up
      const r = Math.max(kick(p, 0.42), kick(p, 0.75) * 0.6), up = smooth(p / 0.2);
      turnTo(q, 0.35 * up); q.rArm.x = lerp(-0.6, -1.5, up) - 0.5 * r; q.rArm.y = -0.35; q.rArm.z = 0; q.rFore.x = -0.05; q.lArm.x = -1.35 - 0.4 * r; q.lArm.y = -0.75; q.lArm.z = 0; q.lFore.x = -0.35;
      q.alt = 1; q.lThigh.x = -0.6; q.rThigh.x = 0.55; q.lShin.x = 0.4; q.rShin.x = 0.2; q.y = -0.15; q.lean = 0.12 - 0.3 * r; q.spine.x = -0.15 * r;
    } else if (action === "skill" && c === 3) { // Hook Wire: the left arm thrown out, then hauled back
      const out = smooth(p / 0.25), back = smooth((p - 0.35) / 0.3);
      turnTo(q, lerp(0.3, -0.6, out) + 1.1 * back); q.lArm.x = lerp(-0.4, -1.55, out) + 0.9 * back; q.lArm.y = 0; q.lArm.z = 0.1; q.lFore.x = lerp(-1.2, -0.05, out) - 1.5 * back; q.lean = 0.3 * out - 0.4 * back;
    } else if (action === "skill") { // Overclock: chest thrown out, arms flung wide
      const k = Math.sin(Math.PI * smooth(p));
      turnTo(q, 0); q.spine.x = -0.35 * k; q.head.x = -0.25 * k; q.rArm.x = q.lArm.x = -0.35; q.rArm.z = -1.1 * k; q.lArm.z = 1.1 * k; q.rFore.x = q.lFore.x = -0.4; q.lean = 0.05; q.y = 0.06 * k - 0.05;
    } else return false;
    return true;
  }
  if (kit === "wolf") {
    if (action === "dash") return crouchDash(q, p);
    const w = (u + 0.3) / 1.3;
    if (action === "swing" && c < 2) { // a claw raked down across, right then left
      const s = c ? 1 : -1, a = q[c ? "lArm" : "rArm"];
      a.x = lerp(-2.6, -0.85, w); a.y = s * lerp(0.6, -0.8, w); a.z = 0; q[c ? "lFore" : "rFore"].x = lerp(-0.9, -0.1, w); q.spine.y = s * lerp(0.6, -0.7, w); q.head.y = -q.spine.y;
      q.lean = 0.4 + 0.2 * f; q[c ? "rThigh" : "lThigh"].x = -0.9 * f; q[c ? "lThigh" : "rThigh"].x = 0.6 * f;
    } else if (action === "swing" || action === "airslash") { // both claws in under the ribs, then torn apart
      q.rArm.x = q.lArm.x = lerp(-1.1, -1.5, w); q.rArm.z = q.lArm.z = 0; q.rArm.y = lerp(0.8, -1.35, w); q.lArm.y = lerp(-0.8, 1.35, w); q.rFore.x = q.lFore.x = lerp(-0.9, -0.15, w);
      q.spine.x = lerp(0.4, -0.25, w); q.lean = 0.4; q.lThigh.x = -0.8 * f; q.rThigh.x = 0.5 * f; q.head.x = -0.4;
      if (action === "airslash") tuck(q);
    } else if (action === "skill" && c === 0) { // Maul: a low bound, one knee driving forward, claws reaching ahead
      const k = smooth(p / 0.25) * (1 - smooth((p - 0.7) / 0.3));
      q.lean = 0.35 + 0.45 * k; q.head.x = -0.7 * k; q.rArm.x = lerp(-0.6, -2.3, k); q.lArm.x = lerp(-0.6, -1.7, k); q.rArm.z = -0.2; q.lArm.z = 0.2; q.rFore.x = q.lFore.x = -0.35; q.y = -0.18 * k;
      q.lThigh.x = lerp(-0.4, -1.75, k); q.lShin.x = lerp(0.6, 1.5, k); q.rThigh.x = 0.15 * k; q.rShin.x = lerp(0.4, 0.5, k); q.coat.x = -0.45 * k; // the tail streams out behind
    } else if (action === "skill") { // Blood Moon: the howl, head back, arms wide
      const k = smooth(p / 0.2) * (1 - smooth((p - 0.8) / 0.2));
      q.spine.x = -0.45 * k; q.head.x = -0.95 * k; q.lean = 0.05; q.rArm.x = q.lArm.x = 0.15; q.rArm.z = -0.75 * k; q.lArm.z = 0.75 * k; q.rFore.x = q.lFore.x = -0.9 * k; q.y = -0.04;
    } else return false;
    return true;
  }
  if (kit === "parasite") { // the arm does the work; the rest of him is dragged after it
    if (action === "dash") return crouchDash(q, p);
    const w = (u + 0.3) / 1.3;
    q.lean = 0.2 + 0.14 * f; q.lThigh.x = -0.55 * f - 0.1; q.rThigh.x = 0.5 * f; q.lShin.x = 0.4; q.rShin.x = 0.2; q.y = -0.07; q.lArm.x = 0.35; q.lArm.z = 0.35; q.lFore.x = -0.7;
    if (action === "swing" && c < 2) { // thrown out wide across, there and back
      const v = c ? 1 - w : w;
      q.rArm.x = -1.45; q.rArm.y = lerp(-1.35, 1.0, v); q.rArm.z = 0; q.rFore.x = lerp(-0.8, -0.05, f); q.spine.y = lerp(-0.6, 0.6, v); q.head.y = -q.spine.y;
    } else if (action === "swing" && c === 2) { // a lunge, the arm driven out straight
      q.rArm.x = lerp(-0.2, -1.55, w); q.rArm.y = 0.15; q.rArm.z = 0; q.rFore.x = lerp(-2.1, 0, w); q.spine.y = lerp(-0.7, 0.45, w); q.head.y = -q.spine.y; q.lean = 0.3 + 0.15 * f; q.lThigh.x = -0.95 * f;
    } else if (action === "swing" || action === "airslash") { // the whole body swung round behind it
      q.hips.y = lerp(-0.5, 0.9, w); q.rArm.x = -1.5; q.rArm.y = lerp(-1.4, 1.1, w); q.rArm.z = 0; q.rFore.x = -0.05; q.spine.y = lerp(-0.5, 0.6, w); q.head.y = -(q.spine.y + q.hips.y) * 0.8;
      if (action === "airslash") tuck(q);
    } else if (action === "skill" && c === 0) { // Devour: the arm shot out, hauled back, and the bite
      const out = smooth(p / 0.18), back = smooth((p - 0.3) / 0.22), snap = Math.sin(Math.PI * clamp((p - 0.5) / 0.35, 0, 1));
      turnTo(q, lerp(-0.4, 0.4, out) - 0.7 * back + 0.6 * snap); q.rArm.x = lerp(-0.6, -1.55, out) + 0.5 * back - 0.6 * snap; q.rArm.y = 0.1; q.rArm.z = 0; q.rFore.x = lerp(-1.4, 0, out) - 1.5 * back + 1.3 * snap; q.lean = 0.3 * out - 0.25 * back + 0.4 * snap;
    } else if (action === "skill") { // Unfold: doubled over, then thrown open
      const a = smooth(p / 0.3) * (1 - smooth((p - 0.3) / 0.15)), b = smooth((p - 0.35) / 0.15) * (1 - smooth((p - 0.8) / 0.2));
      turnTo(q, 0); q.spine.x = 0.7 * a - 0.35 * b; q.head.x = 0.3 * a - 0.5 * b; q.rArm.x = q.lArm.x = -0.5 * a - 0.2 * b; q.rArm.z = 0.3 * a - 0.8 * b; q.lArm.z = -0.3 * a + 0.8 * b; q.rFore.x = q.lFore.x = -1.4 * a - 0.5; q.y = -0.12 * a;
    } else return false;
    return true;
  }
  if (kit === "arsonist") {
    if (action === "swing") { nozzle(q, Math.sin(p * 25)); q.lean = -0.04; q.lThigh.x = -0.28; q.rThigh.x = 0.26; return true; }
    if (action === "dash") return crouchDash(q, p);
    if (action !== "skill") return false;
    if (c === 0) { // Molotov: the thrower dropped to one hand, the bottle over the shoulder with the left
      const v = smooth(p / 0.5);
      nozzle(q, 0); turnTo(q, lerp(-0.7, 0.45, v)); fist(q, "r", -0.24, 0.02, 0.18); aim(q, 0.35, -0.2); q.slide = 0;
      q.lArm.x = lerp(-3.0, -0.8, v); q.lArm.y = 0; q.lArm.z = 0.2; q.lFore.x = lerp(-1.5, -0.1, v); q.lean = 0.28 * v; q.lThigh.x = -0.45; q.rThigh.x = 0.4; q.grab = 1;
    } else { // Flashpoint: a snap of the fingers, the thrower at rest
      const k = Math.sin(Math.PI * clamp(p * 1.3, 0, 1));
      nozzle(q, 0); turnTo(q, 0.2 * k); fist(q, "r", -0.24, 0.02, 0.18); aim(q, 0.35, -0.2); q.lArm.x = -2.3 * k; q.lArm.y = 0; q.lArm.z = 0.35 * k; q.lFore.x = -0.35; q.head.x = -0.15 * k; q.grab = 1;
    }
    return true;
  }
  if (kit === "bomber") {
    if (action === "swing") { fling(q, smooth((p - h + 0.12) / 0.2)); q.alt = p > h ? 1 : 0; // let go at the hit: the hand is empty (alt)
      const b = smooth((p - h - 0.1) / 0.32); // and straight up again, the arm on past the hip
      for (const j of [q.spine, q.lThigh, q.rThigh, q.lShin]) j.x *= 1 - b;
      q.lean *= 1 - b; q.y *= 1 - b; q.spine.y *= 1 - 0.7 * b; q.head.y = -q.spine.y; q.rArm.x = lerp(q.rArm.x, 0.25, b); q.rArm.y *= 1 - b; q.rFore.x = lerp(q.rFore.x, -0.7, b); q.lArm.x = lerp(q.lArm.x, -0.3, b); return true;
    }
    if (action === "skill" && c !== 2) { fling(q, smooth((p - 0.1) / 0.4), 0.15); q.alt = c === 0 || p > 0.28 ? 1 : 0; return true; } // the satchel, or the Big One
    if (action !== "skill") return false;
    const k = Math.sin(Math.PI * smooth(p)); // Minefield: a turn on the heel, scattering them low
    q.hips.y = TAU * smooth(p); q.head.y = 0; q.y = -0.3 * k; q.lean = 0.3 * k; q.rArm.x = q.lArm.x = -0.5; q.rArm.z = -1.1 * k; q.lArm.z = 1.1 * k; q.rFore.x = q.lFore.x = -0.3; q.lThigh.x = -0.8 * k; q.lShin.x = 1.2 * k; q.rThigh.x = -0.3 * k; q.rShin.x = 0.9 * k;
    return true;
  }
  if (kit === "mage") {
    if (action === "dash") return crouchDash(q, p);
    if (action === "swing") { staffAim(q, f); q.lean = 0.1 * f; q.lThigh.x = -0.2 * f; q.rThigh.x = 0.2 * f; return true; }
    if (action !== "skill" && action !== "airslash") return false;
    const k = Math.sin(Math.PI * clamp(p, 0, 1)); // Gravity Well: the staff raised high, the left hand closing on the air
    turnTo(q, 0); fist(q, "r", -0.24, 0.3 + 0.55 * k, 0.3); aim(q, -1.5, 0); q.lArm.x = -1.5; q.lArm.y = 0.2; q.lArm.z = 0; q.lFore.x = -0.2 - 0.7 * k; q.head.x = -0.15 * k; q.coat.x += 0.4 * k; q.y = 0.05 * k;
    return true;
  }
  if (kit === "monk") {
    if (action === "swing" && c < 2) { // jabs, right then left, the other fist kept at the chin
      const k = c ? -1 : 1, side = c ? "l" : "r";
      q.lean = 0.2; q.spine.y = k * lerp(-0.35, 0.55, f); q.head.y = -q.spine.y;
      fist(q, side, -k * 0.2, lerp(0.32, 0.45, f), lerp(0.18, 0.6, f));
      q[c ? "rThigh" : "lThigh"].x = -0.4 * f; q[c ? "lThigh" : "rThigh"].x = 0.35 * f; q[c ? "rShin" : "lShin"].x = 0.35 * f;
    } else if (action === "swing" && c === 2) { // a hook, right to left at head height
      q.rArm.x = -1.5; q.rArm.z = 0; q.rArm.y = lerp(-1.3, 0.75, f); q.rFore.x = -0.95; q.spine.y = lerp(-0.5, 0.55, f); q.head.y = -q.spine.y; q.lean = 0.15; q.lThigh.x = -0.3; q.rThigh.x = 0.3;
    } else if (action === "swing" && c === 3) { q.rThigh.x = lerp(0.2, -1.65, u); q.rShin.x = lerp(1.4, 0.05, u); q.lThigh.x = 0.15; q.lShin.x = 0.15; q.lean = -0.22 * f; } // front kick
    else if ((action === "swing" && c === 4) || action === "airslash") { // the roundhouse: the leg out to the side, swung round by the hips
      const w = (u + 0.3) / 1.3;
      q.hips.y = lerp(-0.7, 1.5, w); q.spine.y = lerp(0.4, -0.7, w); q.head.y = -(q.hips.y + q.spine.y); q.tilt = 0.3 * f; q.lean = 0;
      q.rThigh.z = -1.35 * f; q.rThigh.x = lerp(0, -0.35, f); q.rShin.x = lerp(1.7, 0.05, f); q.lThigh.x = 0.1; q.lShin.x = action === "airslash" ? 1.4 : 0.15;
    } else if (action === "swing") { // the Falling Star: the right leg up past the head, then the heel straight down
      const v = smooth((p - 0.45) / 0.3);
      q.rThigh.x = lerp(-2.7, -0.75, v); q.rShin.x = lerp(0.1, 0.05, v); q.lThigh.x = lerp(0.2, -0.5, v); q.lShin.x = lerp(1.1, 1.3, v); q.lean = lerp(-0.45, 0.3, v); q.spine.x = lerp(-0.2, 0.35, v);
      q.rArm.x = q.lArm.x = lerp(-0.4, 0.7, v); q.rArm.z = -0.9; q.lArm.z = 0.9; q.rFore.x = q.lFore.x = -0.4; q.coat.x += 0.6;
    } else if (action === "skill" && c === 0) { // Dragon Kick: laid out flat in the air behind the right heel
      const k = smooth(p / 0.12) * (1 - smooth((p - 0.72) / 0.28));
      q.hips.y = -0.9 * k; q.spine.y = 0.5 * k; q.head.y = 0.4 * k; q.lean = -0.75 * k; q.y = 0.22 * k;
      q.rThigh.x = -1.0 * k; q.rThigh.z = -0.5 * k; q.rShin.x = 0.04; q.lThigh.x = -0.9 * k; q.lShin.x = 2.0 * k; q.rArm.x = 0.6 * k; q.rArm.z = -0.5; q.rFore.x = -0.5; q.lArm.x = -0.9; q.lArm.z = 0.5 * k; q.lFore.x = -1.5; q.scarf.x = 1.5 * k;
    } else if (action === "skill" && c === 1) { // the uppercut: from the knee straight up past the head, off the floor
      const w = smooth(p / 0.35), down = smooth((p - 0.7) / 0.3);
      q.y = lerp(-0.34, 0.24, w) * (1 - down); q.lean = lerp(0.5, -0.18, w) * (1 - down); q.spine.y = lerp(-0.6, 0.6, w); q.head.y = -q.spine.y; q.head.x = -0.25 * w;
      q.rArm.x = lerp(0.5, -2.95, w); q.rArm.y = 0; q.rArm.z = 0.1; q.rFore.x = lerp(-1.6, -0.25, w); q.lArm.x = lerp(-0.9, 0.3, w); q.lFore.x = -1.5;
      q.lThigh.x = lerp(-1.1, 0.1, w); q.lShin.x = lerp(1.4, 0.2, w); q.rThigh.x = lerp(0.3, -1.1, w); q.rShin.x = lerp(1.1, 1.5, w);
    } else if (action === "skill") { // Hundred Fists: fists too quick to follow, then one straight through
      const end = 0.8, v = smooth((p - end) / 0.06), beat = p * 34, one = 0.5 + 0.5 * Math.sin(beat), two = 1 - one, g = smooth(p / 0.08);
      q.y = -0.18 * g; q.lean = lerp(0.24, 0.42, v); q.spine.y = lerp((one - 0.5) * 1.35, 0.8, v); q.head.y = -q.spine.y;
      fist(q, "r", lerp(-0.18, -0.04, one), lerp(0.3, 0.44 + 0.1 * Math.sin(beat * 0.37), lerp(one, 1, v)), lerp(0.12, 0.6, lerp(one, 1, v)));
      fist(q, "l", lerp(0.18, 0.04, two), lerp(0.3, 0.4 - 0.1 * Math.sin(beat * 0.53), lerp(two, 0, v)), lerp(0.12, 0.6, lerp(two, 0, v)));
      q.lThigh.x = lerp(-0.6, -0.95, v); q.lShin.x = 0.8; q.rThigh.x = lerp(0.4, 0.8, v); q.rShin.x = 0.3; q.scarf.x = 1;
    } else return false;
    return true;
  }
  return false;
}
// One dagger across at chest height: from out wide on its own side to past the middle, the chest turning with it.
function slashArm(q, side, k, u) {
  const w = (u + 0.3) / 1.3, a = q[side + "Arm"];
  a.x = -1.4; a.y = k * lerp(1.35, -0.75, w); a.z = 0; q[side + "Fore"].x = lerp(-0.9, -0.05, w);
  q.spine.y = k * lerp(0.45, -0.55, w); q.head.y = -q.spine.y;
}
function tuck(q) { q.lean = 0.4; q.lThigh.x = 0.25; q.lShin.x = 1.5; q.rThigh.x = -0.3; q.rShin.x = 1.25; q.coat.x = 0.9; q.scarf.x = 1.4; } // knees up in the air
// A dash with a long weapon: low and leaning in, the weapon kept where the guard holds it.
function crouchDash(q, p) {
  const k = Math.sin(Math.PI * clamp(p, 0, 1));
  q.y = -0.25 * k; q.lean = 0.6 * k; q.head.x = -0.4 * k;
  q.lThigh.x = k; q.rThigh.x = -0.8 * k; q.lShin.x = k; q.scarf.x += 0.8 * k; q.coat.x += 0.6 * k;
  return true;
}

// phase: caller-accumulated run phase (rad); falls back to t*8 so speed changes never jump it.
export function heroPose(s, out) {
  const t = s.t ?? 0, speed = s.speed ?? 0, turn = s.turn ?? 0, phase = s.phase ?? t * 8;
  const hitFrac = clamp(s.hitFrac ?? 0.4, 0.1, 0.85);
  const hurtT = s.hurtT ?? Infinity, deathP = s.deathP ?? -1, victoryP = s.victoryP ?? -1;
  const action = s.action ?? "none", p = s.p ?? 0, kit = s.kit ?? "wanderer", sw = Math.sin(phase) * STRIDE_AMP * speed;
  const ready = s.ready ?? 0;
  runLayer(out, t, phase, speed, turn);
  guard(kit, out, sw, ready);
  const rest = 1 - speed; // standing: the weight goes from leg to leg, the eyes wander
  out.hips.z += 0.03 * rest * Math.sin(t * 0.8); out.spine.z -= 0.035 * rest * Math.sin(t * 0.8);
  out.head.y += 0.22 * rest * (1 - ready) * Math.sin(t * 0.47) * Math.sin(t * 0.31); out.head.x += 0.04 * rest * Math.sin(t * 1.6 + 0.6);
  out.lean += 0.3 * (s.push ?? 0); // into a start, back against a stop

  let slashW = 0; // how much an air slash owns the legs
  if (action !== "none") {
    const q = act, c = s.combo | 0;
    runLayer(q, t, phase, speed, turn);
    guard(kit, q, sw, ready);
    const posed = kitAction(kit, q, action, p, c, hitFrac); // the hero's own move
    // The rest start from the one-handed arm their poses were tuned on (the left hand still finds the grip).
    if (!posed && !q.aimW) { q.rArm.x = sw * 0.3 - 0.2; q.rArm.z = 0; q.rFore.x = -0.5; q.blade.x = 0.6; }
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
        q.spine.x = lerp(-0.12, 0.55, u); q.hips.y = 0.1; q.lean = 0.4 * u;
        const low = Math.max(0, u); // up on the toes, then down into a deep lunge with it
        q.y = 0.07 * (1 - low) - 0.32 * low; q.rThigh.x = -0.15 - 1.2 * low; q.rShin.x = 1.2 * low; q.lThigh.x = 0.15 + 0.6 * low; q.lShin.x = 0.1 + 0.55 * low; q.coat.x += 0.4 * low;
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
      const left = 1 - clamp(p, 0, 1), low = Math.sin(Math.PI * Math.sqrt(1 - left)); // it hits at once, so it whips round at once and brakes
      q.hips.y += TAU * (1 - left * left);
      q.rArm.z = -1.35; q.rArm.x = -0.45; q.lArm.x = -0.7; q.lArm.z = 0.5; q.lFore.x = -1.3; // the blade far out, the other arm in
      q.y = -0.16 * low; q.lean = 0.2 * low; q.lShin.x = 0.5 * low; q.rShin.x = 0.45 * low;
      q.coat.z = 0.6; q.scarf.z = 0.8; q.lThigh.x = 0.2 - 0.5 * low; q.rThigh.x = -0.2 - 0.15 * low;
    }
    // envelope: action layer fades in/out over the run layer (slow enough to keep the strike the fastest segment)
    const w = smooth(p / 0.2) * smooth((1 - p) / 0.3);
    if (action === "airslash") slashW = w;
    const hipsY = q.hips.y;
    for (let i = 0; i < NUMS.length; i++) out[NUMS[i]] = lerp(out[NUMS[i]], q[NUMS[i]], w);
    for (let i = 0; i < JOINTS.length; i++) {
      const a = out[JOINTS[i]], b = q[JOINTS[i]];
      a.x = lerp(a.x, b.x, w); a.y = lerp(a.y, b.y, w); a.z = lerp(a.z, b.z, w);
    }
    if (action === "skill" && !posed) out.hips.y = hipsY; // full turns: 2*pi is the same facing as 0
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
    out.lArm.z += 0.6 * air * (1 - ready); out.lArm.x -= 0.3 * up * air * (1 - ready); // a bow being aimed stays on target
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
    for (let i = 0; i < NUMS.length; i++) out[NUMS[i]] *= k;
    out.y -= 0.8 * e; out.lean += 1.4 * e;
    out.lThigh.x += 0.4 * e; out.rThigh.x -= 0.3 * e; out.lArm.z += 1.0 * e; out.rArm.z -= 1.0 * e;
    out.head.x += 0.3 * e;
  } else if (victoryP >= 0) {
    const v = smooth(victoryP);
    if (v > 0.2) out.alt = 0; // the Samurai's blade out for it
    out.slide = lerp(out.slide, 0, v);
    out.rArm.x = lerp(out.rArm.x, -2.4, v); out.rArm.y = lerp(out.rArm.y, 0, v); out.aimX = lerp(out.aimX, -1.45, v); out.aimY = lerp(out.aimY, 0, v); // a long weapon held high
    out.rArm.z = lerp(out.rArm.z, -0.2, v); out.rFore.x = lerp(out.rFore.x, -0.2, v);
    out.spine.x = lerp(out.spine.x, -0.25, v); out.head.x = lerp(out.head.x, -0.2, v); out.lean = lerp(out.lean, -0.1, v);
  }
  return out;
}

export function copyPose(src, dst) {
  for (let i = 0; i < NUMS.length; i++) dst[NUMS[i]] = src[NUMS[i]];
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
  for (let i = 0; i < NUMS.length; i++) out[NUMS[i]] += w * (from[NUMS[i]] - out[NUMS[i]]);
  for (let i = 0; i < JOINTS.length; i++) {
    const a = from[JOINTS[i]], b = out[JOINTS[i]];
    let dy = a.y - b.y;
    if (i === 0) dy -= Math.round(dy / TAU) * TAU; // JOINTS[0] is hips
    b.x += w * (a.x - b.x); b.y += w * dy; b.z += w * (a.z - b.z);
  }
  return out;
}

// Cloth and tails come after the body: the coat and scarf hang on damped springs, so they lag, swing past and settle.
// w: a createSway(), kept from frame to frame; turn: rad/s.
export const createSway = () => ({ coat: { x: 0, z: 0, vx: 0, vz: 0 }, scarf: { x: 0, z: 0, vx: 0, vz: 0 }, on: false });
export function sway(q, w, dt, turn) {
  const h = Math.min(dt, 1 / 30);
  for (const name of ["coat", "scarf"]) {
    const c = q[name], s = w[name], k = name === "coat" ? 130 : 80, d = name === "coat" ? 10 : 7, z = c.z - clamp(turn * 0.05, -0.45, 0.45);
    if (!w.on) { s.x = c.x; s.z = z; }
    s.vx += ((c.x - s.x) * k - s.vx * d) * h; s.vz += ((z - s.z) * k - s.vz * d) * h;
    c.x = s.x += s.vx * h; c.z = s.z += s.vz * h;
  }
  w.on = true;
  return q;
}
