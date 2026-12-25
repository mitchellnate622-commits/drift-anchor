import { generateFloor } from "../core/floorgen.js";
import { createRng } from "../core/rng.js";
import { computeStats } from "../core/loot.js";
import { ROOM_CLEAR_MOTES, ALTAR, OFFERS, LUCKY_FREE, cacheMotes, moteDrop, perkPrice, copiesOf, rerollCost, rollOffers } from "../core/meta.js";
import { PERKS, perksFor } from "../core/loot.js";
import { BOSSES, ELITE, isBoss, eliteRoll } from "../core/combat.js";
import { buildRoom } from "../world/room.js";
import { coopScale, reviveStep, REVIVE } from "../core/coop.js";
import { HEART, halvesUp } from "../core/hearts.js";
import { worldScale, runTokensChain } from "../core/chain.js";
import { makeRift } from "../world/models.js";
import * as ui from "../ui.js";

const OUT = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
const OPP = { n: "s", s: "n", e: "w", w: "e" };
const INSET = 1.5, REACH = 0.9, R = 0.4, W = 9, D = 6, GAP_HALF = 1.2;

// One floor of one world. Each room someone stands in is its own small game (a "sim"): the room, and one kit of
// shared systems (enemies, projectiles, effects, Echo Step decoys) drawn into the kit's own group. The caller makes
// the kits (as many as players) and shows only the kit of the host's room; a sim closes when its last player leaves.
// A sim's state: "fight" (doors shut until the last enemy falls) | "clear" | "boss". The run's own state is that of the
// host's room, or "choose" (the solo Blood altar dialog is open, the simulation pauses) | "victory" | "dead".
// Events: "room" (room def: the host changed room), "elite" (what the elites new to this run do, room id), "end" ({ won, motesEarned, tokens }), "kill" (the kind),
// "sound" (name: "door" | "pickup" | "boss", room id), "altar" (player id: co-op), "waiting" (player id, ids of
// players not yet in the boss room).
// Motes (motesEarned) are the run's wallet: drops, room clears, the Mote cache and the altar fill it, the shop spends it.
// Co-op (host): guests [{ id, hero, boons }] join the host's hero as players, each with their own wallet, shop and
// boons (run.players; the run's own motesEarned, perks, offers... are the host's). Players go through doors one by
// one, into rooms of their own: a fight shuts its doors on whoever is inside, and a teammate who walks in is shut in
// too. A room's enemies scale to the players in it (core/coop.js), rescaled as each one joins.
// setInput(id, input, cam) feeds a guest's hero; fxFor(id, kit) gives the effects that player's hero draws into in
// that kit. A downed hero is revived by a teammate in the same room standing close; the run is lost when all are down.
// Chained worlds: worlds (definitions, in the run's order) are visited one floor each. A non-final boss opens a rift
// at the room's centre; walking into it (after first stepping clear of it) crosses once every living player is in
// the boss room: everyone healed and back up, perks, Motes and the price climb kept, fresh offers; each
// later world is harder (core/chain.js). Event "world" (def, index) fires on each crossing.
// Endless: the worlds go round again and again, harder each time, until the players fall.
export function createRun({ seed, def, worlds = [def], hero, kits, quality, boons = [], guests = [], endless = false, fxFor = (id, kit) => kit.fx }) {
  const rng = createRng(seed);
  const told = new Set(); // elite twists the players have been told about
  let w = 0, fights = 0, rooms, startId, bossId, depth, visited, cleared, bossDown;
  // World w's floor: the first comes from the run rng (as before chaining), later ones from their own seed.
  const loadFloor = () => {
    ({ rooms, startId, bossId } = generateFloor(w === 0 ? rng : createRng(seed + w * 104729)));
    depth = new Map([[startId, 0]]);
    for (const id of depth.keys())
      for (const n of Object.values(rooms[id].doors)) if (!depth.has(n)) depth.set(n, depth.get(id) + 1);
    visited = new Set(); cleared = new Set(); bossDown = false;
    def = worlds[w % worlds.length];
  };
  loadFloor();
  const player = (id, h, b, k) => {
    const lucky = b.includes("lucky_coin");
    const shopRng = createRng(seed + 1 + k * 101); // its own stream: shopping never changes which enemies spawn
    const nOffers = OFFERS;
    const p = { id, hero: h, boons: b, lucky, nOffers, shopRng, motesEarned: 0, moteRest: 0, // moteRest: the part of a Mote still owed
      perks: {}, perksRev: 0, perksBought: 0, favor: {}, canFavor: false, offers: [], rerollsThisVisit: 0,
      input: null, cam: null, fx: null, sim: null, revT: 0, waitT: 0 };
    p.offers = roll(p);
    return p;
  };
  // Perks for a player's shop or boss reward: keep holds the slots that stay.
  function roll(p, n = p.nOffers, keep = []) { return rollOffers(p.shopRng, n, keep, p.perks, p.hero.kind, p.favor); }
  const me = player("host", hero, boons, 0);
  const players = [me, ...guests.map((g, k) => player(g.id, g.hero, g.boons, k + 1))];
  const coop = players.length > 1;
  const sims = new Map(); // room id -> { id, cur, room, kit, fx, state, players }
  const listeners = {};
  const rift = makeRift(); // at the boss room's centre once a non-final boss falls
  let riftOpen = false, riftArmed = false, over = null, stale = null, disposed = false;
  const emit = (ev, ...a) => { for (const fn of listeners[ev] ?? []) fn(...a); };

  const self = {
    kills: 0, roomsCleared: 0, bossKilled: false, bossesKilled: 0, players, coop, endless,
    get state() { return over ?? me.sim.state; },
    get rooms() { return rooms; },
    get visited() { return visited; },
    get worldIndex() { return w; },
    get worlds() { return worlds.map((d) => d.id); },
    get def() { return def; },
    get riftOpen() { return riftOpen; },
    get roomId() { return me.sim.id; },
    get kit() { return me.sim.kit; }, // the systems the host sees
    room: () => me.sim.room,
    on(ev, fn) { (listeners[ev] ??= []).push(fn); },
    player: (id) => players.find((p) => p.id === id),
    grant(id, n = 1, p = me) {
      p.perks[id] = (p.perks[id] ?? 0) + n;
      p.perksRev++; // the HUD rebuilds its perk list only when this changes
      restat(p);
    },
    // Buys the offer in a slot: false (nothing changes) when the slot is empty or the Motes are short.
    buy(slot, p = me) {
      const id = p.offers[slot];
      if (!id || (PERKS.find((q) => q.id === id).unique && p.perks[id] > 0)) return false;
      const price = perkPrice(id, p.perksBought, copiesOf(p.offers, id)); // repeats on offer are bargains
      if (p.motesEarned < price) return false;
      const free = p.lucky && p.shopRng.next() < LUCKY_FREE; // Lucky Coin's coin flip
      if (free) emit("lucky", { player: p.id });
      else p.motesEarned -= price;
      p.perksBought++;
      self.grant(id, 1, p);
      if (id === "second_wind") p.hero.heal(HEART);
      if (p === me) emit("sound", "pickup", me.sim.id);
      p.offers = roll(p, p.nOffers, p.offers.map((x, i) => (i === slot ? null : x)));
      return free ? "free" : true;
    },
    reroll(p = me) {
      const cost = rerollCost(p.rerollsThisVisit, p.lucky);
      if (p.motesEarned < cost) return false;
      p.motesEarned -= cost;
      p.rerollsThisVisit++;
      p.offers = roll(p);
      return true;
    },
    setInput(id, input, cam) { const p = self.player(id); if (p) { p.input = input; p.cam = cam; } },
    // A guest left: their hero leaves the run (and their room, if they were its last player).
    removePlayer(id) {
      const i = players.findIndex((p) => p.id === id);
      if (i <= 0) return;
      leave(players[i]);
      players.splice(i, 1);
    },
    reviveProgress: (p) => p.revT / REVIVE.time,
    // A player takes one of their boss reward choices (once; anything else is refused).
    pickReward(p, id) {
      if (!p?.reward?.includes(id)) return false;
      p.reward = null;
      self.grant(id, 1, p);
      if (id === "second_wind") p.hero.heal(HEART);
      emit("sound", "pickup", p.sim.id);
      return true;
    },
    // After a boss a player may favor one perk (once; favoring it again after a later boss adds up): it turns up more
    // often in their shop and boss rewards for the rest of the run.
    favor(p, id) {
      if (!p?.canFavor || !perksFor(p.hero.kind).some((q) => q.id === id && !(q.unique && p.perks[id] > 0))) return false;
      p.canFavor = false;
      p.favor[id] = (p.favor[id] ?? 0) + 1;
      return true;
    },
    // A player pays the Blood altar of the room they are in: once each, and only with more than one heart.
    altarPay(p) {
      if (p.sim.cur.type !== "shrine" || p.altarUsed === altarKey(p) || p.hero.dead || p.hero.hp <= ALTAR.hp) return false;
      p.altarUsed = altarKey(p);
      p.hero.hp -= ALTAR.hp;
      p.motesEarned += ALTAR.motes;
      emit("sound", "pickup", p.sim.id);
      return true;
    },
    shopOpenable: () => self.state === "fight" || self.state === "clear" || self.state === "boss",
    // A player (the host unless given) leaves through an open door of their room.
    enterDoor(dir, p = me) {
      const d = p.sim.room.doors.find((q) => q.dir === dir);
      if (!d?.isOpen || over === "choose" || over === "dead") return false;
      moveTo(p, p.sim.cur.doors[dir], OPP[dir]);
      return true;
    },
    simOf: (p) => p.sim,
    sims: () => [...sims.values()],
    // dt drives the simulation (0 in a freeze-frame); realDt (default dt) drives effects.
    update(dt, input, cam, realDt = dt) {
      me.input = input; me.cam = cam;
      if (over === "dead") hero.animate(dt); // the death pose plays on under the end dialog
      if (over === "choose" || over === "dead") return void me.sim.fx.update(realDt, me.sim.kit.enemies, dt); // effects fade out behind the dialog
      for (const sim of sims.values()) {
        const { kit, room } = sim, heroes = sim.players.map((p) => p.hero);
        for (const p of sim.players) {
          if (!p.input) continue; // a guest whose first input hasn't arrived
          kit.enemies.by = p.hero; // kills go to the hero whose hit it was
          p.hero.update(dt, p.input, p.cam, room, kit.enemies, p.fx);
        }
        kit.enemies.by = null;
        kit.decoys?.update(dt);
        kit.enemies.update(dt, coop ? heroes : hero, room, kit.projectiles, sim.fx, kit.decoys);
        kit.projectiles.update(dt, coop ? heroes : hero, kit.enemies, room);
        sim.fx.update(realDt, kit.enemies, dt); // strip damage on sim time: none lands in a freeze-frame
      }
      if (over === "victory") return;
      const bs = sims.get(bossId);
      if (riftOpen && bs) { // armed once nobody stands in it, so a hero at the centre when it opens has to walk in
        const near = (r) => bs.players.find((p) => !p.hero.dead && Math.hypot(p.hero.x, p.hero.z) < r);
        if (!riftArmed) riftArmed = !near(2);
        else {
          const p = near(1.2), away = players.filter((q) => !q.hero.dead && q.sim !== bs);
          if (p && !away.length) return cross();
          if (p && (p.waitT -= dt) <= 0) { p.waitT = 3; emit("waiting", p.id, away.map((q) => q.id)); }
        }
      }
      if (coop) {
        for (const p of players) {
          if (!p.hero.dead) continue;
          p.revT = reviveStep(p.revT, dt, p.hero, p.sim.players.map((q) => q.hero));
          if (p.revT >= REVIVE.time) { p.revT = 0; p.hero.revive(halvesUp(p.hero.stats.maxHp * REVIVE.hp)); }
        }
        if (players.every((p) => p.hero.dead)) return end(false);
      } else if (hero.dead) return end(false);
      for (const sim of sims.values()) {
        if (sim.state !== "fight" || sim.kit.enemies.list().length || sim.kit.enemies.bursts.length || sim.kit.enemies.clouds.length) continue; // after the last death animation, and what it left in the air
        cleared.add(sim.id);
        for (const d of sim.room.doors) d.open();
        for (const p of players) pay(p, ROOM_CLEAR_MOTES * worldScale(w).motes);
        self.roomsCleared++;
        sim.state = "clear";
      }
      for (const p of [...players]) if (p.input && !p.hero.dead && p.sim.state !== "fight" && p.sim.kit.enemies.aliveCount() === 0) walkThrough(p);
    },
    // Gives up: ends as a loss, like a death.
    abandon() { end(false); },
    dispose() {
      disposed = true;
      rift.removeFromParent();
      for (const m of rift.children) if (m.isMesh) { m.geometry.dispose(); m.material.dispose(); } // the glow sprite's geometry is shared: kept
      ui.closeDialog();
      for (const sim of [...sims.values()]) closeSim(sim);
      stale?.dispose();
      for (const k of kits) k.enemies.onKill = k.enemies.onBossDead = null;
      for (const p of players) p.hero.onEcho = null;
    },
  };

  const pay = (p, n) => { p.moteRest += n; const whole = Math.floor(p.moteRest + 1e-6); p.moteRest -= whole; p.motesEarned += whole; };
  const simOfKit = (kit) => [...sims.values()].find((s) => s.kit === kit);
  for (const kit of kits) {
    kit.enemies.onKill = (k) => {
      const kind = k.kind; // k is reused by enemies.js: read it now
      const p = players.find((q) => q.hero === k.by) ?? me; // burns and strips credit whoever hit it last
      self.kills++;
      if (p.hero === k.by) p.hero.slain?.(); // not for one nobody can claim
      for (const q of isBoss(kind) ? players : [p]) pay(q, moteDrop(isBoss(kind) ? "boss" : kind, q.hero.stats, worldScale(w).motes * k.motes)); // a boss pays everyone
      const R = p.hero.stats.reaperDmg;
      if (R && !isBoss(kind)) { // Reaper: the slain burst into their neighbours; a burst that kills bursts again
        const x = k.x, z = k.z;
        simOfKit(kit)?.fx.shared("zap", x, z, 2.5);
        for (const o of [...kit.enemies.list()]) if (o.alive && Math.hypot(o.x - x, o.z - z) <= 2.5 + o.radius) kit.enemies.damage(o, R);
      }
      emit("kill", kind);
    };
    kit.enemies.onBossDead = () => {
      for (const e of [...kit.enemies.list()]) kit.enemies.kill(e); // the boss's summons fall with it, underground or not
      self.bossKilled = true;
      self.bossesKilled++;
      bossDown = true;
      if (!endless && w === worlds.length - 1) return end(true); // the run is won: no reward screen over the victory
      for (const p of players) { // the boss's reward: 3 different free perks to pick from (never a second once-only one)
        const c = [];
        for (let t = 0; c.length < 3 && t < 60; t++) { const id = roll(p, 1)[0]; if (!c.includes(id)) c.push(id); }
        p.reward = c;
        p.canFavor = true;
        emit("reward", { player: p.id, choices: c });
      }
      riftOpen = true; riftArmed = false; // the room stays shut: a moment to shop before crossing
      const sim = simOfKit(kit);
      sim.state = "clear";
      sim.room.group.add(rift);
      emit("sound", "boss", sim.id);
    };
  }
  // Crossing to the next world: everyone healed and up, perks, Motes and the price climb kept, new offers.
  function cross() {
    riftOpen = false;
    for (const p of players) if (p.reward) self.pickReward(p, p.reward[0]); // crossed without choosing: the first one
    for (const sim of [...sims.values()]) closeSim(sim);
    w++;
    loadFloor();
    for (const p of players) {
      p.sim = null;
      if (p.hero.dead) p.hero.revive(p.hero.stats.maxHp);
      p.hero.hp = p.hero.stats.maxHp;
      p.offers = roll(p);
      p.hero.harm = worldScale(w).dmgMul;
      p.revT = 0;
    }
    for (const p of players) moveTo(p, startId);
    emit("world", { def, index: w });
  }

  const restat = (p) => p.hero.setStats(computeStats(p.perks, p.boons, p.hero.kind));
  const altarKey = (p) => w * 1000 + p.sim.id; // room ids repeat across worlds
  function end(won) {
    if (over === "victory" || over === "dead") return;
    over = won ? "victory" : "dead";
    emit("end", { won, motesEarned: self.motesEarned, tokens: runTokensChain({ rooms: self.roomsCleared, bosses: self.bossesKilled, won }) });
  }
  function moteCache(n, p) {
    for (const q of players) q.motesEarned += n;
    p.sim.fx.moteBurst(p.hero.x, p.hero.z, n);
    emit("sound", "pickup", p.sim.id);
    ui.toast(`Mote cache +${n}`);
    emit("cache", n);
  }
  function altar(p) {
    if (coop) return void emit("altar", p.id); // co-op: an offer for whoever walks in, and the world keeps going
    over = "choose";
    ui.showAltar({ can: hero.hp > ALTAR.hp }).then((v) => {
      if (disposed || over !== "choose") return; // closed by dispose, or by an abandon that ended the run
      over = null;
      if (v === "pay") self.altarPay(me);
    });
  }

  // Leaves through an open door the hero stands in while pushing outward (or pinned at the room edge).
  function walkThrough(p) {
    const { hero, input, cam } = p;
    const fx_ = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), mx = input.move.x, my = input.move.y;
    const vx = -fz * mx + fx_ * my, vz = fx_ * mx + fz * my; // stick in world space, as in hero.js
    for (const d of p.sim.room.doors) {
      if (!d.isOpen) continue;
      const [ox, oz] = OUT[d.dir];
      // A box, not a circle: the hero fits anywhere across the 2.4 m gap, up to GAP_HALF - R off its centre.
      const along = ox ? Math.abs(hero.z - d.z) : Math.abs(hero.x - d.x), depth = ox ? Math.abs(hero.x - d.x) : Math.abs(hero.z - d.z);
      if (along > GAP_HALF - R + 0.05 || depth > REACH) continue;
      const edge = ox ? Math.abs(hero.x) >= W - R - 0.01 : Math.abs(hero.z) >= D - R - 0.01;
      if (vx * ox + vz * oz > 0.3 || edge) return self.enterDoor(d.dir, p);
    }
  }

  // A room gets a sim (and a free kit) when someone walks in; it starts its fight, boss, cache or altar.
  function openSim(id) {
    const kit = kits.find((k) => !simOfKit(k)), cur = rooms[id];
    const room = buildRoom(cur, def, createRng(seed + id * 7919 + w * 15485863)); // per-room seed: a revisit rebuilds the same layout
    kit.group.add(room.group);
    for (const d of room.doors) d.open(); // rooms are built barred: open, unless moveTo starts a fight or a boss here
    const sim = { id, cur, room, kit, fx: fxFor("host", kit), state: "clear", players: [] };
    kit.room = id;
    sims.set(id, sim);
    return sim;
  }
  function closeSim(sim) {
    const { kit, room } = sim;
    if (rift.parent === room.group) rift.removeFromParent(); // not the room's to free
    kit.enemies.clear(); kit.projectiles.clear(); kit.fx.clear(); kit.decoys?.clear();
    // The last room lives on one more change: its materials keep the shared shader programs referenced, so
    // three.js does not delete and relink them on every door.
    room.group.removeFromParent();
    stale?.dispose();
    stale = room;
    kit.room = -1;
    sims.delete(sim.id);
  }
  function leave(p) {
    const s = p.sim;
    if (!s) return;
    s.players.splice(s.players.indexOf(p), 1);
    if (!s.players.length) closeSim(s);
    p.sim = null;
  }
  // The enemies of a fight: the room's base count (+1 per world after the first, +1 per player beyond the first),
  // at health for the players inside; whoever joins later adds one more and raises everyone's health.
  const spawnFar = (sim, n, from) => {
    const pts = sim.room.spawnPoints, far = pts.filter((q) => Math.hypot(q.x - from.x, q.z - from.z) >= 5), use = far.length >= n ? far : pts;
    for (let i = 0; i < n; i++) sim.kit.enemies.spawnSlot(rng.pick(def.enemies), use[i % use.length].x, use[i % use.length].z, sim.rollElite); // a bat slot is 3 bats
  };
  const hpFor = (n) => coopScale(n).hpMul * worldScale(w).hpMul;
  function join(sim, p) {
    const en = sim.kit.enemies, k = hpFor(sim.players.length) / en.hpMul;
    en.hpMul = hpFor(sim.players.length);
    for (const e of en.list()) if (e.alive) { e.hp *= k; e.maxHp *= k; }
    if (sim.state === "fight") spawnFar(sim, 1, p.hero);
  }
  function moveTo(p, id, fromDir) {
    leave(p);
    const fresh = !sims.has(id), sim = sims.get(id) ?? openSim(id);
    sim.players.push(p);
    p.sim = sim;
    sim.kit.enemies.lying = coop;
    p.fx = fxFor(p.id, sim.kit);
    p.hero.projectiles = sim.kit.projectiles;
    p.rerollsThisVisit = 0; // a shop "visit" is a room
    if (fromDir) {
      emit("sound", "door", id);
      const d = sim.room.doors.find((q) => q.dir === fromDir), [ox, oz] = OUT[fromDir];
      p.hero.place(d.x - ox * INSET, d.z - oz * INSET, Math.atan2(-ox, -oz));
    }
    const first = !visited.has(id);
    visited.add(id);
    const { cur } = sim;
    if (!fresh) { if (sim.state === "fight" || sim.state === "boss") join(sim, p); }
    else if (cur.type === "combat" && !cleared.has(id)) {
      for (const d of sim.room.doors) d.close();
      sim.kit.enemies.hpMul = hpFor(1);
      if (fights++ > 0) sim.rollElite = eliteRoll(rng, w); // spare the first fight, including late joins
      spawnFar(sim, Math.min(2 + depth.get(id), quality === "low" ? 5 : 7) + worldScale(w).extra, p.hero);
      const fresh = [...new Set(sim.kit.enemies.list().map((e) => e.elite))].filter((t) => t && !told.has(t));
      for (const t of fresh) told.add(t);
      if (fresh.length) emit("elite", fresh.map((t) => ELITE.text[t]).join(". "), id);
      sim.state = "fight";
    } else if (cur.type === "boss") {
      for (const d of sim.room.doors) d.close(); // one way: out only through the rift
      if (bossDown) { if (riftOpen) sim.room.group.add(rift); }
      else {
        const [ox, oz] = OUT[fromDir ?? "s"];
        sim.kit.enemies.hpMul = hpFor(1);
        sim.kit.enemies.spawn(def.boss, -ox * 2.5, -oz * 2.5); // centre, on the far side from the entry door
        if (p === me) ui.toast(BOSSES[def.boss].name);
        emit("sound", "boss", id);
        sim.state = "boss";
      }
    } else if (first && cur.type === "treasure") moteCache(Math.round(cacheMotes(depth.get(id)) * worldScale(w).motes), p);
    if (cur.type === "shrine" && p.altarSeen !== altarKey(p)) { p.altarSeen = altarKey(p); altar(p); }
    if (me.sim && (first || p === me)) ui.drawMinimap(rooms, me.sim.id, visited);
    if (p === me) emit("room", cur);
  }

  for (const p of players) {
    p.hero.onEcho = (x, z, f) => p.sim?.kit.decoys?.spawn(x, z, f); // Echo Step: any player's dash leaves a ghost
    restat(p);
    p.hero.harm = worldScale(w).dmgMul;
    p.hero.anchor = p.boons.includes("second_anchor") ? 1 : 0;
  }
  // The host's wallet and shop stay readable on the run itself (HUD, shop, tests).
  for (const k of ["motesEarned", "perks", "perksRev", "perksBought", "offers", "rerollsThisVisit", "boons"])
    Object.defineProperty(self, k, { get: () => me[k], set: (v) => { me[k] = v; }, enumerable: true });
  for (const p of players) moveTo(p, startId);
  return self;
}
