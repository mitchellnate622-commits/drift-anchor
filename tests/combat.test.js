import test from "node:test";
import assert from "node:assert/strict";
import { hitDamage, takeDamage, inSwing, HERO, RIFT_BLADE, ENEMIES, BOSS } from "../src/core/combat.js";
import { createRng } from "../src/core/rng.js";
import { BASE_STATS } from "../src/core/loot.js";

const S = (o = {}) => ({ ...BASE_STATS, ...o });

test("constants", () => {
  assert.equal(HERO.dashCd, 2);
  assert.deepEqual(RIFT_BLADE.combo, [10, 10, 18]);
  assert.equal(ENEMIES.knight.hp, 40);
  assert.equal(BOSS.hp, 600);
});
test("hitDamage applies damageMul", () => {
  assert.equal(hitDamage(10, S({ damageMul: 1.5 }), createRng(1)).dmg, 15);
  assert.equal(hitDamage(1, S({ damageMul: 0.1 }), createRng(1)).dmg, 1);
});
test("burn rolls on burnChance", () => {
  const r = createRng(3);
  for (let i = 0; i < 20; i++) {
    assert.equal(hitDamage(10, S({ burnChance: 0 }), r).burn, false);
    assert.equal(hitDamage(10, S({ burnChance: 1 }), r).burn, true);
    assert.equal(hitDamage(10, S({ arcChance: 1 }), r).arc, true);
  }
});
test("takeDamage respects invulnerable and damageTakenMul, and floors at 0", () => {
  assert.equal(takeDamage(50, 10, S(), true), 50);
  assert.equal(takeDamage(50, 10, S({ damageTakenMul: 0.5 }), false), 45);
  assert.equal(takeDamage(5, 100, S(), false), 0);
});
test("inSwing", () => {
  const h = { x: 0, z: 0, facing: 0 };
  assert.equal(inSwing(h, { x: 0, z: 1.5 }, 2.2, 100), true);
  assert.equal(inSwing(h, { x: 0, z: -1.5 }, 2.2, 100), false);
  assert.equal(inSwing(h, { x: 0, z: 3 }, 2.2, 100), false);
  assert.equal(inSwing(h, { x: 1.5, z: 0.1 }, 2.2, 100), false);
  assert.equal(inSwing({ ...h, facing: Math.PI / 2 }, { x: 1.5, z: 0 }, 2.2, 100), true);
});

test("jumping clears an attack once the feet are above its height", async () => {
  const { clears, DODGE } = await import("../src/core/combat.js");
  assert.deepEqual(Object.keys(DODGE).sort(), ["arrow", "blade", "slam", "sweep", "swoop"]);
  for (const h of Object.values(DODGE)) assert.ok(h > 0 && h < 1.6, "a single jump (1.6 m) clears every attack at its peak");
  assert.equal(clears({ y: 0 }, DODGE.arrow), false);
  assert.equal(clears({ y: DODGE.arrow + 0.01 }, DODGE.arrow), true);
  assert.equal(clears({}, DODGE.slam), false, "a target with no height (an Echo ghost) is on the floor");
  assert.ok(DODGE.slam < DODGE.swoop && DODGE.swoop < DODGE.sweep && DODGE.sweep < DODGE.arrow, "low attacks are easier to hop");
});

test("ground attacks (slams, eruptions, shockwaves) measure height above the ground under the feet, not the floor", async () => {
  const { clearsGround, DODGE } = await import("../src/core/combat.js");
  assert.equal(clearsGround({ y: 1, floorY: 1 }, DODGE.slam), false, "standing on a boulder is standing");
  assert.equal(clearsGround({ y: 1.5, floorY: 1 }, DODGE.slam), true, "jumping off it clears");
  assert.equal(clearsGround({ y: 0.6 }, DODGE.slam), true, "no floorY: the room floor");
  assert.equal(clearsGround({}, DODGE.slam), false, "an Echo ghost is on the floor");
});
