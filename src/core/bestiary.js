import { ENEMIES, BOSSES, KITS } from "./combat.js";

// Mob Info sheets: one entry per enemy kind. dmg and spd are plain words written from the combat numbers (the hero
// runs 5 m/s); health comes straight from combat.js.
const KEEP = "The Ashen Keep", DEEP = "The Hollow Deep", RUIN = "The Verdant Ruin";
export const MOBS = {
  knight: { name: "Knight", world: KEEP, dmg: "12 per sword swing, 18 for a heavy one", spd: "Slower than you",
    lore: "Ash-forged sentries still marching their rounds, long after the keep fell into the Drift.",
    tips: ["It raises its blade before it swings: dash out, then strike back.", "Jump the swing.", "A long wind-up is a heavy blow: counter that one, and your answer hits half again as hard."] },
  gargoyle: { name: "Gargoyle", world: KEEP, dmg: "10 per swoop", spd: "Slower than you while it circles, much faster when it swoops",
    lore: "Stone wardens that woke when the keep cracked open. They circle high, then dive.",
    tips: ["Ground swings miss it while it hovers: hit it as it swoops low, or air slash."] },
  archer: { name: "Archer", world: KEEP, dmg: "8 per arrow", spd: "Slower than you, and it backs away to keep its distance",
    lore: "Hollow bowmen who keep their distance. A thin line shows where they aim.",
    tips: ["Sidestep when the aim line appears.", "Close the gap: it's frail up close.", "It aims ahead of you when you run: change direction."] },
  burrower: { name: "Burrower", world: DEEP, dmg: "14 when it bursts out under you", spd: "Slower than you, even underground",
    lore: "Blind tunnelers of the Hollow Deep that hunt by the tremor of footsteps.",
    tips: ["A ring marks where it bursts out: step out of it or jump.", "It lingers a moment after it erupts: punish it then."] },
  shardling: { name: "Shardling", world: DEEP, dmg: "7 per shard, 3 shards at a time", spd: "Much slower than you",
    lore: "Living crystal that flings shards of itself in a fan.",
    tips: ["Its three shards spread out: move sideways, not back.", "Every other time it fires three in a row at where you are running: turn."] },
  bat: { name: "Bat", world: DEEP, dmg: "6 per swoop", spd: "Slower than you while it flutters, much faster when it swoops",
    lore: "Rift-touched bats that come in threes and never fly straight.",
    tips: ["One hit each.", "An air slash catches them high."] },
  hollow_regent: { name: "The Hollow Regent", world: KEEP, dmg: "20 per ground slam, 12 to 18 per blade", spd: "Much slower than you",
    lore: "The keep's last ruler: an empty suit of armour that refuses to stop ruling. At half health it calls its knights.",
    tips: ["Jump its ground slam.", "Its sweep reaches far: back off or jump it.", "Three cuts in a row: counter all three and it breaks open.", "After half its health blades rain down where you are heading: keep turning."] },
  deep_maw: { name: "The Deep Maw", world: DEEP, dmg: "8 per gem, 22 when it erupts, 18 from its shockwave, 16 per bite", spd: "As fast as you while it tunnels",
    lore: "A great worm crowned in rift-crystal. It spits the crown's gems, and each slam into the stone cracks that crown open for a few heartbeats.",
    tips: ["While the crown is whole, hits barely scratch it: dodge the gems instead.", "Stand close and it bites: counter that and its crown cracks.", "Jump the shockwave, then strike its cracked head while it's stuck."] },
  goblin: { name: "Goblin", world: RUIN, dmg: "8 per stab", spd: "A little slower than you, and it runs off after each stab",
    lore: "Ruin scavengers who strip the old temples bare. They never come alone and never stay to fight fair.",
    tips: ["It runs off after every stab: chase it down, or let it come back to you.", "Jump the stab.", "It sees a swing coming and hops back, then can't for a few seconds."] },
  mage: { name: "Ruin Mage", world: RUIN, dmg: "10 per orb, 12 per rune", spd: "Much slower than you, but it blinks away when you get close",
    lore: "Hermits who drank too long from the ruin's wells. Their orbs drift after you like curious fireflies.",
    tips: ["The orb turns slowly: sidestep late, not early.", "A ring under you is its rune: step out or jump.", "It blinks once, then can't for a few seconds: close in again."] },
  golem: { name: "Stone Golem", world: RUIN, dmg: "16 when it slams, 14 per punch", spd: "Much slower than you, and slow to turn",
    lore: "A temple wall that got up and walked. The rune on its chest still guards the front.",
    tips: ["Its front takes half damage: hit it from behind or the sides.", "A ring marks its slam: step out or jump.", "It punches after a slam: counter that and its front opens."] },
  beetle: { name: "Thorn Beetle", world: RUIN, dmg: "5 per nip", spd: "A little slower than you, zigzagging",
    lore: "Glossy beetles that nest in the ruin's roots and swarm anything warm.",
    tips: ["They come in threes: a spin or sweep takes them all.", "It rears up before it nips."] },
  goblin_king: { name: "Gnash, the Goblin King", world: RUIN, dmg: "9 to 11 per cut, 18 for the heavy one, 14 per bomb", spd: "Nearly as fast as you",
    lore: "He found a crown in the ruin and nobody was left to say it wasn't his. At half health he calls the goblins who believed him.",
    tips: ["His spin leaves him dizzy: run from it, then hit back.", "Gone in smoke? He comes out behind you. Turn round and counter.", "Step aside when he rushes: into a wall, he dazes himself.", "A ring marks where each bomb lands. After half his health he throws three."] },
};
export const MOB_IDS = Object.keys(MOBS);
export const mobHp = (kind) => (BOSSES[kind] ?? ENEMIES[kind]).hp;
export const mobHits = (kind, kit = KITS.wanderer) => Math.ceil(mobHp(kind) / (kit.melee?.combo[0] ?? kit.shot.dmg)); // the hero's plain first hits, no perks

// Counts one defeat in book ({ kind: count }). True the first time: a new entry.
export function recordKill(book, kind) {
  if (!(kind in MOBS)) return false;
  book[kind] = (book[kind] ?? 0) + 1;
  return book[kind] === 1;
}
