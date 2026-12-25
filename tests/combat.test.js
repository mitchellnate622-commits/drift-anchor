import test from "node:test";
import assert from "node:assert/strict";
import { hitDamage, takeDamage, inSwing, HERO, RIFT_BLADE, ENEMIES, BOSS } from "../src/core/combat.js";
import { createRng } from "../src/core/rng.js";
import { BASE_STATS } from "../src/core/loot.js";

const S = (o = {}) => ({ ...BASE_STATS, ...o });

test("constants", () => {
  assert.equal(HERO.dashCd, 2);
  assert.deepEqual(RIFT_BLADE.combo, [12, 12, 20]);
  assert.equal(ENEMIES.knight.hp, 40);
  assert.equal(BOSS.hp, 840);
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
test("takeDamage: whole halves of a heart, none while invulnerable, never below 0", () => {
  assert.equal(takeDamage(50, 10, S(), true), 50);
  assert.deepEqual([5, 12, 14.9, 15, 22, 25].map((d) => 50 - takeDamage(50, d, S(), false)), [10, 10, 10, 20, 20, 30]);
  assert.equal(takeDamage(50, 25, S({ thick: true }), false), 30);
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
  assert.deepEqual(Object.keys(DODGE).sort(), ["blade", "slam", "sweep"]);
  for (const h of Object.values(DODGE)) assert.ok(h > 0 && h < 1.6, "a single jump (1.6 m) clears every attack at its peak");
  assert.equal(clears({ y: 0 }, DODGE.blade), false);
  assert.equal(clears({ y: DODGE.blade + 0.01 }, DODGE.blade), true);
  assert.equal(clears({}, DODGE.slam), false, "a target with no height (an Echo ghost) is on the floor");
  assert.ok(DODGE.slam < DODGE.sweep && DODGE.sweep < DODGE.blade, "low attacks are easier to hop");
});

test("ground attacks (slams, eruptions, shockwaves) measure height above the ground under the feet, not the floor", async () => {
  const { clearsGround, DODGE } = await import("../src/core/combat.js");
  assert.equal(clearsGround({ y: 1, floorY: 1 }, DODGE.slam), false, "standing on a boulder is standing");
  assert.equal(clearsGround({ y: 1.5, floorY: 1 }, DODGE.slam), true, "jumping off it clears");
  assert.equal(clearsGround({ y: 0.6 }, DODGE.slam), true, "no floorY: the room floor");
  assert.equal(clearsGround({}, DODGE.slam), false, "an Echo ghost is on the floor");
});

test("shots aim at the hero's chest, wherever it is, and hit where they meet the body", async () => {
  const { aimSlope, inBody, HERO_H, SHOT_Y, DODGE } = await import("../src/core/combat.js");
  assert.equal(SHOT_Y, 1.2);
  assert.ok(Math.abs(aimSlope(SHOT_Y, { y: 0 }, 4) - (1.0 - 1.2) / 4) < 1e-9, "a grounded hero: a slight downward line");
  assert.ok(aimSlope(SHOT_Y, { y: 1.5 }, 3) > 0, "a hero in the air: aimed up");
  assert.equal(aimSlope(SHOT_Y, { y: 0 }, 0), 0, "point blank: level");
  assert.equal(inBody({ y: 1.5 }, 1.2), false, "an arrow below a jumping hero's feet passes under");
  assert.equal(inBody({ y: 1.5 }, 2.4), true, "one at its chest hits");
  assert.equal(inBody({ y: 0 }, HERO_H + 0.1), false, "over its head");
  assert.deepEqual(Object.keys(DODGE).sort(), ["blade", "slam", "sweep"], "only melee and ground attacks are jumped now");
});

test("a shot leads a hero in the air: it aims where the hero will be when it arrives", async () => {
  const { aimSlope, JUMP } = await import("../src/core/combat.js");
  const d = 3, speed = 12, t = d / speed;
  const rising = { y: 1.6, vy: 8.8 }, want = 1.6 + 8.8 * t - 0.5 * JUMP.g * t * t + 1.0;
  assert.ok(Math.abs(aimSlope(1.2, rising, d, speed) - (want - 1.2) / d) < 1e-9, "aims at the predicted chest");
  assert.ok(Math.abs(aimSlope(1.2, { y: 0, vy: 0 }, d, speed) - (1.0 - 1.2) / d) < 1e-9, "a standing hero: no lead");
  assert.ok(Math.abs(aimSlope(1.2, { y: 0.2, vy: -9, floorY: 0 }, d, speed) - (1.0 - 1.2) / d) < 1e-9, "never below the ground under it");
});

test("the Deep Maw is hard but fair: a crowned 5-gem fan twice while up, then a long cracked window", async () => {
  const { BOSSES } = await import("../src/core/combat.js");
  const W = BOSSES.deep_maw;
  assert.equal(W.hp, 630);
  assert.ok(W.up >= 4 && W.stuck >= 3, `up ${W.up} s and stuck ${W.stuck} s`);
  assert.deepEqual([W.spit.n, W.spit.spread, W.spit.dmg, W.spit.speed], [5, 40, 8, 10]); // the original spit
  assert.ok(W.erupt.warn >= 1.2 && W.crown > 0 && W.crown <= 0.25, `crown takes ${W.crown}`);
  // Each spit has its own full rear-back, inside the time up, and the two tells never overlap.
  assert.equal(W.spit.at.length, 2);
  for (const [i, t] of W.spit.at.entries()) assert.ok(t - W.spit.tell >= (W.spit.at[i - 1] ?? 0) && t < W.up, `spit at ${t} s`);
  // Hittable for at least a third of a full cycle (chase + warn + erupt + up + dive + ring + stuck).
  const cycle = W.chase + W.erupt.warn + 0.3 + W.up + W.dive.time + W.dive.ring / W.dive.speed + W.stuck;
  assert.ok((W.up + W.stuck) / cycle >= 0.4, `hittable ${((W.up + W.stuck) / cycle).toFixed(2)} of the cycle`);
});

test("hitDamage: Executioner below 30% target health, Last Stand on the last heart, Keen Edge doubles", async () => {
  const { computeStats } = await import("../src/core/loot.js");
  const rng = (...v) => ({ next: () => v.shift() ?? 0.99 });
  const ex = computeStats({ executioner: 1 }), ls = computeStats({ last_stand: 1 }), kn = computeStats({ keen: 1 });
  assert.equal(hitDamage(10, ex, rng(), { targetFrac: 0.29 }).dmg, 14);
  assert.equal(hitDamage(10, ex, rng(), { targetFrac: 0.31 }).dmg, 10);
  assert.equal(hitDamage(10, ls, rng(), { last: true }).dmg, 13);
  assert.equal(hitDamage(10, ls, rng(), { last: false }).dmg, 10);
  const c = hitDamage(10, kn, rng(0.99, 0.99, 0.05));
  assert.equal(c.dmg, 20); assert.equal(c.crit, true);
  assert.equal(hitDamage(10, kn, rng(0.99, 0.99, 0.5)).crit, false);
  // Without Keen Edge no third roll is consumed (seeded runs keep their sequence).
  let n = 0; hitDamage(10, computeStats({}), { next: () => (n++, 0.5) }); assert.equal(n, 2);
});

test("the blade reaches a flier only when it's low, or from a jump", async () => {
  const { reachY } = await import("../src/core/combat.js");
  const knight = { y: 0 }, hover = { flying: true, y: 0.9 }, swoop = { flying: true, y: 0.15 }, bat = { flying: true, y: 1.35 };
  assert.ok(reachY(knight, 0, false) && reachY(knight, 1.2, true), "ground enemies, as before");
  assert.ok(!reachY(hover, 0, false) && !reachY(bat, 0, false), "a hovering gargoyle or bat is above a ground slash");
  assert.ok(reachY(swoop, 0, false), "a swooping flier comes down to the blade");
  assert.ok(reachY(hover, 0.5, true) && reachY(bat, 0.8, true), "an air slash reaches up to 1 m above the feet");
  assert.ok(!reachY(bat, 0.2, true), "a jump just off the floor is still too low for a bat");
  assert.ok(reachY(hover, 1.0, false), "standing on a 1 m block, a hovering gargoyle is at blade height");
});

test('hero kits: every hero has a basic attack and a skill; the Wanderer is the Rift Blade', async () => {
  const { KITS, KIT_IDS, behind, perHit } = await import('../src/core/combat.js');
  assert.deepEqual(KIT_IDS, ['wanderer', 'archer', 'rogue', 'spear', 'monk', 'marksman', 'samurai', 'mage', 'cyborg', 'wolf', 'parasite', 'arsonist', 'bomber']);
  for (const id of KIT_IDS) { const k = KITS[id]; assert.ok(!!k.melee !== !!k.shot, id); assert.ok(k.skill.kind && k.skill.cd > 0, id); }
  assert.equal(KITS.wanderer.melee, RIFT_BLADE);
  assert.equal(perHit(KITS.spear.melee.range, 2), 2.8); assert.equal(perHit(2.2, 1), 2.2);
  assert.equal(behind({ x: 0, z: -1 }, { x: 0, z: 0, facing: 0 }), true); // it faces +z, the hero is at -z
  assert.equal(behind({ x: 0, z: 1 }, { x: 0, z: 0, facing: 0 }), false);
  assert.equal(behind({ x: 1, z: 0 }, { x: 0, z: 0, facing: 0 }), false); // beside it
});
