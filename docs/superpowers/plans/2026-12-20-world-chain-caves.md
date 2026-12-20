# Chained Worlds and the Hollow Deep Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A run chains worlds in a random order through boss rifts, with each later world harder. The second world is the Hollow Deep: a crystal-lit cave with Burrowers, Shardlings, Cave bats and the Deep Maw worm boss.

**Architecture:**
- Pure rules go in `src/core/chain.js`: world order and per-world difficulty.
- Each world is a definition (palette, lights, style, enemies, boss, intro) plus a room decorator. `room.js` keeps the shared shell.
- `main.js` applies a world (background, fog, light rig, screen style) when a run enters it.
- `run.js` owns the chain: floors per world, the rift, the crossing.
- Bosses generalise from one `BOSS` to a `BOSSES` table.

**Tech Stack:** Three.js 0.187 (CDN import map), plain ES modules, `node --test`, the Playwright e2e harness. The threejs-skills plugin is used for lighting and performance. The Three.js 3D Viewer shows the player the worm's model before it goes in.

**Spec:** `docs/superpowers/specs/2026-12-20-world-chain-caves-design.md`

## Global Constraints

- iPhone XR: 60 FPS target, ≤150 draw calls including the shadow pass, no per-frame allocation in update/render paths.
- Every room keeps exactly 2 point lights (shared compiled programs). A world switch compiles its programs behind the world intro (`warm`), never mid-fight.
- Medieval, solo, co-op and saves behave as before apart from the chain. Every existing unit test and e2e scenario keeps passing, and only assertions this plan changes are updated.
- **Chain rules:**
  - The order is random from the run seed.
  - A crossing fully heals every hero (downed get up), keeps perks and `perksBought`, empties every wallet, rolls fresh offers, and resets rerolls.
  - The rift appears at once in a non-final boss room and never closes.
  - The last world's boss wins the run.
- **Difficulty for world index w (0-based):** `extra = w` enemies per fight room, `hpMul = 1 + 0.25 × w`. This multiplies with co-op scaling: enemy count `+ coop extra + w`, health `× coopHpMul × (1 + 0.25w)`.
- Tokens: rooms cleared over the run, +5 per boss killed, +3 for a win.
- Co-op stays host-authoritative. Guests switch world from the snapshot (world index + room id).
- Test-only `?world=<id>` forces that world first and keeps the chain.
- Every burrow or boss attack is telegraphed (a ring) before it hits and is dodgeable by jumping or moving. Use the existing `DODGE` heights (slam 0.4, swoop 0.6, arrow 1.2).

## Review Focus

1. **Dying in world 2,** or abandoning there: tokens count both worlds' rooms and the first boss, the end screen shows world 2's wallet, and nothing of world 1 leaks (enemies, decoys, rift, room meshes, lights).
2. **Co-op crossing** with a downed or far-away guest, or a guest joining mid-crossing: everyone arrives healed in world 2 at its start room, and the guest's minimap and room match the host's.
3. **Switching world twice in one session** (a run, back to the hub, a new run): no world's fog, light, style or room materials stick to the next, and program counts don't grow per run.
4. **Shop between worlds:** Motes are spent before crossing, and afterwards the wallet is 0, offers are new and prices keep the run's climb.
5. **Burrower/worm under a hero standing on a boulder,** or near a wall: the telegraph and eruption stay inside the room, and a jump still dodges.

---

### Task 1: Chain rules (pure)

**Files:** Create `src/core/chain.js`. Test: `tests/chain.test.js`.

**Interfaces:**
- Produces: `worldOrder(rng, ids, first = null) -> string[]`, a shuffle of `ids`. With `first` (a valid id) that id leads and the rest are shuffled.
- Produces: `worldScale(w) -> { extra, hpMul }`, which returns `{ extra: w, hpMul: 1 + 0.25 * w }`.
- Produces: `runTokensChain({ rooms, bosses, won }) -> { total, rooms, boss, win }`, where boss = 5 × bosses and win = 3. It replaces `runTokens`' boss flag; `runTokens` stays as a thin call for old callers.

