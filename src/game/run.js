import { generateFloor } from "../core/floorgen.js";
import { createRng } from "../core/rng.js";
import { computeStats } from "../core/loot.js";
import { MOTE_DROPS, ROOM_CLEAR_MOTES, ALTAR, cacheMotes, perkPrice, rerollCost, rollOffers, runTokens } from "../core/meta.js";
import { BOSS } from "../core/combat.js";
import { buildRoom } from "../world/room.js";
import * as ui from "../ui.js";

const OUT = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
const OPP = { n: "s", s: "n", e: "w", w: "e" };
const INSET = 1.5, REACH = 0.9, R = 0.4, W = 9, D = 6, GAP_HALF = 1.2;

// One floor of one world. Owns the current room; hero, enemies, projectiles and fx are shared systems.
// state: "fight" | "clear" | "choose" (the Blood altar dialog is open, the simulation pauses) | "boss" | "victory" | "dead".
// Events: "room" (room def), "end" ({ won, motesEarned, tokens }), "kill" (no data), "sound" (name: "door" | "pickup" | "boss").
// Motes (motesEarned) are the run's wallet: drops, room clears, the Mote cache and the altar fill it, the shop spends it.
export function createRun({ seed, def, scene, renderer, hero, enemies, projectiles, fx, quality, boons = [] }) {
  const rng = createRng(seed);
  const shopRng = createRng(seed + 1); // its own stream: shopping never changes which enemies spawn
  const lucky = boons.includes("lucky_coin"), nOffers = lucky ? 5 : 4;
  const { rooms, startId } = generateFloor(rng);
  const depth = new Map([[startId, 0]]);
  for (const id of depth.keys())
    for (const n of Object.values(rooms[id].doors)) if (!depth.has(n)) depth.set(n, depth.get(id) + 1);
  const visited = new Set(), cleared = new Set(), listeners = {};
  const emit = (ev, data) => { for (const fn of listeners[ev] ?? []) fn(data); };
  let room = null, stale = null, cur = null, disposed = false;

  const self = {
    state: "clear", perks: {}, perksRev: 0, motesEarned: boons.includes("head_start") ? 25 : 0, kills: 0, rooms, visited,
    boons, offers: rollOffers(shopRng, nOffers, []), perksBought: 0, rerollsThisVisit: 0, roomsCleared: 0, bossKilled: false,
    get roomId() { return cur.id; },
    room: () => room,
    on(ev, fn) { (listeners[ev] ??= []).push(fn); },
    grant(id, n = 1) {
      self.perks[id] = (self.perks[id] ?? 0) + n;
      self.perksRev++; // the HUD rebuilds its perk list only when this changes
      restat();
    },
    // Buys the offer in a slot: false (nothing changes) when the slot is empty or the Motes are short.
    buy(slot) {
      const id = self.offers[slot];
      if (!id) return false;
      const price = perkPrice(id, self.perksBought);
      if (self.motesEarned < price) return false;
      self.motesEarned -= price;
      self.perksBought++;
      self.grant(id);
      if (id === "second_wind") hero.heal(20);
      emit("sound", "pickup");
      self.offers = rollOffers(shopRng, nOffers, self.offers.map((x, i) => (i === slot ? null : x)));
      return true;
    },
    reroll() {
      const cost = rerollCost(self.rerollsThisVisit, lucky);
      if (self.motesEarned < cost) return false;
      self.motesEarned -= cost;
      self.rerollsThisVisit++;
      self.offers = rollOffers(shopRng, nOffers, []);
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
      if (self.state === "dead") hero.animate(dt); // the death pose plays on under the end dialog
      if (self.state === "choose" || self.state === "dead") return void fx.update(realDt, enemies, dt); // effects fade out behind the dialog
      hero.update(dt, input, cam, room, enemies, fx);
      enemies.update(dt, hero, room, projectiles, fx);
      projectiles.update(dt, hero, enemies, room);
      fx.update(realDt, enemies, dt); // strip damage on sim time: none lands in a freeze-frame
      if (self.state === "victory") return;
      if (hero.dead) return end(false);
      const alive = enemies.aliveCount();
      if (self.state === "fight" && enemies.list().length === 0) { // after the last death animation
        cleared.add(cur.id);
        for (const d of room.doors) d.open();
        self.motesEarned += ROOM_CLEAR_MOTES;
        self.roomsCleared++;
        self.state = "clear";
      } else if (alive === 0 && self.state !== "fight") walkThrough(input, cam);
    },
    // Gives up: ends as a loss, like a death.
    abandon() { end(false); },
    dispose() {
      disposed = true;
      ui.closeDialog();
      enemies.clear(); projectiles.clear(); fx.clear();
      stale?.dispose();
      room.dispose();
      enemies.onKill = enemies.onBossDead = null;
    },
  };

  enemies.onKill = (k) => {
    const kind = k.kind; // k is reused by enemies.js: read it now
    self.kills++;
    self.motesEarned += MOTE_DROPS[kind === BOSS.id ? "boss" : kind] ?? 0;
    hero.onKill();
    emit("kill");
  };
  enemies.onBossDead = () => {
    for (const e of enemies.list()) if (e.alive) enemies.damage(e, e.hp); // the Regent's summons fall with it
    self.bossKilled = true;
    end(true);
  };

  const restat = () => hero.setStats(computeStats(self.perks, boons));
  function end(won) {
    if (self.state === "victory" || self.state === "dead") return;
    self.state = won ? "victory" : "dead";
    emit("end", { won, motesEarned: self.motesEarned, tokens: runTokens({ rooms: self.roomsCleared, boss: self.bossKilled, won }) });
  }
  function moteCache(n) {
    self.motesEarned += n;
    fx.moteBurst(hero.x, hero.z, n);
    emit("sound", "pickup");
    ui.toast(`Mote cache +${n}`);
  }
  function altar() {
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
  function walkThrough(input, cam) {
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
    enemies.clear(); projectiles.clear(); fx.clear();
    // Never two rooms in the scene, but the last one lives on one more change: its materials keep the shared
    // shader programs referenced, so three.js does not delete and relink them on every door.
    room?.group.removeFromParent();
    stale?.dispose();
    stale = room;
    cur = rooms[id];
    room = buildRoom(cur, def, createRng(seed + id * 7919)); // per-room seed: a revisit rebuilds the same layout
    scene.add(room.group);
    renderer.renderShadows();
    if (fromDir) {
      emit("sound", "door");
      const d = room.doors.find((q) => q.dir === fromDir), [ox, oz] = OUT[fromDir];
      hero.place(d.x - ox * INSET, d.z - oz * INSET, Math.atan2(-ox, -oz));
    }
    const first = !visited.has(id);
    visited.add(id);
    ui.drawMinimap(rooms, id, visited);
    const fight = cur.type === "combat" && !cleared.has(id);
    for (const d of room.doors) (fight || cur.type === "boss" ? d.close() : d.open());
    self.state = "clear";
    self.rerollsThisVisit = 0; // a shop "visit" is a room
    if (fight) {
      const n = Math.min(2 + depth.get(id), quality === "low" ? 5 : 7);
      const far = room.spawnPoints.filter((p) => Math.hypot(p.x - hero.x, p.z - hero.z) >= 5);
      const pts = far.length >= n ? far : room.spawnPoints;
      for (let i = 0; i < n; i++) enemies.spawn(rng.pick(def.enemies), pts[i % pts.length].x, pts[i % pts.length].z);
      self.state = "fight";
    } else if (cur.type === "boss") {
      const [ox, oz] = OUT[fromDir ?? "s"];
      enemies.spawn(def.boss, -ox * 2.5, -oz * 2.5); // centre, on the far side from the entry door
      ui.toast(BOSS.name);
      emit("sound", "boss");
      self.state = "boss";
    } else if (first && cur.type === "treasure") moteCache(cacheMotes(depth.get(id)));
    else if (first && cur.type === "shrine") altar();
    emit("room", cur);
  }

  restat();
  hero.anchor = boons.includes("second_anchor") ? 1 : 0;
  hero.skillKind = boons.includes("thunder_rite") ? "thunder" : "spin";
  enter(startId);
  return self;
}
