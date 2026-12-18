# Drift Anchor: design (working title)

A 3D roguelike action RPG that runs in a phone's web browser.

## Intent and the why

The player has no computer right now, only a phone, and wants a real 3D roguelike they can play in the phone's browser today. It should combine the best-loved ideas of Risk of Rain, The Binding of Isaac, Hades and Dead Cells. It should look good, with proper lighting and shading, and run smoothly at 60 FPS.

The game's hook: **the universe is collapsing.** Every level is a different shard of time and space, a different world in a **different art style**. The hero wears a strange gear that keeps them from dying and from being absorbed into each world. Because of it they **always keep their own look, gear and abilities**, so they visibly don't belong anywhere.

## Goals

- Playable in a phone browser (portrait is not supported, landscape only), with touch controls only. It should also work with mouse and keyboard on desktop, for testing.
- Holds 60 FPS on a typical mid-range phone from 2022 or later. When the phone struggles, quality drops quietly to keep it smooth.
- Proper lighting: real-time shadows from one main light, stylized shading, cheap glow.
- 5 worlds, each with its own art style, enemies, lighting and a boss.
- The hero always looks the same in every world, untouched by the world's style effect.
- A free camera: first person, third person and top-down, plus anything in between.
- A full run loop: hub, then worlds, then death or victory, back to the hub, with permanent unlocks.

## Non-goals (first version)

- Multiplayer, accounts, leaderboards.
- More than one playable hero. Others can be unlocked later.
- Music. There are simple synthesized sound effects only.
- Installing as an app, app stores, offline install.
- Portrait orientation.

## Anti-goals (a failure even if it works)

- Stuttering or below about 50 FPS during ordinary fights on a mid-range phone.
- Controls that need precise thumbs: a camera that gets stuck behind walls, aim you can't hit on a touchscreen.
- A recreation of any existing game's look, names, characters or levels. We borrow mechanics only. Everything shown is original.
- A long download before you can play (target: under about 2 MB to first play).
- Worlds that feel like the same room with a different filter.

## Constraints

- **The player's phone is an iPhone XR** (2018, A12 chip, 3 GB memory, screen at 2x pixel ratio; its newest system is iOS 18). It is below today's average, so it is the device the budgets are set for: Safari, or the Claude app's in-app browser. So:
  - There is no fullscreen and no orientation lock. The game plays landscape in the space Safari leaves, and the HUD and buttons respect the notch and home-bar safe areas.
  - Low Power Mode caps the frame rate at 30. The game detects a steady 30 FPS cap and shows a one-time hint to turn Low Power Mode off.
  - Quality presets are tuned for Apple GPUs and start on **Low** on the XR: render scale at most 1.5x (not 2x), a 512 shadow map, and tighter enemy and effect caps. Testing emulates an iPhone XR in landscape (WebKit in Playwright where available).
  - Memory stays modest (well under 300 MB), because iOS reloads pages that use too much on a 3 GB phone.
- Runs as a single web page, published as a private Claude artifact that opens on the phone.
- Built with **Three.js** (chosen by the player over Babylon.js), bundled with Vite.
- No external art or audio files. Models are built in code (low-poly) and sounds are synthesized with WebAudio, so the download stays tiny and every world's look stays consistent.
- Saving goes in the artifact host's per-player storage, which keeps it on the server. localStorage is only a fallback, because the host says it may be missing inside an artifact. *(Ferris's call: losing unlocks would break the meta loop.)* Saves carry a `version` field.
- The game is built and tested from a cloud container. Testing on a real phone happens when the player plays it. Before that, it is tested in a phone-sized emulated browser (Playwright).

## Approaches considered

1. **Three.js, hand-built (chosen).** A light library: we write the gameplay, camera, controls and 5 art styles ourselves. Small download, full control over each look, and the hero can be drawn after the world's screen effect, so the hero stays untouched. Costs more hand-written code.
2. **Babylon.js.** A full engine with physics, effects and touch controls built in. A several-times-bigger download, heavier on phones, and its ready-made effects get in the way of 5 custom looks. Rejected: it trades the player's speed and data for less work on our side.
3. **A desktop engine (such as Godot) exported for the web.** Large web exports, often poor on mobile browsers, and hard to build and test from a cloud container. Ruled out.

## What the player decided

