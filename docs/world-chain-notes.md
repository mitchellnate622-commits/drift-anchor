# Chained worlds and the Hollow Deep: build notes (rulings and deferred items)

Copied from the build ledger before it was deleted.

## Rulings

- Task 2: Ruling: instead of one world.decorate(ctx), a world gives room hooks wall/floor/mounts/props/ceiling called where Medieval's code used to run — Medieval draws rng at two points (mounts before wall merge, props after); this keeps its rooms identical (fingerprint guard) — cost if wrong: none, 5 small hooks per world instead of 1
- Task 3: Ruling: cave light raised (ambient 1.2, sun 1.8) after the first screenshots read too dark for spotting enemies on a phone — cost if wrong: the cave a little less moody; tune on the XR
- Task 4: Ruling: the rift arms only once no living hero stands within 2 m, then any hero within 1.2 m crosses — a hero standing at the centre when the boss dies must step out and back in, so nobody crosses before shopping — cost if wrong: one extra step
- Task 4: Ruling: single-floor e2e scenarios (full, floor, hero-anim, anim, economy-run) run with test-only ?worlds=1; every scenario forces ?world=medieval unless it tests another world — the chain e2e covers 2-world runs; the random order would make the rest flaky — cost if wrong: none (test-only)
- Task 4: Ruling: program-count check compares two runs after both worlds were seen (programs for a world stay cached by design), instead of "equal to the first run" — cost if wrong: a slow per-run program leak would still be caught across runs 2 and 3
- Task 5: Ruling: "only hittable while up" is an e.immune flag that damage() and the hero's targeting respect, not an enemies.hittable(e) check threaded through every attack — one place covers swings, skills, burns, strips and lock-on — cost if wrong: none found
- Task 5: Ruling: a burrower underground passes under props (walls still stop it), or it got stuck behind stalagmites and never surfaced (found by the e2e)
- Task 5: Ruling: bats are paler and 1.4x larger than first built — nearly invisible against the cave in screenshots — cost if wrong: less "creepy", easier to read
- Task 6: Ruling: the worm's head is a crowd enemy and worm.js draws the body from the head's trail (2 draws) plus the shockwave ring read from the head's pose — co-op guests get body and ring with no new snapshot fields — cost if wrong: none found
- Task 6: Ruling: the Maw is immune during its dive too, not only underground (vulnerable only while up, per the spec's "only vulnerable while surfaced") — cost if wrong: a slightly tankier boss
- Task 6: Ruling: after a dive the body keeps sinking at 12 m/s while the head is under, or it stood frozen along the dive arc (screenshot) — cost if wrong: none
- Final: Ruling: balance numbers (Maw 600 hp, ~2.7 s vulnerable per cycle, bat counts, burrower timings) stand — the spec leaves them to the builder; tune from play — cost if wrong: a fight too long or too short
- Final: Ruling: real iPhone XR frame rate and cave readability are unmeasured here (SwiftShader only) — flagged to the player — cost if wrong: Medium/Low may be needed in the cave
- Final: Ruling: if three.js' compile() skips the hidden worm meshes, their 2 programs compile when the boss room first draws, behind its arrival and before the Maw surfaces — stands — cost if wrong: one small hitch at the boss
- Final: Ruling: the extra projectile snapshot field (shard flag) stands — negligible at 30 Hz
- Final: Ruling: the Maw spits from where it erupted (always near its target), not from the room's middle as the spec's line said — keeps the spit a threat — cost if wrong: none to play

## Found and fixed during the build

- Task 4: found and fixed: cave crystal veins could land in a doorway gap and crash the room build mid-crossing (caught by the chain e2e)
- Task 5: found and fixed: a boss's death killed summons with normal damage, so an underground burrower would survive it; enemies.kill(e) forces it (also the killAll test hook)
- Final: fixed a hero standing on a boulder dodged eruptions and the dive shockwave (absolute feet height) — unit "ground attacks ... measure height above the ground" RED→GREEN (clearsGround + hero.floorY)
- Final: fixed co-op guests could never target or see bars on a surfaced burrower/Maw (immune never cleared on copies) — coop e2e "a surfaced burrower is targetable on a guest" RED→GREEN
- Final: fixed the Hollow Deep had no sound of its own and burrower eruptions no shake — caves-enemies e2e "the eruption rumbles" RED→GREEN (rumble on eruptions and the dive landing)

## Deferred minors

- crossing doesn't gather the team; a far-off guest lands at its boss-room spot in the new start room (collision pushes it out of props)
- a swing at an underground enemy still gives hit-stop, shake and sound; Thunder Rite and arc procs can waste targets on it
- the hub Wanderer keeps the last world's light until the next run
- small per-dive/per-frame allocations (Maw each closures, ringHit array, rift heroes.some)
- the rift's glow sprite material isn't disposed (one small leak per run)
- a win in the Hollow Deep still says "The keep falls quiet."
- enemy outlines use Medieval's ink colour in every world
- test gaps — no Maw jump-dodge/spit/toast checks, no world-2 spawn-count check, co-op room/minimap match, cross-run checks fog only, no death/abandon in world 2
- the first run's warm-up compiles all 8 enemy kinds; a guest warms before building the new room (still behind the intro)
