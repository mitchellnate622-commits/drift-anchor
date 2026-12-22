import test from "node:test";
import assert from "node:assert/strict";
import { JOINTS, createPose, heroPose } from "../src/core/heroPose.js";

const base = { t: 0, speed: 0, turn: 0, action: "none", combo: 0, p: 0, hitFrac: 0.4, hurtT: Infinity, deathP: -1, victoryP: -1 };
const at = (o) => heroPose({ ...base, ...o }, createPose());

test("idle breathes", () => {
  let lo = 1, hi = -1;
  for (let t = 0; t <= 4; t += 0.05) {
    const o = at({ t });
    lo = Math.min(lo, o.y); hi = Math.max(hi, o.y);
    assert.ok(Math.abs(o.lThigh.x) < 0.05 && Math.abs(o.rThigh.x) < 0.05);
  }
  assert.ok(hi - lo > 0.005 && lo >= -0.03 && hi <= 0.03);
});

test("run alternates legs", () => {
  for (const t of [0.1, 0.4]) {
    const o = at({ t, speed: 1, phase: t * 14 });
    assert.ok(o.lThigh.x * o.rThigh.x < 0);
    assert.ok(Math.abs(o.lThigh.x) >= 0.5);
  }
  const amp = (s) => Math.max(...Array.from({ length: 100 }, (_, i) => Math.abs(at({ t: i * 0.02, speed: s, phase: i * 0.02 * (8 + 6 * s) }).lThigh.x)));
  assert.ok(amp(0.3) < amp(1));
});

test("lean follows turn", () => {
  for (const turn of [-9, -1, 1, 9]) {
    const o = at({ turn });
    assert.equal(Math.sign(o.tilt), Math.sign(turn));
    assert.ok(Math.abs(o.tilt) <= 0.25);
  }
});

test("swing strikes at hitFrac", () => {
  const hitFrac = 0.4, poses = [];
  for (const combo of [0, 1, 2]) {
    const ang = (p) => { const o = at({ action: "swing", combo, p, hitFrac }); return combo === 2 ? o.rArm.x : o.rArm.y; };
    let best = 0, bestP = 0, prev = ang(0), dir = 0;
    for (let i = 1; i <= 100; i++) {
      const cur = ang(i / 100), d = Math.abs(cur - prev);
      if (d > best) { best = d; bestP = i / 100; }
      const p = i / 100;
      if (p >= hitFrac - 0.1 - 1e-9 && p <= hitFrac + 0.1 + 1e-9) {
        const s = Math.sign(cur - prev);
        assert.ok(dir === 0 || s === dir || s === 0, "monotonic");
        dir = dir || s;
      }
      prev = cur;
    }
    assert.ok(Math.abs(bestP - hitFrac) <= 0.1 + 1e-9, `fastest at ${bestP}`);
    poses.push(at({ action: "swing", combo, p: hitFrac, hitFrac }));
  }
  for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) {
    assert.ok(JOINTS.some((j) => ["x", "y", "z"].some((k) => Math.abs(poses[a][j][k] - poses[b][j][k]) > 0.3)));
  }
});

test("dash crouches", () => {
  const o = at({ action: "dash", p: 0.5 });
  assert.ok(o.y < -0.1 && o.spine.x > 0.3);
});

test("skill spins", () => {
  assert.equal(at({ action: "skill", p: 0 }).hips.y, 0);
  assert.ok(at({ action: "skill", p: 1 }).hips.y >= Math.PI * 2 * 0.95);
});

test("hurt flinches briefly", () => {
  assert.ok(at({ hurtT: 0.05 }).spine.x < -0.1);
  assert.ok(Math.abs(at({ hurtT: 0.3 }).spine.x) < 0.05);
});

test("death overrides action", () => {
  const d = at({ action: "swing", p: 0.4, deathP: 1, t: 1 });
  assert.ok(d.y < -0.6);
  assert.ok(maxDiff(d, at({ action: "none", deathP: 1, t: 1 })) < 1e-9);
});

test("victory raises the blade", () => {
  assert.ok(at({ victoryP: 1 }).rArm.x < -2);
  assert.ok(at({ victoryP: 1, deathP: 1 }).rArm.x > -2);
});

test("no allocation", () => {
  const out = createPose(), joints = JOINTS.map((j) => out[j]);
  assert.equal(heroPose(base, out), out);
  JOINTS.forEach((j, i) => assert.equal(out[j], joints[i]));
});

const maxDiff = (a, b, wrap) => {
  let m = Math.abs(a.y - b.y);
  for (const j of JOINTS) for (const k of ["x", "y", "z"]) {
    let d = Math.abs(a[j][k] - b[j][k]);
    if (wrap) d = Math.min(d, Math.abs(d - Math.PI * 2));
    m = Math.max(m, d);
  }
  return m;
};

test("run phase does not jump with speed", () => {
  const a = at({ t: 300, phase: 777, speed: 0.5 }), b = at({ t: 300, phase: 777, speed: 0.51 });
  assert.ok(maxDiff(a, b) < 0.05);
});

