# Drift Anchor: playable slice implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A probe page, then a playable slice of Drift Anchor (hub, Medieval world and boss, Rift Blade, 3 camera views, touch controls, items, Echoes, Motes and unlocks, saving), published as a private Claude artifact for an iPhone XR.

**Architecture:** Plain ES modules with no bundler, because the artifact host's rule is "don't bundle or minify new page code". Three.js comes from the jsDelivr CDN through an import map. All game rules live in `src/core/`: pure modules with no Three.js and no DOM, unit-tested with `node --test`. Rendering, the scene and input sit on top of them and are checked with a Playwright script in an emulated landscape iPhone XR.

**Tech Stack:** Three.js 0.187.0 (CDN), browser ES modules, WebAudio, Node 22 `node:test`, Playwright (Chromium, pre-installed; WebKit isn't installed here, so Safari itself is only tested on the player's phone), Python `http.server` for local serving. No npm dependencies.

**Spec:** `docs/2026-12-18-roguelike-design.md`

## Global Constraints

- Three.js is loaded via `<script type="importmap">` as `"three": "https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.min.js"`. It uses no addons from `examples/`, and no other external code, art or audio.
- `src/core/*.js` never imports `three` and never touches `window` or `document`.
- Target device: iPhone XR in landscape, 896×414 CSS px, devicePixelRatio 2, iOS 18 Safari. Render pixel ratio is clamped to [0.5, 1.5].
- Budgets: ≤150 draw calls and ≤150k triangles per frame (`renderer.info.render`). JS heap well under 300 MB.
- The quality preset starts on Low on a phone (touch device) and on Medium otherwise. Low: shadow map 512, caps of 60 projectiles, 40 effects and 20 damage numbers. Medium: 1024 and 120/80/30.
- Shadows: only static walls and props cast into a shadow map rendered once per room (`shadowMap.autoUpdate = false`). Actors get blob shadows.
- Outlines are an inverted-hull back-face shell. Glow comes from emissive materials and additive sprites. There is exactly one full-screen style pass.
- The hero renders after the style pass and is depth-tested against the world's depth texture.
- Saves: the `db` capability at `data/users/<userId>/profile`, field `version: 1`. Fallback: `localStorage["drift-anchor-save"]` inside try/catch. The game never waits on the save to start.
- Frame `dt` is clamped to 0.05 s. The game pauses when the tab is hidden or the phone is in portrait.
- All names, art and text are original. The currency is "Motes".
- The page has `<title>Drift Anchor</title>` and a `claude:search` meta. The viewport is `width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no`, with `env(safe-area-inset-*)` padding on the HUD.
- Test hooks exist only when the URL has `?test=1`: `window.__game` and its cheats.

## Review Focus

1. **The save store is missing or slow** (`claude.use("db")` resolves `null`, or after 60 s): the title screen still starts at once and progress goes to localStorage. It is pinned in Task 4 (`save store falls back when db is null`, `load does not wait for slow db`).
2. **A corrupt or older save** (bad JSON, missing fields, version 0) loads as a sane save, never a crash. It is pinned in Task 4 (`migrate repairs garbage`).
3. **Several fingers at once**: joystick, camera and Attack held together, a finger sliding off a button, and iOS `touchcancel` from a notification. No input stays stuck. It is pinned in Task 6 (touch router tests).
4. **Stacked items flood the screen**: projectiles and effects stop at the cap and nothing breaks. It is pinned in Task 3 (`pool refuses past cap`) and Task 9 (e2e spawn storm).
5. **The phone rotates to portrait, or the tab goes away, mid-fight**: the game pauses and shows the rotate screen. On return, nothing jumps through walls. It is pinned in Task 5 (`clampDt`) and Task 12 (e2e rotate).

---

### Task 1: Project setup and probe page

**Files:**
- Create: `package.json`, `.gitignore`, `probe.html`, `tools/serve.sh`

**Interfaces:**
- Produces: `npm test` (runs `node --test tests/`), `tools/serve.sh` (serves the repo root on port 8080), and the published probe artifact (its slug is recorded in `docs/artifacts.md`).