- [ ] **Step 1: Failing tests:**
  - `worldOrder` is a permutation and deterministic per seed. Both orders appear over 50 seeds.
  - `first: "caves"` puts caves first. An unknown `first` is ignored.
  - `worldScale(0)` gives `{0, 1}`, `worldScale(1)` gives `{1, 1.25}`, `worldScale(2)` gives `{2, 1.5}`.
  - `runTokensChain({ rooms: 9, bosses: 2, won: true }).total === 22`.
- [ ] **Step 2:** Run them and see them fail. Then implement.
- [ ] **Step 3:** Run `npm test` and commit "Chain rules: world order, per-world difficulty, tokens".

### Task 2: World definitions, the room decorator split, applying a world

**Files:**
- Modify `src/world/room.js`: the shared shell stays; Medieval's props move behind `world.decorate(ctx)`.
- Modify `src/world/medieval.js`: gains `decorate`, `fog`, `style`, and `room: { wall, floor, ceiling }` materials.
- Create `src/world/worlds.js`: `WORLDS = { medieval: MEDIEVAL, caves: CAVES }`, `WORLD_IDS`.
- Modify `src/render/lights.js`: `rig.apply(def)` re-sets the hemi and sun colours, intensity and direction.
- Modify `src/render/styles.js`: gains `caves`.
- Modify `src/main.js`: `applyWorld(def)` sets `world.background`, `world.fog`, `rig.apply(def)` and the current `def`/style, then warms. `def` becomes `let`, and every use reads the current one.

**Interfaces:**
- Produces: a world definition with exactly these fields:
  - `{ id, name, style, palette, ambient, sun, fog: [near, far], enemies, boss, intro, decorate(ctx) }`.
  - `decorate` receives `ctx = { group, props, bare, mat, place, Box, Cyl, mount, solid, block, W, D, BODY, rng, room, P, lights }`. It adds the world's walls' look and props, and exactly 2 point lights.
- Produces: `applyWorld(def)` in main.js (the test hook `world()` returns the current id).

