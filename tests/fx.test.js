import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";

// The damage digits are drawn on a canvas; nothing else here needs a page.
globalThis.document ??= { createElement: () => ({ getContext: () => ({ strokeText() {}, fillText() {} }) }) };
const { createFx, CAPS } = await import("../src/game/fx.js");
const none = { list: () => [], damage() {} };

test("a pool full of sparks and footsteps still shows a warning and a fire strip still burns", () => {
  const fx = createFx(new THREE.Scene(), CAPS.low), foe = { alive: true, flying: false, x: 0, z: 0, radius: 0.4, stripAcc: 0 };
  let dealt = 0;
  for (let i = 0; i < CAPS.low.effects; i++) i % 2 ? fx.step(3, 3) : fx.hitSpark(3, 3);
  fx.fireStrip(-1, 0, 1, 0); fx.ring(0, 0, 2, 0.8);
  assert.equal(fx.active, CAPS.low.effects);
  for (let i = 0; i < 40; i++) fx.update(1 / 60, { list: () => [foe], damage: (_, n) => { dealt += n; } });
  assert.ok(dealt >= 4);
  assert.equal(fx.active, 2, "only those two are left");
});

test("every effect draws without a bad number, even at zero length, and all of the largest fit", () => {
  const scene = new THREE.Scene(), fx = createFx(scene, CAPS.low), cards = scene.children.find((o) => o.geometry?.isInstancedBufferGeometry);
  const e = { alive: true, x: 0, y: 0, z: 0 };
  const calls = { hitSpark: [0, 0], tracer: [0, 0, 0, 0], beam: [0, 0, 0, 0, "#ffffff"], backstab: [0, 0], punch: [0, 0], volley: [0, 0, 1, 0.5], smoke: [0, 0], boom: [0, 0, 2], frost: [0, 0], well: [0, 0, 2, 1], flame: [0, 0, 1], dust: [0, 0], step: [0, 0], arrive: [0, 0, 0.5], spinBurst: [0, 0, 2], zap: [0, 0, 2], moteBurst: [0, 0, 5], burn: [e], arc: [e, e], fireStrip: [0, 0, 0, 0] };
  for (const [k, a] of Object.entries(calls)) {
    fx.clear(); fx[k](...a);
    for (let i = 0; i < 20; i++) {
      fx.update(1 / 60, none);
      for (const n of ["a", "b", "tint", "seed"]) { const at = cards.geometry.attributes[n]; assert.ok(at.array.subarray(0, cards.geometry.instanceCount * at.itemSize).every(Number.isFinite), `${k}: ${n}`); }
    }
  }
  fx.clear();
  for (let i = 0; i < CAPS.low.effects; i++) fx.boom(0, 0, 2);
  fx.update(1 / 60, none);
  assert.ok(cards.geometry.instanceCount >= CAPS.low.effects * 19, `${cards.geometry.instanceCount} cards`);
});
