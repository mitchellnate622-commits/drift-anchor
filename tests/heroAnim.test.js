import test from "node:test";
import assert from "node:assert/strict";
import { JOINTS, createPose, heroPose, copyPose, crossfade, createSway, sway } from "../src/core/heroPose.js";

import { RIFT_BLADE } from "../src/core/combat.js";
const DT = 1 / 60, FADE = 0.12, SWING = RIFT_BLADE.swing, DASH = 0.18, SPIN = 0.35;

// Mirrors hero.js animate(): action priority skill > swing > dash, crossfade over FADE on a switch.
// events: [time, "dash" | "skill"] during one held swing of `combo`. Returns the largest per-frame joint change
// on the frames of a switch and its fade window (elsewhere the strike itself is the fastest motion, by design).
function maxStep(combo, events, fade) {
  const s = { t: 0, phase: 0, speed: 0, turn: 0, action: "none", combo, p: 0, hitFrac: 0.4, hurtT: Infinity, deathP: -1, victoryP: -1 };
  const pose = heroPose(s, createPose()), from = createPose(), prev = createPose(); // starts from idle, as in the game
  let swingT = SWING, dashT = 0, skillT = 0, fadeT = 0, last = "none", worst = 0, watch = 0;
  for (let t = 0; t < 1; t += DT) {
    for (const [at, kind] of events) if (Math.abs(at - t) < DT / 2) kind === "dash" ? (dashT = DASH) : (skillT = SPIN);
    s.t = t;
    s.action = skillT > 0 ? "skill" : swingT > 0 ? "swing" : dashT > 0 ? "dash" : "none";
    s.p = s.action === "skill" ? 1 - skillT / SPIN : s.action === "dash" ? 1 - dashT / DASH : s.action === "swing" ? 1 - swingT / SWING : 0;
    copyPose(pose, prev);
    if (s.action !== last) {
      copyPose(pose, from); fadeT = FADE;
      if (last !== "none") watch = FADE + DT; // a new swing from idle already starts at the base pose
      last = s.action;
    }
    heroPose(s, pose);
    if (fade && fadeT > 0) { fadeT -= DT; crossfade(from, pose, Math.max(fadeT, 0) / FADE); }
    if (watch > 0) {
      watch -= DT;
      for (const j of JOINTS) for (const k of ["x", "y", "z"]) {
        let d = Math.abs(pose[j][k] - prev[j][k]);
        if (j === "hips" && k === "y") d = Math.min(d, Math.abs(d - Math.PI * 2));
        worst = Math.max(worst, d);
      }
    }
    swingT -= DT; dashT -= DT; skillT -= DT;
  }
  return worst;
}

test("an action switch mid-swing crossfades instead of snapping", () => {
  // A skill mid-swing.
  for (const [combo, events] of [[1, [[0.1, "skill"]]], [2, [[0.15, "skill"]]]]) {
    const snap = maxStep(combo, events, false), smooth = maxStep(combo, events, true);
    assert.ok(snap > 1.2, `combo ${combo} ${events[0][1]}: the unfaded switch snaps (${snap.toFixed(2)} rad in a frame)`);
    assert.ok(smooth <= 0.8 && smooth < 0.6 * snap, `combo ${combo} ${events[0][1]}: faded step ${smooth.toFixed(2)} rad (snap ${snap.toFixed(2)})`);
  }
});

test("a dash that starts mid-swing does not change the action (the swing keeps its pose and trail)", () => {
  assert.ok(maxStep(2, [[0.05, "dash"]], false) < 0.05); // only the swing ending, no dash pose switch
});

test("crossfade: k = 1 keeps the old pose, k = 0 the new; hips.y takes the short way", () => {
  const a = createPose(), b = createPose();
  a.hips.y = Math.PI * 2 - 0.1; b.hips.y = 0; a.rArm.x = 1; a.lean = 0.5;
  const o = crossfade(a, copyPose(b, createPose()), 1);
  assert.ok(Math.abs(o.hips.y + 0.1) < 1e-9 && o.rArm.x === 1 && o.lean === 0.5);
  const z = crossfade(a, copyPose(b, createPose()), 0);
  assert.equal(z.rArm.x, 0); assert.equal(z.hips.y, 0);
});

test("sway: the coat lags behind a jolt, swings past, settles, and stays put however slow the frames are", () => {
  for (const dt of [1 / 60, 1 / 30, 0.25]) {
    const w = createSway(), at = (x) => { const q = createPose(); q.coat.x = x; return sway(q, w, dt, 0).coat.x; };
    assert.equal(at(0), 0);
    const seen = Array.from({ length: 120 }, () => at(1));
    assert.ok(seen[0] < 0.5 && Math.max(...seen) > 1.05 && Math.max(...seen) < 1.7, `${dt}: ${seen[0]}, ${Math.max(...seen)}`);
    assert.ok(Math.abs(seen.at(-1) - 1) < 0.01);
  }
});
