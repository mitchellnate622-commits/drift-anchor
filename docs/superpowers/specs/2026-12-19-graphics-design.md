# Drift Anchor: graphics pass (short design, approved)

**Why:** The player's iPhone XR runs a full open-world game with high visuals; the slice was built far too cautiously (phones start on Low: small static shadows, blob shadows under characters, low resolution, hard 3-band toon plus heavy posterize). The player wants proper shadows and shading, a higher roof, and outside rock that reads as rubble.

**Decided with the player:**
- Real-time shadows for everything that moves (heroes, enemies incl. instanced crowds with their bent limbs, blades, props), updated every frame, soft-edged; blob shadows removed when real shadows are on.
- Smoother shading: a softer multi-step light ramp with subtle highlights; the Medieval storybook style kept as a light touch (gentler posterize/grain), not removed.
- Phones start on High: full resolution (pixel ratio up to 2), larger shadow map, the new shadows; the dynamic-resolution helper stays and only steps in when frame time actually rises.
- Ceiling about 6 m (from 4.6 m).
- Outside rock becomes rubble: broken rock and scattered low-poly boulders at uneven heights instead of flat slabs.

**Approaches:** (1, chosen) keep the one-style-pass pipeline; turn on a per-frame sun shadow map (PCFSoft, 2048 High / 1024 Medium / static 512 Low), give the instanced actor shader a matching custom depth material so limb poses cast correct shadows, render the hero scene's meshes into the same shadow pass; soften the toon ramp. (2) Switch to MeshStandard PBR everywhere — heavier on the XR and loses the per-world style. (3) Baked lightmaps — no moving-actor shadows. 

**Constraints:** ≤150 draw calls (shadow pass counts), 60 FPS target on High with dynres as the safety net, no per-frame allocation, hero still drawn after the style pass and depth-tested against the world.

**Left to the builder:** exact ramp steps, shadow bias, rubble shapes and density.
