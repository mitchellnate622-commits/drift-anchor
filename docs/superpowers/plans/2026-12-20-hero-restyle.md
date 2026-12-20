# Hero Restyle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the Wanderer in the mobs' faceted toon style, holding the Rift Blade with both hands in every move.

**Architecture:** Same joint rig and poses. `makeHero` gets the previewed pieces, merged per joint into one
vertex-coloured toon mesh (plus a glow mesh where a joint glows) with an ink outline. After each pose,
`applyHeroPose` runs a pure two-bone reach (new `src/core/reach.js`) so the left fist lands on the grip.

**Tech Stack:** Three.js 0.187 (CDN import map), plain ES modules, `node --test`, the Playwright e2e harness.

**Spec:** `docs/superpowers/specs/2026-12-20-hero-restyle-design.md`; the approved preview is
`/tmp/claude-0/s/289658971043/scratchpad/hero-preview.js` (shapes, palette, grip, reach).

## Global Constraints

- Palette: coat #2e3a4c, coat over-layer #222a38, trim #c9d0da, dark #1b1a22, leather #4a3426, metal #7c8798, cyan #5ff4ff.
- Toon shading uses render/toon.js's RAMP [0.35, 0.55, 0.72, 0.87, 1.0], flat shading; glow only on mask, gear, rune line (and a faint blade glow).
- BLADE_REST becomes Euler(0.6, -0.2, 0, "YXZ"); the left grip point is (0, 0, -0.17) in blade space before BLADE_REST.
- Arm lengths for the reach: upper 0.3, fore 0.29. Pole: elbow out (+x), down, back.
- Budgets (existing e2e): hero triangles (body + outlines) <= 2000, ghost <= 800, draw calls <= 150 in every scenario that checks them.
- No change to combat rules, moves or poses (heroPose.js stays as is).
- Push to main, no pull request (the user's standing rule).

## Review Focus

1. Co-op teammate model: it merges body meshes by material colour; vertex-coloured meshes must keep their own colours, and outlines stay out.
2. The hero's shadow proxy: outline meshes must not cast shadows.
3. Outlines and glow must still be hidden behind walls (the hero-depth discard applies to the outline material too).
4. First person: the left hand shows on the grip and never covers the view centre.
5. The wide Spin slash and air slash: the arm clamps toward the grip without flipping the elbow.

---

### Task 1: Two-bone reach (pure)

**Files:**
- Create: `src/core/reach.js`
- Test: `tests/reach.test.js`

**Interfaces:**
- Produces: `twoBone(s, t, l1, l2, pole, out) -> out` where `s`, `t`, `pole` are `[x, y, z]` and `out` is a
  6-array written with the elbow `[ex, ey, ez]` then the hand `[hx, hy, hz]`. No allocation.

- [ ] **Step 1: Write the failing tests** in `tests/reach.test.js`:
  - reachable target: `|elbow - s| ≈ l1`, `|hand - elbow| ≈ l2`, `hand ≈ t` (1e-6);
  - out of reach (`|t - s| > l1 + l2`): hand lies on the line s→t at distance `l1 + l2 - 1e-3`, elbow nearly straight;
  - target at the shoulder (distance 0): finite numbers, lengths kept;
  - the elbow bends toward the pole: `dot(elbow - mid(s, hand), pole) > 0`.
- [ ] **Step 2:** `npm test` → the new tests fail (module not found).
- [ ] **Step 3: Implement `twoBone`**: law of cosines along d = t - s clamped to [0.05, l1 + l2 - 1e-3]; pole made orthogonal to d (fall back to any perpendicular when parallel).
- [ ] **Step 4:** `npm test` → all pass.
- [ ] **Step 5:** commit `src/core/reach.js tests/reach.test.js`.

### Task 2: The restyled model, toon material and two-handed grip

**Files:**
- Modify: `src/render/toon.js` (heroMaterial internals: MeshToonMaterial with RAMP, flatShading, faint rim 0.4× today's; a hero ink outline with the hero-depth discard)
- Modify: `src/world/models.js` (makeHero pieces from the preview; per-joint vertex-coloured merge; outlines; ghost flags on big pieces; BLADE_REST; `grip` and `lHand` Object3Ds; FP left hand + grip; reach at the end of applyHeroPose; makeRemoteHero keeps vertex colours and skips outlines; heroShadowProxy skips outlines)
- Modify: `src/world/merge.js` (`mergeGeometries`: a null entry in `colors` keeps that geometry's own colour attribute)
- Modify: `src/main.js` (test hook `gripGap()`: world distance from `lHand` to `grip`)
- Test: `tests/e2e/run.mjs` (hero-anim)

**Interfaces:**
- Consumes: `twoBone` (Task 1).
- Produces: `hero.userData.grip` (on the blade joint) and `hero.userData.lHand` (on lFore at the fist); `window.__game.gripGap()`.

- [ ] **Step 1: Write the failing e2e checks** in hero-anim: `gripGap() < 0.04` while idle, while running, and mid swing 1; existing budgets unchanged.
- [ ] **Step 2:** `node tests/e2e/run.mjs hero-anim` → fails (`gripGap` missing).
- [ ] **Step 3: Implement** the files above, as in the preview.
- [ ] **Step 4:** hero-anim passes; look at hero-idle, hero-swing-1..3, view-third, view-crowd-third and the first-person shot.
- [ ] **Step 5:** commit.

### Task 3: Whole suite and ship

- [ ] `npm test` and all 30 e2e scenarios (coop and shadows especially: Review Focus 1–3).
- [ ] Merge `hero-restyle` into main, push, wait for the live build, run the live check (`errors: []`).
