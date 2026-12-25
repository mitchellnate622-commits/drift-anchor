# Drift Anchor: notes for coding agents

A mobile 3D browser roguelike: Three.js 0.187 from a CDN import map, plain ES modules, no bundler, no build step.
Target: iPhone XR in landscape (896x414), also desktop. The `main` branch is the live game (GitHub Pages).

## Layout
- `src/core/`: pure rules, no Three.js. Numbers live here (`combat.js` heroes, enemies, bosses; `chain.js` scaling; `loot.js` perks; `meta.js` economy, boons).
- `src/game/`: what runs each frame (hero, enemies, run, projectiles, effects). `src/world/`: rooms, worlds, models. `src/render/`: shaders, styles, the drawn effects (`cards.js`: flames, smoke, streaks, bursts, one draw a set).
- `tools/blender/`: every enemy's and hero's body and the worlds' pieces (`props.py`: walls, floors, cover, trees; rooms place them with `put`), modelled by script. After a change: `blender -b --factory-startup -P tools/blender/build.py` (Blender 5.2) writes `assets/*.bin` and their checksums into `src/world/bodies.js`; commit all of it.
- `src/main.js`: wiring, co-op snapshots, test hooks (`window.__game` with `?test=1`).

## Checks
- Unit: `node --test tests/*.test.js` (all must pass; new rules need a test).
- Browser: `PORT=8123 node tests/e2e/run.mjs <scenario>` (one at a time per port; software rendering, slow).

## Rules
- Every hit a player can take is announced first: never shorten a telegraph (`t`, `tell`, `warn`, `windup`) to make things harder.
- Co-op: the host decides everything; guests draw 30 Hz snapshots (`enemies.puppet`). Whatever a player must see has to reach a guest: from the snapshot, or an effect in main.js's RELAY list. When what is sent changes (snapshot fields, projectile KINDS, RELAY), raise the number in `net/link.js` ROOM.
- At most 150 draw calls; exactly 2 point lights in a room. Enemies are instanced crowds: no mesh per enemy.
- Nothing that reads or writes a save may lose progress: `core/save.js` migrates old saves.
- Style: small modules, factory functions, long lines are fine, comments say why. No new dependencies.
- No secrets, signed URLs or personal details in the repo.