- [ ] **Step 1:** In `/home/user/drift-anchor`, run `git init`. Write `package.json` as `{"name":"drift-anchor","private":true,"type":"module","scripts":{"test":"node --test tests/"}}`. `.gitignore` holds `node_modules/` and `test-results/`.
- [ ] **Step 2:** Write `tools/serve.sh`: `cd "$(dirname "$0")/.." && exec python3 -m http.server 8080`.
- [ ] **Step 3:** Write `probe.html`, one page with an inline module script. It shows a row per check with ✓/✗ and detail:
  - WebGL2 context and the `MAX_TEXTURE_SIZE` value.
  - A Three.js import from the CDN: it renders a spinning lit cube with a shadow and shows FPS averaged over 3 s.
  - `localStorage` write and read inside try/catch.
  - `await claude.use("user")`, then `id()`. Then `await claude.use("db")`: set `data/users/<id>/probe` to `{t: Date.now()}`, read it back, and show the elapsed ms.
  - Audio: a "Tap to test sound" button plays a 200 ms WebAudio beep.
  - `devicePixelRatio`, `innerWidth`×`innerHeight`, and `navigator.userAgent`.
- [ ] **Step 4:** Serve it and run a Playwright check: the page loads with no console errors, and the WebGL and Three rows show ✓. The `db` rows may show "unavailable" locally.
- [ ] **Step 5:** Publish `probe.html` as `index.html` with `publish_files`, using the title "Drift Anchor probe" and icon "game". Then `declare_capabilities` `{db:{}, user:{}}`. `data/users/<id>/` is private to each player by default, so it needs no rules. Record the slug and URL in `docs/artifacts.md`.
- [ ] **Step 6: Commit:** `git add -A && git commit -m "Set up project and probe page"`

### Task 2: Seeded random and floor generation

**Files:**
- Create: `src/core/rng.js`, `src/core/floorgen.js`
- Test: `tests/floorgen.test.js`

**Interfaces:**
- Produces:
  - `createRng(seed: number) => { next(): number /*[0,1)*/, int(lo, hi): number /*inclusive*/, pick(arr), shuffle(arr) /*copy*/ }`. It is Mulberry32.
  - `generateFloor(rng, { combatRooms = 4 } = {}) => { rooms: Room[], startId, bossId }`, where `Room = { id: number, gx: number, gy: number, type: "start"|"combat"|"treasure"|"shrine"|"boss", doors: { n?: id, s?: id, e?: id, w?: id } }`.

- [ ] **Step 1: Write the failing tests:**
  - `same seed gives same floor`: `deepEqual` across two calls with seed 42.
  - `floor has 8 rooms with one each of start, treasure, shrine and boss, plus 4 combat rooms`.
  - `every room is reachable from start` (BFS over `doors`).
  - `doors are symmetric`: if `a.doors.e === b.id`, then `b.doors.w === a.id`, and so on for each direction.
  - `boss room has exactly one door, and it leads to a combat room`.
  - `boss is the farthest room from start by BFS`.
  - `no two rooms share a grid cell`.
  - Run all of them for seeds 1 to 500.
- [ ] **Step 2:** Run `npm test` and check that it fails with "Cannot find module".
- [ ] **Step 3:** Implement `rng.js` and `generateFloor`. The approach: a random walk on a grid adds rooms until there are 7, each new room joined to one existing neighbour. Rooms are only ever added next to existing rooms, which keeps it a tree. Then the start is room 0 at the origin. Find the room farthest from it by BFS and attach the boss to it as a new dead-end room; if that cell is taken, try the next farthest. Treasure and shrine go on the remaining dead ends first, then on random non-start rooms. The rest are combat rooms.
- [ ] **Step 4:** Run `npm test` and check that it passes.
- [ ] **Step 5: Commit:** `git commit -am "Add seeded floor generation"` (with `git add` for the new files first).

### Task 3: Items, Echoes, stats and pools

**Files:**
- Create: `src/core/loot.js`, `src/core/pool.js`
- Test: `tests/loot.test.js`, `tests/pool.test.js`

**Interfaces:**
- Produces:
  - `ITEMS`: an array of `{ id, name, world, text }` with 8 entries. `ECHOES`: an array of `{ id, name, text }` with 8 entries. The exact entries are listed in Step 1.
  - `BASE_STATS = { maxHp: 100, moveSpeed: 5, damageMul: 1, attackSpeedMul: 1, damageTakenMul: 1, rangeMul: 1, skillCdMul: 1, burnChance: 0, arcChance: 0, arcTargets: 0, healOnKill: 0, dashTrail: false, dashCharges: 1 }`
  - `computeStats(items: Record<id, count>, echoes: Record<id, count>, unlocks: string[]) => Stats` (same keys as `BASE_STATS`)
  - `rollItem(rng, pool: string[], exclude?: string[]) => id`
  - `rollEchoes(rng, n = 3) => id[]` (distinct ids)
  - `itemPool(unlocks: string[]) => string[]`
  - `createPool(cap: number, make: () => T) => { acquire(): T | null, release(obj: T): void, active: number }`

