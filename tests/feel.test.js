import { test } from "node:test";
import assert from "node:assert/strict";
import { createFeel } from "../src/core/feel.js";

const frozenFor = (f, ms) => { let n = 0; while (f.update(0.001).simScale === 0) n++; return n; };

test("freeze does not stack", () => {
  const a = createFeel({ enabled: true });
  a.freeze(40); a.freeze(40);
  assert.ok(Math.abs(frozenFor(a, 0) - 40) <= 1);
  const b = createFeel({ enabled: true });
  b.freeze(40); b.freeze(90);
  assert.ok(Math.abs(frozenFor(b, 0) - 90) <= 1);
  const c = createFeel({ enabled: true });
  c.freeze(90); c.freeze(40);
  assert.ok(Math.abs(frozenFor(c, 0) - 90) <= 1);
});

test("freeze pauses sim", () => {
  const f = createFeel({ enabled: true });
  assert.equal(f.update(0.016).simScale, 1);
  f.freeze(40);
  for (let i = 0; i < 3; i++) assert.equal(f.update(0.016).simScale, 0); // 40 ms spans three 16 ms frames
  assert.equal(f.update(0.016).simScale, 1);
});

test("feel freezes pose time", () => {
  const f = createFeel({ enabled: true });
  let t = 0;
  f.freeze(90);
  const before = t;
  for (let i = 0; i < 3; i++) t += 0.016 * f.update(0.016).simScale; // 48 ms, still frozen
  assert.equal(t, before);
  for (let i = 0; i < 4; i++) t += 0.016 * f.update(0.016).simScale;
  assert.ok(t > before);
});

test("shake decays", () => {
  const f = createFeel({ enabled: true });
  f.shake(1);
  let peak = 0;
  const mag = (o) => Math.hypot(o.x, o.y);
  for (let i = 0; i < 5; i++) peak = Math.max(peak, mag(f.update(0.001)));
  assert.ok(peak > 0 && peak <= 0.12 + 1e-9);
  let o;
  for (let i = 0; i < 31; i++) o = f.update(0.016); // ~0.5 s
  assert.ok(f.mag < 0.05 * 0.12);
  assert.ok(mag(o) < 0.05 * 0.12 + 1e-9);
});

test("disabled is inert", () => {
  const f = createFeel({ enabled: false });
  f.freeze(90); f.shake(1);
  const o = f.update(0.016);
  assert.equal(o.simScale, 1); assert.equal(o.x, 0); assert.equal(o.y, 0);
  f.setEnabled(true);
  assert.equal(f.update(0.016).simScale, 1); // nothing was queued while disabled
  f.freeze(40);
  f.setEnabled(false);
  assert.equal(f.update(0.016).simScale, 1);
});
