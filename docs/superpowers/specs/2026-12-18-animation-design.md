# Drift Anchor: animation and move effects pass (design)

## Intent and the why

The player has played the slice on their iPhone XR and likes the look and the game. What's missing is life. The Wanderer slides around like a statue with no sword in hand, the enemies only hop and bob, and the moves and skills ("Attack", "Dash", "Spin slash", the boss's attacks) need better visual work. The player approved Ferris's proposal for this pass: "everything looks good, it's just there's no proper animations, and their moves/skills could have some visual work."

## Goals

- **A better-looking Wanderer:**
  - a jointed body (upper and lower legs, upper arms and forearms, torso, head)
  - a long coat with tails that sway, a scarf
  - a glowing mask with eye slits, and a pulsing Anchor gear
  - the **Rift Blade held in the hand in third person and top-down views**
  
  The hero stays smooth and rim-lit, untouched by the world's style (as in the slice).
- **Hero animations, driven by code:**
  - **idle:** breathing and the gear pulsing
  - **run:** stride and arm swing scaled to speed, coat sway, leaning into turns
  - **3 distinct combo swings:** a horizontal slash, a backhand, and an overhead slam on the 3rd hit, each with wind-up, strike and recovery
  - **dash:** a crouched lunge pose and a fading afterimage trail
  - **Spin slash:** a full-body spin with the blade out
  - **hurt:** a flinch
  - **death:** stagger and collapse, with the gear flickering out
  - **victory:** a short pose on the victory screen
  - **first person:** the hand plays the same 3 swings and the spin, so the view isn't static
- **Enemy animations:**
  - **knight:** walking steps, raising the blade during the wind-up, a chop
  - **gargoyle:** flapping wings, tucking in during the swoop
  - **archer:** walking, drawing the bow before a shot, a recoil
  - **The Hollow Regent:** a heavy stomping walk, raising both arms before the slam, a twist for the sweep, a stagger at 50%, and sinking to its knees and crumbling on death
  - **all enemies:** squash when hit, a white flash, and a death burst of Mote particles instead of vanishing
- **Move and skill effects:**
  - **blade trails:** a ribbon that follows the blade tip, with a different color and shape for each combo hit
  - **Spin slash:** a ground ring plus a burst of sparks
  - **dash:** 3 afterimage ghosts and dust at the start
  - **hit sparks:** sized to the damage
  - **feedback:** a short freeze-frame on hits (about 40 ms, about 90 ms for a skill or kill) and a small screen shake on big hits (skill, boss slam, the hero being hit hard)
  - **burn and chain arcs:** these already exist; tune them so they read clearly on enemies
  - **enemy wind-ups:** a glint on the knight's blade and a bowstring line on the archer, so attacks can be read before they land

## Non-goals

- New worlds, weapons, enemies or items.
- Changes to the rules, numbers or balance. Hit timing stays exactly where it is; animations follow the existing timers.
- Animation files, mocap, or any downloaded art. Everything is built in code, as before.
- Ragdoll physics.

## Anti-goals (a failure even if it works)

- Dropping below the slice's budgets on the iPhone XR: ≤150 draw calls, ≤150k triangles, 60 FPS target, no per-frame allocation.
- Animations that lie about hits: a swing that visibly connects must be the moment damage lands.
- Feedback that gets in the way: freeze-frames long enough to feel like lag, or screen shake strong enough to lose track of the hero.
- The hero losing the out-of-place smooth look.
- A recreation of any existing game's characters or animations.

## Constraints

- These carry over from the slice: Three.js 0.187 from the CDN, plain ES modules, no bundler, no `examples/` addons, iPhone XR target, the hero drawn after the style pass and depth-tested against the world, quality caps, and `?test=1`-only hooks.
- The animation math lives in pure modules (`src/core/`), unit-tested with `node --test`. Rendering applies the results.
- All existing e2e scenarios keep passing, and the budgets are asserted again with animations running.

## Approaches considered

1. **Code-driven poses on jointed parts for the hero, and joints bent in the shader for instanced enemy crowds (chosen, Ferris's call).**
   - The hero is one character, so a dozen separate jointed meshes cost only about 10 more draw calls.
   - Enemies must stay cheap in crowds. Each kind becomes one **InstancedMesh** (plus its instanced outline). Every vertex carries a part id, and each instance carries a few pose numbers (walk phase, action, action progress, flash). A small addition to the vertex shader rotates arms, wings, bows and blades around their pivots.
   - Draw calls for 30 enemies drop from about 90 to a handful, which leaves room for the new effects.
2. **Separate jointed meshes for every enemy.** This is simple, but each enemy would cost 15 or more draw calls, which breaks the budget at about 8 enemies. Rejected.
3. **Skinned meshes with keyframed clips built in code (Three's skeleton system).** This is heavier on the XR (bone textures and skinning per vertex for every enemy), and keyframes are clumsier to time against the game's existing attack timers than direct pose functions. Rejected.

## What the player decided

- The look and game stay as they are. This pass adds animation and visual work on moves and skills.
- They approved the proposal above: a new Wanderer, the hero and enemy animations, and hit feel.

## Calls Ferris made (correct any)

- Freeze-frame length: about 40 ms for a hit, about 90 ms for a skill hit or a kill, with no stacking. Screen shake only on the skill, the boss slam, and when the hero takes 15 or more damage. Both can be turned off in the pause menu ("Screen shake" toggle; the freeze-frame follows it).
- The hero goes up to about 2,000 triangles; enemies stay at their current counts.
- Enemy deaths: a 0.35 s crumble pose, then a Mote particle burst. The burst is a capped effect.

## Left to the builder

- Exact poses, curves and timings inside each animation, as long as hit moments match the existing timers.
- The exact pose numbers each enemy instance carries, and how the shader encodes part ids.
- Ribbon trail construction (pooled, capped, no per-frame allocation).