- [ ] **Step 1: Write the failing tests** with these exact rules:
  - Items:
    - `whetstone` Whetstone Sigil (medieval): damageMul +0.15 per stack, additive.
    - `ember` Ember Rune (medieval): burnChance +0.10 per stack, capped at 1.
    - `quickstep` Quickstep Charm (overgrown): moveSpeed ×(1 + 0.08 per stack), additive inside the bracket.
    - `ward` Ward Locket (medieval): maxHp +20 per stack.
    - `chain` Chain Spark (sci-fi): arcChance +0.08 per stack (cap 1), and arcTargets = 1 + stacks.
    - `thread` Leech Thread (post-apocalyptic): healOnKill +1 per stack.
    - `lens` Echo Lens (sci-fi): skillCdMul ×0.9^stacks.
    - `coil` Glass Coil (sci-fi): attackSpeedMul +0.10 per stack.
  - Echoes:
    - `sharpened`: damageMul +0.10.
    - `burning`: burnChance +0.25.
    - `trail`: dashTrail = true.
    - `swift`: moveSpeed +10% (the same bracket as quickstep).
    - `thick`: damageTakenMul ×0.9.
    - `second_wind`: an instant heal of 20, with no stat change.
    - `spin`: skillCdMul ×0.8.
    - `reach`: rangeMul +0.20.
  - Unlocks:
    - `vitality`: maxHp +15.
    - `second_dash`: dashCharges 2.
    - `deep_pool`: adds `chain` and `thread` to `itemPool`.
  - Tests:
    - `whetstone stacks additively`: 3 stacks give damageMul 1.45.
    - `burn chance caps at 1`: 12 ember stacks give 1.
    - `lens stacks multiply`: 2 stacks give 0.81 (within 1e-9).
    - `unlocks apply`.
    - `itemPool hides deep_pool items until unlocked`: 6 entries, then 8.
    - `rollEchoes gives 3 distinct ids`.
    - `pool refuses past cap`: `createPool(2)` gives two objects, then `null`. After `release`, `acquire` works again and `active` counts correctly.
- [ ] **Step 2:** Run `npm test` and check that it fails.
- [ ] **Step 3:** Implement. Keep items and echoes as data plus one `apply(stats, count)` function per entry.
- [ ] **Step 4:** Run `npm test` and check that it passes.
- [ ] **Step 5: Commit:** "Add items, Echoes, stats and pools"

### Task 4: Save, migration, store and meta unlocks

**Files:**
- Create: `src/core/save.js`, `src/core/meta.js`
- Test: `tests/save.test.js`, `tests/meta.test.js`

**Interfaces:**
- Produces:
  - `SAVE_VERSION = 1`
  - `defaultSave() => { version: 1, motes: 0, unlocks: [], runs: 0, wins: 0, settings: { quality: null, sens: 1, sound: true, perf: false, view: "third" } }`
  - `migrate(raw: unknown) => Save`: it never throws, and it keeps valid fields while filling missing ones.
  - `createStore({ getDb: () => Promise<db|null>, getUserId: () => Promise<string|null>, local: Storage|null, timeoutMs = 4000 }) => { load(): Promise<Save>, save(s: Save): Promise<void> }`
  - `UNLOCKS`: `[{ id: "vitality", name: "Vitality", cost: 30 }, { id: "second_dash", name: "Second dash", cost: 60 }, { id: "deep_pool", name: "Deep pool", cost: 45 }]`
  - `buy(save, id) => { ok: boolean, save: Save }`: a pure function that returns a new save.
  - `MOTE_DROPS = { knight: 3, gargoyle: 2, archer: 2, boss: 40 }`

- [ ] **Step 1: Write the failing tests:**
  - `migrate repairs garbage`: each of `null`, `"x"`, `{version: 0, motes: "7"}`, and `{motes: -5, unlocks: "a"}` returns a valid save. Motes are a non-negative integer, and unlocks keep only known ids.
  - `migrate keeps good data`.
  - `save store falls back when db is null`: with `getDb` resolving `null` and a fake `local` Map-backed storage, `save` then `load` round-trips.
  - `load does not wait for slow db`: with `getDb` never resolving, `load()` resolves within `timeoutMs + 50` (use `timeoutMs: 100`) from local.
  - `store prefers db`: a fake db (`doc(path).get()`/`.set()`) holding motes 9 wins over local motes 3. The path used is `data/users/u1/profile`.
  - `local throwing is tolerated`: `local.getItem` throws, and `load` still resolves `defaultSave()`.
  - `buy deducts and records`.
  - `buy refuses when short or already owned`.
