# Drift Anchor: two currencies, the run shop and Rift Boons (design)

## Intent and the why

The player wants two kinds of currency in place of the current progression:
1. **In-run currency for perks.** You earn it by defeating enemies, and you can open a shop during the run to buy perks, "kind of like Windowkill".
2. **End-of-run currency.** You earn it at the end of every match and spend it **before the next match** on **preset, exclusive perks or skills**. These can't be found in regular matches, and they are **not permanent**: they last one run.

They also asked to **remove the Keeper's permanent unlocks** (Vitality, Second dash, Deep pool) and the **room relics** (the free items from treasure and shrine rooms), and to **replace them with something else**. The hero's base is **one dash**.

## Goals

- **Motes** (the existing name) become the in-run perk currency. Enemies drop them as they do today, they show on the HUD, and they **reset every run**.
- **The run shop.** A Shop button (and the B key) opens the shop any time during a run. The game pauses while it is open. It offers **4 perks** with prices that rise as you buy, plus a paid **reroll**.
- **Perks** are the current 8 items and 8 Echoes, merged into one stacking list sold in the shop. Their effects and stacking stay as they are today.
- **Rift Tokens** are the new end-of-run currency, earned at the end of every run, win or lose. They are kept between runs.
- **Rift Boons** are bought from the Keeper in the hub, before a run, with Rift Tokens. They are exclusive (never in the run shop) and apply to **the next run only**, then they are used up.
- **Replacements for the room relics:**
  - The treasure room becomes a **Mote cache**: a chest that pays out a pile of Motes.
  - The shrine becomes a **Blood altar**: you can trade health for Motes, once.

## Removed

- The Keeper's permanent unlocks (Vitality, Second dash, Deep pool).
- Banking Motes into the save.
- The free item in treasure rooms and the item bought at shrines.
- **The free "Choose an Echo" pick after each combat room.** Echoes are sold in the shop instead, and rooms no longer pause to make you pick. *(Ferris's proposal; see the open question.)*

## Anti-goals

- **Shopping as an escape.** Opening the shop mid-fight pauses the game. Nothing can be bought that removes a threat (no "kill all", no instant shield), so pausing to shop is only a breather.
- **Losing what the player already earned without a trade.** Existing saves convert to tokens (below).
- **Breaking the slice's budgets or tests.** All e2e scenarios keep passing, with updated scenarios where the old flow (Echo pick, shrine, Keeper unlocks) changes.

## The numbers (Ferris's calls, tune after play)

### Motes
- Drops are unchanged: knight 3, gargoyle 2, archer 2.
- The boss drops none, because the run ends there.
- **Clearing a combat room adds +4.**
- **Mote cache: 10 + 3 × room depth.**

### Shop prices
- Perk prices by rarity: **common 8, rare 13**.
  - Common: Whetstone, Ward, Quickstep, Thread, Sharpened, Swift, Thick skin, Second wind.
  - Rare: Ember, Chain, Lens, Coil, Burning, Trail, Spin, Reach.
- Every perk bought raises all prices by **+15%** for the rest of the run.
- **Reroll** costs **3**, and +2 for each further reroll in the same visit.
- The 4 offers stay the same between visits until you buy one (its slot refills) or reroll.

### Blood altar
- Pay **20 health** to get **15 Motes**, once per altar.
- The option is hidden when you have 20 health or less.

### Rift Tokens
- **+1 for each room cleared**, +5 for beating the boss, +3 extra for a win.
- A full winning run earns roughly 15.

### Rift Boons
Pick at most **2** per run.

| Boon | Tokens | Effect for the next run |
|---|---|---|
| Second Anchor | 6 | Once, a killing blow leaves you at 50% health instead. |
| Twin Step | 5 | 2 dash charges instead of 1. |
| Thunder Rite | 6 | The skill becomes Thunder Strike: lightning hits the 3 nearest enemies (30 each). It replaces Spin slash, with the same cooldown. |
| Head Start | 3 | Start the run with 25 Motes. |
| Iron Coat | 4 | +40 max health. |
| Lucky Coin | 4 | The shop shows 5 offers, and the first reroll in each visit is free. |

### Existing saves
- Banked Motes convert at **1 token for every 10 Motes**.
- Each owned unlock refunds its old price at the same rate: Vitality 3, Second dash 6, Deep pool 4 or 5.
- Runs and wins are kept.

## Screens

- **Run HUD:** the Motes counter (already there) plus a **Shop** button near the top left, beside pause.
- **Run shop:** a dialog in the same style as the pause menu. It shows 4 or 5 perk cards (name, one line of effect, price, Buy), your Motes, and a Reroll button.
- **Hub:**
  - "Keeper" becomes "**Rift Boons**". It shows your Rift Tokens and the 6 boons with their costs and a Pick toggle, at most 2.
  - Picked boons show on the hub, and "Enter the rift" uses them up.
- **End of run:** the end dialog also shows "+N Rift Tokens" with the breakdown (rooms, boss, win).

## Approaches considered

1. **One perk list, sold through the existing stats system (chosen).** The 16 items and Echoes become one perk list with prices. Buying adds to the same stacking counts that `computeStats` already reads. Boons are a small separate list applied when the run starts. This reuses the tested stat code and is the smallest change.
2. **A separate perk system with new effects.** This means more new content, but it throws away the tested items and Echoes and doubles the balancing work. It isn't needed for what the player asked.
3. **Keep the Echo picks, and add the shop on top.** This is less change. But the player said perks come from the shop, and rooms would keep pausing for picks. Not chosen unless the player wants the picks kept.

## Left to the builder

- The exact layout of the shop and boon cards, within the pause-menu style.
- How the Mote cache and Blood altar look, built from the existing low-poly props.
- How Thunder Strike looks, using the existing chain-arc and ring effects.

## Open question for the player

- Should the free "Choose an Echo" after each room go away (Echoes move into the shop), or stay as well?
