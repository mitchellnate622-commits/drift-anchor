// What the Unity version (its own repository) takes from this game: node tools/unity/export.mjs <unity project folder>
//   Assets/Resources/rules.json      every number and text of the rules, so nothing is typed twice
//   Assets/Resources/*.bytes         the bodies modelled in Blender (assets/*.bin, as they are)
//   Assets/Tests/EditMode/golden.json  answers and recorded fights from this code; the C# port has to give the same
import { register } from "node:module";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
register("../../tests/stubs/hooks.mjs", import.meta.url);
// game/projectiles.js draws with three.js: here everything it draws with is one object that does nothing.
const source = (f) => readFileSync(new URL(`../../src/${f}`, import.meta.url), "utf8");
const names = ["mergeGeometries", "place", "toonMaterial", ...new Set([...source("game/projectiles.js").matchAll(/THREE\.(\w+)/g)].map((m) => m[1]))];
const nothing = "data:text/javascript," + encodeURIComponent(`const any = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === "then" ? undefined : any), set: () => true, apply: () => any, construct: () => any });` + names.map((n) => `export const ${n} = any;`).join(""));
register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, next) { return (c.parentURL ?? "").endsWith("/src/game/projectiles.js") && ["three", "../world/merge.js", "../render/toon.js"].includes(s) ? { url: ${JSON.stringify(nothing)}, shortCircuit: true } : next(s, c); }`), import.meta.url);
const C = await import("../../src/core/combat.js"), H = await import("../../src/core/hearts.js"), L = await import("../../src/core/loot.js"), M = await import("../../src/core/meta.js");
const { createRng } = await import("../../src/core/rng.js"), { worldScale, runTokensChain } = await import("../../src/core/chain.js"), { generateFloor } = await import("../../src/core/floorgen.js");
const K = await import("../../src/core/collide.js"), A = await import("../../src/core/aim.js"), P = await import("../../src/core/heroPose.js"), { COLORS } = await import("../../src/core/colors.js"), { MOBS } = await import("../../src/core/bestiary.js");
const { createHero } = await import("../../src/game/hero.js"), { createEnemies } = await import("../../src/game/enemies.js");
const { createProjectiles } = await import("../../src/game/projectiles.js"), { createRun } = await import("../../src/game/run.js");
// The worlds' files need three.js too, so their names, enemies and words are read from the text.
const worlds = ["medieval", "caves", "ruin", "neon", "apocalypse"].map((id) => {
  const t = source(`world/${id}.js`).slice(source(`world/${id}.js`).search(/^export const [A-Z]+ = \{/m)), field = (k, re) => new Function(`return ${t.match(new RegExp(`^  ${k}: (${re}),$`, "m"))[1]}`)();
  return { id, name: field("name", '".*"'), boss: field("boss", '".*"'), win: field("win", '".*"'), enemies: field("enemies", "\\[.*\\]"), intro: field("intro", "\\[[^\\]]*\\]") };
});

const out = resolve(process.argv[2] ?? "../drift-anchor-unity"), kits = Object.values(C.KITS);
const plain = ({ apply, fits, ...rest }) => rest, byKit = (f) => Object.fromEntries(kits.map((k) => [k.id, f(k.id).map((x) => x.id)]));
const rules = {
  hero: C.HERO, clash: C.CLASH, dodge: C.DODGE, jump: C.JUMP, turns: C.TURNS, windup: C.WINDUP, bossGap: C.BOSS_GAP,
  kits: C.KITS, enemies: C.ENEMIES, elite: C.ELITE, bosses: C.BOSSES, baseStats: L.BASE_STATS,
  perks: L.PERKS.map(plain), perksFor: byKit(L.perksFor), boons: M.BOONS, boonsFor: byKit(M.boonsFor),
  moteDrops: M.MOTE_DROPS, roomClearMotes: M.ROOM_CLEAR_MOTES, altar: M.ALTAR, rarityPrice: M.RARITY_PRICE, maxBoons: M.MAX_BOONS, offers: M.OFFERS, favor: M.FAVOR, luckyFree: M.LUCKY_FREE,
  colors: COLORS, mobs: MOBS, worlds,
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

// Every enemy and boss against a hero who can't fall: where everything is, what it is doing and every blow struck.
golden.states = ["move", "windup", "recover", "swoop", "warn", "erupt", "up", "bite", "dive", "shock", "stuck", "flee", "punch", "punched", "lunge", "aim", "burst", "strike", "step", "slam", "sweep"];
const ghosts = () => { const list = []; return { list: () => list, spawn(x, z, f) { if (list.length >= 4) list.shift(); list.push({ x, z, f, facing: f, t: 2, dead: false, decoy: true, hit() {} }); }, update(dt) { for (let i = list.length - 1; i >= 0; i--) if ((list[i].t -= dt) <= 0) list.splice(i, 1); }, clear() { list.length = 0; } }; };
const ROUTINE = [[1, [0, 1]], [2, [0, 0], ["attack"]], [0.4, [1, 0], [], ["dash"]], [1, [-0.6, 0.5], ["attack"], ["skill"]], [0.8, [0, -1], [], ["jump"]], [1.5, [0, 0], ["attack"], ["skill2"]], [3], [0.7, [0.9, 0.2]], [2, [0.3, -0.4], ["attack"]]];
function brawl(kind, seed, { elite = null, n = 3, rounds = 1, hp = 1, boons = [], solids = [] } = {}) {
  const real = Math.random, dice = createRng(seed), room = { solids, doors: [] }, cam = { yaw: 0.4, firstPerson: false }, struck = [], frames = [];
  Math.random = dice.next;
  try {
    const en = createEnemies({ add() {} }), shots = createProjectiles({ add() {} }, 96), dec = ghosts(), h = createHero({ add() {}, remove() {} }, L.computeStats({}, boons, "wanderer"), createRng(seed + 1), "wanderer"), hit = h.hit;
    let frame = 0;
    h.hit = (d, from) => { struck.push([frame, d]); return hit(d, from); };
    h.onEcho = (x, z, f) => dec.spawn(x, z, f);
    h.reset({ x: 0, z: 3, facing: Math.PI }); h.god = true;
    for (let i = 0; i < n; i++) en.spawn(kind, [-2, 2.5, 0][i], [-1, -2, -3.5][i], i ? null : elite).hp *= hp; // hp: a boss starts just above its second half
    for (let r = 0; r < rounds; r++) for (const [t, move = [0, 0], held = [], pressed = []] of ROUTINE) for (let i = 0; i < Math.round(t * 60); i++, frame++) {
      en.by = h; h.update(1 / 60, { move: { x: move[0], y: move[1] }, held: new Set(held), pressed: new Set(i ? [] : pressed) }, cam, room, en, fx); en.by = null;
      dec.update(1 / 60); en.update(1 / 60, h, room, shots, fx, dec); shots.update(1 / 60, h, en, room);
      if (frame % 10 === 0) frames.push([h.x, h.y, h.z, shots.active, ...en.list().flatMap((e) => [e.x, e.y, e.z, e.facing, e.hp, golden.states.indexOf(e.state), e.act, e.actP, e.walkPh ?? 0])].map((v) => +(+v).toFixed(7)));
    }
  } finally { Math.random = real; }
  return { kind, seed, elite, n, rounds, hp, boons, solids, struck, frames };
}
golden.routine = ROUTINE;
const twists = Object.keys(C.ELITE.colors);
golden.brawls = [...Object.keys(C.ENEMIES).map((k, i) => brawl(k, 20 + i, { elite: twists[i % 4], boons: i % 3 ? [] : ["echo_step"], solids: i % 2 ? block : [] })), ...Object.keys(C.BOSSES).map((k, i) => brawl(k, 70 + i, { n: 1, rounds: 5, hp: 0.55, solids: i % 2 ? block : [] }))];

// Whole runs, by a player who clears each room at a blow: rooms, who waits in them, Motes, the shop, rewards and the next world.
function journey({ seed, chain, boons = [], endless = false, ticks }) {
  const real = Math.random; Math.random = createRng(seed + 9).next;
  try {
    const log = [], h = createHero({ add() {}, remove() {} }, L.computeStats({}, boons, "wanderer"), createRng(seed + 2), "wanderer"), en = createEnemies({ add() {} }), end = [];
    h.reset({ x: 0, z: 3, facing: Math.PI }); h.god = true;
    const kit = { group: { add() {} }, enemies: en, fx, projectiles: createProjectiles({ add() {} }, 96), decoys: ghosts() }, run = createRun({ seed, def: chain[0], worlds: chain, hero: h, kits: [kit], quality: "high", boons, endless });
    run.on("end", (e) => end.push(e.won, e.tokens.total));
    let was = "";
    const note = () => { const line = [run.state, run.worldIndex, run.roomId, run.motesEarned, run.kills, run.perksBought, run.offers.join(), en.list().filter((e) => e.alive).map((e) => `${e.kind}:${e.elite ?? ""}:${e.maxHp}`).join(), h.stats.maxHp, end.join()].join("|"); if (line !== was) log.push(was = line); };
    const route = () => { // the first step to the nearest room not seen yet; the boss last, never by way of a shrine
      for (const boss of [false, true]) {
        const from = new Map([[run.roomId, null]]), queue = [run.roomId];
        while (queue.length) {
          const id = queue.shift(), room = run.rooms[id];
          if (id !== run.roomId && !run.visited.has(id)) { let at = id, step = null; while (from.get(at)) { step = from.get(at)[1]; at = from.get(at)[0]; } return step; }
          for (const [d, n] of Object.entries(room.doors)) if (!from.has(n) && run.rooms[n].type !== "shrine" && (boss || run.rooms[n].type !== "boss")) { from.set(n, [id, d]); queue.push(n); }
        }
      }
      return null;
    };
    for (let i = 0; i < ticks && run.state !== "victory"; i++) {
      run.update(1 / 30, { move: { x: 0, y: 0 }, held: new Set(), pressed: new Set() }, { yaw: 0, firstPerson: false }); note();
      if (run.riftOpen) { const me = run.players[0]; if (me.reward) run.pickReward(me, me.reward[1]); run.favor(me, "whetstone"); h.place(i % 2 ? 5 : 0, 0, 0); note(); }
      else if (run.state === "fight" || run.state === "boss") { const e = i % 3 ? null : en.list().find((q) => q.alive); if (e) { en.by = h; en.kill(e); en.by = null; } note(); }
      else if (run.state === "clear") { if (run.buy(i % 3)) note(); else if (i % 7 === 0 && run.reroll()) note(); const d = route(); if (d) run.enterDoor(d); note(); }
    }
    return { seed, chain: chain.map((d) => d.id), boons, endless, ticks, log };
  } finally { Math.random = real; }
}
golden.journeys = [journey({ seed: 11, chain: worlds.slice(0, 2), ticks: 4000 }), journey({ seed: 5, chain: worlds, boons: ["lucky_coin", "reaper"], endless: true, ticks: 6000 })];

const res = join(out, "Assets/Resources"), tests = join(out, "Assets/Tests/EditMode");
for (const d of [res, tests]) mkdirSync(d, { recursive: true });
writeFileSync(join(res, "rules.json"), JSON.stringify(rules, null, 1));
writeFileSync(join(tests, "golden.json"), JSON.stringify(golden));
for (const f of ["heroes", "enemies", "props"]) copyFileSync(new URL(`../../assets/${f}.bin`, import.meta.url), join(res, `${f}.bytes`));
console.log(`rules: ${kits.length} heroes, ${rules.perks.length} perks; fights: ${golden.fights.map((f) => `${f.frames.length} frames, ${f.dealt.length} hits, hero ${f.frames.at(-1)[4]} hp, ${(f.frames.at(-1).length - 8) / 6} left`).join(" | ")}`);
console.log(`brawls: ${golden.brawls.map((b) => `${b.kind} ${b.struck.length}`).join(", ")}`);
console.log(`runs: ${golden.journeys.map((j) => `${j.log.length} notes, last: ${j.log.at(-1).slice(0, 60)}`).join(" / ")}`);
