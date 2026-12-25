// Chained worlds, pure: the order a run visits worlds in, how much harder each later world is, and its tokens.

// The worlds in their fixed order (the player's rule: Keep, Hollow Deep, Verdant Ruin, then whatever comes next);
// a valid `first` leads instead (test-only ?world=), the rest keep their order.
export function worldOrder(ids, first = null) {
  const rest = ids.filter((id) => id !== first);
  return ids.includes(first) ? [first, ...rest] : rest;
}

// World index w is zero-based. Damage and Motes rise 15% per step, including in Endless.
// Health rises linearly with perk damage, by 25% per step and 40% past the fourth world.
export function worldScale(w) {
  const mul = 1 + 0.15 * w;
  return { extra: Math.min(4, w), hpMul: 1 + 0.25 * w + 0.15 * Math.max(0, w - 3), dmgMul: mul, motes: mul };
}

export function runTokensChain({ rooms, bosses, won }) {
  const boss = 5 * bosses, win = won ? 3 : 0;
  return { total: rooms + boss + win, rooms, boss, win };
}
