# Shop, boons, hearts and co-op fixes: build notes (rulings and deferred items)

Copied from the build ledger before it was deleted.

## Rulings

- Task 4: Ruling: the boon screen overflowed 414 px with 8 cards — 4 columns x 2 rows, card text 13 px — cost if wrong: cramped card text
- Task 5: Ruling: Bulwark/Echo checks went in a new e2e scenario 'guard' instead of extending 'boons' — boons is already long and slow — cost if wrong: none (same checks)
- Final: Ruling: reviewer's Minor 3 (Rift Wings not restored on a block snap) — no reachable path: every landing goes through land(); the snap branch only runs when already standing — cost if wrong: a lost double jump after some landing on a block
- Final: Ruling: a guest's hit number can disagree with the host on whether a hit landed (eased positions) — stands: the spec chose guest-side feedback; 30 Hz and faster easing keep it rare — cost if wrong: an occasional number for a hit that didn't count
- Final: Ruling: the host trusts a guest's boon list (pre-existing) — stands: friends-only co-op; ids are filtered to strings, max 2 — cost if wrong: a friend could bring unpaid boons
- Final: Ruling: with Ember Blade, Ember Rune and Burning still appear in the shop and do nothing — stands for now (perk rebalancing is a non-goal); flagged to the player — cost if wrong: wasted Motes on a dead perk
- Final: Ruling: Echo Step + Twin Step diverts enemies almost constantly, and ghosts pull the boss too — stands: balance, to be tuned from play — cost if wrong: Echo Step too strong
- Final: Ruling: 30 Hz doubles snapshot bandwidth and allocation on the host — stands: the spec set the rate; snapshots are ~1-2 KB — cost if wrong: more host CPU/heat with 4 players
- Final: Ruling: Ember Blade turns the slash orange but not the swing ribbon — stands: the slash meets "the swing fx follows" — cost if wrong: a mixed-colour swing

## Deferred minors

- a garbage save with boons ["constructor"] makes tokens a string (save.js REMOVED_BOONS lookup; use Object.hasOwn)
- a boon picked before the update refunds 10 when unpicked, not its old cost (one-time +up to 7 tokens)
- guests don't see burn flames (Ember Blade shows tick numbers only on guests)
- the Echo ghost is drawn on the floor even when the dash starts on a block or mid-air
- the hub keeps the last run's orange blade and big Bulwark halo until the next run
- the Bulwark shimmer only enlarges the halo; no white-cyan tint
- health-bar and ghost shaders compile on first use (possible one-time hitch on the phone)
- stale "Iron Coat" comment in main.js
- test gaps — bars uses 33 not 40 enemies; co-op doesn't test the <=20 hp refusal; guard doesn't test enemies returning to heroes
- altar use is tracked by one room id per player (fine with one shrine per floor; revisit for chained worlds)
- the host's co-op altar dialog stays open across doors; paying from another room fails silently
