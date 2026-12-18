# Slice build notes (rulings and deferred items)

Copied from the build ledger before it was deleted. Items marked (fixed) were resolved later in the build.

## Rulings
- | 1 self | git init, .gitignore | Already done by controller in setup. Ruling: implementer skips them. |
- | 1 self | Step 5 publish + declare | Needs artifact tools; a publish is outward. Ruling: controller does step 5 and Task 12 publish itself (the user approved the plan's publishes). |
- | 4→10,11 | MOTE_DROPS keys knight/gargoyle/archer/boss vs enemy kind "hollow_regent" | Ruling: boss kill maps to MOTE_DROPS.boss in run.js — cheap mapping, wrong = wrong motes only. |
- | 9 self | simulateTouch(...) signature open | Ruling: implementer's choice; documented in report. |
- Ruling: item world keys are medieval/overgrown/scifi/postapoc — WorldDef ids use the same strings (Task 8 MEDIEVAL.id='medieval') — cost if wrong: a label.
- Ruling: createStore gains option onRemoteNewer(save) — the game (Task 11 main.js) must pass it and adopt the db save — cost if wrong: lost cross-device progress.
- Ruling (carried to Task 8): one shared light rig builder returning world+hero light sets from the same values — avoids drift — cost if wrong: refactor.
- Ruling (carried to Task 8): static room geometry merged per material by a small local merge helper (BufferGeometryUtils is an addon, banned); outlines go on merged static geometry and on actors only — keeps calls under 150.
- Ruling (carried to Task 8): resize also checked each frame by comparing canvas client size (iOS rotate timing).
- Ruling (carried to Task 9): hit-flash must not mutate shared toon materials (use a per-enemy flash via a cloned material or a separate overlay).
- Ruling: Task 8 minors #2 (room dispose), #4 (enemy merge to 1 vertex-colored mesh: storm scenario of Task 9 needs 30 archers ≤150 calls), #7 (zero canvas guard: portrait in Task 11) are load-bearing for later tasks — folded into fix round 1 — cost if wrong: one extra fix round.
- Ruling: hero has no outline — the hero is meant to look out of place, smooth rim-lit style — fine.
- Ruling (carried to Task 9): blob shadows become one InstancedMesh shared by all actors; projectiles one InstancedMesh — keeps storm (30 archers) under 150 calls.
- Ruling (carried to Task 9): actors/projectiles/fx parented to the world scene, never room.group (room.dispose frees everything under it).
- Ruling: third-person melee aim is load-bearing (spec anti-goal "aim you can't hit") — fold into fix round 1: no 12° assist target → face move input if stick active; then melee magnetism to nearest enemy within range×1.5 inside ±60° of that facing. Add a third-person combat e2e variant asserting kills > 0. Cost if wrong: retune.
- Ruling: hero.reset() (hp/dead/charges/combo/position) folded in — Task 10 needs it.
- Ruling (carried to Task 10): hero.place() must zero dashT (dash-through-door fire strip); new run = setStats(base) before reset(); copy onKill fields (object is reused); boss kill → MOTE_DROPS.boss.
- Ruling (carried to Task 11): ui.closeDialog() on run.dispose/startRun; HP bar width written only on change (cache string or scaleX); door bars+lintel fade with their wall (camera starts behind entry wall every room) — all cheap and user-visible.
- Ruling (carried to Task 11): quality change applies dynres range at once; shadow size and caps apply on next app start (toast says so) — avoids renderer rebuild; cost if wrong: minor UX.
- Ruling: root cause is that the store versions saves by `runs`, which purchases/settings don't bump (also the Task 11 Minor 1 cross-device case). Fix at the root: add a monotonic `rev` to the save (migrate default 0), main bumps rev on every save, store compares rev instead of runs (floor, tie → db, onRemoteNewer). Plus Keeper Buy disabled until load settles. Cost if wrong: save.js churn; tests pin it.
- Ruling: residual is load-bearing for the 60 FPS goal and is a one-line removal back to `skipDyn = interval > 100 || capDetector.capped30`; apply it (plus drawnPaused reset on visibility) as a tiny addendum by the same fixer and verify with npm test + full e2e instead of a second review wave — cost if wrong: Low Power Mode drops resolution in the first ~4 s before the 30 FPS detector trips (blurrier, still playable).

## Deferred minors
- Task 4: minor (deferred): onRemoteNewer fires once; game MUST wire it in Task 11; load() awaits docRef outside timeout if getDb hangs
- Task 5: minor (deferred): clampDt(NaN) returns NaN — consider guard (ties to Review Focus 5); third-person zero aimDir returns lowest index; dynres start unclamped
- Task 6: minor (deferred): cancelAll leaves pressed/lookDelta/pinch for one frame; blur leaves kbPressed/mouse/wheel buffers; usedTouch never resets
- Task 7: minor (deferred): sin-hash grain may pattern on mobile GPUs; posterize gives 7 levels; antialias on medium wasted; compileAll skips style pass; ?test=0 enables hooks
- Task 8: minor (deferred): lintel/bars don't fade with wall; first-person switch timing; hero gets no brazier light; hand culled within 0.5 m of a wall; door bars not in solids (Task 9 must block closed doors)
- Task 8: minor (deferred): small-enemy eyes no longer emissive; zero-size guard only in main.js not renderer.resize
- Task 9: minor (deferred): prewarm actorMat/flashMat/boss glow/slash materials (Task 11 compileAll); storm never reaches projectile cap; arrows skip 0.5 m low walls; enemy overlap with walls 1 frame; fire-strip/telegraph ride on fx cap; spawn hook skips points; onKill reuses one object; boss event is enemies.onBossDead callback (Task 10 must use it).
- Task 9: minor (deferred): magnet reaches 1.5x range but hit test is range+radius (swings may miss); first-person strafe swings off-screen; e2e doesn't pin magnet specifically
- Task 10: minor (deferred): summons killed by boss death pay motes; run keeps simulating after victory; door trigger/shrine pay/second_wind untested; room constants W/D/R in 3 places
- Task 11: minor (deferred): warm-up fires slash/projectile at room origin; intro once-listener lingers; HP transform string per frame; no pagehide; ?seed honoured without test; camera view not persisted
- Task 11: minor (deferred): main.js tie rule — adopt loaded save on equal rev when nothing changed locally (legacy rev-0 saves); equal-rev two-device overwrite; slowsave timing-dependent; store pump race (late read + queued newer save)
- Final re-review minor (deferred): load() can take ~20 s on a very slow db (Buy disabled meanwhile); no WebGL context-loss handling (later slice).
