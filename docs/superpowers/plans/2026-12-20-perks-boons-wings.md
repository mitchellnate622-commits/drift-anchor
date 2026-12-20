# Perks, Boons, Leech and Wings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 6 new perks, 4 new Rift Boons, Leech Thread healing per hit, and glowing wings for the Rift Wings air jump.

**Architecture:** New stats in `computeStats` (core/loot.js) and boon stats; damage modifiers in `hitDamage`
(core/combat.js); run-time effects in the code paths that already run them (hero.js strike/hit/fall/skill, run.js
onKill and room entry). Wings are meshes on the hero's spine joint driven by a time-since-air-jump on `hero.anim`.

**Tech Stack:** Three.js 0.187 (CDN), plain ES modules, `node --test`, the Playwright e2e harness.

**Spec:** `docs/superpowers/specs/2026-12-20-perks-boons-wings-design.md`; the wing preview is
`/tmp/claude-0/s/289658971043/scratchpad/wings-preview.js` (shapes, timings, materials).

## Global Constraints

- New perks (id, rarity, effect per stack): `executioner` rare, +40% damage to enemies below 30% health;
  `keen` rare, 10% chance to deal double damage; `last_stand` common, +30% damage while below 30% health;
  `spite` common, when hit, 15 damage to enemies within 3 m; `magnet` common, +25% Motes from kills;
  `iron_skin` rare, unique, the first hit in each room does no damage.
- `thread` (Leech Thread) becomes: heal 1 per enemy hit, +1 per stack; shows a green "+N". Same id.
- New boons (cost 10): `glass_cannon` double damage, half max health; `meteor_fall` landing from a jump deals 20 within
  2.5 m; `reaper` a killed enemy bursts for 10 within 2.5 m; `overcharge` skill recharges twice as fast, each use
  costs 10 health (never below 1). MAX_BOONS stays 2.
- Wings: 4 feathered blades a side, colors #e8fdff / #5ff4ff / #ffffff, additive, unfold 0.08 s, beat twice
  (sin(t*22) * 0.45 decaying to 0 by 0.4 s), fade 0.35 → 0.55 s; only for the mid-air jump.
- Each stat is raised by one perk only (the existing loot test stays and covers the new perks).
- E2E budgets unchanged (hero triangles <= 2000 counts visible meshes: hidden wings must not count).
- Push to main, no pull request.

## Review Focus

1. Co-op: guest players' perks (leech heal, spite, iron skin, motes) must take effect where that player's damage and health are decided today (follow how `healOnKill` and Bulwark reach guests).
2. Reaper chains: a burst that kills fires another burst; it must end (each enemy dies once) and not burst on the boss's summons cleared at its death.
3. The Rift Boons screen with 12 boons must fit and scroll on an iPhone XR in landscape.
4. Old saves: perk and boon ids unchanged; a save with the old thread perk keeps it.
5. Wings must not show for the first (ground) jump, in first person, or after landing early.

---

### Task 1: Rules — stats, damage, boons (pure)

**Files:** Modify `src/core/loot.js`, `src/core/combat.js`, `src/core/meta.js`; Test `tests/loot.test.js`, `tests/combat.test.js`, `tests/meta.test.js`

**Interfaces — produces:**
- Stats (BASE_STATS): `healOnHit` (replaces `healOnKill`), `execMul`, `critChance`, `lastStandMul`, `spiteDmg`,
  `moteMul`, `ironSkin`, `meteorDmg`, `reaperDmg`, `skillHpCost` (all 0/false at base).
- `hitDamage(base, stats, rng, ctx = {}) -> { dmg, burn, arc, crit }` where `ctx = { targetFrac, heroFrac }`
  (health fractions); crit rolled only when `critChance > 0`.
- `moteDrop(kind, stats) -> number` in meta.js (MOTE_DROPS × (1 + moteMul), rounded; boss 0).
- `BOONS` gains the 4 ids above, in that order, after `bulwark`.

- [ ] Step 1: failing tests: 19 perks (common: quickstep second_wind thick thread ward whetstone last_stand spite magnet; rare: chain coil ember lens reach seer trail executioner keen iron_skin); uniques seer + iron_skin; the existing one-stat-per-perk check; per-perk values; `hitDamage` executioner (+40% at targetFrac 0.29, none at 0.31), last stand (heroFrac 0.29), crit doubles with a stub rng; glass cannon (damageMul 2, maxHp 50, Ward still +20); overcharge (skillCdMul 0.5, skillHpCost 10); meteor 20, reaper 10; `moteDrop("knight", {moteMul: 0.5}) === 5`; boon ids list.
- [ ] Step 2: `npm test` fails on them.
- [ ] Step 3: implement.
- [ ] Step 4: `npm test` passes.
- [ ] Step 5: commit.

### Task 2: Effects in play, and the wings

**Files:** Modify `src/game/hero.js`, `src/game/run.js`, `src/game/fx.js`, `src/world/models.js`, `src/main.js` (test hooks); Test `tests/e2e/run.mjs` (new scenario `perks2`, added to the harness lists like `boons`/`jump`)

**Interfaces — consumes:** Task 1's stats, `hitDamage` ctx, `moteDrop`. **Produces:** `hero.anim.wingT`
(seconds since the mid-air jump, -1 when none); `fx.healNumber(x, z, n)` (green "+N"); hook `__game.wings()` →
`{ visible, opacity }`.

- [ ] Step 1: failing e2e `perks2`: Leech Thread heals per enemy hit (3 knights hit by one sweep heal 3);
  Iron Skin blocks the first hit, not the second, and again after a room change; Spite hurts a knight within 3 m when
  the hero is hit; Meteor Fall hurts a knight within 2.5 m on landing; Reaper chains a kill into a nearby 10-hp
  knight; Overcharge costs 10 health per skill; wings visible during the mid-air jump only, not the first.
- [ ] Step 2: run it, watch it fail.
- [ ] Step 3: implement (wings from the preview; reset Iron Skin when the hero is placed in a room).
- [ ] Step 4: `perks2`, `jump`, `boons`, `hero-anim` pass; look at a wings screenshot.
- [ ] Step 5: commit.

### Task 3: Whole suite and ship

- [ ] `npm test` and all e2e scenarios; merge to main, push, live check (`errors: []`).