- [ ] **Step 2:** Run the tests and check that they fail.
- [ ] **Step 3:** Implement. `load` races the db read against the timeout and takes whichever save has the higher `runs`, with ties going to db. `save` writes local immediately and the db write is fire-and-forget (errors are swallowed and logged once). There is at most one db write in flight; a newer save waiting behind it replaces any queued one.
- [ ] **Step 4:** Run the tests and check that they pass.
- [ ] **Step 5: Commit:** "Add save store, migration and unlocks"

### Task 5: Combat rules, aim and performance controller

**Files:**
- Create: `src/core/combat.js`, `src/core/aim.js`, `src/core/perf.js`
- Test: `tests/combat.test.js`, `tests/aim.test.js`, `tests/perf.test.js`

**Interfaces:**
- Produces:
  - `HERO = { dashDist: 4, dashTime: 0.18, iframes: 0.25, dashCd: 0.9 }`
  - `RIFT_BLADE = { combo: [10, 10, 18], swing: 0.32, comboWindow: 0.5, range: 2.2, arcDeg: 100, skill: { name: "Spin slash", dmg: 25, radius: 3, cd: 6 } }`
  - `ENEMIES = { knight: { hp: 40, dmg: 12, speed: 2.6, range: 1.6, windup: 0.5 }, gargoyle: { hp: 25, dmg: 10, speed: 5, swoopCd: 2.5 }, archer: { hp: 20, dmg: 8, arrowSpeed: 12, fireCd: 2, keepDist: 6 } }`
  - `BOSS = { id: "hollow_regent", name: "The Hollow Regent", hp: 600, slam: { dmg: 20, radius: 3.5, cd: 4 }, sweep: { dmg: 15, range: 5, cd: 6 }, summonAt: 0.5, summon: 2 }`
  - `hitDamage(base: number, stats, rng) => { dmg: number, burn: boolean, arc: boolean }`
  - `takeDamage(hp: number, dmg: number, stats, invulnerable: boolean) => number` (the new hp, never below 0)
  - `inSwing(hero: {x,z,facing}, target: {x,z}, range, arcDeg) => boolean`
  - `isTopDown(pitchDeg: number) => boolean` (true when > 55)
  - `pickTarget(hero: {x,z}, aimDir: {x,z}, enemies: {x,z,alive}[], topDown: boolean) => index | -1`
  - `clampDt(dt: number) => number` (it limits dt to [0, 0.05])
  - `createDynRes({ min: 0.5, max: 1.5, start }) => { update(frameMs): number /*pixelRatio*/, value }`
  - `createCapDetector() => { add(intervalMs, workMs): void, capped30: boolean }`

- [ ] **Step 1: Write the failing tests:**
  - `hitDamage applies damageMul`.
  - `burn rolls on burnChance`: a seeded rng with chance 0 never burns, and chance 1 always burns.
  - `takeDamage respects invulnerable and damageTakenMul, and floors at 0`.
  - `inSwing` is true for a target ahead within range, false behind, and false beyond range.
  - `isTopDown(60)` is true, and `isTopDown(30)` is false.
  - `pickTarget top-down prefers nearest in front cone (90°) within 12 m, else nearest overall within 12 m, ignores dead`.
  - `pickTarget third-person picks smallest angle within 12° cone and 15 m, else -1`.
  - `clampDt(2) === 0.05`, and `clampDt(-1) === 0`.
  - `dynres drops 0.1 after 30 frames averaging > 18.5 ms, rises 0.05 after 120 frames averaging < 17.5 ms (a 60 Hz display never beats 16.7 ms), clamps to [0.5, 1.5]`.
  - `cap detector trips after 120 intervals in 32–35 ms with work < 10 ms, and resets on a 16 ms interval`.
- [ ] **Step 2:** Run the tests and check that they fail.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the tests and check that they pass.
- [ ] **Step 5: Commit:** "Add combat rules, aim and perf controller"

### Task 6: Touch router and input

**Files:**
- Create: `src/core/touchRouter.js`, `src/input.js`
- Test: `tests/touchRouter.test.js`

