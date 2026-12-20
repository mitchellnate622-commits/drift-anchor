// Chained worlds, pure: the order a run visits worlds in, how much harder each later world is, and its tokens.

// A shuffle of ids from the run's rng; a valid `first` leads (test-only ?world=), the rest stay shuffled.
export function worldOrder(rng, ids, first = null) {
  const rest = rng.shuffle(ids.filter((id) => id !== first));
  return ids.includes(first) ? [first, ...rest] : rest;
}

// World index w (0-based): +w enemies per fight room and +25% health per world after the first.
export const worldScale = (w) => ({ extra: w, hpMul: 1 + 0.25 * w });

export function runTokensChain({ rooms, bosses, won }) {
  const boss = 5 * bosses, win = won ? 3 : 0;
  return { total: rooms + boss + win, rooms, boss, win };
}
