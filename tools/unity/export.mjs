// What the Unity version (its own repository) takes from this game: node tools/unity/export.mjs <unity project folder>
//   Assets/Resources/rules.json      every number and text of the rules, so nothing is typed twice
//   Assets/Resources/*.bytes         the bodies modelled in Blender (assets/*.bin, as they are)
//   Assets/Tests/EditMode/golden.json  answers and recorded fights from this code; the C# port has to give the same
import { register } from "node:module";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
register("../../tests/stubs/hooks.mjs", import.meta.url);
const C = await import("../../src/core/combat.js"), H = await import("../../src/core/hearts.js"), L = await import("../../src/core/loot.js"), M = await import("../../src/core/meta.js");
const { createRng } = await import("../../src/core/rng.js"), { worldScale, runTokensChain } = await import("../../src/core/chain.js"), { generateFloor } = await import("../../src/core/floorgen.js");
const K = await import("../../src/core/collide.js"), A = await import("../../src/core/aim.js"), P = await import("../../src/core/heroPose.js"), { COLORS } = await import("../../src/core/colors.js");
const { createHero } = await import("../../src/game/hero.js"), { createEnemies } = await import("../../src/game/enemies.js");

const out = resolve(process.argv[2] ?? "../drift-anchor-unity"), kits = Object.values(C.KITS);
const plain = ({ apply, fits, ...rest }) => rest, byKit = (f) => Object.fromEntries(kits.map((k) => [k.id, f(k.id).map((x) => x.id)]));
const rules = {
  hero: C.HERO, clash: C.CLASH, dodge: C.DODGE, jump: C.JUMP, turns: C.TURNS, windup: C.WINDUP, bossGap: C.BOSS_GAP,
  kits: C.KITS, enemies: C.ENEMIES, elite: C.ELITE, bosses: C.BOSSES, baseStats: L.BASE_STATS,
  perks: L.PERKS.map(plain), perksFor: byKit(L.perksFor), boons: M.BOONS, boonsFor: byKit(M.boonsFor),
  moteDrops: M.MOTE_DROPS, roomClearMotes: M.ROOM_CLEAR_MOTES, altar: M.ALTAR, rarityPrice: M.RARITY_PRICE, maxBoons: M.MAX_BOONS, offers: M.OFFERS, favor: M.FAVOR, luckyFree: M.LUCKY_FREE,
  colors: COLORS,
};