**Interfaces:**
- Produces:
  - `createTouchRouter({ buttons: { id, x, y, r }[] }) => { start(id, x, y, w, h): role, move(id, x, y): void, end(id): void, cancelAll(): void, state(): InputState }`
    - `role` is `"stick" | "look" | "btn:<id>"`.
    - `InputState = { move: {x, y} /*-1..1, length ≤1*/, lookDelta: {x, y} /*px since last state()*/, pinch: number /*distance change since last state()*/, held: Set<string>, pressed: Set<string> /*since last state()*/ }`
  - `createInput(canvas, router) => { poll(): InputState, setButtons(btns) }`. It wires the touch events (`touchstart`/`move`/`end`/`cancel` with `{passive:false}`), plus keyboard (WASD to move, J attack, K dash, L skill, C camera) and the mouse (drag to look, wheel to zoom) for desktop.

- [ ] **Step 1: Write the failing tests:**
  - `left-half touch becomes stick; move gives normalized vector; radius 60 px`.
  - `right-half touch not on a button becomes look`.
  - `touch on button holds it and reports pressed once`.
  - `dragging after pressing attack also produces lookDelta while attack stays held` (attack-drag aim).
  - `two right-side look touches produce pinch, not look`.
  - `stick, look and attack together are all reported`.
  - `end on unknown id is ignored`.
  - `cancelAll clears held, stick and look` (iOS `touchcancel`).
- [ ] **Step 2:** Run the tests and check that they fail.
- [ ] **Step 3:** Implement `touchRouter.js`, then `input.js` as a thin DOM wrapper around it. `touchcancel` and `blur` call `cancelAll`.
- [ ] **Step 4:** Run the tests and check that they pass.
- [ ] **Step 5: Commit:** "Add touch router and input"

### Task 7: Page shell, renderer pipeline and Medieval style

**Files:**
- Create: `index.html`, `src/render/renderer.js`, `src/render/toon.js`, `src/render/styles.js`, `src/main.js` (a stub that renders a test scene), `tests/e2e/run.mjs`

**Interfaces:**
- Consumes: `createDynRes` (Task 5).
- Produces:
  - `createRenderer(canvas, quality: "low"|"medium"|"high") => { three: WebGLRenderer, setPixelRatio(r), resize(), render(world: Scene, hero: Scene, camera, style: StyleId, time), info(): {calls, triangles}, compileAll(scenes, camera) }`
  - `toonMaterial({ color, bands = 3, emissive? }) => Material`, which is shared and cached by its key.
  - `outlineFor(mesh, { thickness = 0.03, color }) => Mesh`, an inverted hull with BackSide and vertex offset along normals.
  - `STYLES = { medieval: { grade, grain, vignette, posterize, outline, fog, light } }`. The other worlds are placeholders; only `medieval` is used in the slice.
  - `heroMaterial(color) => Material`: smooth shading with a rim light, and `discard` when `gl_FragCoord.z > texture(worldDepth, gl_FragCoord.xy / resolution).r + 1e-4`.
  - `tests/e2e/run.mjs [scenario]`: it starts the server, opens `http://localhost:8080/?test=1` in Chromium with `{ viewport: {width: 896, height: 414}, deviceScaleFactor: 2, isMobile: true, hasTouch: true }`, runs the scenario, saves screenshots to `test-results/`, exits non-zero on any page error, and prints `__game.info()`.

- [ ] **Step 1:** Write `index.html`:
  - the head metas from Global Constraints, and a dark background `#120e16`
  - an import map, then `<script type="module" src="src/main.js">`
  - the HUD containers `#hud`, `#overlay`, `#rotate`, `#perf`, and `<canvas id="c">`, with the HUD padding taken from `env(safe-area-inset-*)`
  - the first words visible before Three loads: "Drift Anchor", with a loading line
- [ ] **Step 2:** Implement the renderer:
  1. The world renders into a `WebGLRenderTarget` sized to the drawing buffer, with a `DepthTexture` (UnsignedInt).
  2. The style pass draws a full-screen triangle with the `medieval` shader to the screen: warm grade, paper grain from a hash noise, soft vignette, mild posterize (6 levels).
  3. It clears depth only, then renders the hero scene, with the `worldDepth` and `resolution` uniforms updated each frame.

  `renderer.shadowMap.autoUpdate = false`. The PCF shadow map is 512 on low and 1024 otherwise.
