// Health is hearts. In numbers a heart is HEART points and everything a hero loses or gets back is whole halves.
export const HEART = 20, HALF = HEART / 2;
export const MERCY = 0.7; // s nothing can hurt a hero after a hit

// What a blow of dmg points costs: to the nearest half, never less than one. thick: a big hit costs half a heart less.
export const hitCost = (dmg, thick = false) => { const n = Math.max(1, Math.round(dmg / HALF)); return (thick && n > 1 ? n - 1 : n) * HALF; };
export const halvesUp = (hp) => Math.ceil(hp / HALF) * HALF; // rounded up to half a heart

// One entry per heart: 0 empty, 1 half, 2 full. A living hero never shows an empty row.
export const heartHalves = (hp, maxHp) => Array.from({ length: Math.ceil(maxHp / HEART) }, (_, i) => Math.ceil(Math.max(0, Math.min(HEART, hp - i * HEART)) / HALF));

export const heartText = (hp) => { // "half a heart", "1 heart", "2\u00bd hearts"
  const n = Math.floor(hp / HEART), half = hp % HEART > 0;
  return !n && half ? "half a heart" : `${n}${half ? "\u00bd" : ""} heart${n === 1 && !half ? "" : "s"}`;
};
