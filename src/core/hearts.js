// Health shown as hearts (display only: damage stays in health points).
export const HEART = 20;

// One entry per heart (the last may be a partial container when maxHp is off the 20 grid), each 0..4 quarters
// filled. A part-full heart rounds up, so a living hero never shows an empty row.
export function heartQuarters(hp, maxHp) {
  const n = Math.ceil(maxHp / HEART), h = Math.max(0, Math.min(maxHp, hp)), out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.ceil(Math.max(0, Math.min(HEART, h - i * HEART)) / (HEART / 4));
  return out;
}
