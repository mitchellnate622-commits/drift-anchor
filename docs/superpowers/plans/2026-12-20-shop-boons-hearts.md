# Shop, Boons, Hearts and Co-op Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A 3-offer shop with repeat bargains, the once-only Seer's Lens with enemy health bars, heart health, eight Rift Boons that change play (10 tokens each), and co-op fixes for altars, caches and delay.

**Architecture:** Pure rules go in `src/core` (meta.js, loot.js, a new hearts.js, save.js) with unit tests. Game systems (hero.js, enemies.js, run.js, a new decoys.js) use them, `main.js` wires co-op messages, and `ui.js`/`index.html` draw them. The host stays authoritative in co-op.

**Tech Stack:** Three.js 0.187 (CDN import map), plain ES modules, `node --test`, the Playwright e2e harness `tests/e2e/run.mjs`.

**Spec:** `docs/superpowers/specs/2026-12-20-worlds-shop-boons-design.md`

## Global Constraints

- iPhone XR: 60 FPS target, ≤150 draw calls including the shadow pass, no per-frame allocation in update/render paths.
- Solo behaves as before except for the listed changes. Every existing unit test and e2e scenario keeps passing (update only the assertions this plan changes).
- Co-op is host-authoritative: a guest only asks, and the host checks every request at the trust boundary.
- 1 heart = 20 health. Hearts are a display only; damage numbers don't change.
- Shop: 3 offers (Lucky Coin: 4). Bargain multiplier by copies of a perk on offer: 1 → 1, 2 → 0.75, 3 → 0.5. Price = `round(RARITY_PRICE × (1 + 0.15 × bought) × bargain)`.
- Boons cost 10, max 2 per run. The list is exactly: second_anchor, twin_step, thunder_rite, lucky_coin, rift_wings, ember_blade, echo_step, bulwark. Picked `head_start` (3) and `iron_coat` (4) are refunded and dropped on load.
- Bulwark absorbs one hit of any source, recharges 10 s after breaking, and is checked before Second Anchor.

## Review Focus

1. A shop roll with 3 copies of one perk, then buying them one by one: each price shown must be what is charged. The 2 left get the 2-copy price. (Task 1 test.)
2. A save made before this update, with Head Start or Iron Coat picked: its tokens come back once, and a second load doesn't refund again. (Task 4 test.)
3. Seer's Lens on a 40-enemy crowd: draw calls stay ≤150, and bars track hp as enemies die. (Task 3 e2e.)
4. Co-op guest at the Blood altar with ≤20 health, or paying twice: refused, and health and Motes unchanged on the host. (Task 6 e2e.)
5. Echo Step ghost with no enemies, or in a room change: no stray ghost survives the room, and enemies return to heroes after 2 s. (Task 5 e2e.)

---

### Task 1: Shop: 3 offers, repeats, bargains, and the once-only Seer's Lens

