# Five playable heroes and the attack effects rework: design

## Why
Nate wants more ways to play: five new, fully playable heroes (Archer, Rogue, Spear, Martial artist, Marksman)
next to the Wanderer, each with their own body, weapon, moves and skill, and hero attacks that look better.

## Goals
- A hero picker on the hub (a Heroes button, and tapping the hero on the island). The pick is saved. All six free.
- Each hero: own body (new shape and outfit on the Wanderer's joint rig, a small glowing Anchor gear), own weapon,
  own basic attack and combo, own skill, own health and speed. Damage over time close to the Wanderer's (~28/s).
- Every perk and boon works for every hero. Thunder Rite still replaces the skill. Ember Blade reads "Ember Weapon".
- Co-op: each player brings their own hero; teammates show as their own hero's body.
- Attack effects rework (below), inside today's effect caps and draw-call budget (iPhone XR).

## Non-goals
- Per-hero perks, unlock costs, new boons, new enemy behaviour, knockback.
- Five new skeletons: every body uses the same joints (core/heroPose JOINTS), so run, jump, dash, hurt, death keep working.

## Anti-goals
- A frame-rate drop on the XR; a hero that is clearly weaker or stronger than the rest.
- Breaking the Wanderer's current feel or saves.

## The heroes (decided with Nate)
| Hero | HP | Move | Basic attack | Skill (cd) |
|---|---|---|---|---|
| Wanderer | 100 | 1.0 | Rift Blade 10, 10, 18; 2.2 m, 100 deg | Spin slash 25, 3 m (6 s) |
| Archer | 85 | 1.0 | Bow: an arrow every 0.35 s, 9 dmg, 14 m, every 3rd pierces | Arrow Rain: 30 in a 3 m circle at the target after 0.35 s (7 s) |
| Rogue | 80 | 1.15 | Daggers 6, 6, 6, 14; 1.6 m, 110 deg, 0.25 s; x2 from behind | Smoke Step: blink behind the nearest enemy (8 m), 0.5 s i-frames, next hit counts from behind (6 s) |
| Spear | 110 | 0.95 | Thrust 12, 12 at 3.2 m, 40 deg; sweep 22 at 2.6 m, 200 deg; 0.5 s | Skewer Charge: 6 m lunge over 0.3 s, 25 to each enemy on the line, i-frames (6 s) |
| Martial artist | 100 | 1.05 | Fists and kicks 7, 7, 8, 8, 16; 1.7 m, 110 deg, 0.3 s; Flow: +5% attack and move speed per hit, max 5, lost when hit | Palm Burst: 30 in a 4 m, 70 deg cone (6 s) |
| Marksman | 90 | 0.95 | Rifle: instant shot every 0.9 s, 28, pierces a line to 18 m (walls stop it), +50% beyond 8 m | Overcharged Round: 60 piercing shot that bursts for 30 in 2.5 m at its end (7 s) |

Ranged heroes aim like the blade does: the locked target, else the camera's aim assist, else the nearest enemy
in front (wider magnet range). The air attack (Rift Wings gives a second) is each hero's melee swing with the air
slash's lunge, or one shot for the ranged heroes.

## Looks (okayed by Nate)
Archer: tall, lean, grey-green hooded cloak with half cape, cloth mask, amber eyes, quiver, bow in the left hand.
Rogue: small, crouched, dark plum wraps, torn short cape, bone-white half mask, two daggers held blade-down.
Spear: broad, plated shoulders, crested helmet, long spear with a red banner under the head.
Martial artist: big, bare arms, wrapped hands and shins, sash, topknot, no weapon.
Marksman: long coat, wide-brim hat, goggles with one glowing lens, rifle with a glowing coil.

## Attack effects rework
- Swing arc: today a flat wedge on the floor. Now a crescent at weapon height, tilted to each move (forehand,
  backhand, overhead, thrust), revealed along the swing and brightest at its leading edge.
- Hits: sparks thrown along the attack's direction (today: a round burst), bigger on crits; enemies already flash.
- Per hero: arrow streaks (glowing arrows with a short trail), rifle tracer and muzzle flash, spear thrust streak,
  small shock rings on punches and kicks, a red mark on hits from behind, a volley of falling streaks for Arrow Rain,
  a smoke puff for Smoke Step, a cone burst for Palm Burst.
- All new effects use the existing pooled points, lines and ring meshes (no new draw calls per effect).

## Approaches
1. **Data-driven kits on the one hero object (picked).** A KITS table (core/combat.js) holds each hero's numbers;
   hero.js reads the kit for its attack and skill branches; models.js builds the kit's body on the shared rig;
   heroPose gets each kit's guard and attack poses. Smallest change; every perk, boon, co-op path keeps working.
2. One module per hero class. Cleaner separation but duplicates movement, dash, jump, perks and co-op per hero.
3. Only reskin the Wanderer per hero (same moves). Cheapest; rejected, Nate asked for new bodies and play styles.

## Builder's calls (Ferris)
- Hero swap rebuilds the hero's model in place (hero.setKind); main rebuilds the shadow proxy and the afterimage.
- Ranged arrows are hero projectiles routed through the hero's strike() (procs, Leech, kills); the Marksman is hitscan.
- shortcut: a co-op guest's own arrows are drawn from the host's snapshot (its predicted ones are replaced 30x a
  second), fine on a LAN-like link.
- First person: each hero's own weapon in the hand; ranged heroes use a recoil move, the rest the slash moves.
