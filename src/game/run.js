import { generateFloor } from "../core/floorgen.js";
import { createRng } from "../core/rng.js";
import { computeStats } from "../core/loot.js";
import { ROOM_CLEAR_MOTES, ALTAR, OFFERS, LUCKY_FREE, cacheMotes, moteDrop, perkPrice, copiesOf, rerollCost, rollOffers } from "../core/meta.js";
import { PERKS } from "../core/loot.js";
import { BOSSES, isBoss } from "../core/combat.js";
import { buildRoom } from "../world/room.js";
import { coopScale, reviveStep, REVIVE } from "../core/coop.js";
import { worldScale, runTokensChain } from "../core/chain.js";
import { makeRift } from "../world/models.js";
import * as ui from "../ui.js";

const OUT = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
const OPP = { n: "s", s: "n", e: "w", w: "e" };
const INSET = 1.5, REACH = 0.9, R = 0.4, W = 9, D = 6, GAP_HALF = 1.2;

// One floor of one world. Owns the current room; hero, enemies, projectiles and fx are shared systems.
// state: "fight" | "clear" | "choose" (the Blood altar dialog is open, the simulation pauses) | "boss" | "victory" | "dead".
// Events: "room" (room def), "end" ({ won, motesEarned, tokens }), "kill" (the kind), "sound" (name: "door" | "pickup" | "boss").
// Motes (motesEarned) are the run's wallet: drops, room clears, the Mote cache and the altar fill it, the shop spends it.
// Co-op (host): guests [{ id, hero, boons }] join the host's hero as players, each with their own wallet, shop and
// boons (run.players; the run's own motesEarned, perks, offers... are the host's). setInput(id, input, cam) feeds a
// guest's hero; fxFor(id) gives the effects system that player's hero draws into. A downed hero is revived by a
// teammate standing close; the run is lost when all are down.
// Chained worlds: worlds (definitions, in the run's order) are visited one floor each. A non-final boss opens a rift
// at the room's centre; walking into it (after first stepping clear of it) crosses: everyone healed and back up,
// perks and the price climb kept, wallets emptied, fresh offers; each later world is harder (core/chain.js).
// Event "world" (def, index) fires on each crossing (the first world is the caller's to show).
export function createRun({ seed, def, worlds = [def], scene, renderer, hero, enemies, projectiles, fx, quality, boons = [], guests = [], fxFor = () => fx, decoys = null }) {
  const rng = createRng(seed);
  let w = 0, rooms, startId, depth, visited, cleared;
  // World w's floor: the first comes from the run rng (as before chaining), later ones from their own seed.
  const loadFloor = () => {
    ({ rooms, startId } = generateFloor(w === 0 ? rng : createRng(seed + w * 104729)));
    depth = new Map([[startId, 0]]);
    for (const id of depth.keys())
      for (const n of Object.values(rooms[id].doors)) if (!depth.has(n)) depth.set(n, depth.get(id) + 1);
    visited = new Set(); cleared = new Set();
    def = worlds[w];
  };
  loadFloor();
  const player = (id, h, b, k) => {
    const lucky = b.includes("lucky_coin");
    const shopRng = createRng(seed + 1 + k * 101); // its own stream: shopping never changes which enemies spawn
    const nOffers = OFFERS;
    return { id, hero: h, boons: b, lucky, nOffers, shopRng, motesEarned: 0,
      perks: {}, perksRev: 0, perksBought: 0, offers: rollOffers(shopRng, nOffers, []), rerollsThisVisit: 0,
      input: null, cam: null, fx: fxFor(id), revT: 0 };
  };
  const me = player("host", hero, boons, 0);
  const players = [me, ...guests.map((g, k) => player(g.id, g.hero, g.boons, k + 1))];
  const coop = players.length > 1, heroes = players.map((p) => p.hero), { extra, hpMul } = coopScale(players.length);
  const scaleHp = () => { enemies.hpMul = hpMul * worldScale(w).hpMul; };
  scaleHp();
  const listeners = {};
  const rift = makeRift(); // at the boss room's centre once a non-final boss falls
  let riftOpen = false, riftArmed = false;
  const emit = (ev, data) => { for (const fn of listeners[ev] ?? []) fn(data); };
  let room = null, stale = null, cur = null, disposed = false;

  const self = {
    state: "clear", kills: 0, roomsCleared: 0, bossKilled: false, bossesKilled: 0, players, coop,
    get rooms() { return rooms; },
    get visited() { return visited; },
    get worldIndex() { return w; },
    get worlds() { return worlds.map((d) => d.id); },
    get def() { return def; },
    get riftOpen() { return riftOpen; },
    get roomId() { return cur.id; },
    room: () => room,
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
      if (id === "second_wind") p.hero.heal(20);
      if (p === me) emit("sound", "pickup");
      p.offers = rollOffers(p.shopRng, p.nOffers, p.offers.map((x, i) => (i === slot ? null : x)), p.perks);
      return free ? "free" : true;
    },
    reroll(p = me) {
      const cost = rerollCost(p.rerollsThisVisit, p.lucky);
      if (p.motesEarned < cost) return false;
      p.motesEarned -= cost;
      p.rerollsThisVisit++;
      p.offers = rollOffers(p.shopRng, p.nOffers, [], p.perks);
      return true;
    },
    setInput(id, input, cam) { const p = self.player(id); if (p) { p.input = input; p.cam = cam; } },
    // A guest left: their hero leaves the run.
    removePlayer(id) {
      const i = players.findIndex((p) => p.id === id);
      if (i <= 0) return;
      heroes.splice(heroes.indexOf(players[i].hero), 1);
      players.splice(i, 1);
    },
    reviveProgress: (p) => p.revT / REVIVE.time,
    // A player takes one of their boss reward choices (once; anything else is refused).
    pickReward(p, id) {
      if (!p?.reward?.includes(id)) return false;
      p.reward = null;
      self.grant(id, 1, p);
      if (id === "second_wind") p.hero.heal(20);
      emit("sound", "pickup");
      return true;
    },
    // A player pays the Blood altar of the room the team is in: once each, and only with more than 20 health.
    altarPay(p) {
      if (cur.type !== "shrine" || p.altarUsed === cur.id || p.hero.dead || p.hero.hp <= ALTAR.hp) return false;
      p.altarUsed = cur.id;
      p.hero.hp -= ALTAR.hp;
      p.motesEarned += ALTAR.motes;
      if (p === me) emit("sound", "pickup");
      return true;
    },
    shopOpenable: () => self.state === "fight" || self.state === "clear" || self.state === "boss",
    enterDoor(dir) {
      const d = room.doors.find((q) => q.dir === dir);
      if (!d?.isOpen || self.state === "choose" || self.state === "dead") return false;
      enter(cur.doors[dir], OPP[dir]);
      return true;
    },
    // dt drives the simulation (0 in a freeze-frame); realDt (default dt) drives effects.
    update(dt, input, cam, realDt = dt) {
      me.input = input; me.cam = cam;
      if (self.state === "dead") hero.animate(dt); // the death pose plays on under the end dialog
      if (self.state === "choose" || self.state === "dead") return void fx.update(realDt, enemies, dt); // effects fade out behind the dialog
      for (const p of players) {
        if (!p.input) continue; // a guest whose first input hasn't arrived
        enemies.by = p.hero; // kills go to the hero whose hit it was
        p.hero.update(dt, p.input, p.cam, room, enemies, p.fx);
      }
      enemies.by = null;
      decoys?.update(dt);
      enemies.update(dt, coop ? heroes : hero, room, projectiles, fx, decoys);
      projectiles.update(dt, coop ? heroes : hero, enemies, room);
      fx.update(realDt, enemies, dt); // strip damage on sim time: none lands in a freeze-frame
      if (self.state === "victory") return;
      if (riftOpen) { // armed once nobody stands in it, so a hero at the centre when it opens has to walk in
        if (!riftArmed) riftArmed = !heroes.some((h) => !h.dead && Math.hypot(h.x, h.z) < 2);
        else if (heroes.some((h) => !h.dead && Math.hypot(h.x, h.z) < 1.2)) return cross();
      }
      if (coop) {
        for (const p of players) {
          if (!p.hero.dead) continue;
          p.revT = reviveStep(p.revT, dt, p.hero, heroes);
          if (p.revT >= REVIVE.time) { p.revT = 0; p.hero.revive(Math.round(p.hero.stats.maxHp * REVIVE.hp)); }
        }
        if (heroes.every((h) => h.dead)) return end(false);
      } else if (hero.dead) return end(false);
      const alive = enemies.aliveCount();
      if (self.state === "fight" && enemies.list().length === 0) { // after the last death animation
        cleared.add(cur.id);
        for (const d of room.doors) d.open();
        for (const p of players) p.motesEarned += ROOM_CLEAR_MOTES;
        self.roomsCleared++;
        self.state = "clear";
      } else if (alive === 0 && self.state !== "fight") for (const p of players) if (p.input && !p.hero.dead && walkThrough(p)) break;
    },
    // Gives up: ends as a loss, like a death.
    abandon() { end(false); },
    dispose() {
      disposed = true;
      rift.removeFromParent();
      rift.children[0].geometry.dispose(); rift.children[0].material.dispose(); // the glow sprite's geometry is shared: kept
      ui.closeDialog();
      enemies.clear(); projectiles.clear(); fx.clear();
      stale?.dispose();
      room.dispose();
      enemies.onKill = enemies.onBossDead = null;
      decoys?.clear();
      for (const p of players) p.hero.onEcho = null;
    },
  };

  enemies.onKill = (k) => {
    const kind = k.kind; // k is reused by enemies.js: read it now
    const p = players.find((q) => q.hero === k.by) ?? me; // burns and strips credit whoever hit it last
    self.kills++;
    p.motesEarned += moteDrop(isBoss(kind) ? "boss" : kind, p.hero.stats);
    const R = p.hero.stats.reaperDmg;
    if (R && !isBoss(kind)) { // Reaper: the slain burst into their neighbours; a burst that kills bursts again
      const x = k.x, z = k.z;
      fx.shared("zap", x, z, 2.5);
      for (const o of [...enemies.list()]) if (o.alive && Math.hypot(o.x - x, o.z - z) <= 2.5 + o.radius) enemies.damage(o, R);
    }
    emit("kill", kind);
  };
  enemies.onBossDead = () => {
    for (const e of [...enemies.list()]) enemies.kill(e); // the boss's summons fall with it, underground or not
    self.bossKilled = true;
    self.bossesKilled++;
    if (w === worlds.length - 1) return end(true); // the run is won: no reward screen over the victory
    for (const p of players) { // the boss's reward: 3 different free perks to pick from (never a second once-only one)
      const c = [];
      for (let t = 0; c.length < 3 && t < 60; t++) { const id = rollOffers(p.shopRng, 1, [], p.perks)[0]; if (!c.includes(id)) c.push(id); }
      p.reward = c;
      emit("reward", { player: p.id, choices: c });
    }
    riftOpen = true; riftArmed = false; // the room stays open: spend Motes before crossing
    self.state = "clear";
    room.group.add(rift);
    emit("sound", "boss");
  };
  // Crossing to the next world: everyone healed and up, perks and the price climb kept, wallets emptied, new offers.
  function cross() {
    riftOpen = false;
    rift.removeFromParent();
    w++;
    loadFloor();
    scaleHp();
    for (const p of players) {
      if (p.reward) self.pickReward(p, p.reward[0]); // crossed without choosing: the first one
      if (p.hero.dead) p.hero.revive(p.hero.stats.maxHp);
      p.hero.hp = p.hero.stats.maxHp;
      p.motesEarned = 0;
      p.offers = rollOffers(p.shopRng, p.nOffers, [], p.perks);
      p.revT = 0;
    }
    enter(startId);
    emit("world", { def, index: w });
  }

  const restat = (p) => p.hero.setStats(computeStats(p.perks, p.boons, p.hero.kind));
  function end(won) {
    if (self.state === "victory" || self.state === "dead") return;
    self.state = won ? "victory" : "dead";
    emit("end", { won, motesEarned: self.motesEarned, tokens: runTokensChain({ rooms: self.roomsCleared, bosses: self.bossesKilled, won }) });
  }
  function moteCache(n) {
    for (const p of players) p.motesEarned += n;
    fx.moteBurst(hero.x, hero.z, n);
    emit("sound", "pickup");
    ui.toast(`Mote cache +${n}`);
    emit("cache", n);
  }
  function altar() {
    if (coop) { // co-op: everyone gets their own offer (guests through "altar"), and the world keeps going
      emit("altar");
      ui.showAltar({ can: hero.hp > ALTAR.hp }).then((v) => { if (!disposed && v === "pay") self.altarPay(me); });
      return;
    }
    self.state = "choose";
    ui.showAltar({ can: hero.hp > ALTAR.hp }).then((v) => {
      if (disposed || self.state !== "choose") return; // closed by dispose, or by an abandon that ended the run
      if (v === "pay" && hero.hp > ALTAR.hp) {
        hero.hp -= ALTAR.hp;
        self.motesEarned += ALTAR.motes;
        emit("sound", "pickup");
      }
      self.state = "clear";
    });
  }

  // Leaves through an open door the hero stands in while pushing outward (or pinned at the room edge).
  function walkThrough({ hero, input, cam }) {
    const fx_ = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), mx = input.move.x, my = input.move.y;
    const vx = -fz * mx + fx_ * my, vz = fx_ * mx + fz * my; // stick in world space, as in hero.js
    for (const d of room.doors) {
      if (!d.isOpen) continue;
      const [ox, oz] = OUT[d.dir];
      // A box, not a circle: the hero fits anywhere across the 2.4 m gap, up to GAP_HALF - R off its centre.
      const along = ox ? Math.abs(hero.z - d.z) : Math.abs(hero.x - d.x), depth = ox ? Math.abs(hero.x - d.x) : Math.abs(hero.z - d.z);
      if (along > GAP_HALF - R + 0.05 || depth > REACH) continue;
      const edge = ox ? Math.abs(hero.x) >= W - R - 0.01 : Math.abs(hero.z) >= D - R - 0.01;
      if (vx * ox + vz * oz > 0.3 || edge) return self.enterDoor(d.dir);
    }
  }

  function enter(id, fromDir) {
    enemies.clear(); projectiles.clear(); fx.clear(); decoys?.clear();
    // Never two rooms in the scene, but the last one lives on one more change: its materials keep the shared
    // shader programs referenced, so three.js does not delete and relink them on every door.
    room?.group.removeFromParent();
    stale?.dispose();
    stale = room;
    cur = rooms[id];
    room = buildRoom(cur, def, createRng(seed + id * 7919 + w * 15485863)); // per-room seed: a revisit rebuilds the same layout
    scene.add(room.group);
    renderer.renderShadows();
    if (fromDir) {
      emit("sound", "door");
      const d = room.doors.find((q) => q.dir === fromDir), [ox, oz] = OUT[fromDir];
      // The team arrives side by side across the doorway.
      heroes.forEach((h, i) => { const s = (i - (heroes.length - 1) / 2) * 0.8; h.place(d.x - ox * INSET + oz * s, d.z - oz * INSET + ox * s, Math.atan2(-ox, -oz)); });
    }
    const first = !visited.has(id);
    visited.add(id);
    ui.drawMinimap(rooms, id, visited);
    const fight = cur.type === "combat" && !cleared.has(id);
    for (const d of room.doors) (fight || cur.type === "boss" ? d.close() : d.open());
    self.state = "clear";
    for (const p of players) p.rerollsThisVisit = 0; // a shop "visit" is a room
    if (fight) {
      const n = Math.min(2 + depth.get(id), quality === "low" ? 5 : 7) + extra + worldScale(w).extra; // +1 per extra player, +1 per world after the first
      const far = room.spawnPoints.filter((p) => Math.hypot(p.x - hero.x, p.z - hero.z) >= 5);
      const pts = far.length >= n ? far : room.spawnPoints;
      for (let i = 0; i < n; i++) enemies.spawnSlot(rng.pick(def.enemies), pts[i % pts.length].x, pts[i % pts.length].z); // a bat slot is 3 bats
      self.state = "fight";
    } else if (cur.type === "boss") {
      const [ox, oz] = OUT[fromDir ?? "s"];
      enemies.spawn(def.boss, -ox * 2.5, -oz * 2.5); // centre, on the far side from the entry door
      ui.toast(BOSSES[def.boss].name);
      emit("sound", "boss");
      self.state = "boss";
    } else if (first && cur.type === "treasure") moteCache(cacheMotes(depth.get(id)));
    else if (first && cur.type === "shrine") altar();
    emit("room", cur);
  }

  for (const p of players) {
    p.hero.onEcho = (x, z, f) => decoys?.spawn(x, z, f); // Echo Step: any player's dash leaves a ghost
    restat(p);
    p.hero.anchor = p.boons.includes("second_anchor") ? 1 : 0;
    p.hero.skillKind = p.boons.includes("thunder_rite") ? "thunder" : "spin";
  }
  // The host's wallet and shop stay readable on the run itself (HUD, shop, tests).
  for (const k of ["motesEarned", "perks", "perksRev", "perksBought", "offers", "rerollsThisVisit", "boons"])
    Object.defineProperty(self, k, { get: () => me[k], set: (v) => { me[k] = v; }, enumerable: true });
  enter(startId);
  return self;
}