- [ ] **Step 1: Regression guard first.** Write e2e scenario `worlds`:
  - Boot the Medieval run, take `views`-like screenshots, and record `info().calls` and the room's `solids.length` for seed 7's start and first combat rooms, as exact expectations (record today's values first, on main).
  - After the split, the numbers must be identical.
- [ ] **Step 2: Split room.js.** Move the banners, braziers, pillars, blocks and treasure/shrine props into `MEDIEVAL.decorate`. The shell keeps the floor, walls, doors, passages, ceiling, rock, rubble, solids helpers and dispose.
- [ ] **Step 3:** Add `rig.apply`, `applyWorld`, and the `caves` style: a darker, cooler grade with a stronger vignette.
- [ ] **Step 4:** Run `npm test`, then the e2e `worlds`, `views`, `floor` and `smoke`. The guard numbers must be unchanged.
- [ ] **Step 5:** Commit "Worlds: shared room shell with per-world decorators; applyWorld".

### Task 3: The Hollow Deep's look

**Files:** Create `src/world/caves.js` (`CAVES` with `decorate`). Modify `src/world/worlds.js`. Use the **threejs-lighting** and **threejs-performance** skills for the crystal light and the budget.

**Interfaces:**
- Produces: `CAVES` with `enemies: ["knight", "gargoyle", "archer"]` and `boss: "hollow_regent"` **until Tasks 5–6 replace them**, and `id: "caves"`, `name: "The Hollow Deep"`, `style: "caves"`.

- [ ] **Step 1: Write e2e `caves-look`** (`?world=caves&skip=run`):
  - The world is caves.
  - Screenshots of the start room and a combat room in third person and top-down.
  - Calls ≤150.
  - 2 point lights.
  - At least one stalagmite solid with no `h` (too tall), and at least one boulder solid with `h` ≤ 1.1 that can be stood on (jump onto it, `hero().y === h`).
- [ ] **Step 2: Build the decorator:**
  - jagged rock wall faces (jittered slabs merged per wall, so they still fade);
  - a dark stone floor;
  - a rock ceiling with stalactites;
  - stalagmites (solid);
  - boulders (`block` with h 0.6–1.0);
  - crystal clusters (emissive toon plus `glowSprite`);
  - still pools (flat, slightly emissive);
  - 2 point lights (cool crystal light, one warm torch), plus palette, fog and lights.
- [ ] **Step 3:** Run it, check the screenshots by eye against the anti-goal "reads as a different place within a second", and commit "The Hollow Deep: cave rooms, crystal light, style".

### Task 4: The chain in a run (solo and co-op)

**Files:** Modify `src/game/run.js`, `src/main.js`, `src/game/enemies.js` (`hpMul` composition), `src/ui.js` (the intro on crossing reuses `showIntro`). Test: e2e `chain`, extend `coop`.

**Interfaces:**
- Consumes: `worldOrder`, `worldScale`, `runTokensChain`, `WORLDS`, `applyWorld`.
- Produces (run):
  - `run.worldIndex`, `run.worlds` (ids), `run.bossesKilled`, `run.riftOpen`.
  - Events: `"world"` (def, index), emitted on entering each world, including the first.
  - `run.cross()`, called when any living hero walks into the rift (within 1.2 m of the room centre while `riftOpen`).
- Produces (co-op): snapshot field `w` (world index). On a change, the guest calls `applyWorld`, regenerates the floor for that world, shows the intro, clears the minimap, and resets its local wallet view.

- [ ] **Step 1: Write e2e `chain`** (`?world=medieval&seed=7`):
  - Clear to the boss (as `floor` does) and kill it.
  - The state is not victory, `riftOpen` is true, and a rift mesh is visible.
  - Buy something, keeping Motes > 0.
  - Walk into the rift. Check:
    - world is caves and its intro shows;
    - all hp full;
    - Motes 0;
    - perks and `perksBought` unchanged;
    - offers changed;
    - a fight room's first spawn count is `min(2+depth, cap) + 1`, and a knight's hp is 1.25× base.
  - Kill the caves boss: victory, and tokens = `rooms + 10 + 3`.
  - Then back to the hub and start a second run: world 1's fog, style and props are gone, and program counts after the second run's first room equal the first run's.
- [ ] **Step 2: Implement run.js:**
  - worlds from `worldOrder(createRng(seed + 3), WORLD_IDS, first)`;
  - a floor per world from `seed + w * 104729`;
  - `enemies.hpMul = coop.hpMul * worldScale(w).hpMul`;
  - spawn count `+ worldScale(w).extra`;
  - `onBossDead` → if not the last world, set `riftOpen` and show the rift (reuse the hub portal's look: a ring and a glow sprite); otherwise win;
  - `cross()` → heal and revive all, wallets to 0, `rollOffers` fresh, `enter(start)` on the next floor, emit `"world"`.
- [ ] **Step 3: Implement main.js:**
  - the `"world"` handler: `applyWorld`, `showIntro`, minimap, `cam.snap`;
  - the snapshot `w` and the guest switch;
  - the `?world=` test option.
- [ ] **Step 4: Extend e2e `coop`:**
  - the host kills the boss (hook) and walks into the rift;
  - the guest switches world, its hp is full and its wallet 0;
  - a downed guest arrives standing.
- [ ] **Step 5:** Run `npm test` and every e2e scenario, then commit "Runs chain worlds through boss rifts; later worlds harder".

### Task 5: Caves enemies: Burrower, Shardling, Cave bats

**Files:**
- Modify `src/core/combat.js` (`ENEMIES.burrower`, `shardling`, `bat`; `MOTE_DROPS` in meta.js).
- Modify `src/world/models.js` (`BUILDERS` for the three, with parts for the actor shader).
- Modify `src/core/enemyPose.js` (their actions).
- Modify `src/game/enemies.js` (AI; bats spawn 3 per slot; a burrower is only hittable while up).
- Modify `src/world/caves.js` (`enemies` list).
- Test: unit `enemyPose` and e2e `caves-enemies`.

**Interfaces:**
- Produces: kinds `"burrower"`, `"shardling"`, `"bat"`.
  - Burrower states: `under` (only a dust mound shows, untargetable, not hittable), `warn` (a ring under its target hero, 0.8 s), `erupt` (damage within 1.0 m unless `clears(hero, DODGE.slam)`), `up` (1.0 s, hittable), then back under.
  - Shardling: keeps 5–7 m away and fires 3 shards (±15°) every 2.4 s through `projectiles.fire` (the shard look: crystal tint).
  - Bat: 8 hp, a fast erratic orbit, swoops like the gargoyle (`DODGE.swoop`).
  - Spawning a `"bat"` makes 3.
- Produces: `enemies.hittable(e)` (false for a burrower under the floor). Hero strikes, magnet aim and lock-on skip unhittable enemies.

- [ ] **Step 1: Failing tests:**
  - unit `enemyPose` returns an action for each new state;
  - e2e `caves-enemies`:
    - a burrower is not damaged by a swing while `under`, and is damaged while `up`;
    - its eruption misses a hero mid-jump and hits one standing;
    - a shardling's volley fires 3 projectiles;
    - spawning one bat slot makes 3 bats;
    - calls ≤150 with 6 slots of each.
- [ ] **Step 2:** Implement the models, poses and AI. Shards reuse the projectile system with a per-projectile tint attribute, or a second instanced mesh if simpler (≤1 more call).
- [ ] **Step 3:** Set `CAVES.enemies` to the three. Run the tests and commit "Caves enemies: Burrower, Shardling, Cave bats".

### Task 6: The Deep Maw (worm boss) and boss generalisation

**Files:**
- Modify `src/core/combat.js`: `BOSSES = { hollow_regent: {...}, deep_maw: {...} }`, with `BOSS` kept as `BOSSES.hollow_regent` for old callers. Every `BOSS.id` check becomes "is a boss" (`kind in BOSSES`).
- Modify `src/game/enemies.js`, `src/main.js` (`KINDS`), `src/core/meta.js` (boss drops).
- Create `src/game/worm.js`: the worm's model (a chain of segments following the head's path, one merged or instanced draw plus outline) and its logic, driven from enemies.js as the boss kind.
- Modify `src/world/caves.js` (`boss: "deep_maw"`).
- Test: e2e `maw`.

**Interfaces:**
- Produces: `BOSSES.deep_maw = { id: "deep_maw", name: "The Deep Maw", hp: 600, erupt: { dmg: 22, radius: 1.6, warn: 1.0 }, dive: { dmg: 18, ring: 6, speed: 7 }, spit: { n: 5, spread: 40 }, summonAt: 0.5, summon: 2 /* bat slots */ }`.
- Produces: the worm is hittable only while surfaced (`enemies.hittable`). The dive's shockwave ring is an expanding ring that damages a hero it passes unless `clears(hero, DODGE.slam)`.

- [ ] **Step 1: Show the player the model first.**
  - Build a stand-alone scene of the worm (segments, mouth and crystal-studded hide) in the **Three.js 3D Viewer** (`show_threejs_scene`) and share it.
  - Adjust once if the player asks, and record the ruling. Building continues without waiting.
- [ ] **Step 2: Write e2e `maw`** (`?world=caves`, start in its boss room via hooks):
  - the boss spawns and its name toasts;
  - an eruption warns with a ring 1.0 s before it hits, and misses a jumping hero;
  - the dive's ring damages a standing hero and not one in the air;
  - a swing does nothing while it's under and lands while it's up;
  - bats come at half health;
  - killing it gives victory as the last world, or a rift if not;
  - calls ≤150.
- [ ] **Step 3:** Implement `BOSSES`, `worm.js` and the AI. The Regent's behaviour is unchanged (the existing `floor` and `combat` scenarios pass).
- [ ] **Step 4:** Run `npm test` and every e2e scenario, then commit "The Deep Maw: a burrowing worm boss".

---

## Finish

- Write `docs/world-chain-notes.md` with the rulings and deferred minors.
- Run the final whole-branch review on the most capable model.
- Do one fix pass for Critical/Important findings.
- Merge to main and push (the player's standing instruction).
- Run the live check (`errors: []`).
