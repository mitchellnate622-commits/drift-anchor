// Mob Info sheets: one entry per enemy kind. Pips are 1 to 5, set by hand from the combat numbers.
const KEEP = "The Ashen Keep", DEEP = "The Hollow Deep";
export const MOBS = {
  knight: { name: "Knight", world: KEEP, hp: 3, dmg: 3, spd: 2,
    lore: "Ash-forged sentries still marching their rounds, long after the keep fell into the Drift.",
    tips: ["It raises its blade before it swings: dash out, then strike back.", "Jump the swing."] },
  gargoyle: { name: "Gargoyle", world: KEEP, hp: 2, dmg: 2, spd: 4,
    lore: "Stone wardens that woke when the keep cracked open. They circle high, then dive.",
    tips: ["Ground swings miss it while it hovers: hit it as it swoops low, or air slash."] },
  archer: { name: "Archer", world: KEEP, hp: 2, dmg: 2, spd: 3,
    lore: "Hollow bowmen who keep their distance. A thin line shows where they aim.",
    tips: ["Sidestep when the aim line appears.", "Close the gap: it's frail up close."] },
  burrower: { name: "Burrower", world: DEEP, hp: 2, dmg: 3, spd: 3,
    lore: "Blind tunnelers of the Hollow Deep that hunt by the tremor of footsteps.",
    tips: ["A ring marks where it bursts out: step out of it or jump.", "It lingers a moment after it erupts: punish it then."] },
  shardling: { name: "Shardling", world: DEEP, hp: 2, dmg: 2, spd: 2,
    lore: "Living crystal that flings shards of itself in a fan.",
    tips: ["Its three shards spread out: move sideways, not back."] },
  bat: { name: "Bat", world: DEEP, hp: 1, dmg: 1, spd: 5,
    lore: "Rift-touched bats that come in threes and never fly straight.",
    tips: ["One hit each.", "An air slash catches them high."] },
  hollow_regent: { name: "The Hollow Regent", world: KEEP, hp: 5, dmg: 5, spd: 2,
    lore: "The keep's last ruler: an empty suit of armour that refuses to stop ruling. At half health it calls its knights.",
    tips: ["Jump its ground slam.", "Its sweep reaches far: back off or jump it."] },
  deep_maw: { name: "The Deep Maw", world: DEEP, hp: 5, dmg: 4, spd: 4,
    lore: "A great worm crowned in rift-crystal. It spits the crown's gems, and each slam into the stone cracks that crown open for a few heartbeats.",
    tips: ["While the crown is whole, hits barely scratch it: dodge the gems instead.", "Jump the shockwave, then strike its cracked head while it's stuck."] },
};
export const MOB_IDS = Object.keys(MOBS);

// Counts one defeat in book ({ kind: count }). True the first time: a new entry.
export function recordKill(book, kind) {
  if (!(kind in MOBS)) return false;
  book[kind] = (book[kind] ?? 0) + 1;
  return book[kind] === 1;
}
