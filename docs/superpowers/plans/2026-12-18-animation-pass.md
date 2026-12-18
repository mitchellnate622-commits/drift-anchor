# Drift Anchor animation and move effects: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the Wanderer a jointed body with the Rift Blade in hand and full code-driven animation. Give enemies limb animation through instanced crowds that bend their joints in the shader. Add blade trails, dash afterimages, hit freeze-frames, screen shake, enemy wind-up telegraphs and Mote death bursts, all within the slice's iPhone XR budgets.

**Architecture:** The pose math lives in pure modules (`src/core/heroPose.js`, `src/core/enemyPose.js`, `src/core/feel.js`) that return numbers and are unit-tested.
- The hero's model becomes a rig of pivot `Object3D`s whose rotations come from `heroPose`.
- Each enemy kind becomes one `InstancedMesh`, plus an instanced outline. A per-vertex part id and a per-instance pose `vec4` drive a vertex-shader rotation around fixed per-kind pivots.
- `feel` scales the simulation's dt (freeze-frame) and offsets the camera (shake).

**Tech Stack:** Three.js 0.187.0 (CDN import map), browser ES modules, `node --test`, Playwright e2e (`tests/e2e/run.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-18-animation-design.md` (and the slice spec `docs/2026-12-18-roguelike-design.md` for everything not changed here)

## Global Constraints

- Budgets stay as in the slice: ≤150 draw calls and ≤150k triangles per frame, asserted by e2e with animations running. There is no per-frame allocation in update or render paths.
- The hero is ≤2,000 triangles. Enemy triangle counts don't grow by more than 10% per kind.
- Hit timing is unchanged. Damage still lands at the existing timers (`swingT <= hitAt` in hero.js; enemy state timers in enemies.js). Poses read those timers and never drive them.
- The hero keeps its own smooth rim-lit `heroMaterial` look and stays drawn after the style pass, depth-tested against the world.
- `src/core/*.js` never imports `three` and never touches the DOM.
- No animation files, no downloaded art, no `examples/` addons, and nothing beyond the CDN import map.
- Freeze-frame: 40 ms for a hit, 90 ms for a skill hit or a kill. Freezes never stack (a new one only extends to its own length). Shake only on the skill hit, the boss slam landing, and the hero taking ≥15 damage. A "Screen shake" pause-menu toggle turns off both shake and freeze-frames. It defaults to off when `prefers-reduced-motion: reduce` matches.
- Test hooks stay gated on `?test=1`. Every existing e2e scenario keeps passing.
- All art is original.

## Review Focus

1. **Paused, Echo choice, freeze-frame or hidden tab:** every pose and effect freezes together and resumes without a jump. This is pinned in Task 5 (`feel freezes pose time`) and Task 7 (e2e `anim`: pause mid-swing, screenshot twice, identical hero pose).
2. **Dying mid-swing, mid-dash or mid-spin:** the death animation takes over. A new run (`hero.reset`) returns to the idle pose with the blade in hand. This is pinned in Task 1 (`death overrides action`) and Task 2 (`reset returns to idle`).
3. **Switching the camera view mid-swing:** the first-person hand continues the same swing phase, and the body reappears in the right pose. This is pinned in Task 2 (e2e step that cycles the view during a held attack).
4. **Many enemies dying at once (killAll, chain arcs):** Mote bursts and crumbles stay capped and the budget holds. This is pinned in Task 4 (storm + `killAll` asserts calls ≤150 and fx ≤ cap).
5. **The screen-shake setting:** it is saved, honoured after a reload, and off under reduced motion. This is pinned in Task 5 (unit) and Task 7 (e2e reload).

---

### Task 1: Hero pose math

**Files:**
- Create: `src/core/heroPose.js`
- Test: `tests/heroPose.test.js`

**Interfaces:**
- Produces:
  - `JOINTS = ["hips","spine","head","lThigh","lShin","rThigh","rShin","lArm","lFore","rArm","rFore","blade","coat","scarf"]`
  - `createPose() => Pose`. A `Pose` holds `{ y, lean, tilt }` plus, for every joint, `{ x, y, z }` Euler radians, all 0.
  - `heroPose(s, out) => out`. It writes into `out` (no allocation) from a state object `s`:
    - `t` seconds (monotonic sim time)
    - `speed` in 0..1 (actual speed ÷ moveSpeed)
    - `turn` in rad/s
    - `action`: one of `"none"|"swing"|"dash"|"skill"`
    - `combo` (0, 1 or 2) and `p` (0..1 progress of the action)
    - `hitFrac` (0..1: the fraction of the swing at which damage lands)
    - `hurtT` (seconds since the last hit, ∞ if none)
    - `deathP` (0..1, −1 alive)
    - `victoryP` (0..1, −1 off)

- [ ] **Step 1: Write failing tests:**
  - `idle breathes`: with speed 0 and action none, `y` varies within ±0.03 over t ∈ [0, 4], and the legs are near 0 (|thigh x| < 0.05).
  - `run alternates legs`: at speed 1, `lThigh.x` and `rThigh.x` have opposite signs at t = 0.1 and t = 0.4, with amplitude ≥0.5 rad. At speed 0.3 the amplitude is smaller than at speed 1.
  - `lean follows turn`: `tilt` has the sign of `turn` and |tilt| ≤ 0.25.
  - `swing strikes at hitFrac`: for each combo 0, 1, 2, the blade-arm's main swing angle (`rArm.y` for combos 0 and 1, `rArm.x` for combo 2) moves monotonically through p ∈ [hitFrac − 0.1, hitFrac + 0.1], and the arm's angular speed is highest within ±0.1 of hitFrac. The 3 combos give distinct poses at p = hitFrac (pairwise differences > 0.3 rad on some joint).
  - `dash crouches`: with action dash, `y` < −0.1 and `spine.x` > 0.3 (leaning forward) at p = 0.5.
  - `skill spins`: with action skill, `hips.y` goes from 0 to ≥ 2π·0.95 over p 0 → 1.
  - `hurt flinches briefly`: at hurtT 0.05, `spine.x` < −0.1; at hurtT ≥ 0.3, there is no flinch.
  - `death overrides action`: with deathP 1 and action swing, `y` < −0.6 and the pose equals the same deathP 1 pose computed with action none.
  - `no allocation`: calling `heroPose(s, out)` returns the same `out` object, with the same joint objects inside.
- [ ] **Step 2:** Run `npm test` and check the new tests FAIL (module not found).
- [ ] **Step 3:** Implement with sin and cos phase curves. Swings use a three-part curve: wind-up (0 → hitFrac − 0.15), strike (fast ease through hitFrac), recovery. Death and victory blend over the base pose.
- [ ] **Step 4:** Run `npm test` and check everything passes.
- [ ] **Step 5:** Commit: "Add hero pose math".

### Task 2: Jointed Wanderer and hero animation

**Files:**
- Modify: `src/world/models.js` (`makeHero`, `poseHero`), `src/game/hero.js`, `src/main.js` (victory and death hooks only)
- Test: `tests/e2e/run.mjs` (new scenario `hero-anim`)

**Interfaces:**
- Consumes: `JOINTS`, `createPose`, `heroPose` (Task 1).
- Produces:
  - `makeHero()` returns the same `Group` as before, plus `userData.joints: Record<JointName, Object3D>`, `userData.bladeTip: Object3D` (an empty at the blade tip, for trails) and `userData.ghost: BufferGeometry` (one merged low-detail silhouette, for afterimages).
  - `applyHeroPose(hero, pose)` in models.js.
  - `poseHero(hero, camera, firstPerson, pose)`: the first-person hand applies the `rArm`, `rFore` and `blade` swing of `pose`.
  - `hero.anim`: the state object Task 1 defines, updated each `hero.update` from the existing timers. It has `action`, `combo`, `p` (= 1 − swingT/swingDur, or the dash/skill progress), `hitFrac` (= 1 − hitAt/swingDur), `speed`, `turn`, `hurtT`, `deathP`, `victoryP`, and sim time `t`.
  - `hero.setVictory(on)`.
  - `hero.onDash(x, z, facing)` and `hero.onSwing(combo)` callbacks, for Task 6.

- [ ] **Step 1:** Rebuild `makeHero` as a rig:
  - hips → spine → (head with mask and eye slits, collar, scarf), plus left and right arms (upper → fore → hand), and left and right legs (thigh → shin)
  - long coat front and back panels and tails parented to the hips
  - the Anchor gear on the chest
  - the Rift Blade in the right hand (emissive edge, `bladeTip` empty at its tip)
  
  All parts use `heroMaterial`, so the colors stay as in the slice: coat `#2a3442`, trim `#c3cad6`, dark `#17161c`, mask `#e9f6f8` with emissive `#5ff4ff`, gear emissive `#5ff4ff`. Merge meshes that share a joint and material, aiming for ≤16 meshes and ≤2,000 tris. Tag body parts `userData.body = true` as before. Build `ghost` as a merged single-material silhouette of the rest pose.
- [ ] **Step 2:** In `hero.update`, fill `hero.anim` from the existing timers and velocity. Skill progress comes from its active timer, dash from `dashT`. `deathP` ramps over 0.9 s after death, and `t` only advances inside `update`, so paused means frozen. Call `heroPose` and `applyHeroPose` every update. The gear's `emissiveIntensity` pulses with `t`, and the scarf and coat use the `coat`/`scarf` joints.
- [ ] **Step 3:** Hook up death and victory. On run end with `won`, call `hero.setVictory(true)`; `hero.reset` clears it and the death. Keep the hero updating (pose only, no movement) while dead or in victory, so those animations play under the end dialog.
- [ ] **Step 4:** Add the e2e scenario `hero-anim` (`?test=1&skip=run&seed=7`):
  - Run 1 s of stick input, then screenshot `hero-run`.
  - Hold attack in third person, then screenshot `hero-swing-1`, `hero-swing-2` and `hero-swing-3`, taken at the strike of each combo (use a `__game.hero.anim` hook to wait for p ≈ hitFrac).
  - During a held attack, cycle the camera view through first person and back. Assert no errors, and that `__game.hero.anim.combo` keeps advancing.
  - Kill the hero (`godMode(false)` + `__game.hurt(999)`), then screenshot `hero-death` after 1 s.
  - `startRun` again, then assert `__game.hero.anim.deathP === -1` and screenshot `hero-idle`.
  - Assert calls ≤150 and hero tris ≤2,000 (`__game.heroTris()`).
- [ ] **Step 5:** Run `node tests/e2e/run.mjs hero-anim` and all existing scenarios, plus `npm test`. Read the 6 screenshots and fix anything that looks wrong: the blade must be in the hand, the poses readable, the hero not clipping into the floor.
- [ ] **Step 6:** Commit: "Jointed Wanderer with code-driven animation".

### Task 3: Enemy pose math

**Files:**
- Create: `src/core/enemyPose.js`
- Test: `tests/enemyPose.test.js`

**Interfaces:**
- Produces:
  - `ACTIONS = { none: 0, windup: 1, strike: 2, recover: 3, swoop: 4, draw: 5, slam: 6, sweep: 7, stagger: 8, die: 9 }`
  - `enemyPose(e, t, out) => out`. `out` is a 4-element array `[walk, action, p, flash]`:
    - `walk` is the walk-cycle phase in radians, advanced from the enemy's speed and `t`.
    - `action` is an `ACTIONS` code mapped from `e.kind`, `e.state`, `e.t` and the kind's timers in `src/core/combat.js`.
    - `p` is 0..1 progress within that action.
    - `flash` is 1 while `e.flashT > 0`, else 0.
  - Archers report `draw` (p 0 → 1) during the last 0.6 s before a shot. Knights report `windup` → `strike` (the hit frame) → `recover`. Gargoyles report `swoop`. The boss reports `slam`/`sweep`/`recover`, and `stagger` for 0.6 s after `summoned` flips. Any enemy with `e.dieT > 0` reports `die` with p = 1 − dieT/0.35.

- [ ] **Step 1: Write failing tests**, one per kind, built from fake `e` objects in each state:
  - Check the action code and p range.
  - `flash` follows `flashT`.
  - `die` overrides every other state.
  - `walk` only advances while state is `move` and holds still otherwise.
  - The out array is reused.
- [ ] **Step 2:** Run `npm test` and check the new tests FAIL.
- [ ] **Step 3:** Implement. If enemies.js needs one more field for archer timing (time until the next shot), name it `e.fireIn` and record it in the Task 4 brief through the report.
- [ ] **Step 4:** Run `npm test` and check everything passes.
- [ ] **Step 5:** Commit: "Add enemy pose math".

### Task 4: Instanced enemy crowds with shader-bent limbs, crumble and Mote burst

**Files:**
- Create: `src/render/actorShader.js`
- Modify: `src/world/models.js` (enemy templates gain `aPart` per vertex and a per-kind pivot table), `src/game/enemies.js` (InstancedMesh per kind; remove the `flashMat` swap), `src/game/fx.js` (`moteBurst`), `src/render/toon.js` only if outline needs instancing support
- Test: `tests/e2e/run.mjs` (`views`, `storm`, plus a new `enemy-anim`)

**Interfaces:**
- Consumes: `enemyPose`, `ACTIONS` (Task 3); `makeEnemy` templates; `createBlobs`; `createFx`.
- Produces:
  - `createActorMaterial(kind) => Material`: a `MeshToonMaterial` with vertex colors, extended through `onBeforeCompile`. It reads the attribute `aPart` (float part id) and the instanced attribute `aPose` (vec4), and has a uniform `uPivots` (vec3 array) plus per-part rotation rules per kind. It has a stable `customProgramCacheKey` per kind. The flash mixes the fragment toward white by `aPose.w`.
  - `createActorOutline(kind)`: the matching back-face shell material that applies the same deformation.
  - In enemies.js, each kind is one `InstancedMesh` (capacity: Low 12, Medium 20 per kind, and 1 for the boss) plus one instanced outline. Per frame the code writes the instance matrices (position, facing, squash scale) and `aPose` from `enemyPose`, and marks only the changed ranges.
  - Part rotations:
    - knight: blade arm raises during windup and chops on strike; legs step with `walk`
    - gargoyle: wings flap with `walk` and tuck during swoop
    - archer: bow arm draws with `draw` and recoils after; legs step
    - boss: both arms raise for slam and twist for sweep, heavy legs, a forward slump on stagger
    - all kinds: sink and tilt during `die`
  - Hit squash: 0.12 s, scale (1.15, 0.85, 1.15). A death crumble of 0.35 s, then `fx.moteBurst(x, z, n)` (n = the Motes dropped, capped at 12 particles per burst; a capped fx kind).
- [ ] **Step 1:** Tag template parts with `aPart` ids and per-kind pivots while merging. Write `actorShader.js`.
- [ ] **Step 2:** Switch enemies.js to instanced crowds, keeping its public API (`spawn`, `update`, `list`, `aliveCount`, `clear`, `onKill`, `onBossDead`) and every gameplay timer unchanged. Remove `flashMat` and its users. The warm-up in main.js must still compile these materials: keep one instance of each kind visible during `warm()`.
- [ ] **Step 3:** Add the e2e scenario `enemy-anim`: spawn one of each kind with godMode. Take screenshots when a knight is in windup, an archer is drawing, the boss is in slam, and a gargoyle is swooping (wait on `__game.enemyState(kind)`), then `killAll` and screenshot the burst.
  - Extend `storm`: after 5 s, `killAll` and assert calls ≤150 and fx active ≤ cap during the bursts.
  - Extend `views`: assert that calls with 30 archers are **below** the slice's 140.
- [ ] **Step 4:** Run all e2e scenarios and `npm test`. Read the `enemy-anim` screenshots and fix poses that read badly.
- [ ] **Step 5:** Commit: "Instanced enemy crowds with animated limbs and Mote death bursts".

### Task 5: Hit feel (freeze-frame and shake) with a setting

**Files:**
- Create: `src/core/feel.js`
- Modify: `src/core/save.js` (`settings.shake`), `src/main.js` (sim dt scaling, camera offset, pause-menu toggle), `src/camera.js` (`shakeOffset(x, y)`), `src/game/hero.js` / `src/game/enemies.js` (emit `onHitLanded(kind, dmg)`, `onHeroHit(dmg)`, `onSlamLanded()`)
- Test: `tests/feel.test.js`, `tests/save.test.js`

**Interfaces:**
- Produces:
  - `createFeel({ enabled }) => { freeze(ms), shake(strength), update(realDt) => { simScale: 0|1, x, y }, setEnabled(b) }`.
    - `freeze` sets the remaining freeze to `max(remaining, ms)`: it never adds up.
    - Shake decays exponentially over about 0.25 s, with an offset magnitude ≤ strength × 0.12 m.
    - When disabled, `simScale` is always 1 and the offset 0.
  - Triggers in main.js:
    - a hero hit lands: `freeze(40)`
    - the skill hits, or a kill: `freeze(90)`
    - the skill hits: `shake(1)`
    - the boss slam lands: `shake(1.5)`
    - the hero takes ≥15 damage: `shake(1)`
  - `settings.shake` (boolean) in `defaultSave()` and `migrate()`. When the key is missing, the default is `!matchMedia('(prefers-reduced-motion: reduce)').matches`, computed in main.js (core stays DOM-free: `migrate` keeps `shake` undefined when absent, and main.js fills it).
  - Pause menu: a "Screen shake" on/off toggle, saved through `persist()`.
- [ ] **Step 1: Write failing tests:**
  - `freeze does not stack`: freeze(40) then freeze(40) still ends after 40 ms; freeze(40) then freeze(90) ends after 90 ms.
  - `freeze pauses sim`: during a freeze `simScale` is 0, and after it 1.
  - `feel freezes pose time`: a hero pose `t` advanced only by sim dt does not change during a freeze.
  - `shake decays`: the offset after 0.5 s is < 5% of the peak.
  - `disabled is inert`.
  - In save.test.js: `migrate keeps a boolean shake and drops a non-boolean one`.
- [ ] **Step 2:** Run `npm test` and check the new tests FAIL.
- [ ] **Step 3:** Implement `feel.js` and the settings key. Wire main.js: `simDt = clampDt(dt) * simScale` for run/hero/enemies/projectiles. Fx keep `dt` real-time so sparks still fly during a freeze. The camera adds `shakeOffset` after following.
- [ ] **Step 4:** Run `npm test` and all e2e scenarios, and check everything passes.
- [ ] **Step 5:** Commit: "Add hit freeze-frames and screen shake with a setting".

### Task 6: Move and skill effects

**Files:**
- Modify: `src/game/fx.js`, `src/main.js` (wiring the hero callbacks to fx)
- Test: `tests/e2e/run.mjs` (new scenario `moves`)

**Interfaces:**
- Consumes: `hero.userData.bladeTip`, `hero.userData.ghost`, `hero.onSwing(combo)`, `hero.onDash(x, z, facing)` (Task 2); `enemyPose` actions (Task 3) for telegraphs; existing `fx.slash`, `fx.ring`, `fx.hitSpark`.
- Produces, in fx:
  - `trail.begin(colorIdx)`, `trail.push(tipWorld)` and `trail.end()`. This is one pooled ribbon `Mesh` of 24 segments, drawn additive with `depthWrite` false. The three combos use colors cyan `#5ff4ff` / white `#e9f6f8` / gold `#ffd37a`, and the third combo is wider.
  - `afterimage(x, z, facing)`. There are 3 pooled ghost meshes using `ghost` geometry with a flat additive cyan material that fades over 0.25 s. A dash spawns one at start, mid and end.
  - `dust(x, z)`: small additive puffs from the existing glow points.
  - `spinBurst(x, z, r)`: a ring plus 16 sparks.
  - `hitSpark(x, z, dmg)`: the size scales with dmg (clamped).
  - `glint(x, y, z)`: a knight windup star sprite on the blade.
  - `bowLine(fromX, fromZ, toX, toZ, p)`: the archer draw line, its alpha rising with p.
  - All of these are capped by the existing `CAPS` effect counts (Low 40 / Medium 80) and allocate nothing per frame.
- [ ] **Step 1:** Implement the trails (fed from `bladeTip` world position while `hero.anim.action === "swing"` or `"skill"`) and the afterimages and dust (on `onDash`).
- [ ] **Step 2:** Implement `spinBurst` on the skill, damage-scaled `hitSpark`, the knight `glint` at windup start, and `bowLine` during the archer's `draw`. Make the existing burn flames and chain arcs read on enemies: bigger, brighter, and at body height.
- [ ] **Step 3:** Add the e2e scenario `moves` (`?test=1&skip=run&seed=7`, godMode):
  - With 3 knights and 2 archers, hold attack until combo 3, then screenshot `trail-3`.
  - Dash, then screenshot `dash-ghosts` within 0.1 s.
  - Use the skill, then screenshot `spin`.
  - Wait for a knight windup, then screenshot `glint`.
  - Assert calls ≤150, fx active ≤ cap, and no errors.
- [ ] **Step 4:** Run all e2e scenarios and `npm test`. Read the `moves` screenshots and tune what reads poorly.
- [ ] **Step 5:** Commit: "Add blade trails, dash afterimages, skill burst and enemy telegraphs".

### Task 7: Full-run check

**Files:**
- Modify: `tests/e2e/run.mjs` (new scenario `anim`)

- [ ] **Step 1:** Add the e2e scenario `anim`:
  - Run `full` up to the first combat room, hold attack, and pause during a swing. Take two screenshots 0.5 s apart and assert they are pixel-identical in the hero's bounding box (`__game.heroScreenRect()`).
  - Resume and finish the floor as `floor` does.
  - Toggle "Screen shake" off, reload, and assert the setting is still off.
  - Assert calls ≤150 throughout.
- [ ] **Step 2:** Run every scenario and `npm test`. All must pass.
- [ ] **Step 3:** Commit: "Add animation full-run check".