test("actions start and end at the base pose", () => {
  for (const [action, combo] of [["swing", 0], ["swing", 1], ["swing", 2], ["dash", 0], ["skill", 0]]) {
    for (const p of [0, 1]) {
      const s = { action, combo, p, t: 2, speed: 0.6, phase: 5 };
      assert.ok(maxDiff(at(s), at({ ...s, action: "none" }), true) < 0.05, `${action}${combo} p=${p}`);
    }
  }
});

test("death blends from the live action pose", () => {
  const s = { action: "swing", p: 0.5, deathP: 0 };
  assert.ok(maxDiff(at(s), at({ ...s, deathP: -1 })) < 0.05);
});

test("hitFrac is clamped", () => {
  const o = at({ action: "swing", p: 0.9, hitFrac: 0.95 });
  assert.ok(Number.isFinite(o.rArm.y));
});

test("the run phase follows ground covered: one step (pi) per step length, so planted feet don't skate", async () => {
  const { strideStep, LEG, STRIDE_AMP } = await import("../src/core/heroPose.js");
  const stepLen = 2 * LEG * Math.sin(STRIDE_AMP); // a planted foot sweeps from +amp to -amp under the hips
  assert.ok(Math.abs(strideStep(stepLen, 1) - Math.PI) < 1e-9);
  assert.ok(Math.abs(strideStep(2 * stepLen, 1) - 2 * Math.PI) < 1e-9, "linear in distance");
  assert.ok(strideStep(0.1, 0.3) > strideStep(0.1, 1), "short steps when slow: more phase per metre");
  assert.equal(strideStep(0, 1), 0, "standing still: no stepping");
});

// On the model, +x swings a thigh backward and folds a shin back behind the knee (the hero faces +z).
// So a knee raised forward is thigh.x < 0, and a bent knee is shin.x > 0; shin.x < 0 would bend it like a bird's.
test("knees only ever bend the human way while running", async () => {
  const { createPose, heroPose } = await import("../src/core/heroPose.js");
  for (let ph = 0; ph < 6.3; ph += 0.2) {
    const q = heroPose({ speed: 1, phase: ph, t: 0 }, createPose());
    assert.ok(q.lShin.x >= 0 && q.rShin.x >= 0, `phase ${ph.toFixed(1)}: shins ${q.lShin.x}, ${q.rShin.x}`);
  }
  // The knee folds while that leg swings forward (its thigh.x falling: d/dph sin = cos < 0 for the left).
  const fwd = heroPose({ speed: 1, phase: Math.PI, t: 0 }, createPose());
  assert.ok(fwd.lShin.x > 0.5 && fwd.rShin.x < 0.1, "left swinging forward: its knee bent, the planted right one straight");
});

test("air pose: knee up rising, legs reaching down falling, an air slash tucks both knees back", async () => {
  const { createPose, heroPose } = await import("../src/core/heroPose.js");
  const rise = heroPose({ air: 1, vy: 1 }, createPose()), fall = heroPose({ air: 1, vy: -1 }, createPose());
  assert.ok(rise.lThigh.x < -0.8 && rise.lShin.x > 0.8, "rising: lead knee driven up in front, shin folded under");
  assert.ok(rise.rThigh.x > 0.1 && rise.rShin.x > 0.3, "rising: trail leg back, bent");
  assert.ok(fall.lThigh.x > rise.lThigh.x && fall.lShin.x < rise.lShin.x && fall.lShin.x >= 0, "falling: legs open toward the ground");
  for (const q of [rise, fall]) for (const j of ["lShin", "rShin"]) assert.ok(q[j].x >= 0, `${j} bends the human way`);
  const slash = heroPose({ air: 1, vy: 0, action: "airslash", p: 0.5, hitFrac: 0.45 }, createPose());
  assert.ok(slash.lShin.x > 1 && slash.rShin.x > 0.9 && slash.lean > 0.3, "air slash: knees folded back, body forward");
  const land = heroPose({ landT: 0.09 }, createPose());
  assert.ok(land.y < -0.1 && land.lThigh.x < -0.3 && land.lShin.x > 0.5, "landing: a crouch, knees forward");
});

test("every hero's stance, attacks and skill pose finite and settle back to the stance", () => {
  const kits = ["archer", "rogue", "spear", "monk", "marksman", "samurai", "mage", "cyborg", "wolf"], combos = { archer: 1, rogue: 4, spear: 4, monk: 5, marksman: 1, samurai: 4, mage: 1, cyborg: 4, wolf: 3 };
  for (const kit of kits) {
    const still = at({ kit });
    for (const action of ["swing", "skill", "dash", "airslash"]) for (let combo = 0; combo < combos[kit]; combo++) for (let p = 0; p <= 1.0001; p += 0.05) {
      const o = at({ kit, action, combo, p });
      for (const j of JOINTS) for (const ax of "xyz") assert.ok(Number.isFinite(o[j][ax]), `${kit} ${action} ${combo} ${p} ${j}`);
    }
    const end = at({ kit, action: "swing", combo: 0, p: 1 }); // the envelope is 0 at p = 1
    for (const j of JOINTS) assert.ok(Math.abs(end[j].x - still[j].x) < 1e-9, `${kit} ${j}`);
  }
  assert.notDeepEqual(at({ kit: "monk" }).rFore, at({}).rFore); // fists up, not the blade guard
});
