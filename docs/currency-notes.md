# Currency update build notes (rulings and deferred items)

Copied from the build ledger before it was deleted.

## Rulings
- | 3,4→5 | hooks give Motes/tokens | Ruling: each task adds the test hooks it needs (giveMotes, giveTokens) — cost: none |
- Ruling: Task 1 deleted the old unlock-shop UI (it could not compile on new data) instead of hiding it — Task 4 builds the boons screen — cost: none.
- Ruling: shop offers use their own rng stream (seed+1) so buying/rerolling never changes floor spawns — cost: none.
- Ruling (carried to Task 3): one-line Thunder Strike fix — skip targets that died earlier in the same strike (`if (!zapped[j].alive) continue;`) — cost: none.
- Ruling (carried to Task 4): pointer re-lock after the menu closes must check `!shopOpen`; dim the Shop button while !run.shopOpenable() (altar dialog) — both in main.js which Task 4 touches — cost: none.
- Ruling: boons consumed in enterRift (save.boons=[] + persist, then startRun) rather than inside startRun — keeps the test hook from touching the save; still once per run — cost: none.
- Final review: Fix first — Important: reroll count resets on every shop reopen (unlimited free rerolls with Lucky Coin). Ruling: a 'visit' is a room — reset rerollsThisVisit on room entry, not on openShop — cost if wrong: rerolls slightly pricier than the player expects. Minors taken: Shop button dim CSS; end dialog says 'Motes left'.
- Final re-review: all 3 addressed; residual test-only flake (shop e2e ran on random seeds, ~1.8% have no combat room beside the start). Ruling: controller added "shop" to the seed-7 list (one token, test-only) — cost: none.

## Deferred minors
- Task 1: minor (deferred): no browser-level test loads a v1 save through createStore; rollOffers unguarded for bad keep / n>16; unused .keeper/.shop-* CSS (Task 4 cleanup)
- Task 2: minor (deferred): e2e asserts refilled slot differs (seed-dependent); altar used up at low hp (by design); head_start 25 literal in run.js; altar abandon guard lacks e2e; skillKind/anchor linger in hub
- Task 3: minor (deferred): keyboard focus lost after Buy re-render
- Task 4: minor (deferred): enterRift not gated on loaded; boons lost if startRun throws; showBoons re-open race on setMode; boons screen doesn't re-render on adopt
- Task 5: minor (deferred): economy-run room count not independently checked; no 12-token check after pick; anim scenario flaked once in a batch (passed 4 reruns)
