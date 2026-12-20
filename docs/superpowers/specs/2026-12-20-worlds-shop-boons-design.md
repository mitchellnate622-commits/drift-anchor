# Drift Anchor: chained worlds, a sharper shop, boons that change play, hearts, co-op fixes (design)

## Intent and the why

The game was always meant to send the Wanderer **through many worlds, each in its own art style** (the original design: "every level is a different world"). Today a run is a single world, the Medieval keep, and ends at its boss. The player wants the other worlds next: **Apocalypse, Sci-fi, Space, Caves/Dungeon**, and later subgenres such as Medieval Fantasy.

Along the way, three things feel off in play and get fixed first:
- **The shop** offers too many perks at once. The player wants fewer, with Windowkill-style bargains when an offer repeats.
- **Rift Boons** feel bland. Every boon today is an invisible number tweak, so none of them changes how a run plays. Boons should also cost more (10 Rift Tokens).
- **Health** should read as hearts, not a bar, and a perk should let the player see enemy health.

Co-op also needs fixes: Blood altars and Mote caches don't work right for guests, and guests feel a slight delay.

## Order of work (approved)

1. **This step:** the shop, boons, hearts, the enemy health-bar perk, and the co-op fixes.
2. **Next step:** worlds chain in a run, plus the first new world (**Caves/Dungeon**), with its own look, 3 enemies and a boss.
3. **Then one world at a time:** Apocalypse, Sci-fi, Space, then subgenres, each playtested by the player before the next. A final world (the Core from the original design) comes once enough worlds exist.

Steps 2 and 3 get their own design docs. The rules the player has already set for them are recorded here.

## Rules for chained worlds (the player's, for step 2)

- Beating a world's boss opens a rift to the next world in the same run. The order of worlds is random each run.
- Entering the next world, the hero is **fully healed**, **keeps every perk**, and **loses all Motes**.
- Each world has its own look, 3 enemy types and a boss. A recolour is not a world.

## Goals (this step)

### Shop
- **3 offers** per visit instead of 4. Lucky Coin raises it to 4.
- **Repeats are allowed** in a roll, and repeats are bargains:
  - 2 offers of the same perk: each costs **25% less**.
  - 3 of the same: each costs **50% less**.
  - The discount is set by how many copies of that perk are on offer when the player buys one. Buying one copy may raise the price of the copies left.
- Prices otherwise work as today (base price by rarity, +15% per perk bought).

### Seer's Lens (a new shop perk)
- Shows a **health bar over every enemy**.
- It can be bought **once**: after that it is never offered again, and it never appears twice in one roll.
- Rarity: rare.

### Hearts
- The hero's health shows as **hearts**: **1 heart = 20 health**, so the base 100 health is 5 hearts.
- A part-empty heart shows how much is left in quarters. Damage stays in today's numbers.
- Max-health perks add heart outlines (+20 health = +1 heart).
- Co-op: each player sees their own hearts.

### Rift Boons
- Every boon costs **10 Rift Tokens**. You can still pick up to 2 before a run, and they are used up when the run starts.
- Every boon must change **how you play or what you see**. The list:

| Boon | Effect |
|---|---|
| Second Anchor | (kept) Once, a killing blow leaves you at half health. |
| Twin Step | (kept) Start with 2 dash charges. |
| Thunder Rite | (kept) Your skill strikes the 3 nearest enemies for 30. |
| Lucky Coin | (kept, reworded) 4 shop offers instead of 3, and the first reroll each visit is free. |
| **Rift Wings** (new) | A second jump in mid-air, and a second air slash with it. |
| **Ember Blade** (new) | Your blade glows. Every hit sets the enemy burning: 5 damage a second for 3 seconds, today's burn. |
| **Echo Step** (new) | Each dash leaves a ghost of you at the start point for 2 seconds. Enemies that pick a target go after it. |
| **Bulwark** (new) | A shimmer on the hero that absorbs one hit. It comes back 10 seconds after it breaks. |

- **Removed:** Head Start and Iron Coat, both dull number tweaks.
  - A saved run that already had them picked is refunded their old cost in tokens, once, when the save loads.

### Co-op fixes
- **Blood altar:** every player gets their own altar offer on entering the room, guests included.
  - The world doesn't pause in co-op.
  - A guest's payment is a request the host checks: more than 20 health, once per player per altar.
