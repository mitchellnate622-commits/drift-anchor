import test from "node:test";
import assert from "node:assert/strict";
import { ACTIONS as A, enemyPose } from "../src/core/enemyPose.js";

const mk = (o) => ({ kind: "knight", state: "move", t: 0, cd: 5, flashT: 0, dieT: 0, alive: true, summoned: false, staggerT: 0, ...o });
const pose = (o, t = 0) => enemyPose(mk(o), t, [0, 0, 0, 0]);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test("knight windup, strike, recover", () => {
  let o = pose({ state: "windup", t: 0.25 });
  assert.equal(o[1], A.windup); near(o[2], 0.5);
  o = pose({ state: "recover", t: 0.65 });
  assert.equal(o[1], A.strike); near(o[2], 1 / 3);
  o = pose({ state: "recover", t: 0.275 });
  assert.equal(o[1], A.recover); near(o[2], 0.5);
  assert.equal(pose({ state: "move" })[1], A.none);
});

test("gargoyle swoop and recover", () => {
  const e = mk({ kind: "gargoyle", state: "swoop", t: 0.8 });
  enemyPose(e, 0, [0, 0, 0, 0]);
  e.t = 0.4;
  const o = enemyPose(e, 0.4, [0, 0, 0, 0]);
  assert.equal(o[1], A.swoop); near(o[2], 0.5);
  const r = pose({ kind: "gargoyle", state: "recover", t: 0.4 });
  assert.equal(r[1], A.recover); near(r[2], 0.5);
});

test("archer draws in last 0.6s then recovers after shot", () => {
  let o = pose({ kind: "archer", cd: 0.3 });
  assert.equal(o[1], A.draw); near(o[2], 0.5);
  assert.equal(pose({ kind: "archer", cd: 1 })[1], A.none);
  o = pose({ kind: "archer", cd: -0.5 }); // re-entered range: holds a full draw
  assert.equal(o[1], A.draw); near(o[2], 1);
  o = pose({ kind: "archer", cd: 1.875 });
  assert.equal(o[1], A.recover); near(o[2], 0.5);
});

test("boss slam, sweep, recover, stagger", () => {
  let o = pose({ kind: "hollow_regent", state: "slam", t: 0.4 });
  assert.equal(o[1], A.slam); near(o[2], 0.5);
  o = pose({ kind: "hollow_regent", state: "sweep", t: 0.3 });
  assert.equal(o[1], A.sweep); near(o[2], 0.5);
  o = pose({ kind: "hollow_regent", state: "recover", t: 0.35 });
  assert.equal(o[1], A.recover); near(o[2], 0.5);
  o = pose({ kind: "hollow_regent", summoned: true, staggerT: 0.3 });
  assert.equal(o[1], A.stagger); near(o[2], 0.5);
  o = pose({ kind: "hollow_regent", state: "slam", t: 0.4, summoned: true, staggerT: 0.3 }); // the slam wins over a stagger
  assert.equal(o[1], A.slam);
});

test("die overrides everything", () => {
  const o = pose({ state: "windup", t: 0.2, alive: false, dieT: 0.175 });
  assert.equal(o[1], A.die); near(o[2], 0.5);
});

test("flash follows flashT", () => {
  assert.equal(pose({ flashT: 0.05 })[3], 1);
  assert.equal(pose({ flashT: 0 })[3], 0);
  assert.equal(pose({ flashT: -0.1 })[3], 0);
});

test("walk advances only while moving", () => {
  const e = mk({});
  const out = [0, 0, 0, 0];
  enemyPose(e, 0, out);
  enemyPose(e, 0.5, out);
  const w = out[0];
  assert.ok(w > 0);
  e.state = "windup"; e.t = 0.3;
  enemyPose(e, 1, out);
  assert.equal(out[0], w);
  e.state = "move";
  enemyPose(e, 1.1, out);
  assert.ok(out[0] > w);
});

test("out array is reused", () => {
  const out = [0, 0, 0, 0];
  assert.equal(enemyPose(mk({}), 0, out), out);
});

test("the Deep Maw rears back before each of its spits", async () => {
  const { enemyPose, ACTIONS } = await import("../src/core/enemyPose.js");
  const { BOSSES } = await import("../src/core/combat.js");
  const W = BOSSES.deep_maw, out = [0, 0, 0, 0];
  const act = (u) => { enemyPose({ kind: "deep_maw", state: "up", t: W.up - u, alive: true, x: 0, z: 0 }, 0, out); return out[1]; };
  for (const at of W.spit.at) assert.equal(act(at - 0.1), ACTIONS.draw, `rearing back before the spit at ${at} s`);
  assert.equal(act(W.spit.at[0] + 0.1), ACTIONS.recover, "between spits it sits up, open to hits");
});
