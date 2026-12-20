export const HERO = { dashDist: 4, dashTime: 0.18, iframes: 0.25, dashCd: 2 };
// Jump: up at v m/s under gravity g (about 1.6 m high, 0.75 s in the air: clears the 1.1 m blocks with room). Attack in the air: one air slash per
// jump, a flat sweep that lunges forward (lunge m/s for lungeT s) and lifts the hero (vy at least lift); it hits
// fliers too (hits are judged flat).
// How high the feet must be to jump over an attack (m): the boss's ground slam, a gargoyle's low swoop, the boss's
// sweep, a knight's blade and an arrow (flying at 1.2 m). A single jump peaks at 1.6 m, above all of them.
export const DODGE = { slam: 0.4, swoop: 0.6, sweep: 0.9, blade: 1.1, arrow: 1.2 };
export const clears = (target, h) => (target.y ?? 0) > h;
// Ground attacks (slam, eruption, shockwave) travel along whatever the target stands on: height above floorY (the
// ground under its feet, kept by the hero), so standing on a boulder is no escape; a jump still is.
export const clearsGround = (target, h) => (target.y ?? 0) - (target.floorY ?? 0) > h;
export const JUMP = { v: 8.8, g: 24, air: { dmg: 20, range: 2.6, arc: 160, swing: 0.42, lunge: 6, lungeT: 0.22, lift: 3 } };
export const RIFT_BLADE = { combo: [10, 10, 18], swing: 0.45, comboWindow: 0.65, range: 2.2, arcDeg: 100, skill: { name: "Spin slash", dmg: 25, radius: 3, cd: 6 } };
export const ENEMIES = {
  knight: { hp: 40, dmg: 12, speed: 2.6, range: 1.6, windup: 0.5 },
  gargoyle: { hp: 25, dmg: 10, speed: 5, swoopCd: 2.5 },
  archer: { hp: 20, dmg: 8, arrowSpeed: 12, fireCd: 2, keepDist: 6 },
  // The Hollow Deep. A burrower tunnels under its target, warns (a ring) for `warn` s, erupts within `radius`, then
  // stays up (hittable) for `up` s. A shardling throws 3 shards `spread` degrees apart. Bats come 3 to a slot.
  burrower: { hp: 30, dmg: 14, speed: 3.4, warn: 0.8, radius: 1.0, up: 1.0, rest: 1.5 },
  shardling: { hp: 22, dmg: 7, shardSpeed: 10, fireCd: 2.4, keepDist: 6, spread: 15 },
  bat: { hp: 8, dmg: 6, speed: 6, swoopCd: 2.2 },
};
// Each world's boss. At summonAt of its health a boss calls `summon` slots of summonKind (a bat slot is 3 bats).
// The Deep Maw: burrows (chase s), erupts under a hero after a ring (warn s), stays up (up s, the only time it can
// be hit) and spits a shard spread, then dives in an arc and sends a shockwave ring along the floor (jump it).
export const BOSSES = {
  hollow_regent: { id: "hollow_regent", name: "The Hollow Regent", hp: 600, slam: { dmg: 20, radius: 3.5, cd: 4 }, sweep: { dmg: 15, range: 5, cd: 6 }, summonAt: 0.5, summon: 2, summonKind: "knight" },
  deep_maw: { id: "deep_maw", name: "The Deep Maw", hp: 600, chase: 2.6, speed: 5, erupt: { dmg: 22, radius: 1.6, warn: 1.0 }, up: 2.4,
    spit: { n: 5, spread: 40, dmg: 8, speed: 10 }, dive: { time: 1.3, height: 4, dmg: 18, ring: 6, speed: 7 }, summonAt: 0.5, summon: 2, summonKind: "bat" },
};
export const BOSS = BOSSES.hollow_regent; // the keep's (older callers)
export const isBoss = (kind) => kind in BOSSES;

export function hitDamage(base, stats, rng) {
  const dmg = Math.max(1, Math.round(base * stats.damageMul));
  const burn = rng.next() < stats.burnChance; // both rolls always consumed
  const arc = rng.next() < stats.arcChance;
  return { dmg, burn, arc };
}

export function takeDamage(hp, dmg, stats, invulnerable) {
  if (invulnerable) return hp;
  return Math.max(0, hp - Math.round(dmg * stats.damageTakenMul));
}

export function inSwing(hero, target, range, arcDeg) {
  const dx = target.x - hero.x, dz = target.z - hero.z;
  const d = Math.hypot(dx, dz);
  if (d > range) return false;
  if (d === 0) return true;
  const cos = (dx * Math.sin(hero.facing) + dz * Math.cos(hero.facing)) / d;
  return Math.acos(Math.min(1, Math.max(-1, cos))) <= (arcDeg / 2) * Math.PI / 180 + 1e-9;
}