- **Mote cache:** every player gets the Motes (as today) and sees the burst and the "+N" toast.
- **Delay:**
  - The host sends snapshots 30 times a second instead of 15.
  - Guests ease toward them faster.
  - A guest's own hits show their spark and damage number at once, from the guest's own swing. The host's later copy is skipped, as it already is for the guest's slashes.
  - Damage itself stays decided by the host.

## Non-goals (this step)

- New worlds, new enemies or the world chain (step 2).
- Changing how damage is counted (hearts are a display).
- Rebalancing perks other than the shop rules above.

## Anti-goals

- **Hidden boons.** Any boon whose effect the player can't see or feel in the first minute has failed.
- **A shop that feels random-unfair.** Prices must be shown before buying, and the bargain must be explained right on the offer ("2 on offer: -25%").
- **Breaking solo or the save.** Solo behaves as before except for the listed changes. Saved boons and tokens survive the update.
- **The phone budget.** It still holds with health bars on a full crowd: 60 FPS on an iPhone XR, ≤150 draw calls including shadows, no per-frame allocation.

## Constraints

- Three.js 0.187 from the CDN, plain ES modules, no bundler. Pure rules live in `src/core` with `node --test` unit tests, and play is tested with the Playwright e2e harness.
- Co-op stays host-authoritative: guests ask, the host checks.
- New visuals use the existing systems: the fx pool, instanced meshes and the hero's own scene.

## Approaches considered

- **Shop discount** (which copies get cheaper):
  - **Price by count on offer** (chosen): the shop counts copies of each perk on offer and prices every copy by that count. It's simple to show on the offer and matches "if 2 or 3 of the same perk are in the shop".
  - **A bundle "buy all 3 at once" price:** rejected. It's a different mechanic, and a player who wants just one copy gets no bargain.
- **Hearts:**
  - **A display over today's health** (chosen): nothing in combat changes, and every perk and test keeps working.
  - **Whole hearts with half-heart damage, as in Isaac:** rejected. It means rebalancing every enemy and perk, which wasn't asked for.
- **Enemy health bars:**
  - **One instanced bar mesh for all enemies** (chosen): the bars are 1–2 draw calls in total.
  - **One DOM element per enemy:** rejected. It's layout work every frame on a phone.
- **Co-op delay:**
  - **Faster snapshots plus guest-side hit feedback** (chosen): cheap, and keeps the host's authority.
  - **Guests simulating enemies themselves:** rejected. It's lockstep's desync risk, rejected in the co-op design.

## Left to the builder

- The exact look of hearts, health bars, the Bulwark shimmer, the Echo Step ghost and the Ember Blade glow, within the existing toon/hero styles.
- How Echo Step's ghost is picked as a target, for every enemy type, as long as enemies visibly go after it.
- The refund mechanics in the save migration.
- Test fixtures and test-only hooks.

## Calls made after the builder check (Ferris's, for the player to check)

- **Rerolls** roll by the same rules: repeats can come up, and the bargain applies. Reroll costs still climb (3, 5, 7...), which keeps chasing triples expensive.
- **Price:**
  - It is `round(base by rarity × (1 + 0.15 × perks bought) × bargain)` (today's formula, times the bargain), where the bargain is 1 (one copy on offer), 0.75 (two) or 0.5 (three).
  - Prices are worked out fresh from what's on offer now. So after buying 1 of 3 copies, the 2 left cost the 2-copy price.
- **Only Seer's Lens is once-only.** Every other perk keeps stacking as today.
- **Removed boons in a save:**
  - When a save loads, any picked Head Start or Iron Coat is dropped and refunded its old cost. The ids are gone afterwards, so the refund can't happen twice.
  - Kept boons stay picked.
- **Bulwark absorbs before Second Anchor.** Bulwark's shimmer takes any one hit, whatever the source. Second Anchor only triggers on a hit that Bulwark didn't absorb.
- **Echo Step ghosts live on the host,** made when any player's hero dashes. Snapshots carry them so every player sees them.
- **Rift Wings:** the second jump and its air slash come back on landing.
- **A guest's own hits** show the guest's own spark and damage number. The host's copy for that guest is skipped, so a crit decided on the host may differ from the shown number. That's accepted.
- **Altar in co-op:**
  - If the host refuses a payment (not enough health, or already used), the guest sees "The altar refuses."
  - If the guest leaves mid-offer, the offer is dropped.