- **Platform:** phone browser.
- **Influences:** Risk of Rain, Isaac, Hades, Dead Cells, taken as mechanics, with an original look.
- **Camera:** any angle. First person, third person, top-down and in between.
- **Setting:** a strange universe that sends you through different worlds, one per level (sci-fi, medieval, post-apocalyptic, and more).
- **Story reason:** the universe is collapsing, which throws you through phases of time and space.
- **Art style changes every level**, and you keep your gear and abilities.
- **The hero's strange gear** stops them from dying as they pass into another world, and keeps their art style the same, so they look out of place.
- **Engine:** Three.js.
- They approved the world and hero proposal made during the design conversation: a home-base island in the in-between, 4 worlds in random order plus the Core, items that don't match their world, a masked "Wanderer" with a choice of starting weapons.

## The game

### The run loop
1. **Hub (the Drift):** a small floating island in the in-between. The player picks a starting weapon, spends Motes on permanent unlocks, then steps into the rift.
2. **Worlds 1 to 4:** Medieval, Sci-fi, Post-apocalyptic and Overgrown, in a random order each run.
3. **World 5: the Core**, always last.
4. Dying, or beating the Core, returns the player to the hub. Items and powers are lost. Motes and unlocks are kept.

A run takes about 15 to 25 minutes if the player wins.

### Inside a world (from Isaac)
- A floor is a grid of about 7 to 9 rooms: a start room, combat rooms, 1 treasure room (a free item), 1 shrine room (pay health or Motes for an item), and a boss room.
- On entering a combat room the doors lock until every enemy is dead.
- Clearing a combat room offers a **choice of 1 of 3 Echoes** (from Hades): small upgrades such as more damage, a burn on hit, dash leaves a trail, and so on.
- There is a minimap in the corner.
- Beating the boss opens the rift to the next world.

### Combat
- **Move** with the left-thumb joystick, relative to the camera.
- **Attack**: one button, using the current weapon. Holding the button repeats the attack.
- **Dash**: a short burst with a moment of invulnerability, with a short cooldown (from Hades).
- **Skill**: a weapon-specific special move with a cooldown.
- **Health**: a number with a bar. Some items heal.
- **Weapons** (from Dead Cells). Choose among the unlocked weapons at the start; the first run has the Rift Blade only. Others can be found in treasure rooms and swapped:
  - **Rift Blade**: fast melee combo. Skill: a spinning slash.
  - **Anchor Pistol**: ranged shots. Skill: a piercing charged shot.
  - **Fold Staff**: slow homing orbs. Skill: a short-range gravity pull.
- **Items** (from Risk of Rain): about 20 passive items, and duplicates **stack** (each copy adds its effect again: more chance, more damage, more bounces). Items come from every world and don't match it, such as a medieval shield charm worn in the sci-fi station.

