# More perks, more Rift Boons, Leech Thread rework, visible Rift Wings: design

## Why
Runs need more variety: 13 perks and 8 boons repeat quickly. Leech Thread (heal 1 per kill per stack) barely
registers (about 5 health a room at 100 max health, enemies hitting for 7–14), so a sustain build isn't possible.
And the Rift Wings double jump has no visual: the user wants real wings on his back for the second jump, in the spirit
of a winged double jump they love (our own art: the Wanderer's cyan glow, not a copy).

## Goals (approved by the user)
- **Leech Thread rework:** heal 1 per enemy hit, +1 per stack (a sweep through 3 enemies heals 3), with a small green
  "+N" each time it heals. Same id (`thread`), so saves and shops keep working.
- **6 new perks**, each with its own new effect (the "no two perks raise the same stat" test stays):
  - Executioner: +40% damage to enemies below 30% health (per stack: +40%).
  - Keen Edge: 10% chance per stack to hit for double damage.
  - Last Stand: +30% damage per stack while below 30% health.
  - Spite: when you're hit, a burst deals 15 damage per stack to enemies within 3 m.
  - Mote Magnet: +25% Motes from kills per stack.
  - Iron Skin: the first hit you take in each room does no damage (once; unique like Seer's Lens).
- **4 new Rift Boons** (10 tokens each, still 2 per run):
  - Glass Cannon: double damage, half max health.
  - Meteor Fall: landing from a jump deals 20 damage to enemies within 2.5 m.
  - Reaper: a killed enemy bursts for 10 damage to enemies within 2.5 m (kills can chain).
  - Overcharge: the skill recharges twice as fast, but each use costs 10 health (never below 1).
- **Rift Wings visible:** on the mid-air jump, glowing feathered wings (4 blades a side, white with a cyan glow,
  additive) unfold on his back in 0.08 s, beat twice, and fade out by 0.55 s, as previewed in the 3D viewer.

## Non-goals
- No balance pass on the existing perks and boons; no new UI screens (perks and boons use the existing shop, reward
  and Rift Boons screens).
- Wings are not shown in first person (the body is hidden there).

## Anti-goals
- A perk or boon that duplicates an existing effect (the user objected to duplicates before).
- Healing feedback or wings that cost the iPhone XR frame rate (wings: a few additive quads, hidden when unused).
- Co-op desync: effects run where damage already runs (host-authoritative), like burn and arcs today.

## Approaches
1. **New stats in `computeStats`, effects in the code paths that already run them** (picked): damage rolls in
   `hitDamage`, hero hits in `hero.hit`, kills in `run.js`'s `onKill`, landing in the hero's jump code, skill in its
   cast. Wings: meshes on the spine joint, driven by a time-since-air-jump the pose already has access to.
2. A generic event/effect system for perks: flexible but far more code than 10 effects need. Rejected.

## Left to the builder
- Exact numbers can be tuned for feel, keeping the approved intent; record any change as a ruling.
- Whether co-op teammates see each other's wings (the teammate model is one merged mesh): show them if cheap, else note.
- The green "+N" uses the existing damage-number / toast style.
