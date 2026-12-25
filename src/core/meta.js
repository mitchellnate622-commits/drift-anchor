import { PERKS, perksFor } from "./loot.js";

export const MOTE_DROPS = { knight: 3, gargoyle: 2, archer: 2, burrower: 3, shardling: 2, bat: 1, goblin: 2, mage: 2, golem: 4, beetle: 1, ganger: 3, gunner: 2, drone: 1, riot: 4, husk: 2, listener: 4, puffer: 3, scavenger: 3, boss: 15 };
export const ROOM_CLEAR_MOTES = 4;
export const ALTAR = { hp: 20, motes: 15 };
export const RARITY_PRICE = { common: 8, rare: 13 };
export const MAX_BOONS = 2;

// Every boon changes how a run plays or looks; each costs 10 Rift Tokens.
export const BOONS = [
  { id: "second_anchor", name: "Second Anchor", cost: 10, text: "Once, a killing blow leaves you with half your hearts." },
  { id: "twin_step", name: "Twin Step", cost: 10, text: "Start with 2 dash charges." },
  { id: "thunder_rite", name: "Thunder Rite", cost: 10, text: "Every skill you use also calls lightning on the 3 nearest enemies: 20 each, and a 0.5 s stun." },
  { id: "lucky_coin", name: "Lucky Coin", cost: 10, text: "Each perk you buy has a 1 in 3 chance to be free. Your first reroll each visit is free." },
  { id: "rift_wings", name: "Rift Wings", cost: 10, text: "Jump again in mid-air, with a second air slash." },
  { id: "ember_blade", name: "Ember Weapon", cost: 10, text: "Your weapon burns: every hit sets the enemy alight.", not: "arsonist" },
  { id: "echo_step", name: "Echo Step", cost: 10, text: "Each dash leaves a ghost that enemies chase for 2 s." },
  { id: "bulwark", name: "Bulwark", cost: 10, text: "A shimmer blocks one hit, and returns 10 s after it breaks." },
  { id: "glass_cannon", name: "Glass Cannon", cost: 10, text: "Double damage, half your hearts." },
  { id: "meteor_fall", name: "Meteor Fall", cost: 10, text: "Landing from a jump deals 20 damage around you." },
  { id: "reaper", name: "Reaper", cost: 10, text: "Slain enemies burst for 10 damage around them. Kills can chain." },
  { id: "overcharge", name: "Overcharge", cost: 10, text: "Every skill holds 2 charges, and they come back 30% faster." },
  // Each hero's own (kit): shown and sold to that hero only.
  { id: "riftstorm", kit: "wanderer", name: "Riftstorm", cost: 10, text: "Spin slash spins a second time." },
  { id: "ricochet", kit: "archer", name: "Ricochet", cost: 10, text: "Arrows bounce to one more enemy within 6 m." },
  { id: "first_blood", kit: "rogue", name: "First Blood", cost: 10, text: "Your first hit on every enemy counts as from behind." },
  { id: "twin_charge", kit: "spear", name: "Aftershock", cost: 10, text: "Leap to your spear and the ground bursts a second time where you land." },
  { id: "unbroken", kit: "monk", name: "Unbroken", cost: 10, text: "Being hit no longer costs you Flow." },
  { id: "double_tap", kit: "marksman", name: "Double Tap", cost: 10, text: "Every rifle shot is followed at once by a second, for half." },
  { id: "mirror_soul", kit: "samurai", name: "Mirror Soul", cost: 10, text: "A blow turned by Still Water readies the stance again at once." },
  { id: "prism", kit: "mage", name: "Prism", cost: 10, text: "Every orb burns, slows and jumps at once." },
  { id: "twin_beam", kit: "cyborg", name: "Double Barrel", cost: 10, text: "Arm Cannon fires a second time." },
  { id: "moonborn", kit: "wolf", name: "Moonborn", cost: 10, text: "Your Rage meter never drops below half." },
  { id: "many_mouths", kit: "parasite", name: "Many Mouths", cost: 10, text: "Devour seizes up to 3 enemies at once." },
  { id: "wildfire", kit: "arsonist", name: "Wildfire", cost: 10, text: "An enemy that dies burning sets everything within 3 m alight." },
  { id: "bouncing", kit: "bomber", name: "Bouncing Bombs", cost: 10, text: "The bombs you throw bounce on and burst once more, for half." },
];
export const boonsFor = (kit) => BOONS.filter((b) => (!b.kit || b.kit === kit) && b.not !== kit); // not: it would do nothing for this hero
// The save with another hero picked: boons the new hero can't use are handed back.
export function switchHero(save, kit) {
  const lost = save.boons.filter((id) => { const b = BOONS.find((x) => x.id === id); return b && !boonsFor(kit).includes(b); });
  return { ...save, hero: kit, boons: save.boons.filter((id) => !lost.includes(id)), tokens: save.tokens + lost.reduce((n, id) => n + BOONS.find((x) => x.id === id).cost, 0) };
}

export const cacheMotes = (depth) => 10 + 3 * depth;
// Not whole: the run carries each player's fraction on (rounded one by one, +25% on a bat's 1 is nothing).
export const moteDrop = (kind, stats, pay = 1) => (MOTE_DROPS[kind] ?? 0) * (1 + (stats.moteMul ?? 0)) * pay; // Mote Magnet; pay: worldScale's motes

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
// A unique perk (Seer's Lens) is never offered once owned, nor twice in one roll; a hero's own perks only to that hero.
// favor: { perk id: times favored } after a boss; each time puts FAVOR more copies of that perk in the pool.
export const FAVOR = 4;
export function rollOffers(rng, n, keep = [], owned = {}, kit = "wanderer", favor = {}) {
  const out = Array.from({ length: n }, (_, i) => keep[i] ?? null);
  for (let i = 0; i < n; i++) {
    if (out[i]) continue;
    const pool = perksFor(kit).filter((p) => !(p.unique && (owned[p.id] > 0 || out.includes(p.id))))
      .flatMap((p) => Array(1 + FAVOR * (favor[p.id] ?? 0)).fill(p));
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
  if (!b || (b.kit && b.kit !== (save.hero ?? "wanderer"))) return { ok: false, save };
  if (save.boons.includes(id)) return { ok: true, save: { ...save, tokens: save.tokens + b.cost, boons: save.boons.filter((x) => x !== id) } };
  if (save.boons.length >= MAX_BOONS || save.tokens < b.cost) return { ok: false, save };
  return { ok: true, save: { ...save, tokens: save.tokens - b.cost, boons: [...save.boons, id] } };
}