- [ ] **Step 3:** In the `main.js` stub, build a test scene: a floor plane, 4 walls with outlines, a directional light with shadow, and one hero capsule in the hero scene placed half behind a wall. Expose `window.__game.info()` under `?test=1`.
- [ ] **Step 4:** Run `node tests/e2e/run.mjs smoke`. Expected: no page errors, `calls ≤ 150`, and the screenshot shows the wall hiding part of the hero while the visible part of the hero is not posterized. Look at it.
- [ ] **Step 5: Commit:** "Add page shell and stylized render pipeline"

### Task 8: Models, rooms and camera

**Files:**
- Create: `src/world/models.js`, `src/world/room.js`, `src/world/medieval.js`, `src/camera.js`

**Interfaces:**
- Consumes: `toonMaterial`, `outlineFor`, `heroMaterial` (Task 7), `Room` (Task 2), `isTopDown` (Task 5).
- Produces:
  - `makeHero() => Group`. It is about 1.8 m tall, with a long coat (cone and cylinder), a mask whose emissive cyan is `#5ff4ff`, and a chest gear as an emissive torus with a halo sprite. Its parts are tagged so first person can hide them, and it has a `hand` child for the first-person view.
  - `makeEnemy(kind: "knight"|"gargoyle"|"archer"|"hollow_regent") => Group`. Each kind is built once and later copies share geometry. All shapes are low-poly, 300 triangles or fewer each (the boss can use up to 2,000).
  - `buildRoom(room: Room, world: WorldDef, rng) => { group: Group, size: {w: 18, d: 12}, doors: { dir, mesh, open(): void, close(): void }[], walls: Mesh[], spawnPoints: {x,z}[] }`. Room shapes vary by type. Walls are 3.2 m tall, with no ceiling. Static meshes are merged per material. Props (pillars, banners, braziers with an additive glow sprite and a point light that casts no shadow, at most 2 per room) come from `rng`.
  - `MEDIEVAL: WorldDef = { id: "medieval", name: "The Ashen Keep", style: "medieval", palette: {...}, ambient, sun: { color: "#ffcf8a", dir }, enemies: ["knight", "gargoyle", "archer"], boss: "hollow_regent", intro: string[] }`
  - `createCamera(three Camera) => { yaw, pitch, dist, preset(name: "third"|"top"|"first"), cycle(), apply(look: {x,y}, pinch: number, sens), update(target: Vector3, walls: Mesh[], dt): void, firstPerson: boolean, pitchDeg(): number, forward(): {x,z} }`
    - The presets are third (dist 6, pitch 25°), top (dist 14, pitch 65°) and first (dist 0).
    - Pinch changes dist within [0, 16]. Below 0.6 it switches to first person.
    - Pitch is clamped to [-30°, 80°], and the camera follows smoothly.
    - Wall fade: a raycast from the camera to the hero sets the walls it hits to `opacity 0.25` with `depthWrite = false`. They restore when no longer hit.

- [ ] **Step 1:** Implement the models and `MEDIEVAL`.
- [ ] **Step 2:** Implement `buildRoom` and `createCamera`.
- [ ] **Step 3:** Update the `main.js` stub so it shows a built combat room with the hero and one of each enemy. Add the e2e scenario `views`, which screenshots each camera preset.
- [ ] **Step 4:** Run `node tests/e2e/run.mjs views`. Expected: no errors, `calls ≤ 150`, `triangles ≤ 150000`. In the top-down shot there's no ceiling. In the third-person shot, a wall between the camera and the hero is faded and the hero is visible. Look at all 3 shots.
- [ ] **Step 5: Commit:** "Add procedural models, rooms and camera"

### Task 9: Hero, enemies, boss and projectiles

**Files:**
- Create: `src/game/hero.js`, `src/game/enemies.js`, `src/game/projectiles.js`, `src/game/fx.js`

