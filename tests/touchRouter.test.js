import test from "node:test";
import assert from "node:assert/strict";
import { createTouchRouter } from "../src/core/touchRouter.js";

const W = 896, H = 414;
const mk = () => createTouchRouter({ buttons: [{ id: "attack", x: 800, y: 340, r: 40 }, { id: "dash", x: 740, y: 380, r: 25 }] });

test("left-half touch becomes stick; move gives normalized vector; radius 60 px", () => {
  const r = mk();
  assert.equal(r.start(1, 100, 300, W, H), "stick");
  r.move(1, 130, 300);
  assert.deepEqual(r.state().move, { x: 0.5, y: 0 });
  r.move(1, 100, 240); // up 60px
  const m = r.state().move;
  assert.ok(Math.abs(m.x) < 1e-9 && Math.abs(m.y - 1) < 1e-9);
  r.move(1, 400, 300); // clamped
  const c = r.state().move;
  assert.ok(Math.abs(Math.hypot(c.x, c.y) - 1) < 1e-9);
});
test("right-half touch not on a button becomes look", () => {
  const r = mk();
  assert.equal(r.start(1, 600, 100, W, H), "look");
  r.move(1, 610, 95);
  const s = r.state();
  assert.deepEqual(s.lookDelta, { x: 10, y: -5 });
  assert.deepEqual(r.state().lookDelta, { x: 0, y: 0 });
});
test("touch on button holds it and reports pressed once", () => {
  const r = mk();
  assert.equal(r.start(1, 800, 340, W, H), "btn:attack");
  let s = r.state();
  assert.ok(s.held.has("attack") && s.pressed.has("attack"));
  s = r.state();
  assert.ok(s.held.has("attack") && !s.pressed.has("attack"));
  r.move(1, 0, 0); // slid off: still held
  assert.ok(r.state().held.has("attack"));
  r.end(1);
  assert.ok(!r.state().held.has("attack"));
});
test("dragging after pressing attack also produces lookDelta while attack stays held", () => {
  const r = mk();
  r.start(1, 800, 340, W, H);
  r.move(1, 790, 330);
  const s = r.state();
  assert.deepEqual(s.lookDelta, { x: -10, y: -10 });
  assert.ok(s.held.has("attack"));
  r.end(2); r.start(2, 740, 380, W, H); r.move(2, 700, 380);
  assert.deepEqual(r.state().lookDelta, { x: 0, y: 0 }); // dash does not drag-look
});
test("two right-side look touches produce pinch, not look", () => {
  const r = mk();
  r.start(1, 500, 100, W, H); r.start(2, 600, 100, W, H);
  r.move(2, 650, 100);
  const s = r.state();
  assert.equal(s.pinch, 50);
  assert.deepEqual(s.lookDelta, { x: 0, y: 0 });
});
test("stick, look and attack together are all reported", () => {
  const r = mk();
  r.start(1, 100, 300, W, H); r.start(2, 600, 100, W, H); r.start(3, 800, 340, W, H);
  r.move(1, 130, 300); r.move(2, 605, 100);
  const s = r.state();
  assert.equal(s.move.x, 0.5);
  assert.equal(s.lookDelta.x, 5);
  assert.ok(s.held.has("attack"));
});
test("second left-half touch becomes look", () => {
  const r = mk();
  r.start(1, 100, 300, W, H);
  assert.equal(r.start(2, 200, 300, W, H), "look");
});
test("end on unknown id is ignored", () => {
  const r = mk();
  r.end(99); r.move(99, 1, 1);
  assert.deepEqual(r.state().move, { x: 0, y: 0 });
});
test("cancelAll clears held, stick and look", () => {
  const r = mk();
  r.start(1, 100, 300, W, H); r.move(1, 130, 300);
  r.start(2, 600, 100, W, H); r.start(3, 800, 340, W, H);
  r.cancelAll();
  const s = r.state();
  assert.deepEqual(s.move, { x: 0, y: 0 });
  assert.equal(s.held.size, 0);
  r.move(2, 700, 100);
  assert.deepEqual(r.state().lookDelta, { x: 0, y: 0 });
});
test("state() reuses one object, refilled each call (valid until the next call)", () => {
  const r = mk();
  r.start(1, 800, 340, W, H);
  const a = r.state();
  assert.ok(a.pressed.has("attack"));
  r.end(1);
  const b = r.state();
  assert.equal(a, b);
  assert.equal(b.held.size + b.pressed.size, 0);
});
