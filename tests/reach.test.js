import test from "node:test";
import assert from "node:assert/strict";
import { twoBone } from "../src/core/reach.js";

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const elbow = (o) => o.slice(0, 3), hand = (o) => o.slice(3, 6);
const S = [0.26, 0.43, 0], L1 = 0.3, L2 = 0.29, POLE = [0.6, -0.6, -0.5];

test("a reachable grip: the hand lands on it and both bones keep their length", () => {
  const T = [-0.1, 0.2, 0.3], o = twoBone(S, T, L1, L2, POLE, new Array(6));
  assert.ok(Math.abs(dist(S, elbow(o)) - L1) < 1e-6, "upper arm length");
  assert.ok(Math.abs(dist(elbow(o), hand(o)) - L2) < 1e-6, "forearm length");
  assert.ok(dist(hand(o), T) < 1e-6, `hand on the grip ${hand(o)}`);
});

test("out of reach: the arm stretches straight toward the grip", () => {
  const T = [-1.5, 0.43, 0.5], o = twoBone(S, T, L1, L2, POLE, new Array(6));
  const d = dist(S, T), want = L1 + L2 - 1e-3;
  const onLine = S.map((s, i) => s + ((T[i] - s) / d) * want);
  assert.ok(dist(hand(o), onLine) < 1e-6, "hand on the shoulder-grip line at full reach");
  assert.ok(dist(S, elbow(o)) + dist(elbow(o), hand(o)) - dist(S, hand(o)) < 0.01, "elbow nearly straight");
});

test("a grip at the shoulder stays finite and keeps the bone lengths", () => {
  const o = twoBone(S, S.slice(), L1, L2, POLE, new Array(6));
  assert.ok(o.every(Number.isFinite), `finite ${o}`);
  assert.ok(Math.abs(dist(S, elbow(o)) - L1) < 1e-6 && Math.abs(dist(elbow(o), hand(o)) - L2) < 1e-6);
});

test("the elbow bends toward the pole (out, down and back)", () => {
  const T = [0, 0.25, 0.35], o = twoBone(S, T, L1, L2, POLE, new Array(6));
  const mid = S.map((s, i) => (s + o[3 + i]) / 2);
  const off = elbow(o).map((e, i) => e - mid[i]);
  assert.ok(off[0] * POLE[0] + off[1] * POLE[1] + off[2] * POLE[2] > 0, `elbow offset ${off}`);
});

test("a pole along the arm still bends the elbow somewhere sensible", () => {
  const T = [S[0] + 0.3, S[1] - 0.3, S[2] - 0.25], o = twoBone(S, T, L1, L2, POLE, new Array(6));
  assert.ok(o.every(Number.isFinite) && dist(hand(o), T) < 1e-6);
});

test("the left hand lets go where the grip is out of reach or against the shoulder", async () => {
  const { gripWeight } = await import("../src/core/reach.js");
  const full = L1 + L2;
  assert.equal(gripWeight(0.4, L1, L2), 1, "a comfortable reach holds on");
  assert.equal(gripWeight(full - 0.01, L1, L2), 1, "nearly straight still holds on");
  assert.equal(gripWeight(full + 0.35, L1, L2), 0, "well out of reach: let go");
  assert.equal(gripWeight(0.1, L1, L2), 0, "folded against the shoulder: let go (the elbow would flip)");
  const mid = gripWeight(full + 0.15, L1, L2);
  assert.ok(mid > 0 && mid < 1, `a smooth hand-off in between (${mid})`);
  for (let d = 0; d < 1; d += 0.01) assert.ok(Math.abs(gripWeight(d + 0.01, L1, L2) - gripWeight(d, L1, L2)) < 0.2, `no jump at ${d}`);
});