**Interfaces:**
- Consumes: Tasks 3, 5, 6 and 8 (`computeStats`, `createPool`, `hitDamage`, `takeDamage`, `inSwing`, `pickTarget`, `HERO`, `RIFT_BLADE`, `ENEMIES`, `BOSS`, `InputState`, the camera's `forward()` and `pitchDeg()`).
- Produces:
  - `createHero(scene, stats) => { obj, x, z, facing, hp, update(dt, input, cam, room, enemies, fx), stats, setStats(s), dead: boolean }`
    - Movement is relative to the camera's forward direction, slides along walls and is clamped inside the room.
    - Attack runs the combo. In top-down the hero turns to face `pickTarget`; otherwise toward the camera's forward direction, with the assist target.
    - Dash and skill follow `HERO` and `RIFT_BLADE`. Dash charges come from stats.
  - `createEnemies(scene, quality) => { spawn(kind, x, z), update(dt, hero, room, projectiles, fx), list(): Enemy[], aliveCount(), clear() }`
    - knight: chases, winds up, then a melee hit.
    - gargoyle: hovers, then swoops in a line at the hero, then recovers.
    - archer: keeps `keepDist` and fires arrows.
    - hollow_regent: alternates slam (with a ground ring telegraph 0.8 s before) and sweep. At 50% hp it summons 2 knights. On death it emits `"boss_dead"`.
    - On death, enemies emit `{kind, x, z}` to an `onKill` callback.
  - `createProjectiles(scene, cap) => { fire({x, z, dx, dz, speed, dmg, from: "enemy"|"hero"}), update(dt, hero, enemies, room), active }`, using `createPool` and an instanced mesh.
  - `createFx(scene, caps) => { hitSpark(x, z), damageNumber(x, z, n), burn(enemy), arc(from, to), ring(x, z, r, t) }`. Each kind is capped and pooled, and nothing is allocated per frame.
- [ ] **Step 1:** Implement the hero and projectiles. Burn (5 dps for 3 s), arc (6 dmg to `arcTargets` enemies within 5 m) and heal-on-kill are applied from `hitDamage` and the stats. When `stats.dashTrail` is set, a dash leaves a fire strip (8 dps for 2 s, a capped fx).
- [ ] **Step 2:** Implement the enemies, the boss and fx.
- [ ] **Step 3:** Add `__game` cheats under `?test=1`: `spawn(kind, n)`, `giveItem(id, n)`, `killAll()`, `godMode(on)`, `simulateTouch(...)`. Add the e2e scenario `combat`: spawn 3 knights, 2 gargoyles and 2 archers, hold attack with the joystick pointed at them for 8 s, and assert that kills > 0. Add the scenario `storm`: give 20 `chain` and 20 `ember`, spawn 30 archers in god mode, and run for 5 s. Assert projectiles active ≤ the cap, no errors, and calls ≤ 150.
- [ ] **Step 4:** Run `node tests/e2e/run.mjs combat` and `storm`. Both must pass.
- [ ] **Step 5: Commit:** "Add hero, enemies, boss and projectiles"

### Task 10: Run loop: floor, doors, rewards, minimap

**Files:**
- Create: `src/game/run.js`, `src/ui.js`

**Interfaces:**
- Consumes: Tasks 2 to 5, 8 and 9.
- Produces:
  - `createRun({ seed, save, scene, ... }) => { update(dt, input), room(), state: "fight"|"clear"|"choose"|"boss"|"victory"|"dead", items, echoes, motesEarned, on(event, fn) }`
    - Entering a combat room closes its doors and spawns `2 + depth` enemies from the world's list (at most 7, 5 on Low). When all are dead the doors open and the state becomes `"choose"` (3 Echoes). Picking `second_wind` heals 20 at once, up to max hp.
    - The treasure room grants a free `rollItem`. The shrine offers an item for 15 hp (only if hp > 15) or 10 Motes.
    - Walking into an open doorway loads the adjacent room, re-renders the static shadow map once, and places the hero at the opposite door.
    - Boss death leads to `"victory"`, and hero hp 0 leads to `"dead"`. Both emit `"end"` with `{ won, motesEarned }`.
  - `ui.js`: `showEchoChoice(ids) => Promise<id>`, `showShrine() => Promise<"hp"|"motes"|null>`, `toast(text)`, `updateHud({ hp, maxHp, motes, skillCd, dashCd, items })`, `drawMinimap(rooms, currentId, visited)`, `showIntro(lines)`, and `showEnd({ won, motesEarned }) => Promise<void>`. The cards are DOM elements, at least 44 px, and their text comes from data through `textContent`.
- [ ] **Step 1:** Implement `run.js`.
- [ ] **Step 2:** Implement `ui.js` and the HUD (HP bar, Motes, minimap at top right, and the buttons Attack, Dash, Skill and Camera at bottom right, sized 64 to 76 px).
- [ ] **Step 3:** Add the e2e scenario `floor`: seed 7 with `killAll` in every combat room and the first Echo picked each time. Walk the BFS path to every room, then the boss, then `killAll`. Assert the run reaches `"victory"` and that a screenshot of the Echo choice was taken.
- [ ] **Step 4:** Run `node tests/e2e/run.mjs floor`. It must pass.
- [ ] **Step 5: Commit:** "Add run loop, rewards and HUD"

### Task 11: Hub, title, menus, saving, audio and perf readout

**Files:**
- Create: `src/game/hub.js`, `src/audio.js`
- Modify: `src/main.js` (the real state machine), `src/ui.js`

**Interfaces:**
- Consumes: everything above, and `createStore`, `buy` and `UNLOCKS` (Task 4).
- Produces:
  - `main.js` states: `title → hub → run → end → hub`.
    - Title: "Drift Anchor", "Tap to begin". The tap unlocks audio. Fullscreen is tried and its refusal ignored.
    - Hub: a small floating island under a starry sky, in the hero's own style with no style pass ("the Drift"). It has a rift portal and a keeper shrine.
    - Tapping the keeper opens the unlock shop, which shows `UNLOCKS` with costs and `buy`, and saves. Tapping the portal starts a run with `seed = Date.now()`.
    - A pause button opens a menu with these settings: quality (Low/Medium/High), camera sensitivity, sound, perf readout, and resume/abandon run.
    - The store is created with `getDb: () => claude?.use?.("db") ?? null` and `getUserId` through `claude.use("user")`. The game boots immediately with `defaultSave()` and merges in the result of `load()` when it arrives.
    - A save is written at run end, on purchase, and on settings change.
    - Every frame, `createDynRes().update(frameMs)` feeds `renderer.setPixelRatio`. Its `start` and `max` come from the quality preset (Low: 1.0 and 1.5; Medium: 1.25 and 1.5; High: 1.5 and 1.5).
    - `visibilitychange` (hidden) and portrait orientation both pause the game. Portrait shows `#rotate` ("Turn your phone sideways").
    - When `createCapDetector().capped30` is true, one toast says: "Running at 30 FPS. Low Power Mode may be on."
  - `audio.js`: `createAudio() => { unlock(), play(name: "swing"|"hit"|"dash"|"hurt"|"kill"|"door"|"pickup"|"boss"), setEnabled(bool) }`. All sounds are synthesized with oscillators and noise buffers.
  - Perf readout: when the setting is on, `#perf` shows FPS, ms, calls, triangles and pixel ratio, updated twice a second.
  - World intro: on entering the Medieval world, `showIntro(MEDIEVAL.intro)` shows 2 or 3 lines about the collapse and the Anchor.
  - Before a world starts, `renderer.compileAll` runs on the world scene with one of each enemy kind and every fx kind, so nothing compiles mid-fight.
- [ ] **Step 1:** Implement the hub, the shop and the audio.
- [ ] **Step 2:** Implement the `main.js` state machine, saving, pause and rotate, the perf readout, the cap toast and the shader warm-up.
- [ ] **Step 3:** Add the e2e scenario `full`: title, tap, hub, portal, a run (seed 7 via `?seed=7`, cheats as in `floor`), victory, hub. Assert Motes > 0 in the HUD after reload (local fallback). Buy `vitality`, reload, and assert it's still owned. Then rotate the viewport to 414×896 mid-fight, assert `#rotate` is visible and the game is paused, rotate back, and assert the hero is still inside the room bounds.
- [ ] **Step 4:** Run `npm test` and all the e2e scenarios (`smoke`, `views`, `combat`, `storm`, `floor`, `full`). All must pass. Review the screenshots of the title, the hub, the 3 views, the Echo choice, the boss and victory.
- [ ] **Step 5: Commit:** "Add hub, menus, saving, audio and perf readout"

### Task 12: Publish the slice

**Files:**
- Modify: `docs/artifacts.md`

- [ ] **Step 1:** Publish with `publish_files` as a new artifact titled "Drift Anchor" with icon "game". The files are `index.html` and every file under `src/` (as `src/...`), and nothing from `tests/`, `tools/` or `docs/`. Add `<meta name="claude:search">` to `index.html` first: "A 3D roguelike action game for phones. Fight through a storybook castle as a masked wanderer, pick upgrades after each room, and beat the boss. Touch joystick and buttons, free camera with first person, third person and top-down views."
- [ ] **Step 2:** `declare_capabilities` `{ db: {}, user: {}, ui: { claims: "all" } }`.
- [ ] **Step 3:** Open the published page in Playwright and check that it loads with no page errors and the title screen is shown. Record the slug and URL in `docs/artifacts.md`.
- [ ] **Step 4: Commit:** "Publish playable slice"
