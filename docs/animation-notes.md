# Animation pass build notes (rulings and deferred items)

Copied from the build ledger before it was deleted.

## Rulings
- | 3→4 | enemyPose out [walk,action,p,flash]; optional e.fireIn | Ruling: if Task 3 needs e.fireIn, Task 3 adds it to enemies.js itself (one field) so Task 3 tests run on real data — cost: tiny overlap with Task 4 |
- | 4 self | removes flashMat; main.js warm() uses flashMat | Ruling: Task 4 updates warm() in main.js — cost: none |
- Task 1: review 1 — Important: run phase jumps with speed; swing/skill/combo snap on/off; dash overrides run; death forces action none (snap). Ruling: add state.phase (caller-accumulated stride phase, fallback t*8) — Task 2 must accumulate phase += dt*(8+6*speed).
- Ruling (carried to Task 2): hero.anim.phase accumulated phase += dt*(8+6*speed); apply pose Euler values directly (no slerp) so skill hips.y 2π→0 doesn't unwind.
- Ruling: Task 2 minor "three strike frames look alike / overhead doesn't read overhead" is load-bearing (the user's request is move visuals) — folded into fix round 1, may tune Task 1 curves as long as Task 1 tests hold. Flaky fixed 1000 ms death wait also folded in.
- Ruling (carried to Task 4): call enemyPose every frame with the sim clock (frozen on pause/freeze); if instanced slots recycle records, clear walkPh/lastT/actState/actT0/staggerT.
- Ruling (carried to Task 6): fire-strip damage in fx.update moves to sim dt (visuals stay on real dt) — Task 6 touches fx.js anyway; avoids damage during freeze-frames.
- Ruling: fire-strip lifetime ages on simDt too (intent: freezes don't change gameplay) — one line in fx.js folded into Task 7 with its check — cost if wrong: strips last slightly longer in wall time.
- Ruling: residual is load-bearing (dash afterimages are a requested move visual) and tiny — addendum by the same fixer (a.dashP exposed; moveFx keyed on it; plus staggerT pauses during slam/sweep; stale comment/dead field), verified by npm test + all e2e instead of a second review wave — cost if wrong: ghosts spacing off.

## Deferred minors
- Task 1: minor (deferred): t*8 phase fallback ignores speed (callers must pass phase); hitFrac 0.85 strike softened by envelope
- Task 2: minor (deferred): first-person hand rolls on death; coat DoubleSide on closed meshes
- Task 2: minor (deferred): overhead strike speed margin thin (6%); swing 3 overhead read comes from wind-up not hit frame; heroAnim test mirrors animate() logic; swing during dash strikes under dash pose (design question)
- Task 3: minor (deferred): archer spurious recover pose at spawn when cd > 1.75; archer draws with no shot when hero out of range; walk speeds hard-coded (archer strafes 0.8 but walks at 2.4 rate); no NaN first-call test
- Task 4: minor (deferred): glow point budget assumes 5 pts/effect (boss burst 13, overflow dropped silently); blob drawn for enemies past crowd cap; moteBurst shows 1 particle for 0 motes; storm killAll usually a no-op (spawn a batch before it); record fields added after creation (hidden class)
- Task 5: minor (deferred): onHitLanded dmg arg unused; no e2e for shake toggle (Task 7 covers reload)
- Task 6: minor (deferred): bow-line records crowd glow points under heavy archer load (draw BOW in a second pass); e2e fx≤cap assertion near-trivial; hero covers trail in front of torso; trail cuts abruptly between combo hits; brief ribbon near camera on first-person switch; color string parsed per swing
- Task 7: minor (deferred): anim scenario revisits the first combat room; mid-swing pause assertion timing-sensitive
- Final re-review minor (deferred): no test covers the killed flag
