export const UNLOCKS = [
  { id: "vitality", name: "Vitality", cost: 30 },
  { id: "second_dash", name: "Second dash", cost: 60 },
  { id: "deep_pool", name: "Deep pool", cost: 45 },
];

export const MOTE_DROPS = { knight: 3, gargoyle: 2, archer: 2, boss: 40 };

export function buy(save, id) {
  const u = UNLOCKS.find((x) => x.id === id);
  if (!u || save.unlocks.includes(id) || save.motes < u.cost) return { ok: false, save };
  return { ok: true, save: { ...save, motes: save.motes - u.cost, unlocks: [...save.unlocks, id] } };
}
