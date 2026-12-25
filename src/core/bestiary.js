import { ENEMIES, BOSSES, KITS } from "./combat.js";
import { hitCost, heartText } from "./hearts.js";

const H = (dmg) => heartText(hitCost(dmg)); // a blow in the first world, in hearts

// Mob Info sheets: one entry per enemy kind. dmg and spd are plain words written from the combat numbers (the hero
// runs 5 m/s); health and what a blow costs come straight from the numbers.
const KEEP = "The Ashen Keep", DEEP = "The Hollow Deep", RUIN = "The Verdant Ruin", CITY = "The Neon Sprawl", FALLEN = "Apocalypse";
export const MOBS = {
  knight: { name: "Knight", world: KEEP, dmg: `${H(12)} per sword swing, ${H(18)} for a heavy one`, spd: "Slower than you",
    lore: "Ash-forged sentries still marching their rounds, long after the keep fell into the Drift.",
    tips: ["It raises its blade before it swings: dash out, then strike back.", "Jump the swing.", "A long wind-up is a heavy blow: walk round it or dash through."] },
  gargoyle: { name: "Gargoyle", world: KEEP, dmg: `${H(10)} per swoop`, spd: "Slower than you while it circles, much faster when it swoops",
    lore: "Stone wardens that woke when the keep cracked open. They circle high, then dive.",
    tips: ["Ground swings miss it while it hovers: hit it as it swoops low, or air slash."] },
  archer: { name: "Archer", world: KEEP, dmg: `${H(8)} per arrow`, spd: "Slower than you, and it backs away to keep its distance",
    lore: "Hollow bowmen who keep their distance. A thin line shows where they aim.",
    tips: ["Sidestep when the aim line appears.", "Close the gap: it's frail up close.", "It aims ahead of you when you run: change direction."] },
  burrower: { name: "Burrower", world: DEEP, dmg: `${H(14)} when it bursts out under you`, spd: "Slower than you, even underground",
    lore: "Blind tunnelers of the Hollow Deep that hunt by the tremor of footsteps.",
    tips: ["A ring marks where it bursts out: step out of it or jump.", "It lingers a moment after it erupts: punish it then."] },
  shardling: { name: "Shardling", world: DEEP, dmg: `${H(7)} per shard, 3 shards at a time`, spd: "Much slower than you",
    lore: "Living crystal that flings shards of itself in a fan.",
    tips: ["Its three shards spread out: move sideways, not back.", "Every other time it fires three in a row at where you are running: turn."] },
  bat: { name: "Bat", world: DEEP, dmg: `${H(6)} per swoop`, spd: "Slower than you while it flutters, much faster when it swoops",
    lore: "Rift-touched bats that come in threes and never fly straight.",
    tips: ["One hit each.", "An air slash catches them high."] },
  hollow_regent: { name: "The Hollow Regent", world: KEEP, dmg: `${H(20)} per ground slam or heavy blade, ${H(12)} per quick one`, spd: "Much slower than you",
    lore: "The keep's last ruler: an empty suit of armour that refuses to stop ruling. At half health it calls its knights.",
    tips: ["Jump its ground slam.", "Its sweep reaches far: back off or jump it.", "Three cuts in a row, the last one slow: strike back after it.", "After half its health blades rain down where you are heading: keep turning."] },
  deep_maw: { name: "The Deep Maw", world: DEEP, dmg: `${H(8)} per gem, ${H(22)} for its eruption, shockwave or bite`, spd: "As fast as you while it tunnels",
    lore: "A great worm crowned in rift-crystal. It spits the crown's gems, and each slam into the stone cracks that crown open for a few heartbeats.",
    tips: ["While the crown is whole, hits barely scratch it: dodge the gems instead.", "Stand close and it rears to bite: jump it.", "Jump the shockwave, then strike its cracked head while it's stuck."] },
  goblin: { name: "Goblin", world: RUIN, dmg: `${H(8)} per stab`, spd: "A little slower than you, and it runs off after each stab",
    lore: "Ruin scavengers who strip the old temples bare. They never come alone and never stay to fight fair.",
    tips: ["It runs off after every stab: chase it down, or let it come back to you.", "Jump the stab.", "It sees a swing coming and hops back, then can't for a few seconds."] },
  mage: { name: "Ruin Mage", world: RUIN, dmg: `${H(10)} per orb or rune`, spd: "Much slower than you, but it blinks away when you get close",
    lore: "Hermits who drank too long from the ruin's wells. Their orbs drift after you like curious fireflies.",
    tips: ["The orb turns slowly: sidestep late, not early.", "A ring under you is its rune: step out or jump.", "It blinks once, then can't for a few seconds: close in again."] },
  golem: { name: "Stone Golem", world: RUIN, dmg: `${H(16)} when it slams, ${H(14)} per punch`, spd: "Much slower than you, and slow to turn",
    lore: "A temple wall that got up and walked. The rune on its chest still guards the front.",
    tips: ["Its front takes half damage: hit it from behind or the sides.", "A ring marks its slam: step out or jump.", "It punches after a slam. Stunned, its front is open too."] },
  beetle: { name: "Thorn Beetle", world: RUIN, dmg: `${H(6)} per dive`, spd: "About as fast as you, much faster when it dives",
    lore: "They nest in the ruin's rafters, and the ruin has no rafters left. So now they nest in the air.",
    tips: ["Each dives twice in a row, there and back: don't stop after the first.", "Ground swings miss it while it hovers: hit it as it dives, or air slash.", "They come in threes."] },
  goblin_king: { name: "Gnash, the Goblin King", world: RUIN, dmg: `${H(9)} per cut or bomb, ${H(18)} for a heavy blow`, spd: "Nearly as fast as you",
    lore: "He found a crown in the ruin and nobody was left to say it wasn't his. At half health he calls the goblins who believed him.",
    tips: ["His spin leaves him dizzy: run from it, then hit back.", "Gone in smoke? He comes out behind you. Dash or jump at once.", "Step aside when he rushes: into a wall, he dazes himself.", "A ring marks where each bomb lands. After half his health he throws three."] },
  ganger: { name: "Street Blade", world: CITY, dmg: `${H(13)} per dash`, spd: "A little slower than you, far faster when it dashes",
    lore: "Runners who sold their legs for quicker ones, then their patience for a sharper blade.",
    tips: ["A lit line shows where it will dash: step off it, or jump.", "Now and then it dashes straight back: wait for the second line.", "It rests after a dash. That's your turn."] },
  gunner: { name: "Chrome Gunner", world: CITY, dmg: `${H(6)} per burst that catches you`, spd: "Much slower than you",
    lore: "Hired by nobody in particular. The gun decides who to point at.",
    tips: ["A red line means it's taking aim.", "Its burst sweeps across you, once from each side: jump it, or run through the gap behind the bullets.", "Up close, or stunned, it can't finish aiming."] },
  drone: { name: "Skyeye Drone", world: CITY, dmg: `${H(9)} per beam`, spd: "Slower than you",
    lore: "They used to deliver parcels. Now they deliver warnings, once.",
    tips: ["Leave the lit line before it fires.", "It sinks low to cool off after each beam: hit it then.", "Up high, only shots and air slashes reach it."] },
  riot: { name: "Riot Unit", world: CITY, dmg: `${H(15)} per charge`, spd: "Much slower than you, and slow to turn",
    lore: "Peacekeepers. The peace left years ago and nobody told them.",
    tips: ["Its shield takes every hit from the front: get behind it.", "Or break the shield: 40 damage does it, and it stands dazed.", "Its charge runs down a lit line: step aside and strike its back."] },
  zero_day: { name: "Zero-Day, the Last Upgrade", world: CITY, dmg: `${H(20)} for its heavy cut, landing or laser, ${H(12)} for the rest`, spd: "Slower than you, until it flash steps",
    lore: "It traded one part of itself at a time for something better. Somewhere along the way there was no one left to say stop.",
    tips: ["Lit lines on the floor are its flash steps, three in a row: off the line, or jump.", "The laser starts at one side of you and sweeps across: jump as it reaches you. Then it overheats: strike.", "Missile rings follow where you are heading: keep turning.", "After half its health it calls drones, and the laser comes back the other way."] },
  husk: { name: "Husk", world: FALLEN, dmg: `${H(10)} per grab`, spd: "Nearly as fast as you, faster when it springs",
    lore: "Somebody's neighbour, once. The fungus kept the legs and threw away the rest.",
    tips: ["They come in pairs: don't let one hold your eye while the other runs in.", "It pulls both arms back, then springs: step aside or jump.", "It stumbles after a grab. That's your turn."] },
  listener: { name: "Listener", world: FALLEN, dmg: `${H(22)} per blow`, spd: "Barely moves, until it hears you: then faster than you",
    lore: "The caps grew over its eyes years ago. It has had a long time to practise hearing.",
    tips: ["It can't see. Stand still and it walks right past you.", "Running, jumping and attacking all make noise within 10 m.", "It strikes where it heard you, not where you are: make a sound, then move and stop."] },
  puffer: { name: "Puffer", world: FALLEN, dmg: `${H(12)} per sac, ${H(10)} for standing in a cloud`, spd: "Much slower than you",
    lore: "It never bites anyone. It only wants to share.",
    tips: ["A ring marks where the sac lands. The cloud it leaves stays a while: fight somewhere else.", "It bursts into a cloud when it falls: hit, then step back."] },
  scavenger: { name: "Scavenger", world: FALLEN, dmg: `${H(15)} per shot`, spd: "Slower than you, and it backs away",
    lore: "Not infected. Just out of patience, and down to counting bullets.",
    tips: ["The red line follows you while it aims: sidestep as it fires.", "Get close or stun it, and it can't finish aiming.", "One shot, then a long reload."] },
  first_host: { name: "The First Host", world: FALLEN, dmg: `${H(24)} for its heaviest blow, landing or charge, ${H(14)} for the rest`, spd: "Much slower than you, until it charges",
    lore: "The first bed in the first ward on the first night. It never left the city. The city grew around it.",
    tips: ["Stand near a wall when it charges, then step aside: it dazes itself.", "Its third blow is slow and huge: walk behind it.", "Its sacs leave clouds: keep some clean floor to fight on.", "After half its health it calls husks, and spores push up through the street."] },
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
