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
    const o = at({ t, speed: 1 });
    assert.ok(o.lThigh.x * o.rThigh.x < 0);
    assert.ok(Math.abs(o.lThigh.x) >= 0.5);
  }
  const amp = (s) => Math.max(...Array.from({ length: 100 }, (_, i) => Math.abs(at({ t: i * 0.02, speed: s }).lThigh.x)));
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
  assert.deepEqual(d, at({ action: "none", deathP: 1, t: 1 }));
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
