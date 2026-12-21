import { PERKS } from "./loot.js";

export const MOTE_DROPS = { knight: 3, gargoyle: 2, archer: 2, burrower: 3, shardling: 2, bat: 1, goblin: 2, mage: 2, golem: 4, beetle: 1, boss: 0 };
export const ROOM_CLEAR_MOTES = 4;
export const ALTAR = { hp: 20, motes: 15 };
export const RARITY_PRICE = { common: 8, rare: 13 };
export const MAX_BOONS = 2;

// Every boon changes how a run plays or looks; each costs 10 Rift Tokens.
export const BOONS = [
  { id: "second_anchor", name: "Second Anchor", cost: 10, text: "Once, a killing blow leaves you at half health." },
  { id: "twin_step", name: "Twin Step", cost: 10, text: "Start with 2 dash charges." },
  { id: "thunder_rite", name: "Thunder Rite", cost: 10, text: "Your skill strikes the 3 nearest enemies for 30." },
  { id: "lucky_coin", name: "Lucky Coin", cost: 10, text: "Each perk you buy has a 1 in 3 chance to be free. Your first reroll each visit is free." },
  { id: "rift_wings", name: "Rift Wings", cost: 10, text: "Jump again in mid-air, with a second air slash." },
  { id: "ember_blade", name: "Ember Weapon", cost: 10, text: "Your weapon burns: every hit sets the enemy alight." },
  { id: "echo_step", name: "Echo Step", cost: 10, text: "Each dash leaves a ghost that enemies chase for 2 s." },
  { id: "bulwark", name: "Bulwark", cost: 10, text: "A shimmer blocks one hit, and returns 10 s after it breaks." },
  { id: "glass_cannon", name: "Glass Cannon", cost: 10, text: "Double damage, half max health." },
  { id: "meteor_fall", name: "Meteor Fall", cost: 10, text: "Landing from a jump deals 20 damage around you." },
  { id: "reaper", name: "Reaper", cost: 10, text: "Slain enemies burst for 10 damage around them. Kills can chain." },
  { id: "overcharge", name: "Overcharge", cost: 10, text: "Your skill recharges twice as fast, but each use costs 10 health." },
];

export const cacheMotes = (depth) => 10 + 3 * depth;
export const moteDrop = (kind, stats) => Math.round((MOTE_DROPS[kind] ?? 0) * (1 + (stats.moteMul ?? 0))); // Mote Magnet

export const OFFERS = 3; // perks on offer in the shop
export const LUCKY_FREE = 1 / 3; // Lucky Coin: the chance a perk bought comes free
// Repeats are bargains: the more copies of a perk on offer, the less each costs.
export const bargain = (copies) => (copies >= 3 ? 0.5 : copies === 2 ? 0.75 : 1);
export const copiesOf = (offers, id) => offers.reduce((n, x) => n + (x === id ? 1 : 0), 0);

export function perkPrice(id, bought, copies = 1) {
  const p = PERKS.find((x) => x.id === id);
  return Math.round(RARITY_PRICE[p.rarity] * (1 + 0.15 * bought) * bargain(copies));
}

export const rerollCost = (used, freeFirst = false) => (freeFirst && used === 0 ? 0 : 3 + 2 * used);

// keep: ids to leave in their slot; null/missing slots are refilled at random, repeats allowed (they're bargains).
// A unique perk (Seer's Lens) is never offered once owned, nor twice in one roll.
export function rollOffers(rng, n, keep = [], owned = {}) {
  const out = Array.from({ length: n }, (_, i) => keep[i] ?? null);
  for (let i = 0; i < n; i++) {
    if (out[i]) continue;
    const pool = PERKS.filter((p) => !(p.unique && (owned[p.id] > 0 || out.includes(p.id))));
    out[i] = pool[Math.floor(rng.next() * pool.length)].id;
  }
  return out;
}

export function runTokens({ rooms, boss, won }) {
  const b = boss ? 5 : 0, w = won ? 3 : 0;
  return { total: rooms + b + w, rooms, boss: b, win: w };
}

export function pickBoon(save, id) {
  const b = BOONS.find((x) => x.id === id);
  if (!b) return { ok: false, save };
  if (save.boons.includes(id)) return { ok: true, save: { ...save, tokens: save.tokens + b.cost, boons: save.boons.filter((x) => x !== id) } };
  if (save.boons.length >= MAX_BOONS || save.tokens < b.cost) return { ok: false, save };
  return { ok: true, save: { ...save, tokens: save.tokens - b.cost, boons: [...save.boons, id] } };
}
