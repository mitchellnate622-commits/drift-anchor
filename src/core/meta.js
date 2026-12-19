import { PERKS } from "./loot.js";

export const MOTE_DROPS = { knight: 3, gargoyle: 2, archer: 2, boss: 0 };
export const ROOM_CLEAR_MOTES = 4;
export const ALTAR = { hp: 20, motes: 15 };
export const RARITY_PRICE = { common: 8, rare: 13 };
export const MAX_BOONS = 2;

export const BOONS = [
  { id: "second_anchor", name: "Second Anchor", cost: 6, text: "Once, a killing blow leaves you at 50% health." },
  { id: "twin_step", name: "Twin Step", cost: 5, text: "Start with 2 dash charges." },
  { id: "thunder_rite", name: "Thunder Rite", cost: 6, text: "Your skill strikes the 3 nearest enemies for 30." },
  { id: "head_start", name: "Head Start", cost: 3, text: "Start the run with 25 Motes." },
  { id: "iron_coat", name: "Iron Coat", cost: 4, text: "+40 max health." },
  { id: "lucky_coin", name: "Lucky Coin", cost: 4, text: "5 offers, and the first reroll each visit is free." },
];

export const cacheMotes = (depth) => 10 + 3 * depth;

export function perkPrice(id, bought) {
  const p = PERKS.find((x) => x.id === id);
  return Math.round(RARITY_PRICE[p.rarity] * (1 + 0.15 * bought));
}

export const rerollCost = (used, freeFirst = false) => (freeFirst && used === 0 ? 0 : 3 + 2 * used);

// keep: ids to leave in their slot, null/missing slots are refilled with distinct ids not already present.
export function rollOffers(rng, n, keep = []) {
  const out = Array.from({ length: n }, (_, i) => keep[i] ?? null);
  const fill = rng.shuffle(PERKS.map((p) => p.id).filter((id) => !out.includes(id)));
  return out.map((id) => id ?? fill.pop());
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
