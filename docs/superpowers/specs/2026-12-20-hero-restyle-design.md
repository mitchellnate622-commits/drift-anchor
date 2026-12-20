# Hero restyle and two-handed grip: design

## Why
Next to the mobs, the Wanderer looks "strangely blocky": he is ball shoulders, tube limbs, box fists, box boots and a
flat box scarf, with glossy shading and a strong cyan rim, while every mob is faceted, tapered and flat toon-shaded
with crisp bands. He should look like he belongs in the same world. He should also hold his sword with both hands.

## Goals
- Rebuild his pieces in the mobs' style: faceted, tapered shapes; a pointed swept hood; angled pauldrons; tapered
  limbs; bracers and gauntlet fists; boot cuffs and pointed boots; a layered coat with pointed back tails; tapered
  scarf tails; belt, buckle and pouch.
- The mobs' toon shading (render/toon.js RAMP) with flat shading and a dark ink outline. Glow only on the mask, the
  chest gear and the blade.
- A two-handed Rift Blade: long wrapped grip, swept crossguard, a glowing rune line down the blade.
- Both hands on the sword in every move: the left arm reaches each frame so its hand closes on the grip under the
  right hand (two-bone reach, elbow out, down and back). Out of reach, the arm stretches toward the grip.
- First person: a second (left) hand on the grip.

## Non-goals
- No shield, no blocking, no new moves (the user ruled a shield out: too strong, or inaccurate).
- No change to combat rules: reach, damage and hit timing stay as they are.

## Anti-goals
- A frame-rate drop on the iPhone XR, or breaking the e2e draw-call budgets.
- The left hand visibly missing the grip in common moves (idle, run, the three combo slashes).

## Constraints
- Same joint rig (core/heroPose JOINTS) and the same poses; the reach runs after the pose is applied.
- Everything built from makeHero keeps working: the afterimage silhouette (ghost), the co-op teammate model (merged
  idle pose, so the reach runs before it is merged), blade tip trail (bladeTip), the hero-depth patch (withHeroDepth).
- About 1k triangles (the preview has 952; today's model has about 1.3k).

## Approaches
1. **Reshape him on the existing rig** (picked): new pieces, toon shading and outline; every animation unchanged.
2. A single sculpted skinned model: smoother bends, but no modeling tool here, a new animation system, and more GPU
   per frame on the XR. Rejected.
3. Only switch the shading to toon: cheapest, but keeps the ball-and-tube blockiness the user named. Rejected.

Grip: automatic per-frame reach (picked) over re-posing about ten moves by hand (more control, but every future move
would need it too).

## Decided (as previewed in the 3D viewer)
The preview's shapes, palette (coat #2e3a4c / #222a38, trim #c9d0da, dark #1b1a22, leather #4a3426, metal #7c8798,
cyan #5ff4ff), blade rest turned 0.2 rad outward (was 0.45, so the left hand can reach), grip 0.17 m below the right
hand.

## Left to the builder
- Merging for draw calls: one vertex-coloured toon mesh per joint plus a glow mesh where a joint has glowing parts,
  outlines per joint mesh (the preview's 31 meshes plus outlines is too many draws).
- Outline thickness and colour at game camera distance; whether a faint cyan rim stays so he reads in crowds.
- Blade length stays close to today's 0.97 m so the trail matches the hit reach.
