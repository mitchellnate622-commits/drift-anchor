# Five heroes and attack effects Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Five new playable heroes with their own bodies, kits and skills, a hub picker, and reworked attack effects.

**Architecture:** A KITS table in core/combat.js drives hero.js (attack, air attack, skill branches), loot.js
(base health and speed), models.js (body per kit on the shared rig) and heroPose/fpHand (guard and attack poses).
main.js swaps the hero's kit from the hub and passes kits through co-op. fx.js gains the new effects.

**Tech Stack:** Three.js ES modules, node:test.

**Spec:** docs/superpowers/specs/2026-12-21-five-heroes-vfx-design.md

## Global Constraints
- Kit ids: wanderer, archer, rogue, spear, monk (Martial artist), marksman. Numbers exactly as the spec's table.
- Same JOINTS; no new draw calls per effect; effect caps unchanged; no new dependencies.
- Saves: `save.hero` defaults to "wanderer"; an unknown id migrates to "wanderer".

## Review Focus
- A save from before this change loads as the Wanderer (migrate test).
- Swapping hero in the hub keeps max health full and does not leak meshes (setKind disposes the old model).
- A co-op guest whose host is on an older build: missing kit fields fall back to the Wanderer.
- The Marksman's shot stops at walls (rayToWall test).
- Every perk/boon stat still applies on every kit (computeStats test with a kit).

---

### Task 1: Kits and stats
**Files:** Modify `src/core/combat.js`, `src/core/loot.js`, `src/core/meta.js` (Ember Weapon text); Test `tests/combat.test.js`, `tests/loot.test.js`
**Produces:** `KITS[id] = { id, name, role, hp, move, melee?: { combo, swing, range, arcDeg, comboWindow }, shot?: { dmg, every, range, speed?, pierceEvery?, far?: {dist, mul}, hitscan? }, skill: { name, cd, ... }, text }`, `KIT_IDS`, `RIFT_BLADE === KITS.wanderer.melee` plus `.skill`; `computeStats(perks, boons, kit = "wanderer")`.
- [ ] Test: `computeStats({}, [], "archer").maxHp === 85`, rogue moveSpeed 5.75, Glass Cannon halves the kit's hp; `computeStats({}, [])` still deepEquals BASE_STATS.
- [ ] Implement; run `npm test`; commit.

### Task 2: Hero logic per kit
**Files:** Modify `src/game/hero.js`, `src/game/projectiles.js`; Test `tests/heroKit.test.js`
**Produces:** `createHero(scene, stats, rng, kind)`, `hero.kind`, `hero.setKind(kind)`, `onShot(x, z, facing, kind)` hook; `projectiles.fire({..., from: "hero", hit(e), pierce })`; pure `rayHits(origin, dir, range, list, width)` and `rayToWall(x, z, dx, dz, range, solids)` in `src/core/aim.js`.
- [ ] Tests: rayHits returns enemies along a line in distance order; rayToWall stops at a box; backstab check `behind(hero, e)`.
- [ ] Implement melee kits through the existing swing code with kit numbers; archer shots, marksman hitscan; skills (Arrow Rain delay, Smoke Step blink, Skewer Charge, Palm Burst cone, Overcharged Round); Flow stacks; air attack per kit.
- [ ] `npm test`; commit.

### Task 3: Bodies and poses
**Files:** Modify `src/world/models.js`, `src/core/heroPose.js`, `src/core/fpHand.js`; Test `tests/heroPose.test.js`
**Produces:** `makeHero(kind)`, `makeRemoteHero(tint, kind)`; `heroPose(s, out)` reads `s.kit`; `fpHand(a, out)` reads `a.kit`.
- [ ] Test: every kit's swing/shoot/skill pose is finite for p in 0..1 and returns to the run layer at p=1.
- [ ] Implement bodies (spec Looks), weapon on the blade joint or the left forearm (bow), tip marker for trails.
- [ ] `npm test`; commit.

### Task 4: Picker, save, co-op
**Files:** Modify `src/core/save.js`, `src/ui.js`, `src/main.js`, `src/render/preview.js`; Test `tests/save.test.js`
- [ ] Test: migrate keeps a known `hero`, drops an unknown one to "wanderer".
- [ ] Heroes dialog (cards: name, role, health, speed, attack, skill; turning model); Heroes hub button and tapping the hero; co-op passes kinds (boons message `k`, start message `kinds`).
- [ ] `npm test`; commit.

### Task 5: Attack effects
**Files:** Modify `src/game/fx.js`, `src/main.js` (RELAY list)
- [ ] Crescent swing at weapon height with tilt and leading-edge shader; directional sparks; tracer, muzzle flash, arrow streaks, punch rings, backstab mark, rain volley, smoke puff, cone burst.
- [ ] `npm test`; `node --check` every changed file; commit; open the draft PR.
