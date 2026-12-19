# Two currencies: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Keeper's permanent unlocks, the room relics and the after-room Echo picks with two currencies:
- **Motes:** an in-run currency spent in a pausing run shop.
- **Rift Tokens:** earned at the end of each run, spent on one-run Rift Boons in the hub.

**Architecture:**
- Prices, offers, token earnings, boons and save migration are pure code in `src/core/meta.js`, `src/core/loot.js` and `src/core/save.js`, unit-tested.
- `src/game/run.js` owns the run economy: perks bought, offers, rerolls, the Mote cache, the Blood altar, tokens earned and boons applied.
- `src/ui.js` and `src/main.js` add the run shop, the Rift Boons screen and the end-of-run token breakdown.

**Tech Stack:** Three.js 0.187 (CDN), plain ES modules, `node --test`, Playwright e2e (`tests/e2e/run.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-19-currencies-design.md` (approved as written: the after-room Echo picks are removed, and Echoes are sold in the shop).

## Global Constraints

- Motes are in-run only and reset every run.
  - Drops: knight 3, gargoyle 2, archer 2, boss 0.
  - Clearing a combat room gives +4 Motes.
  - The Mote cache gives 10 + 3 × room depth, once per run.
- Perks are the 8 items plus the 8 Echoes, merged into one stacking list. Each keeps its id, name, text and effect.
  - Common, price 8: whetstone, ward, quickstep, thread, sharpened, swift, thick, second_wind.
  - Rare, price 13: ember, chain, lens, coil, burning, trail, spin, reach.
  - Price = round(base × (1 + 0.15 × perks bought this run)).
  - Reroll = 3 + 2 × rerolls already used in this shop visit.
  - 4 offers (5 with Lucky Coin). Offers persist between visits: a bought slot refills, and a reroll replaces all of them.
- Blood altar: pay 20 health for 15 Motes, once. It is hidden when health ≤ 20.
- Rift Tokens: rooms cleared × 1, +5 for beating the boss, +3 more for a win. They are kept in the save.
- Rift Boons: at most 2 per run, paid in tokens when picked (unpicking refunds), used up when the run starts.
  - `second_anchor` 6: once, a killing blow leaves 50% max health instead.
  - `twin_step` 5: 2 dash charges.
  - `thunder_rite` 6: the skill becomes Thunder Strike, hitting the 3 nearest enemies for 30, with the same cooldown.
  - `head_start` 3: start with 25 Motes.
  - `iron_coat` 4: +40 max health.
  - `lucky_coin` 4: 5 offers, and the first reroll in each visit is free.
- Base dash charges: 1. The permanent unlocks (vitality, second_dash, deep_pool) and Mote banking are removed.
- Save version becomes 2.
  - A save whose version is below 2 converts once: tokens += floor(motes / 10) + floor(cost / 10) per owned unlock (vitality 3, second_dash 6, deep_pool 4).
  - `motes` and `unlocks` leave the save. Runs, wins, rev and settings are kept.
- The shop opens only while the run is live: state is not "choose", "dead" or "victory", and the pause menu is closed. It pauses the simulation.
- All text from data goes through textContent. Buttons are ≥ 44 px. Test hooks only exist with `?test=1`. Budgets stay at ≤150 calls with no per-frame allocation. Every e2e scenario passes at the end of each task: a task updates the scenarios its change breaks.

## Review Focus

1. **A buy or reroll without enough Motes, or a double tap on Buy:** Motes never go negative and a perk is never granted twice for one payment. Pinned in Task 1 (`price and buy are pure and refuse when short`) and Task 3 (e2e `shop`: buy with exactly the price, then the same card again).
2. **Opening the shop at the wrong time** (during the end dialog, while dead, mid-room-change, or with the pause menu open): it doesn't open, and the run never resumes underneath a dialog. Pinned in Task 3 (e2e `shop`: the B key during victory does nothing).
3. **Old saves:** a version 1 save converts exactly once (loading it twice doesn't double the tokens), and a db copy and a local copy still merge by `rev`. Pinned in Task 1 (`migrate converts v1 once`).
4. **Boons used up exactly once:** after a death, a win or an abandon, the next run starts with no boons. Picking more than 2, or without enough tokens, is refused. Unpicking refunds. Pinned in Task 1 (`pickBoon rules`) and Task 4 (e2e `boons`).
5. **Second Anchor and Thunder Rite edge cases:** the anchor fires once only, and never while god mode or i-frames block damage. Thunder Strike with no enemies does nothing and still starts its cooldown. Pinned in Task 2 (e2e checks through hooks).

---

### Task 1: Economy rules and save v2

**Files:**
- Modify: `src/core/meta.js` (rewrite), `src/core/loot.js`, `src/core/save.js`
- Test: `tests/meta.test.js`, `tests/loot.test.js`, `tests/save.test.js`

**Interfaces:**
- Produces, from `src/core/loot.js`:
  - `PERKS`: an array of `{ id, name, text, rarity: "common"|"rare", apply }`. It holds the 16 entries above in the current ITEMS then ECHOES order, with their texts and apply functions unchanged.
  - `computeStats(perks = {}, boons = [])`: `perks` is `Record<id, count>`; `twin_step` sets dashCharges 2 and `iron_coat` adds maxHp +40.
  - `ITEMS`, `ECHOES`, `itemPool`, `rollItem`, `rollEchoes` and the old unlock table are removed.
- Produces, from `src/core/meta.js`:
  - Constants `MOTE_DROPS = { knight: 3, gargoyle: 2, archer: 2, boss: 0 }`, `ROOM_CLEAR_MOTES = 4`, `ALTAR = { hp: 20, motes: 15 }`, `RARITY_PRICE = { common: 8, rare: 13 }`.
  - `cacheMotes(depth) => 10 + 3 * depth`.
  - `perkPrice(id, bought) => number`.
  - `rerollCost(used, freeFirst = false) => number` (0 when freeFirst and used === 0).
  - `rollOffers(rng, n, keep = [])`: n distinct perk ids, keeping the ids in `keep` (refilling slots) and filling the rest at random without repeats.
  - `runTokens({ rooms, boss, won }) => { total, rooms, boss, win }`.
  - `BOONS`: an array of `{ id, name, cost, text }` with the 6 boons, the exact costs above and one-line texts.
  - `MAX_BOONS = 2`.
  - `pickBoon(save, id) => { ok, save }`: toggles. Picking needs a free slot and enough tokens, and deducts the cost. Unpicking refunds it. Pure: it returns a new save and never mutates its input.
- Produces, from `src/core/save.js`:
  - `SAVE_VERSION = 2`.
  - `defaultSave()` is `{ version: 2, rev: 0, tokens: 0, boons: [], runs: 0, wins: 0, settings: {...unchanged} }`.
  - `migrate` validates tokens (non-negative integer) and boons (known ids, deduped, at most 2), and does the one-time v1 conversion.

- [ ] **Step 1: Write failing tests.**
  - `perkPrice`: common 8 at 0 bought; rare 13; common at 2 bought is round(8 × 1.3) = 10.
  - `rerollCost`: 3, 5, 7; with freeFirst: 0, then 5.
  - `rollOffers`: distinct ids; length n; keeps the `keep` ids in place; seeded and deterministic.
  - `runTokens({rooms: 7, boss: true, won: true})` gives total 15; with nothing it gives 0.
  - `cacheMotes(2)` is 16.
  - `pickBoon rules`: refused at 3 picks; refused when short of tokens; unpick refunds; the input save is unchanged.
  - `computeStats`: `{whetstone: 2}` gives damageMul 1.3; boons `twin_step` and `iron_coat` apply; base dashCharges is 1.
  - `migrate converts v1 once`: `{version: 1, motes: 95, unlocks: ["vitality", "second_dash"]}` gives tokens 9 + 3 + 6 = 18, with no motes or unlocks keys. Migrating that result again keeps 18. Bad tokens and boons are repaired.
  - Update the existing save, meta and loot tests to the new shapes, and keep every scenario they covered.
- [ ] **Step 2:** Run `npm test`. The new tests fail.
- [ ] **Step 3:** Implement. Leave `createStore` alone: it orders saves by `rev` and doesn't care about the fields.
- [ ] **Step 4:** Run `npm test`. Everything passes. This task leaves the game itself unwired (the old run, hub and HUD imports break), so in the same task update every importer so the game still runs:
  - `run.js` uses `computeStats(perks, boons)` with empty perks for now.
  - The Echo pick and the treasure/shrine relics stay in place, but grant from `PERKS`.
  - The hub shop stops offering unlocks: the Keeper button is hidden until Task 4.
  - Every e2e scenario passes.
- [ ] **Step 5:** Commit: "Economy rules: perks, prices, tokens, boons, save v2".

### Task 2: The run economy

**Files:**
- Modify: `src/game/run.js`, `src/game/hero.js` (Second Anchor, Thunder Strike), `src/game/fx.js` (Thunder Strike visuals only), `src/ui.js` (altar dialog), `src/main.js` (hooks), `tests/e2e/run.mjs` (scenarios this breaks)

**Interfaces:**
- Consumes: everything from Task 1.
- Produces:
  - `createRun({ ..., boons = [] })`.
  - Run fields: `self.perks` (counts), `self.perksRev`, `self.motesEarned` (wallet, starting at 25 with head_start), `self.offers` (ids), `self.boons`, `self.roomsCleared`, `self.bossKilled`.
  - `self.buy(slot) => boolean`: pays `perkPrice`, `perks[id]++`, restat, second_wind heals 20, refills that slot.
  - `self.reroll() => boolean`.
  - `self.openShop()`: starts a visit by resetting the visit's reroll count.
  - `self.shopOpenable() => boolean`.
  - The "end" payload: `{ won, motesEarned, tokens: runTokens(...) }`.
  - Hero: `hero.anchor` (0 or 1), set from boons at run start and used inside `hit()`. `hero.skillKind` is `"spin"` or `"thunder"`.
- [ ] **Step 1:** In run.js:
  - Remove the Echo choice, and with it the "choose" pause after rooms. Clearing a combat room now adds `ROOM_CLEAR_MOTES` and `roomsCleared++` and opens the doors.
  - Treasure room, first entry: a Mote cache pays `cacheMotes(depth)` with `fx.moteBurst` and a toast ("Mote cache +N").
  - Shrine, first entry: a Blood altar dialog (`ui.showAltar({ can: hero.hp > ALTAR.hp })` resolves "pay" or null). Paying costs 20 health and gives 15 Motes. The "choose" state is kept only for this dialog.
  - Apply boons at start (head_start, lucky_coin offer count and free reroll, twin_step and iron_coat through computeStats, anchor, skillKind).
  - Boss kill sets `bossKilled`. The end payload carries tokens.
- [ ] **Step 2:** In hero.js:
  - Second Anchor: when `hit()` would bring hp to 0 with `anchor > 0` (and the damage is not blocked), set hp to 50% of maxHp, set anchor to 0, give 1 s of i-frames, and emit `onSound("hurt")` plus `onAnchor?.()`. main.js toasts "Second Anchor!".
  - Thunder Strike: when `skillKind === "thunder"`, the skill hits the 3 nearest living enemies within 12 m for 30 each through the existing strike/damage path, with `fx.arc` from the hero to each and a ring. It uses the same cooldown and `skillT` pose.
- [ ] **Step 3:** Add ?test=1 hooks: `__game.run.buy(slot)`, `reroll()`, `offers()`, `perks()`, `startRunWith(boons)`, `anchor()`. Update the e2e scenarios that relied on the Echo pick (floor, anim, full and any other) to walk rooms without it. Add `economy` checks:
  - Killing all enemies in a combat room raises Motes by drops + 4.
  - The treasure room pays 10 + 3 × depth once.
  - The altar pays 20 health for 15 Motes and is unavailable at ≤ 20 health.
  - A run started with `["second_anchor"]` survives a 999 hit at 50% health once, then dies to the next one.
  - With `["thunder_rite"]`, the skill damages 3 enemies and with none it only starts the cooldown.
  - With `["head_start", "lucky_coin"]`: 25 Motes and 5 offers.
- [ ] **Step 4:** Run `npm test` and all e2e scenarios. Everything passes.
- [ ] **Step 5:** Commit: "Run economy: Motes, Mote cache, Blood altar, boons in play".

### Task 3: The run shop

**Files:**
- Modify: `src/ui.js` (`showRunShop`), `src/main.js` (Shop button, B key, pause), `src/input.js` (B → "shop" pressed), `index.html` (styles), `tests/e2e/run.mjs` (`shop`)

**Interfaces:**
- Consumes: the run's `offers`, `buy`, `reroll`, `openShop`, `shopOpenable`, `motesEarned`, `perks`, plus `perkPrice`, `rerollCost` and `PERKS`.
- Produces: `ui.showRunShop(model) => Promise<void>`, where `model = { motes(), offers(), price(id), rerollCost(), owned(id), onBuy(slot) => bool, onReroll() => bool }`. The dialog re-renders after each action and closes with "Back to the fight".
- [ ] **Step 1:**
  - Add a HUD "Shop" button: top left beside pause, run only, ≥ 44 px, showing the Mote count.
  - The B key opens the same shop.
  - Opening calls `run.openShop()` and sets `paused = true`; closing resumes.
  - The shop is refused when `!run.shopOpenable()` or the menu is open.
- [ ] **Step 2:** The dialog shows the 4 or 5 cards (name, effect text, owned count, price, Buy disabled when short), the Motes, and Reroll (its cost, or "Free"). It fits a landscape phone; reuse the pause menu's two-column layout and padding.
- [ ] **Step 3:** Add the e2e scenario `shop`:
  - Give Motes through a test hook, then open the shop with the button.
  - Buying a card at exactly its price leaves 0 Motes and +1 count, and its slot refills.
  - Buy is disabled when short, and a second tap doesn't buy.
  - Reroll cost goes 3 then 5, and resets on the next visit.
  - The B key during the victory or end dialog does nothing.
  - The sim is paused while the shop is open (hero anim.t unchanged over 500 ms).
  - Take a screenshot and check the dialog fits within 896×414.
- [ ] **Step 4:** Run all scenarios and `npm test`. Everything passes.
- [ ] **Step 5:** Commit: "Run shop".

### Task 4: Hub: Rift Boons and tokens

**Files:**
- Modify: `src/ui.js` (`showBoons`, hub info, end dialog), `src/main.js` (banking, startRun with boons), `tests/e2e/run.mjs` (`full`, `slowsave`, new `boons`)

**Interfaces:**
- Consumes: `BOONS`, `MAX_BOONS`, `pickBoon` and `runTokens` output on "end".
- Produces:
  - The hub button "Rift Boons" (in place of "Keeper") opens `ui.showBoons(getSave, getLoaded, onPick)`. It shows tokens, the 6 boons (name, text, cost, a Pick/Picked toggle) and "Picked n/2", and is disabled until the save has loaded, as the Keeper was.
  - The hub info line shows Rift Tokens, runs and wins.
  - Picked boons are listed on the hub.
  - Run end: `save.tokens += res.tokens.total; save.runs++; save.wins += won`, then persist.
  - `startRun` passes `save.boons` to `createRun`, then sets `save.boons = []` and persists in the same step, so a death, abandon or win can't reuse them.
  - The end dialog shows "+N Rift Tokens (rooms R, boss B, win W)".
- [ ] **Step 1:** Implement the screens and the banking. Remove every use of `UNLOCKS`/`buy` (the old shop code and the Keeper hit target).
- [ ] **Step 2:** Update `full` and `slowsave`:
  - Persistence: a win banks tokens, and they survive a reload.
  - Picking a boon before the load settles is impossible, and after it settles the pick survives a reload.
- [ ] **Step 3:** Add the e2e scenario `boons`:
  - Give tokens through a hook. Pick 2, and a third is refused. Unpick refunds.
  - Start a run: the boons are applied (e.g. 2 dash charges with twin_step), the save's boons are now empty, and the hub shows none after abandoning.
- [ ] **Step 4:** Run all scenarios and `npm test`. Everything passes.
- [ ] **Step 5:** Commit: "Rift Boons and tokens in the hub".

### Task 5: Whole-economy run check

**Files:**
- Modify: `tests/e2e/run.mjs` (new `economy-run`)

- [ ] **Step 1:** Add the e2e scenario `economy-run`:
  - Start from the title with a v1 save planted in localStorage (`{version: 1, motes: 95, unlocks: ["second_dash"]}`). The hub shows 15 tokens (9 + 6) and the hero has 1 dash.
  - Pick `head_start`, then enter the rift. In the first combat room, kill everything; Motes = 25 + drops + 4.
  - Open the shop, buy one perk, close it. Walk the floor, beat the boss and win.
  - Back in the hub, tokens = 15 − 3 + rooms + 5 + 3.
  - Assert calls ≤ 150 throughout and no console errors.
- [ ] **Step 2:** Run every scenario and `npm test`. Everything passes.
- [ ] **Step 3:** Commit: "Whole-economy run check".