const golden = {}, seeds = [1, 7, 42, 4294967295];
golden.rng = seeds.map((s) => { const r = createRng(s); return { seed: s, next: Array.from({ length: 6 }, () => r.next()), ints: Array.from({ length: 8 }, () => r.int(-3, 9)), shuffle: r.shuffle([0, 1, 2, 3, 4, 5, 6, 7]) }; });
golden.hitCost = [0, 1, 4, 5, 9, 12, 14.9, 15, 16, 20, 24, 25, 38].flatMap((d) => [false, true].map((t) => [d, t, H.hitCost(d, t), H.heartText(H.hitCost(d, t))]));
golden.halves = [[100, 100], [95, 100], [10, 80], [0, 80], [55, 120]].map(([hp, max]) => [hp, max, H.halvesUp(hp), H.heartHalves(hp, max)]);
golden.world = [0, 1, 2, 3, 4, 6, 11].map((w) => ({ w, ...worldScale(w) }));
golden.tokens = [[0, 0, false], [9, 1, false], [35, 5, true]].map(([rooms, bosses, won]) => [rooms, bosses, won, runTokensChain({ rooms, bosses, won }).total]);
golden.floors = seeds.flatMap((s) => [4, 6].map((n) => ({ seed: s, combat: n, ...generateFloor(createRng(s), { combatRooms: n }) })));
// Every perk at 1 and 3 stacks and every boon, for every hero, then everything at once.
golden.stats = kits.flatMap(({ id }) => {
  const perks = L.perksFor(id).map((p) => p.id), boons = M.boonsFor(id).map((b) => b.id), all = Object.fromEntries(perks.map((p) => [p, 2]));
  return [...perks.flatMap((p) => [[{ [p]: 1 }, []], [{ [p]: 3 }, []]]), ...boons.map((b) => [{}, [b]]), [all, boons]].map(([p, b]) => ({ kit: id, perks: p, boons: b, stats: L.computeStats(p, b, id) }));
});
golden.offers = seeds.flatMap((s) => ["wanderer", "arsonist"].map((kit) => ({ seed: s, kit, out: M.rollOffers(createRng(s), 3, [], { seer: 1 }, kit, { ward: 2 }) })));
golden.prices = L.PERKS.slice(0, 8).flatMap((p) => [[0, 1], [3, 2], [7, 3]].map(([bought, copies]) => [p.id, bought, copies, M.perkPrice(p.id, bought, copies)]));
{
  const r = createRng(5), f = () => r.next() * 20 - 10;
  golden.hitDamage = Array.from({ length: 60 }, (_, i) => { const s = { ...L.BASE_STATS, damageMul: 1 + r.next(), burnChance: 0.4, arcChance: 0.3, critChance: i % 3 ? 0.3 : 0, execMul: 0.4, lastStandMul: 0.3 }, ctx = { targetFrac: r.next(), last: i % 2 === 0 }, base = 5 + r.next() * 40; return { seed: i, base, s: [s.damageMul, s.critChance], ctx, out: C.hitDamage(base, s, createRng(i), ctx) }; });
  golden.inSwing = Array.from({ length: 80 }, () => { const h = { x: f(), z: f(), facing: f() }, t = { x: h.x + f() / 3, z: h.z + f() / 3 }, range = 1 + r.next() * 4, arc = r.next() * 360; return [h.x, h.z, h.facing, t.x, t.z, range, arc, C.inSwing(h, t, range, arc)]; });
  golden.behind = Array.from({ length: 40 }, () => { const h = { x: f(), z: f() }, e = { x: f(), z: f(), facing: f() }; return [h.x, h.z, e.x, e.z, e.facing, C.behind(h, e)]; });
  const solids = golden.solids = [{ x0: -1, x1: 1, z0: -1, z1: 1, wall: true }, { x0: 3, x1: 5, z0: -2, z1: -0.5, wall: false, h: 1.1 }, { x0: -6, x1: -5, z0: 1, z1: 4, wall: false, h: 0.9 }];
  const doors = golden.doors = [{ dir: "n", x: 0, z: -6, isOpen: false }, { dir: "e", x: 9, z: 0, isOpen: true }];
  golden.move = Array.from({ length: 80 }, (_, i) => { const o = { x: f() * 0.85, z: f() * 0.55, y: i % 4 ? 0 : 1.2 }, dx = f() / 4, dz = f() / 4, wallsOnly = i % 5 === 0, was = [o.x, o.z, o.y, dx, dz, wallsOnly]; K.moveCollide(o, dx, dz, 0.4, solids, doors, wallsOnly); return [...was, o.x, o.z, K.groundAt(o.x, o.z, o.y, solids)]; });
  golden.ray = Array.from({ length: 60 }, () => { const a = f(), x = f() * 0.8, z = f() * 0.5, y = 0.5 + r.next(); return [x, z, a, y, A.rayToWall(x, z, Math.sin(a), Math.cos(a), 14, solids, y)]; });
}

// The Wanderer's poses, in every action, in the air, hurt, falling and winning.
const flat = (q) => [q.y, q.lean, q.tilt, q.aimX, q.aimY, q.aimW, q.slide, q.pull, q.grab, q.alt, ...P.JOINTS.flatMap((j) => [q[j].x, q[j].y, q[j].z])];
golden.poses = [];
for (const [action, combos] of [["none", [0]], ["swing", [0, 1, 2]], ["airslash", [0]], ["dash", [0]], ["skill", [0]]]) for (const combo of combos) for (const p of [0, 0.15, 0.4, 0.6, 0.9, 1])
  for (const more of [{}, { speed: 1, phase: 2.1, turn: 1.5, push: 0.4 }, { air: 0.8, vy: 0.5 }, { air: 1, vy: -0.7, landT: 0.05 }, { hurtT: 0.1 }]) { const s = { kit: "wanderer", t: 1.3, action, combo, p, ...more }; golden.poses.push([s, flat(P.heroPose(s, P.createPose()))]); }
for (const p of [0, 0.3, 1]) for (const k of ["deathP", "victoryP"]) { const s = { kit: "wanderer", t: 2, [k]: p }; golden.poses.push([s, flat(P.heroPose(s, P.createPose()))]); }