**Files:**
- Modify: `src/core/meta.js` (`perkPrice`, `rollOffers`, new `bargain`, `OFFERS`)
- Modify: `src/core/loot.js` (Seer's Lens perk with `unique: true`, stat `healthBars`)
- Modify: `src/game/run.js` (offers count, buy pricing by copies, rolls exclude owned uniques)
- Modify: `src/ui.js` (`showRunShop` shows the bargain note), `src/main.js` (guest shop prices)
- Test: `tests/meta.test.js`, `tests/loot.test.js`

**Interfaces:**
- Produces: `OFFERS = { base: 3, lucky: 4 }`.
- Produces: `bargain(copies) -> 1 | 0.75 | 0.5`.
- Produces: `perkPrice(id, bought, copies = 1) -> number`.
- Produces: `rollOffers(rng, n, keep = [], owned = {}) -> string[]`. It may repeat non-unique ids. It never includes a unique id that is owned or already in `keep`, and at most one unique per roll.
- Produces: `copiesOf(offers, id) -> number`.
- Produces: loot perk `{ id: "seer", name: "Seer's Lens", rarity: "rare", unique: true, text: "See every enemy's health.", apply: (s) => { s.healthBars = true; } }`. `BASE_STATS.healthBars = false`.

- [ ] **Step 1: Write failing tests** in `tests/meta.test.js`:
  - `bargain(1) === 1`, `bargain(2) === 0.75`, `bargain(3) === 0.5`.
  - `perkPrice("sharpened", 0, 2) === 6` (8 × 0.75), and `perkPrice("reach", 2, 3) === Math.round(13 * 1.3 * 0.5)`.
  - `rollOffers` over 300 seeds with n=3:
    - length 3;
    - at least one roll has a repeated id;
    - "seer" appears at most once per roll;
    - "seer" never appears when `owned.seer === 1`.
  - `copiesOf(["a","a","b"], "a") === 2`.
- [ ] **Step 2: Run** `npm test` and see them fail.
- [ ] **Step 3: Implement** in meta.js and loot.js. Draws are with replacement from `PERKS` minus excluded uniques.
- [ ] **Step 4: Update run.js:**
  - `nOffers = lucky ? OFFERS.lucky : OFFERS.base`.
  - `buy` charges `perkPrice(id, p.perksBought, copiesOf(p.offers, id))`.
  - Every `rollOffers` call passes `p.perks`. Seer can't be bought twice: `buy` returns false if the perk is unique and owned.
- [ ] **Step 5: Update the shop dialog** to use `model.price(id, slot)`. When the bargain is below 1, the card shows a note: `2 on offer: -25%` / `3 on offer: -50%`. Host and guest shop models in main.js pass copies from their offers. The guest's optimistic buy uses the same price.
- [ ] **Step 6:** Run `npm test` (pass), then `node tests/e2e/run.mjs shop` and `economy`. Update their offer-count and price assertions to the new rules, and keep the old intent.
- [ ] **Step 7: Commit** "Shop: 3 offers, repeat bargains, once-only Seer's Lens".

### Task 2: Hearts

**Files:**
- Create: `src/core/hearts.js`
- Modify: `src/ui.js` (`updateHud`), `index.html` (heart styles, replacing `.hp` bar markup)
- Test: `tests/hearts.test.js`

**Interfaces:**
- Produces: `HEART = 20`.
- Produces: `heartQuarters(hp, maxHp) -> number[]`, one entry per heart (`ceil(maxHp/20)`), each 0..4 quarters filled. The partly full heart rounds **up** to the next quarter, so a hero alive at 1 hp shows 1 quarter.

- [ ] **Step 1: Failing tests:**
  - `heartQuarters(100,100)` → `[4,4,4,4,4]`
  - `heartQuarters(90,100)` → `[4,4,4,4,2]`
  - `heartQuarters(1,100)` → `[1,0,0,0,0]`
  - `heartQuarters(0,100)` → five 0s
  - `heartQuarters(130,140)` → `[4,4,4,4,4,4,2]`
  - a maxHp not a multiple of 20 adds a last heart
- [ ] **Step 2:** Run it and see it fail. Then implement.
- [ ] **Step 3: Update the HUD.** It renders a row of heart elements and rebuilds only when the heart count changes. Each heart sets a `data-q` attribute (0–4) only when it changes, with no per-frame string building beyond that. CSS draws a heart outline and a fill clipped by quarter. The `hp / max` text stays as a small label for tests and accessibility (`aria-label`).
- [ ] **Step 4:** Run `npm test` and the e2e `smoke` + `combat`. Screenshot the HUD at full, 90 and 1 hp.
- [ ] **Step 5: Commit** "Hearts instead of a health bar".

### Task 3: Seer's Lens health bars

**Files:**
- Modify: `src/game/enemies.js` (one instanced bar mesh, `showBars` flag, puppet hp ratio)
- Modify: `src/main.js` (set `enemies.showBars` from hero stats; co-op snapshot enemy entries carry `r2(hp/maxHp)`; the guest sets `e.hp/e.maxHp` from it)
- Test: `tests/e2e/run.mjs` new scenario `bars`

**Interfaces:**
- Consumes: `stats.healthBars` (Task 1).
- Produces: `enemies.showBars` (boolean).
- Produces: test hook `barsVisible() -> number` (instances drawn).

- [ ] **Step 1: Write the e2e scenario `bars`:**
  - With no lens, there are 0 bars.
  - After `giveItem("seer")`, spawning 30 archers + 3 knights draws a bar per living enemy, and calls are ≤150.
  - Damaging one knight to half shows a half bar: hook `barFill(i)`.
  - Killing all leaves 0 bars.
- [ ] **Step 2: Implement the bar mesh.** One `InstancedMesh` of a 0.9×0.09 plane, cap 48, with a `ShaderMaterial`:
  - An instanced `aFill` attribute.
  - Billboarding in the vertex shader from the view matrix.
  - Red fill left of `aFill`, dark behind.
  - `depthTest` true, `transparent`.
  - Drawn 0.4 m above each enemy's top (its template height), updated in the existing per-enemy loop, with no allocation.
- [ ] **Step 3:** Run the `bars`, `storm` and `coop` scenarios, and check that a guest with the lens sees bars.
- [ ] **Step 4: Commit** "Seer's Lens: enemy health bars".

### Task 4: Boon list, prices, save refund, Ember Blade, Rift Wings, Lucky Coin

**Files:**
- Modify: `src/core/meta.js` (`BOONS`)
- Modify: `src/core/save.js` (refund removed boons)
- Modify: `src/core/loot.js` (`BOON_STATS`: ember_blade → `burnChance = 1`, `emberBlade = true`; rift_wings → `jumps = 2`; remove iron_coat). `BASE_STATS.jumps = 1`, `emberBlade = false`.
- Modify: `src/core/combat.js` (none unless needed)
- Modify: `src/game/hero.js` (jumps left per landing; air slashes = jumps; the ember glow tints the blade emissive orange when `stats.emberBlade`)
- Modify: `src/game/run.js` (drop head_start)
- Modify: `src/main.js` (none beyond what flows)
- Test: `tests/meta.test.js`, `tests/save.test.js`, `tests/loot.test.js`, e2e `boons`

**Interfaces:**
- Produces: `BOONS` with exactly the 8 ids in Global Constraints, each `cost: 10`, with texts:
  - Second Anchor: "Once, a killing blow leaves you at half health."
  - Twin Step: "Start with 2 dash charges."
  - Thunder Rite: "Your skill strikes the 3 nearest enemies for 30."
  - Lucky Coin: "4 shop offers instead of 3, and the first reroll each visit is free."
  - Rift Wings: "Jump again in mid-air, with a second air slash."
  - Ember Blade: "Your blade burns: every hit sets the enemy alight."
  - Echo Step: "Each dash leaves a ghost that enemies chase for 2 s."
  - Bulwark: "A shimmer blocks one hit, and returns 10 s after it breaks."
- Produces: `REMOVED_BOONS = { head_start: 3, iron_coat: 4 }` in save.js. `migrate` adds their cost to tokens and drops them before the boon filter.

- [ ] **Step 1: Failing tests:**
  - every boon costs 10 and there are 8;
  - `migrate({version:2, tokens:1, boons:["head_start","twin_step"]})` gives tokens 4 and boons `["twin_step"]`, and migrating that result again gives the same;
  - `computeStats({}, ["rift_wings"]).jumps === 2`;
  - `computeStats({}, ["ember_blade"]).burnChance === 1`.
- [ ] **Step 2:** Run them and see them fail. Then implement the core changes and update the tests that named head_start or iron_coat to kept boons.
- [ ] **Step 3: Hero jumps:**
  - `jumpsLeft` resets to `stats.jumps` on landing.
  - A jump press in the air uses one if left, and sets `vy = JUMP.v`.
  - Air slashes allowed per airtime = `stats.jumps`.
- [ ] **Step 4: Ember Blade glow:**
  - the blade material emissive is orange (#ff7a2a) while `stats.emberBlade`, else cyan;
  - the swing fx colour follows it;
  - burn fx already shows on hits.
- [ ] **Step 5: e2e `boons`.** Extend it to pick Rift Wings and Ember Blade (with enough tokens given) and check:
  - a double jump reaches higher than one;
  - a swing on a knight starts its burn (a hook `enemyBurning(kind)`).
- [ ] **Step 6: Commit** "Boons cost 10; Rift Wings, Ember Blade; refund removed boons".

### Task 5: Bulwark and Echo Step

**Files:**
- Create: `src/game/decoys.js`
- Modify: `src/core/loot.js` (`BOON_STATS`: bulwark → `bulwark = true`, echo_step → `echoStep = true`; base false)
- Modify: `src/game/hero.js` (Bulwark absorb + recharge + shimmer; `onDash` already exists, add `onEcho(x, z, f)` when `stats.echoStep`)
- Modify: `src/game/enemies.js` (`target()` prefers a live decoy within 14 m)
- Modify: `src/game/run.js` (owns decoys: spawn on any player's echo, clear on room enter, update)
- Modify: `src/main.js` (snapshot `dc: [[x,z,f,t]]`, the guest shows them)
- Test: e2e `boons` (extend)

**Interfaces:**
- Produces: `createDecoys(scene, cap = 4)` → `{ spawn(x, z, facing), update(dt), list() /* [{x,z,dead:false,decoy:true,t}] */, clear(), show(arr) }`.
  - Each decoy lasts 2 s.
  - It is drawn with `makeRemoteHero("#5ff4ff")`, its material transparent with opacity fading 0.6 → 0.
  - A pool of `cap` meshes is made once.
- Produces: `enemies.update(dt, heroes, room, projectiles, fx, decoys = null)`.
- Produces: hero `bulwarkReady` (getter) and `shield` (0..1 recharge) for the HUD/test hooks.

- [ ] **Step 1: Write e2e checks first** (in `boons`):
  - With Bulwark, `hurt(30)` leaves hp unchanged once, the next `hurt(30)` lands, and after 10 s of sim time the shield is back (use `holdWhen`/timeScale or wait).
  - With Echo Step:
    - a dash with an idle-less knight nearby makes the knight's next move head to the ghost (its distance to the ghost shrinks);
    - after 2.2 s no decoy remains;
    - a room change clears decoys.
- [ ] **Step 2: Implement Bulwark** in `hero.hit`:
  - The absorb comes first (before `takeDamage` and Second Anchor) and starts a 10 s recharge.
  - The shimmer shows with the halo tinted white-cyan and scaled 1.3 while the shield is ready, and a `fx.hitSpark` on break.
- [ ] **Step 3: Implement decoys** and enemy targeting, plus the co-op snapshot field and the guest display (`decoys.show`).
- [ ] **Step 4:** Run `npm test` and the e2e `boons`, `coop`, `combat`.
- [ ] **Step 5: Commit** "Bulwark and Echo Step".

### Task 6: Co-op fixes: per-player altar, cache feedback, less delay

**Files:**
- Modify: `src/game/run.js`:
  - In co-op the altar doesn't pause the run (no "choose" state). The host gets its own dialog.
  - `altarPay(p)` checks `hp > ALTAR.hp` and `!p.altarUsed[roomId]`.
  - The cache emits a `"cache"` event with n.
- Modify: `src/main.js`:
  - On a shrine's first visit, send each guest `{t:"altar"}`; a guest's `{t:"pay"}` → `run.altarPay(p)` → reply `{t:"refused"}` on failure.
  - Cache toast relayed as event `["host","toast",text]`.
  - Snapshots at 30 Hz.
  - Guest easing `k = 1 - exp(-25 dt)`.
  - `relayFx` owner is dynamic: `enemies.by` → that player's id, else "host".
  - Puppet enemies show local feedback: on a guest, `enemies.damage` on a puppet draws `fx.damageNumber` and `fx.hitSpark` but changes no hp.
- Modify: `src/game/enemies.js` (puppet `damage` shows feedback only)
- Test: e2e `coop` (extend)

**Interfaces:**
- Produces: `run.altarPay(p) -> boolean`.
- Produces: `run.on("cache", n)`.
- Produces: guest messages `{t:"pay"}` (host checks) and host messages `{t:"altar"}`, `{t:"refused"}`.

- [ ] **Step 1: Extend e2e `coop`:**
  - The host walks both into a shrine room (by `enterDoor` along a path).
  - The guest sees an altar dialog while the host's run state stays not "choose".
  - The guest pays at >20 hp: host-side guest hp drops by 20, and Motes +15.
  - A second pay is refused (the guest sees "The altar refuses.").
  - On a treasure room, the guest gets the cache toast.
  - A guest hit on a puppet knight shows a damage number at once (`fxActive().numbers > 0` within 100 ms) while host hp authority holds.
- [ ] **Step 2: Implement** run.js, then main.js, then the enemies.js puppet feedback.
- [ ] **Step 3:** Run `npm test` and every e2e scenario.
- [ ] **Step 4: Commit** "Co-op: per-player altars, cache feedback, less delay".

---

## Finish

- Write `docs/shop-boons-notes.md` with any rulings and deferred minors.
- Merge to main and push (the repo's default branch, no PR, per the player's standing instruction).
- Wait for GitHub Pages, then run the live check script (`errors: []`).
