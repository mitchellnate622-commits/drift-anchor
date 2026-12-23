// Chained worlds, pure: the order a run visits worlds in, how much harder each later world is, and its tokens.

// The worlds in their fixed order (the player's rule: Keep, Hollow Deep, Verdant Ruin, then whatever comes next);
// a valid `first` leads instead (test-only ?world=), the rest keep their order.
export function worldOrder(ids, first = null) {
  const rest = ids.filter((id) => id !== first);
  return ids.includes(first) ? [first, ...rest] : rest;
}

// World index w (0-based): +w enemies per fight room (4 at most), +25% health and +15% Motes per world after the first.
// Health grows by a fixed step, as the perks' damage does: compounding, bosses outgrew any build. Past the fourth world
// (Endless only) that step is +40%, and enemies deal 15% more a world.
export function worldScale(w) {
  const deep = Math.max(0, w - 3);
  return { extra: Math.min(4, w), hpMul: 1 + 0.25 * w + 0.15 * deep, dmgMul: 1 + 0.15 * deep, motes: 1 + 0.15 * w };
}

export function runTokensChain({ rooms, bosses, won }) {
  const boss = 5 * bosses, win = won ? 3 : 0;
  return { total: rooms + boss + win, rooms, boss, win };
}