// Whole fights, played by the real hero and the real knights: [seconds, stick, held, pressed] in turn, 60 steps a second.
const fx = new Proxy({}, { get: () => () => {} }), SIXTH = 6;
function fight({ seed, yaw = 0, perks = {}, boons = [], foes, steps, solids = [], at = [0, 3, Math.PI] }) {
  const real = Math.random, dice = createRng(seed), room = { solids, doors: [] }, cam = { yaw, firstPerson: false }, dealt = [], frames = [];
  Math.random = dice.next;
  try {
    const en = createEnemies({ add() {} }), h = createHero({ add() {}, remove() {} }, L.computeStats(perks, boons, "wanderer"), createRng(seed + 1), "wanderer"), damage = en.damage;
    en.onKill = (k) => { if (k.by === h) h.slain(k); };
    en.damage = (e, n, ...r) => { dealt.push([frame, n]); damage(e, n, ...r); };
    let frame = 0;
    h.reset({ x: at[0], z: at[1], facing: at[2] });
    if (boons.includes("second_anchor")) h.anchor = 1;
    for (const [x, z] of foes) en.spawn("knight", x, z);
    for (const [t, move = [0, 0], held = [], pressed = []] of steps) for (let i = 0; i < Math.round(t * 60); i++, frame++) {
      en.by = h; h.update(1 / 60, { move: { x: move[0], y: move[1] }, held: new Set(held), pressed: new Set(i ? [] : pressed) }, cam, room, en, fx); en.by = null;
      en.update(1 / 60, h, room, null, fx);
      if (frame % SIXTH === 0) frames.push([h.x, h.y, h.z, h.facing, h.hp, ["none", "swing", "airslash", "dash", "skill"].indexOf(h.anim.action), h.anim.combo, h.anim.p, ...en.list().flatMap((e) => [e.x, e.y, e.z, e.facing, e.hp, ["move", "windup", "recover"].indexOf(e.state)])]);
    }
  } finally { Math.random = real; }
  return { seed, yaw, perks, boons, foes, steps, solids, at, dealt, frames, pose: null };
}
const block = [{ x0: -3.6, x1: -2.4, z0: -0.6, z1: 0.6, wall: false, h: 1.1 }], ring = [[-2, 0], [2, 0], [0, -2.5], [3.5, 2]];
golden.fights = [
  fight({ seed: 3, foes: [[0, 1.2]], steps: [[3, [0, 0], ["attack"]]] }),
  fight({ seed: 4, foes: ring, steps: [[1, [0, 1]], [1.4, [0, 0], ["attack"]], [0.5, [1, 0], [], ["dash"]], [1.2, [0, 0], ["attack"], ["skill"]], [1, [-1, 0.2], [], ["jump"]], [2, [0, 0], ["attack"], ["skill2"]], [4, [0.3, -0.4], ["attack"]]] }),
  fight({ seed: 5, yaw: 0.8, foes: ring, solids: block, steps: [[1.6, [-0.8, 0.6]], [0.4, [-1, 0], [], ["jump"]], [0.7, [-1, 0], ["attack"]], [1, [0, 0], ["attack"], ["skill2"]], [8, [0, 0]], [1, [0, 0], [], ["skill"]]] }), // stands and is hit, down to nothing
  fight({ seed: 6, foes: [...ring, [-4, -3]], perks: { rift_wave: 2, wide_spin: 1, chain: 3, keen: 2, ember: 2, spite: 1, thick: 1, thread: 6, last_stand: 2, executioner: 1, reach: 1, coil: 2, quickstep: 2, iron_skin: 1 }, boons: ["riftstorm", "rift_wings"], steps: [[1.5, [0, 1], ["attack"]], [2, [0, 0], ["attack"], ["skill"]], [0.3, [0, 1], [], ["jump"]], [0.6, [0, 1], ["attack"], ["jump"]], [6, [0, 0], ["attack"], ["skill2"]]] }),
  fight({ seed: 8, foes: ring, boons: ["meteor_fall", "overcharge", "bulwark", "second_anchor", "thunder_rite", "twin_step"], steps: [[0.8, [0, 1], [], ["jump"]], [0.5, [0, 1], [], ["skill"]], [0.9, [0, 0], [], ["skill"]], [0.3, [1, 1], [], ["dash"]], [0.4, [-1, 0], [], ["dash"]], [9, [0, 0], [], ["skill2"]], [3, [0, 0], ["attack"]]] }),
];

const res = join(out, "Assets/Resources"), tests = join(out, "Assets/Tests/EditMode");
for (const d of [res, tests]) mkdirSync(d, { recursive: true });
writeFileSync(join(res, "rules.json"), JSON.stringify(rules, null, 1));
writeFileSync(join(tests, "golden.json"), JSON.stringify(golden));
for (const f of ["heroes", "enemies", "props"]) copyFileSync(new URL(`../../assets/${f}.bin`, import.meta.url), join(res, `${f}.bytes`));
console.log(`rules: ${kits.length} heroes, ${rules.perks.length} perks; fights: ${golden.fights.map((f) => `${f.frames.length} frames, ${f.dealt.length} hits, hero ${f.frames.at(-1)[4]} hp, ${(f.frames.at(-1).length - 8) / 6} left`).join(" | ")}`);