### Aiming across camera views
- **Top-down (camera pitched steeply):** attacks auto-target the nearest enemy in front of the hero, or the nearest enemy overall if none is in front.
- **Third and first person:** attacks go where the camera looks, with aim assist that pulls toward the enemy closest to the screen center within a small cone.
- **The right thumb can aim and attack together:** dragging after pressing the Attack button also turns the camera, as in mobile shooters. *(Ferris's call.)*

### Camera
- Drag on the right half of the screen to orbit. Pinch to zoom.
- Zooming all the way in switches to first person (the hero model is hidden, and a hand or weapon is shown).
- A button cycles three presets: third person, top-down, first person.
- If a wall stands between the camera and the hero, that wall fades see-through, and faded walls stop writing depth so they never hide the hero. Rooms are enclosed, so there is no far view to draw. Rooms have no ceilings; a dark sky and fog sit above them. *(Ferris's call.)*

### Worlds

| World | Art style | Light | Enemy ideas | Boss idea |
|---|---|---|---|---|
| Medieval | Storybook: soft painted shading, ink outlines | warm torchlight | armored knight (melee), gargoyle (swoops), archer | a giant animated suit of armor |
| Sci-fi | Neon: dark surfaces, strong glow, sharp highlights | cold blue and pink neon | hover drone (shoots), security bot (charges), turret | a station warden mech |
| Post-apocalyptic | Retro gritty: chunky pixels, limited colors, dithering | dusty orange sun | scavenger (melee), mutant (leaps), bomber | a scrap-built crawler |
| Overgrown | Clean anime-style cel shading, bright | green-gold dappled light | vine creeper, spore pod (area damage), beast | an ancient tree guardian |
| The Core | Glitch: rooms flicker between the other 4 styles | shifting | mixed enemies from every world | the Collapse, a shapeshifting final boss |

Each world uses the same shared toon shading with its own settings (bands, palette, fog), plus **one** cheap full-screen style pass (color grading, pixelation or dither, glitch). The costly looks are faked: outlines are an inverted-hull shell around each model, not edge detection, and glow comes from emissive materials plus additive halo sprites, not multi-pass bloom. *(Ferris's calls, for 60 FPS.)* Every world must differ in palette, room shapes and enemy behavior, not just its filter.

### The hero
The Wanderer: a long coat, a glowing mask, and the Anchor gear glowing on the chest. They are rendered in their **own fixed style** (smooth, detailed shading with a rim light) and drawn **after** the world's screen effect. The pipeline: (1) the world renders to a render target with a depth texture, at the dynamic render scale; (2) the style pass draws it to the screen; (3) the hero draws on top at the same render scale, and the hero's shader discards pixels behind the stored world depth. This keeps the hero untouched by pixelation, painting or glitch, while walls still hide them correctly.

### Story
Short lines of text: a few lines when a world loads, and a line from the hub's mysterious keeper after each run, unlocked by progress. No cutscenes.

### Meta progression (from Hades and Dead Cells)
- Enemies drop **Motes**, the currency, which are kept after death.
- The hub sells permanent unlocks: more max HP, a second dash, unlocking the 2nd and 3rd weapons (the run starts with the Rift Blade only), more items added to the pool, an extra Echo choice.

### Screens
- Title: tap to start, which also unlocks audio and asks for fullscreen where the browser allows it. If it refuses (iPhone Safari, or the artifact frame), the game plays in the page as is.
- Hub, game HUD (HP, minimap, buttons, Mote count), pause menu (settings: quality, camera sensitivity, sound on/off), death or victory summary.

## Performance plan

- Budget per frame: under about 150 draw calls and 150k triangles on screen. Enemies of the same kind share geometry and use instancing.
- Shadows: walls and props cast real shadows from one light, rendered once per room into a small shadow map (1024). The hero and enemies use soft blob shadows. *(Ferris's call: a moving-actor shadow map would redraw every frame.)*
- Low-poly models built in code, merged where static.
- Exactly one full-screen effect pass per world (no stacking several passes).
- **Dynamic resolution:** watch the frame time and lower or raise the render scale (between 0.5x and 1x of device pixel ratio, capped at 2) to stay near 60.
- Object pooling for bullets, effects and damage numbers, so nothing is allocated per frame.
- The game pauses when the tab is hidden, and when the phone turns to portrait (a "rotate your phone" screen).
- Hard caps on active projectiles, effects and damage numbers, so stacked items can't flood the screen.
- Shader warm-up: every material of a world is compiled during its loading screen (all 4 styles before the Core), to avoid first-use hitches.
- An optional on-screen readout (frame time, draw calls, render scale) in the settings, so the player can report how their phone runs.
- A quality setting (Low, Medium, High) in the menu. It starts on Medium and dynamic resolution adjusts from there.

## Build order

The player chose a **playable slice first**:

1. **Probe page.** Checks that 3D, storage and audio work inside the artifact on the iPhone XR.
2. **Slice:** the hub, the title and rotate screens, the camera (all 3 views), touch controls, the Rift Blade, the **Medieval** world (its art style, 3 enemy types, room floor, its boss), 6 to 8 items and Echoes, Motes with 2 or 3 unlocks, saving, and the speed readout. The hero is drawn untouched over the world's style. It is published for the player to play and give feedback on.
3. **The rest,** in this order, after that feedback: the other weapons, the remaining worlds one at a time, the Core, and the full item list.

## Testing

- Logic (room generation, item stacking, damage, save and load) is kept in plain modules with unit tests.
- Each world is checked in an emulated phone browser (Playwright, landscape phone size): it loads, rooms clear, the boss spawns, no console errors, plus a screenshot of each world.
- The emulated browser draws 3D in software, so its FPS proves nothing. It checks the budgets instead (draw calls and triangles from the renderer's counters). The real speed check is the player on their phone, using the on-screen readout.
- Before the game itself, a tiny probe page is published to check what the artifact host allows on the phone: 3D, storage, audio, fullscreen.

## Left to the builder

- Exact numbers: HP, damage, cooldowns, room counts and enemy counts, item list and effects, Mote prices.
- Exact shapes of enemies and rooms, within the table above.
- Code structure and file layout.
- The sound effects' sound.
- The final name of the game (the player can rename it).
