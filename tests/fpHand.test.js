import { test } from "node:test";
import assert from "node:assert/strict";
import { fpHand, FP_REST } from "../src/core/fpHand.js";

const near = (a, b, eps = 1e-9) => a.every((v, i) => Math.abs(v - b[i]) < eps);

test("first-person swings start and end at rest", () => {
  const out = [];
  for (const action of ["swing", "skill"]) for (const combo of [0, 1, 2]) {
    assert.ok(near(fpHand({ action, combo, p: 0, hitFrac: 0.4 }, out), FP_REST), `${action} ${combo} p=0`);
    assert.ok(near(fpHand({ action, combo, p: 1, hitFrac: 0.4 }, out), FP_REST), `${action} ${combo} p=1`);
  }
  assert.ok(near(fpHand({ action: "none" }, out), FP_REST));
});

test("each combo sweeps its own way through the hit frame", () => {
  const at = (combo, p) => fpHand({ action: "swing", combo, p, hitFrac: 0.4 }, []);
  assert.ok(at(0, 0.3)[0] > at(0, 0.45)[0], "combo 0 moves right to left");
  assert.ok(at(1, 0.3)[0] < at(1, 0.45)[0], "combo 1 moves left to right");
  assert.ok(at(2, 0.3)[1] > at(2, 0.45)[1], "combo 2 comes down");
  assert.ok(at(2, 0.26)[1] > 0, "combo 2 starts above the view's centre line");
});

test("the pose changes smoothly (no jumps between 60 Hz frames of a 0.45 s swing; the strike itself is fast)", () => {
  for (const combo of [0, 1, 2]) {
    let prev = fpHand({ action: "swing", combo, p: 0, hitFrac: 0.4 }, []);
    for (let p = 1 / 27; p <= 1; p += 1 / 27) {
      const cur = fpHand({ action: "swing", combo, p, hitFrac: 0.4 }, []);
      assert.ok(Math.max(...cur.map((v, i) => Math.abs(v - prev[i]))) < 0.6, `combo ${combo} p=${p.toFixed(2)}`);
      prev = cur;
    }
  }
});

test("the first-person spin carries the blade all the way round the camera", () => {
  const at = (p) => fpHand({ action: "skill", p }, []);
  let behind = false, front = false;
  for (let p = 0.15; p <= 0.85; p += 0.01) { const [, , z] = at(p); if (z > 0.4) behind = true; if (z < -0.4) front = true; }
  assert.ok(behind && front, "passes in front and behind");
});

test("the Rogue's slashes and the Spear's sweep cross the view; its thrusts go straight out", () => {
  const at = (kit, combo, p) => fpHand({ kit, action: "swing", combo, p, hitFrac: 0.4 }, []);
  const travel = (kit, combo) => Math.abs(at(kit, combo, 0.27)[0] - at(kit, combo, 0.47)[0]);
  assert.ok(travel("rogue", 0) > 0.5 && travel("rogue", 1) > 0.5 && travel("spear", 2) > 0.5);
  assert.ok(travel("spear", 0) < 0.05 && at("spear", 0, 0.3)[2] < FP_REST[2] - 0.2);
});

test("the Archer's bow comes up to the middle of the view to shoot and stays up between shots", () => {
  const at = (o) => fpHand({ kit: "archer", action: "none", hitFrac: 0.3, ...o }, []);
  const low = at({}), up = at({ ready: 1 }), shot = at({ ready: 1, action: "swing", p: 0.29 });
  assert.ok(up[0] < low[0] - 0.1 && up[1] > low[1] + 0.1);
  assert.ok(near(up, shot, 1e-6), "steady through the draw");
});
