# Drift Anchor: chained worlds and the Hollow Deep (design)

## Intent and the why

The game's premise is a collapsing universe that throws the Wanderer **from world to world, each in its own art style**. Today a run is one world, the Medieval keep. This step makes a run **chain worlds**, and adds the second world, **Caves/Dungeon**, so that the chain is real. It is the first of the player's list (Medieval, Apocalypse, Sci-fi, Space, Caves/Dungeon, then subgenres). The world system it builds must make each later world mostly a matter of new content.

The player picked the Caves boss: a **giant burrowing worm**. Earlier they asked to "attack dragons"; that turned out to mean the gargoyles, so no dragon is wanted.

## Rules for the chain (the player's)

- Beating a world's boss opens a **rift** to the next world in the same run. **Every run starts in the Medieval keep** (the player's later rule); the worlds after it come in a **random order each run**.
- Entering the next world:
  - every hero is **fully healed** (downed teammates get up too);
  - **perks are kept**;
  - **all Motes are lost**.
- Each world has its own look, 3 enemy types and a boss. A recolour is not a world.

## Goals

### The chain
- A run's worlds are every world in the game, in a random order from the run's seed. Today that's Medieval and the Hollow Deep, so 2 worlds.
- Each world is one floor (the same floor generator), from its own seed.
- **Beating a boss:**
  - If it's not the last world: the boss room shows a rift. Walking into it (any hero in co-op) moves the team to the next world, which starts with that world's intro lines.
  - If it's the last world: the run is won, as today.
- **Rift Tokens:** rooms cleared across all worlds, **+5 per boss**, **+3 for a win** (today's rates, counted over the run).
- **Later worlds are harder (the player's answer):** for each world after the first, every fight room gets **+1 enemy** and enemy and boss health rises **+25%**. So the 2nd world has +1 enemy and 1.25× health, the 3rd +2 and 1.5×. This stacks with co-op scaling.
- The minimap shows the current world's floor.
- **Co-op:** the host decides when the team crosses. Guests switch world from the snapshot (world index + room), rebuild rooms from the per-world seed, and see the intro.

### The Hollow Deep (Caves/Dungeon)

**Look:** a dark cavern lit by **glowing blue-violet crystals** and a few warm torches.
- Cool, low ambient light, deep shadows, fog.
- Its own screen style: darker, cooler grade, stronger vignette.
- Room shape and decoration are clearly not the keep's:
  - jagged rock walls;
  - a rock ceiling with stalactites;
  - **stalagmites** (too tall to jump);
  - **low boulders** (jumpable, can be stood on);
  - **crystal clusters** with glow;
  - still pools (visual only).

**Enemies:**
- **Burrower:** moves unseen underground (a moving dirt mound shows where).
  - It telegraphs with a ring under a hero.
  - Then it **erupts**: a low attack you can jump over, at the slam height.
  - Then it stays up and **vulnerable** for about a second before burrowing again.
  - It can only be hit while up.
- **Shardling:** a small crystal creature that keeps its distance and throws **3 crystal shards in a spread**. The shards are projectiles at a jumpable height.
- **Cave bats:** small fliers that come **3 to a spawn** (each spawn slot makes 3 low-health bats). They swoop low, at the swoop height (jumpable), with erratic flight.

**Boss: the Deep Maw**, a giant burrowing worm:
- **Erupt:** it burrows (a dust trail shows its path), then bursts up under a hero after a ring telegraph. Big damage; jump to dodge.
- **Dive:** its body arcs over the room and dives back in. Where it lands, a **shockwave ring** spreads along the floor. Jump as the ring passes.
- **Spit:** it surfaces in the middle and spits shard spreads.
- It is **only vulnerable while surfaced**.
- At half health, it calls a swarm of bats.
- Health on the Hollow Regent's scale. Co-op health scaling applies as for every boss.

## Non-goals

- More worlds (Apocalypse, Sci-fi, Space, subgenres) and the final Core world: later steps.
- New weapons, perks or boons, or rebalancing existing ones.
- Saving a run partway.

## Anti-goals

- **A recolour.** The Hollow Deep must read as a different place within a second of entering it: its light, shapes, enemies and sounds all differ.
- **Unreadable attacks.** Every burrow attack shows its ring before it hits, and every boss attack can be dodged by jumping or moving.
- **Losing frame rate.** 60 FPS on an iPhone XR, ≤150 draw calls including shadows, no per-frame allocation. A world switch compiles its shaders during the intro, never mid-fight.
- **Breaking what works:** Medieval, solo, co-op and saves all behave as before, apart from the chain.

## Constraints

- Three.js 0.187 from the CDN, plain ES modules, no bundler.
- Models are built in code (low-poly), drawn with the existing toon actor shader and instanced crowds. Sounds are synthesized.
- Pure rules go in `src/core` with `node --test` tests, and play is tested in the Playwright e2e harness.
- Co-op stays host-authoritative.
- Each room keeps the same light count as Medieval (2 point lights), so compiled programs are shared.

## Approaches considered

- **Shared room shell plus a decorator per world (chosen).** room.js keeps everything every world needs: layout, doors and passages, solids, the camera bounds, ceiling visibility and the rock around the room. A world's definition supplies its materials and a decorator that adds its walls' look and its props. Later worlds are mostly a definition plus a decorator.
- **A separate room builder per world:** rejected. It duplicates the door, collision and camera code in every world.
- **Palette swaps only:** rejected by the player ("a recolour is not a world").

## The how (decided)

- **A world definition** (like today's `MEDIEVAL`):
  - id, name, palette, light and fog settings, screen style id, enemy kinds, boss kind, intro lines;
  - plus its room decorator.
- **Switching world** at a rift:
  - re-applies background, fog, light rig settings and the screen style;
  - builds the new floor;
  - warms the new world's shaders behind its intro.
- **The worm is a boss with its own model and logic,** because it is long and bends, which the instanced crowds don't do. The three regular Caves enemies go through the existing crowd system like the Medieval ones.
- **Test-only URL options:** `?world=caves` starts a run in the Hollow Deep, so its e2e scenario doesn't have to play through Medieval first.

## Left to the builder

- Exact palette, style numbers, model shapes and the worm's body technique, within the look above.
- Exact enemy and boss numbers (health, damage, timings) within "readable and on the existing difficulty scale".
- How the rift looks (it may reuse the hub portal's look).
- Test fixtures and hooks.

## Calls made after the builder check (Ferris's, for the player to check)

- **What carries over at a crossing:**
  - Perks and the shop's price climb (perks bought so far) carry over, as the perks themselves do.
  - The shop rolls fresh offers for the new world.
  - Rerolls reset, as they do on every room entry.
  - Room flags (cleared rooms, the altar, caches) belong to each floor, so the new floor starts fresh.
- **The rift appears at once and never closes.** The boss room stays open with no timer, so the player can spend Motes in the shop before crossing and losing them.
- **Co-op crossing:** every hero crosses: the living are healed, and the downed get up at full health. A player who left the game stays gone.
- **The end screen's "Motes left"** shows the wallet of the world the run ended in, as today.
- **Test-only order:**
  - `?world=caves` makes the Hollow Deep the first world and keeps the chain (Medieval follows).
  - `?world=medieval` forces Medieval first.
  - So one e2e scenario can cross a rift and reach the win.
