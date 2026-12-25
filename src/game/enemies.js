import * as THREE from "three";
import { enemyTemplate, createBlobs } from "../world/models.js";
import { createActorMaterial, createActorOutline, createActorDepthMaterial } from "../render/actorShader.js";
import { TURNS, ENEMIES, ELITE, BOSS, BOSSES, BOSS_GAP, isBoss, heavy, DODGE, inSwing, clears, clearsGround, aimSlope, inBody, SHOT_Y, behind, launches, aloft } from "../core/combat.js";
import { collide } from "../core/collide.js";
import { enemyPose, ACTIONS, DRAW, GOBLIN_STAB, GOLEM_REC, LIE, DIE } from "../core/enemyPose.js";
import { MOTE_DROPS } from "../core/meta.js";
import { updateArena, drawArena } from "./arena.js";
import { createWormBody } from "./worm.js";

const RADIUS = { knight: 0.45, gargoyle: 0.45, archer: 0.4, burrower: 0.5, shardling: 0.4, bat: 0.28, hollow_regent: 1.0, deep_maw: 1.2,
  goblin: 0.35, mage: 0.4, golem: 0.75, beetle: 0.3, goblin_king: 0.7, ganger: 0.42, gunner: 0.4, drone: 0.4, riot: 0.6, zero_day: 0.8, husk: 0.38, listener: 0.45, puffer: 0.5, scavenger: 0.4, first_host: 1.0 };
const FLIERS = new Set(["gargoyle", "bat", "beetle", "drone"]);
const SLOT = { bat: 3, goblin: 2, beetle: 3, drone: 2, husk: 2 }; // enemies per spawn slot (others 1)
const HUE = { goblin_king: "#ffd23f", zero_day: "#ff3d8a", first_host: "#ffb24a" }; // a boss's blades (others ember)
const FLASH = 0.06, SQUASH = 0.24, GROW = 0.28; // s: the white flash, the flinch at a hit, the growing in as it arrives
const LASER_AT = BOSSES.zero_day.laser.tell / BOSSES.zero_day.moves.laser[0].t; // the share of its laser move that is warning
const HEAVY = 18, SLIDE = 0.08, TELL = 0.4; // damage that makes an enemy falter; the decay time (s) of a hit's push
const KINDS = [...Object.keys(ENEMIES), ...Object.keys(BOSSES)]; // main.js indexes snapshots by this same order

// One kind's crowd: an InstancedMesh and its outline, sharing the geometry (with the per-instance aPose) and the
// instance matrices. Slots are refilled in list order every frame; only the changed slot range is uploaded.
// Past cap, an enemy still simulates but isn't drawn.
function createCrowd(scene, kind, cap) {
  // Its own geometry object over the template's buffers: each crowd (one per co-op room kit) needs its own aPose.
  const src = enemyTemplate(kind).geometry, geom = new THREE.BufferGeometry();
  for (const k in src.attributes) geom.setAttribute(k, src.attributes[k]);
  geom.setIndex(src.index);
  const pose = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
  geom.setAttribute("aPose", pose);
  const body = new THREE.InstancedMesh(geom, createActorMaterial(kind), cap);
  body.customDepthMaterial = createActorDepthMaterial(kind); // cast while realShadows(true); the outline never casts
  const line = new THREE.InstancedMesh(geom, createActorOutline(kind), cap);
  const mats = body.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  line.instanceMatrix = mats;
  for (const m of [body, line]) {
    m.frustumCulled = false; // crowds span the room; like the blobs, never culled as one sphere
    m.count = 0;
    m.visible = false;
    scene.add(m);
  }
  const M = mats.array, P = pose.array;
  let n = 0, mLo = 0, mHi = -1, pLo = 0, pHi = -1;
  const upload = (a, lo, hi, size) => {
    if (hi < lo) return;
    a.clearUpdateRanges();
    a.addUpdateRange(lo * size, (hi - lo + 1) * size);
    a.needsUpdate = true;
  };
  return {
    body,
    begin() { n = 0; mLo = pLo = cap; mHi = pHi = -1; },
    // m: 16 floats (column-major), p: 4 floats, both Float32Arrays so the compare is exact.
    add(m, p) {
      if (n >= cap) return;
      const i = n++;
      for (let k = 0; k < 16; k++) if (M[i * 16 + k] !== m[k]) { M.set(m, i * 16); mLo = Math.min(mLo, i); mHi = i; break; }
      for (let k = 0; k < 4; k++) if (P[i * 4 + k] !== p[k]) { P.set(p, i * 4); pLo = Math.min(pLo, i); pHi = i; break; }
    },
    end() {
      body.count = line.count = n;
      body.visible = line.visible = n > 0;
      upload(mats, mLo, mHi, 16);
      upload(pose, pLo, pHi, 4);
    },
  };
}

// Seer's Lens health bars: every bar in one instanced draw. The shader turns each quad to face the camera and fills
// it left of aFill (red over dark).
function createBars(scene, cap) {
  const fill = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage);
  const geom = new THREE.PlaneGeometry(0.9, 0.09);
  geom.setAttribute("aFill", fill);
  const mesh = new THREE.InstancedMesh(geom, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `attribute float aFill; varying float vFill; varying vec2 vUv;
      void main() { vUv = uv; vFill = aFill;
        vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        c.xy += position.xy; gl_Position = projectionMatrix * c; }`,
    fragmentShader: `varying float vFill; varying vec2 vUv;
      void main() { bool edge = vUv.y < 0.12 || vUv.y > 0.88 || vUv.x < 0.012 || vUv.x > 0.988;
        gl_FragColor = edge ? vec4(0.05, 0.03, 0.05, 0.95) : vUv.x < vFill ? vec4(0.92, 0.22, 0.24, 0.95) : vec4(0.16, 0.1, 0.13, 0.85); }`,
  }), cap);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.renderOrder = 2;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh);
  const M = mesh.instanceMatrix.array, F = fill.array;
  for (let i = 0; i < cap; i++) M[i * 16] = M[i * 16 + 5] = M[i * 16 + 10] = M[i * 16 + 15] = 1;
  let n = 0;
  return {
    mesh,
    begin() { n = 0; },
    add(x, y, z, f) { if (n >= cap) return; M[n * 16 + 12] = x; M[n * 16 + 13] = y; M[n * 16 + 14] = z; F[n] = f; n++; },
    end() { mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true; fill.needsUpdate = true; },
    fills: () => Array.from(F.subarray(0, n)),
  };
}

const m16 = new Float32Array(16), p4 = new Float32Array(4), out = [0, 0, 0, 0];
m16[15] = 1;
// Position, facing (about y), its breathing, the growing in as it arrives, and the flinch at a hit (squashed, then
// springing past its height, rocked back on its heels) into m16.
function compose(e) {
  const q = e.squashT > 0 ? e.squashT / SQUASH : 0, k = q * q * Math.cos((1 - q) * 7), age = Math.min(1, (e.age ?? GROW) / GROW), grown = age < 1 ? 1 - (1 - age) ** 3 * (1 - 2.2 * age) : 1;
  const breath = e.alive ? 0.012 * Math.sin((e.age ?? 0) * 2.7 + (e.orbit ?? 0)) : 0, sx = e.s0 * grown * (1 + 0.18 * k), sy = e.s0 * grown * (1 - 0.18 * k + breath);
  const c = Math.cos(e.facing), s = Math.sin(e.facing), tip = launches(e) && aloft(e) ? -Math.min(1.3, e.y * 0.9) : -(isBoss(e.kind) || heavy(e.kind) ? 0.06 : 0.28) * k, ct = Math.cos(tip), st = Math.sin(tip); // knocked into the air: on its back
  m16[0] = c * sx; m16[2] = -s * sx; m16[4] = s * st * sy; m16[5] = ct * sy; m16[6] = c * st * sy; m16[8] = s * ct * sx; m16[9] = -st * sx; m16[10] = c * ct * sx;
  m16[12] = e.x; m16[13] = e.y; m16[14] = e.z;
}

const turn = (e, tx, tz) => { e.facing = Math.atan2(tx - e.x, tz - e.z); };

// Enemy: { kind, obj, x, z, facing, hp, maxHp, alive, radius, flying, ... }.
// Heroes: update() takes one hero or an array (co-op); each enemy goes after the nearest living one.
// Co-op: hpMul scales spawned health; by (the hero whose hit is being applied) is kept on the enemy as e.by,
// so killInfo.by names the last hero to hit it. puppet: a guest's copy, drawn from host snapshots
// (records hold pose = [walk, action, p, flash]); no AI, and damage() does nothing.
// Callbacks (set by the game): onKill({kind, x, z, motes, by}) on every death, onBossDead() when a boss dies,
// onSound(name) for "hit" and "kill".
export function createEnemies(scene, quality = "low") {
  const list = [];
  const blobs = createBlobs(48);
  scene.add(blobs.mesh);
  const killInfo = { kind: "", x: 0, z: 0 };
  const crowds = {};
  for (const k of KINDS) crowds[k] = createCrowd(scene, k, isBoss(k) ? 1 : quality === "low" ? 32 : 40);
  const worm = createWormBody(scene); // the Deep Maw's body and shockwave (its head is a crowd enemy)
  const bars = createBars(scene, 48), barY = {}; // barY: a kind's height above its feet (model top + a gap)
  for (const k of KINDS) { const g = enemyTemplate(k).geometry; g.computeBoundingBox(); barY[k] = g.boundingBox.max.y * enemyTemplate(k).scale + 0.3; }
  const seen = new WeakMap(); // hero -> its position and speed last frame
  let simT = 0; // pose clock: advances only with update()
  const solo = [null], noGhosts = [];
  let heroes = solo, ghosts = noGhosts; // this frame's heroes and Echo Step ghosts
  // A live ghost within 14 m comes first (Echo Step); else the nearest living hero, or null when every hero is down.
  const target = (e) => {
    let best = null, bd = 14;
    for (let i = 0; i < ghosts.length; i++) {
      const d = Math.hypot(ghosts[i].x - e.x, ghosts[i].z - e.z);
      if (d < bd) { bd = d; best = ghosts[i]; }
    }
    if (best) return best;
    bd = Infinity;
    for (let i = 0; i < heroes.length; i++) {
      const h = heroes[i], d = h.dead ? Infinity : Math.hypot(h.x - e.x, h.z - e.z);
      if (d < bd) { bd = d; best = h; }
    }
    return best;
  };

  const self = {
    quality,
    blobs: blobs.mesh,
    // Medium/High: the crowds cast real shadows and the blobs hide. Low: blobs only (the static map would freeze actors).
    realShadows(on) {
      for (const k of KINDS) crowds[k].body.castShadow = on;
      worm.body.castShadow = on;
      blobs.mesh.visible = !on;
    },
    onKill: null, onArena: null,
    clouds: [], // spores hanging about: { x, z, r, t: s left, age }
    onBossDead: null,
    onSound: null,
    hpMul: 1, by: null, puppet: false,
    bursts: [], // volatile warnings outlive the death animation
    lying: false, // co-op: the fallen lie about for a moment, in one of two poses
    showBars: false, // Seer's Lens
    barCount: () => bars.mesh.count,
    barFills: () => bars.fills(),
    list: () => list,
    // Kills one outright, even a burrower underground (a boss's fall takes its summons with it).
    kill(e) { if (!e.alive) return; e.immune = false; e.y = Math.max(e.y, 0); self.damage(e, e.hp, false, true); },
    // One spawn slot: most kinds are one enemy; bats and beetles come three to a slot, goblins two.
    spawnSlot(kind, x, z, rollElite) {
      const n = SLOT[kind] ?? 1;
      if (n === 1) return self.spawn(kind, x, z, rollElite?.(kind));
      for (let i = 0; i < n; i++) self.spawn(kind, x + Math.cos(i * 2.1) * 0.7, z + Math.sin(i * 2.1) * 0.7, rollElite?.(kind));
    },
    aliveCount() { let n = 0; for (const e of list) if (e.alive) n++; return n; },
    spawn(kind, x, z, elite = null, split = false) {
      const tpl = enemyTemplate(kind);
      const def = BOSSES[kind] ?? ENEMIES[kind], hp = Math.round(def.hp * self.hpMul * (elite ? ELITE.hp : split ? ELITE.splitting.hp : 1));
      const size = elite ? ELITE.size : split ? ELITE.splitting.size : 1;
      const e = {
        kind, x, z, y: 0, facing: Math.PI, hp, maxHp: hp, alive: true, by: null, pose: null,
        elite, split, size, dmgMul: elite ? ELITE.damage : 1, motes: elite ? ELITE.motes : split ? 0 : 1,
        radius: RADIUS[kind], flying: FLIERS.has(kind), blobR: tpl.blobR * size, s0: tpl.scale * size,
        immune: kind === "burrower" || kind === "deep_maw", // underground: no damage, not targeted, not in the way (until it surfaces)
        state: "move", t: 0, cd: 0.5 + Math.random() * 1.2, hitT: 0, flashT: -1, squashT: 0, dieT: 0, act: 0, actP: 0, // cd below an archer's 1.75 s "just shot" pose
        burnT: 0, burnAcc: 0, stripAcc: 0, burnFx: null, hitDone: false, aimX: 0, aimZ: 0,
        dx: 0, dz: 0, orbit: Math.random() * 6.28, cx: 0, cz: 0, next: "slam", slamCd: 2 * BOSS_GAP, sweepCd: 3 * BOSS_GAP, summoned: false, staggerT: 0, n: 0, moveCd: def.moveCd ?? 0, // n: attacks made (which one comes next)
      };
      list.push(e);
      return e;
    },
    // Slows one for t s (frost): it moves, winds up and recovers at half speed (a boss at 0.8).
    slow(e, t) { if (!self.puppet) e.slowT = Math.max(e.slowT ?? 0, t); },
    // A hit's weight: slides e back along (dx, dz), further the harder it was; a heavy one makes it falter a moment
    // (no wind-up, no step). Bosses, stone golems, riot units and whatever is underground stand fast.
    shove(e, dx, dz, dmg) {
      if (self.puppet || !e.alive || e.immune || isBoss(e.kind) || heavy(e.kind)) return;
      const l = Math.hypot(dx, dz) || 1, v = (dmg < HEAVY ? 0.15 : Math.min(1.2, 0.4 + dmg / 60)) / SLIDE; // metres over the slide's decay time
      e.kx = (dx / l) * v; e.kz = (dz / l) * v;
      if (dmg >= HEAVY) e.falterT = Math.max(e.falterT ?? 0, 0.3);
    },
    // Snared or stunned: e stands fast for t s, its wind-up lost. Bosses only slow.
    hold(e, t) {
      if (self.puppet || !e.alive || e.immune) return;
      if (isBoss(e.kind)) return self.slow(e, t);
      if (e.state === "windup" || e.state === "punch" || e.state === "aim" || e.state === "burst") interrupt(e);
      e.falterT = Math.max(e.falterT ?? 0, t);
    },
    // Knocked into the air at v m/s, helpless until it lands (and a moment after); at most `max` times before it does.
    launch(e, v, max = 99) {
      if (self.puppet || !e.alive || e.immune || !launches(e)) return false;
      if (!e.up) { interrupt(e); e.up = 1; e.airV = 0; }
      if (e.up++ <= max) e.airV = Math.max(e.airV, v);
      return true;
    },
    slam(e) { if (!self.puppet && e.up) e.airV = -18; }, // out of the air, straight down
    // Applies damage, shows it, and handles death. burn starts (or refreshes) a 5 dps, 3 s burn.
    damage(e, n, burn = false, sure = false) { // sure: the whole hit lands (no crown or stone front)
      if (!e.alive || e.immune || e.y < -0.5) return; // a burrower underground (a guest's copy shows it below the floor)
      if (!sure && e.elite !== "warded" && list.some((w) => w.alive && w.elite === "warded" && Math.hypot(w.x - e.x, w.z - e.z) <= ELITE.warded.radius))
        n *= ELITE.warded.take;
      if (self.puppet) { // a guest's own hit (by is its hero): feedback now, damage on the host; strips and burns are the host's to show
        if (self.by) { fx?.damageNumber(e.x, e.z, n); fx?.hitSpark(e.x, e.z, n); } // shortcut: a guest's own number skips the Maw's crown (no state on a copy), fix if guests notice
        return;
      }

      if (self.by) e.by = self.by;
      // The Maw's crystal crown, or a golem's stone front facing whoever hit it, turns most of a hit (grey number).
      let crown = !sure && e.kind === "deep_maw" && (e.state === "up" || e.state === "bite");
      if (crown) n = Math.max(1, Math.round(n * BOSSES.deep_maw.crown));
      else if (!sure && e.kind === "golem" && !(e.falterT > 0)) { // stunned, it stands open
        if (atFront(e)) { crown = true; n = Math.max(1, Math.round(n * ENEMIES.golem.shell)); }
      } else if (!sure && e.kind === "riot" && !e.broken && !(e.falterT > 0) && atFront(e)) { // its shield takes the whole hit
        e.shield = (e.shield ?? ENEMIES.riot.shield) - n;
        fx?.damageNumber(e.x, e.z, n, true); fx?.hitSpark(e.x + Math.sin(e.facing) * 0.6, e.z + Math.cos(e.facing) * 0.6, n);
        self.onSound?.("hit");
        if (e.shield > 0) return;
        e.broken = true; interrupt(e); e.falterT = ENEMIES.riot.dazed; // down it goes: wide open
        fx?.zap(e.x, e.z, 1.4); fx?.glint(e.x, 1.4, e.z);
        return;
      }
      e.hp -= n;
      e.hitT = 0;
      if (e.flashT < FLASH - 0.34) e.flashT = FLASH; // at most 3 white flashes a second, however fast the blows
      e.squashT = SQUASH;
      fx?.damageNumber(e.x, e.z, n, crown);
      fx?.hitSpark(e.x, e.z, n);
      self.onSound?.("hit");
      if (burn) { e.burnT = 3; fx?.burn(e); }
      const B = BOSSES[e.kind];
      if (B && !e.summoned && e.hp > 0 && e.hp <= e.maxHp * B.summonAt) {
        e.summoned = true; e.staggerT = 0.6;
        for (let i = 0; i < B.summon; i++) self.spawnSlot(B.summonKind, Math.max(-7, Math.min(7, e.x + (i ? 1.8 : -1.8))), Math.max(-4.5, Math.min(4.5, e.z + 0.5)));
      }
      if (e.hp > 0) return;
      e.hp = 0;
      e.alive = false;
      e.arena = null;
      if (e.elite === "volatile") self.bursts.push({ x: e.x, z: e.z, t: null });
      // Spawn before onKill, so even a nested kill sees both halves in the room.
      if (e.elite === "splitting") for (const side of [-1, 1]) self.spawn(e.kind, e.x + side * e.radius, e.z, null, true);
      if (ENEMIES[e.kind]?.sac) self.clouds.push({ x: e.x, z: e.z, r: 1.3, t: 2.6, age: 0 }); // a puffer pops
      e.dieT = DIE;
      if (self.lying && e.kind !== "deep_maw") { e.lie = Math.random() < 0.5 ? ACTIONS.flop : ACTIONS.curl; e.dieT = LIE; } // its body is another mesh: the worm keeps its own end
      self.onSound?.("kill");
      killInfo.kind = e.kind; killInfo.x = e.x; killInfo.z = e.z; killInfo.by = e.by; killInfo.motes = e.motes; killInfo.burning = e.burnT > 0;
      self.onKill?.(killInfo);
      if (isBoss(e.kind)) self.onBossDead?.();
    },
    update(dt, hero, room, projectiles, fxSys, decoys = null) {
      fx = fxSys;
      simT += dt;
      ghosts = decoys ? decoys.list() : noGhosts;
      if (Array.isArray(hero)) heroes = hero; else { solo[0] = hero; heroes = solo; }
      for (const h of heroes) { // how each hero is moving, for lead()
        if (!h || !(dt > 0)) continue;
        const v = seen.get(h) ?? { x: h.x, z: h.z, vx: 0, vz: 0 }, k = Math.min(1, dt * 8), jump = Math.hypot(h.x - v.x, h.z - v.z) > 8 * dt + 0.05; // a dash or a blink is not a run
        v.vx += ((jump ? 0 : (h.x - v.x) / dt) - v.vx) * k; v.vz += ((jump ? 0 : (h.z - v.z) / dt) - v.vz) * k;
        v.x = h.x; v.z = h.z;
        seen.set(h, v);
      }
      blobs.begin();
      for (let i = 0; i < heroes.length; i++) if (!heroes[i].dead) blobs.add(heroes[i].x, heroes[i].z, 0.45);
      for (let i = 0; i < list.length && !self.puppet; i++) {
        const e = list[i];
        if (!e.alive) continue;
        const hero = target(e);
        if (e.staggerT > 0 && e.state !== "slam" && e.state !== "sweep") e.staggerT -= dt; // a slam or sweep in progress shows over it, so it waits
        if (e.slowT > 0) { e.slowT -= dt; if ((e.frostT = (e.frostT ?? 0) - dt) <= 0) { e.frostT = 0.35; fx?.frost(e.x, e.z); } }
        if (e.burnT > 0) {
          e.burnAcc += 5 * dt;
          if (e.burnAcc >= 5) { e.burnAcc -= 5; self.damage(e, 5); if (!e.alive) continue; }
          e.burnT -= dt; // last: what the burn itself kills dies burning
        }
        if (e.kx || e.kz) { // sliding back from a hit
          e.x += e.kx * dt; e.z += e.kz * dt;
          const k = Math.exp(-dt / SLIDE);
          e.kx *= k; e.kz *= k;
          if (Math.abs(e.kx) + Math.abs(e.kz) < 0.05) e.kx = e.kz = 0;
        }
        e.prey = hero;
        if (e.rain || e.drops?.length) fall(e, dt);
        if (e.up) {
          e.y += e.airV * dt; e.airV -= 18 * dt;
          if (e.y <= 0) { e.y = e.up = 0; e.falterT = Math.max(e.falterT ?? 0, 0.5); fx?.dust(e.x, e.z); }
        } else if (e.falterT > 0) e.falterT -= dt;
        else if (!hero) { e.state = "move"; if (e.seq) { e.seq = null; e.y = 0; e.immune = false; } }
        else if (!e.idle) { // idle: test-only static crowds
          const tick = e.slowT > 0 ? dt * (isBoss(e.kind) ? 0.8 : 0.5) : dt;
          AI[e.kind](e, e.elite === "swift" ? haste(e, tick) : tick, hero, projectiles);
        }
        if (e.alive && isBoss(e.kind) && e.hp < e.maxHp / 2 && heroes.some((h) => !h.dead)) updateArena(e, dt, heroes, fx);
        collide(e, e.radius, room.solids, room.doors, e.flying || e.immune); // fliers and a burrower underground pass over/under props
      }
      if (!self.puppet) {
        separate();
        if (self.bursts.length) burst(dt);
        if (self.clouds.length) drift(dt);
      }
      for (let i = list.length - 1; i >= 0 && !self.puppet; i--) {
        const e = list[i];
        if (!e.alive) {
          e.dieT -= dt;
          if (e.dieT <= 0) { // the crumble is over: burst into the Motes it dropped
            if (e.motes) fx?.moteBurst(e.x, e.z, MOTE_DROPS[isBoss(e.kind) ? "boss" : e.kind] * e.motes);
            list[i] = list[list.length - 1]; list.pop(); continue;
          }
          e.y = Math.max(0, e.y - dt * 4); // a gargoyle drops to the floor as it crumbles
        }
        e.flashT -= dt;
        e.squashT -= dt;
      }
      for (const k of KINDS) crowds[k].begin();
      bars.begin();
      for (const b of self.bursts) fx?.warning(b.x, b.z, ELITE.volatile.radius, b.t / ELITE.volatile.warn);
      for (const c of self.clouds) fx?.cloud?.(c.x, c.z, c.r, Math.min(1, c.age * 2.5, c.t * 2), c.age);
      let maw = null;
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e.alive && e.elite) fx?.elite(e.x, e.z, e.radius * 1.9, ELITE.colors[e.elite]);
        if (e.arena && !self.puppet && heroes.every((h) => h.dead)) e.arena = null;
        if (e.alive && e.arena) {
          if (!e.told) { e.told = true; self.onArena?.(BOSSES[e.kind].arena.text); }
          drawArena(e, fx);
        }
        if (e.pose) for (let k = 0; k < 4; k++) out[k] = e.pose[k]; // puppet: the host's pose
        else enemyPose(e, simT, out);
        if (e.pose) { // and its flinch, from the flash the host sent
          const lit = out[3] % 2 >= 1;
          if (lit && !e.lit) e.squashT = SQUASH; else e.squashT -= dt;
          e.lit = lit;
        }
        if (!e.seen && !(e.age > 0.2) && e.y > -0.5 && e.alive) fx?.arrive?.(e.x, e.z, e.radius); // older: a guest walking in on a fight
        e.seen = true;
        e.age = (e.age ?? 0) + dt;
        e.act = out[1]; e.actP = out[2]; // for the test hooks and telegraphs
        const hero = e.act === ACTIONS.draw && e.kind !== "zero_day" && e.kind !== "puffer" && !isBoss(e.kind) && target(e);
        if (hero) { // the archer's aim line, tracking the hero until the shot
          [e.aimX, e.aimZ] = e.kind === "archer" ? lead(hero, Math.hypot(hero.x - e.x, hero.z - e.z) / ENEMIES.archer.arrowSpeed) : [hero.x, hero.z];
          const dx = e.aimX - e.x, dz = e.aimZ - e.z, l = Math.hypot(dx, dz) || 1;
          fx?.bowLine(e.x + (dx / l) * 0.5, e.z + (dz / l) * 0.5, e.aimX, e.aimZ, e.actP);
        }
        const Q = BOSSES.zero_day; // lanes and the laser come from the pose, so a guest's copy draws them too
        if (e.act === ACTIONS.windup && ENEMIES[e.kind]?.lane) fx?.lane(e.x, e.z, e.facing, ENEMIES[e.kind].lane.len, ENEMIES[e.kind].lane.w, e.actP);
        else if (e.kind === "zero_day" && e.act === ACTIONS.draw) fx?.lane(e.x, e.z, e.facing, Q.lane.len, Q.lane.w, e.actP);
        else if (e.kind === "zero_day" && e.act === ACTIONS.swoop) {
          if (e.actP < LASER_AT) fx?.lane(e.x, e.z, e.facing, Q.laser.len, Q.laser.w, e.actP / LASER_AT);
          else fx?.laser(e.x + Math.sin(e.facing) * 0.9, e.z + Math.cos(e.facing) * 0.9, e.facing, Q.laser.len, Q.laser.w);
        }
        for (let k = 0; k < 4; k++) p4[k] = out[k];
        compose(e);
        crowds[e.kind].add(m16, p4);
        if (e.kind !== "goblin_king" || e.y > -0.5) blobs.add(e.x, e.z, e.blobR); // no shadow while he is gone
        if (self.showBars && e.alive && !e.immune && e.y > -0.5) bars.add(e.x, e.y + barY[e.kind] * e.size, e.z, Math.max(0, e.hp / e.maxHp));
        if (e.kind === "deep_maw") maw = e;
      }
      worm.update(maw, dt);
      for (const k of KINDS) crowds[k].end();
      bars.end();
      blobs.end();
    },
    clear() {
      list.length = self.bursts.length = self.clouds.length = 0;
      for (const k of KINDS) { crowds[k].begin(); crowds[k].end(); }
      bars.begin(); bars.end();
      worm.reset();
    },
    // Shows one instance of each of these kinds (out of sight below the floor) so a warm-up frame compiles and draws
    // every crowd's programs; warm(false) hides them again.
    warm(on, kinds) {
      p4.fill(0);
      for (const k of kinds) {
        crowds[k].begin();
        if (on) { compose({ squashT: 0, s0: 1, facing: 0, x: 0, y: -50, z: 0 }); crowds[k].add(m16, p4); }
        crowds[k].end();
      }
    },
  };
  let fx = null;
  // Whoever hit e (or the nearest hero) stands before it.
  const atFront = (e) => {
    const h = self.by ?? nearestHero(e), d = h ? Math.hypot(h.x - e.x, h.z - e.z) : 0;
    return d > 1e-6 && !behind(h, e) && ((h.x - e.x) * Math.sin(e.facing) + (h.z - e.z) * Math.cos(e.facing)) / d > 0.35;
  };
  const nearestHero = (e) => {
    let best = null, bd = Infinity;
    for (let i = 0; i < heroes.length; i++) { const h = heroes[i], d = !h || h.dead ? Infinity : Math.hypot(h.x - e.x, h.z - e.z); if (d < bd) { bd = d; best = h; } }
    return best;
  };
  // Turns toward (tx, tz) at most rate rad/s (a golem is slow to come round: get behind it).
  const turnSlow = (e, tx, tz, rate, dt) => {
    let d = Math.atan2(tx - e.x, tz - e.z) - e.facing;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    e.facing += Math.max(-rate * dt, Math.min(rate * dt, d));
  };
  const clampX = (x) => Math.max(-7.5, Math.min(7.5, x)), clampZ = (z) => Math.max(-4.5, Math.min(4.5, z));

  // Enemies keep apart from each other and from the heroes (fliers pass over).
  function separate() {
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a.alive || a.flying || a.immune) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (!b.alive || b.flying || b.immune) continue;
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), min = a.radius + b.radius;
        if (d >= min || d < 1e-6) continue;
        const k = (min - d) / d / 2;
        a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k;
      }
      for (let h = 0; h < heroes.length; h++) {
        const hero = heroes[h];
        if (hero.dead || a.state === "lunge") continue; // a dash runs on through
        const dx = a.x - hero.x, dz = a.z - hero.z, d = Math.hypot(dx, dz), min = a.radius + 0.4;
        if (d < min && d > 1e-6) { a.x += (dx / d) * (min - d); a.z += (dz / d) * (min - d); }
      }
    }
  }

  function burst(dt) {
    const V = ELITE.volatile;
    for (let i = self.bursts.length - 1; i >= 0; i--) {
      const b = self.bursts[i];
      b.t = b.t === null ? 0 : b.t + dt; // first show a full warning, even on a slow frame
      if (b.t < V.warn) continue;
      self.bursts.splice(i, 1);
      fx?.boom(b.x, b.z, V.radius);
      for (const h of heroes) if (!h.dead && Math.hypot(h.x - b.x, h.z - b.z) <= V.radius && !clearsGround(h, DODGE.slam)) h.hit(V.dmg);
    }
  }

  function haste(e, dt) {
    const extra = dt * (ELITE.swift.cooldown - 1);
    // The last DRAW seconds of a ranged cooldown are the aim line itself. Never eat into them.
    const tell = ENEMIES[e.kind].keepDist && e.kind !== "gunner" ? DRAW : 0;
    e.cd -= Math.min(extra, Math.max(0, e.cd - tell - dt));
    if (e.state === "recover" || e.state === "punched" || e.state === "flee") e.t -= extra;
    // Only after the full tell, advance the charge and its clock together. Stop at the marked endpoint.
    if (e.state === "lunge" || e.state === "swoop") return Math.min(e.t, dt * ELITE.swift.speed);
    return dt;
  }

  const step = (e, dx, dz, speed, dt) => {
    if (e.elite === "swift") speed *= ELITE.swift.speed;
    const l = Math.hypot(dx, dz);
    if (l < 1e-6) return;
    e.x += (dx / l) * speed * dt;
    e.z += (dz / l) * speed * dt;
  };

  // Lobs a bomb or a sac (B: dmg, radius, flight, cloud) to land on (tx, tz) after B.flight s: it bursts over every hero in
  // its ring who isn't in the air, and may leave a cloud there for B.cloud s.
  function lob(e, B, tx, tz, projectiles) {
    const y0 = 1.8, dist = Math.max(0.5, Math.hypot(tx - e.x, tz - e.z)), T = B.flight, g = 12;
    fx?.ring(tx, tz, B.radius, T);
    projectiles.fire({ x: e.x, z: e.z, y: y0, dx: tx - e.x, dz: tz - e.z, speed: dist / T, dmg: B.dmg, from: "enemy", kind: B.cloud ? "sac" : "bomb", g,
      slope: (0.5 * g * T * T - y0) / dist,
      land: () => {
        if (B.cloud) { self.clouds.push({ x: tx, z: tz, r: B.radius, t: B.cloud, age: 0 }); fx?.hitSpark(tx, tz, 20); fx?.dust(tx, tz); } else fx?.boom(tx, tz, B.radius);
        self.onSound?.("rumble");
        for (let i = 0; i < heroes.length; i++) { const h = heroes[i]; if (!h.dead && Math.hypot(h.x - tx, h.z - tz) <= B.radius && !clearsGround(h, DODGE.slam)) h.hit(B.dmg); } // in the ring that was shown, wherever a slow frame let it drop
      } });
  }
  // Clouds thin out; whoever stands in one that has spread (half a second) breathes it in.
  function drift(dt) {
    for (let i = self.clouds.length - 1; i >= 0; i--) {
      const c = self.clouds[i];
      c.t -= dt; c.age += dt;
      if (c.t <= 0) { self.clouds.splice(i, 1); continue; }
      if (c.age > 0.5) for (const h of heroes) if (!h.dead && Math.hypot(h.x - c.x, h.z - c.z) < c.r && !clears(h, 1.2)) h.hit(ENEMIES.puffer.dmg);
    }
  }

  // Where a running hero will be in t s, if it keeps on (share of it: a change of step still throws the aim off).
  function lead(h, t, share = 0.6) {
    const v = seen.get(h);
    return v ? [h.x + v.vx * t * share, h.z + v.vz * t * share] : [h.x, h.z];
  }
  // Broken off: whatever it was winding up is lost.
  function interrupt(e) {
    if (["windup", "punch", "step", "aim", "burst"].includes(e.state)) { e.state = "recover"; e.t = 0.3; if (!e.flying) e.y = 0; }
    e.again = false; e.seq = null;
  }
  // Melee enemies take turns: at most TURNS wind up or swoop at one hero at a time.
  const striking = (o) => o.state === "windup" || o.state === "swoop" || o.state === "punch" || o.again; // again: a second cut is still to come
  const myTurn = (e) => list.reduce((n, o) => n + (o !== e && o.alive && o.prey === e.prey && striking(o) ? 1 : 0), 0) < TURNS;
  // Waiting for its turn: keeps r m off and works its way round to the hero's back.
  function circle(e, hero, r, speed, dt) {
    const dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz) || 1, off = (hero.facing ?? 0) + Math.PI - Math.atan2(-dx, -dz);
    const w = Math.atan2(Math.sin(off), Math.cos(off)), side = Math.abs(w) < 0.4 ? 0 : Math.sign(w), k = Math.max(-1, Math.min(1, d - r));
    if (side || Math.abs(k) > 0.2) step(e, (dx * k - dz * side) / d, (dz * k + dx * side) / d, speed, dt);
    turn(e, hero.x, hero.z);
  }
  // Sees a swing coming from close by and hops back out of it, at most every cd s. True while it is still backing off.
  function hop(e, hero, dt, cd) {
    e.hopT = (e.hopT ?? 0) - dt;
    const a = hero.anim, dx = e.x - hero.x, dz = e.z - hero.z, d = Math.hypot(dx, dz) || 1;
    if (e.hopT > 0) return e.hopT > cd - 0.5;
    if (a?.action !== "swing" || a.p > 0.3 || d > 2.6 || !inSwing(hero, e, 2.6, 140)) return false;
    e.hopT = cd;
    e.kx = (dx / d) * (1.7 / SLIDE); e.kz = (dz / d) * (1.7 / SLIDE);
    fx?.dust(e.x, e.z);
    return true;
  }
  // Rings that burst after a moment: a ruin mage's rune, the Regent's falling blades, the Maw's crystals. Rain follows
  // the heroes: each ring opens where one of them is heading. Jump or leave them.
  function drop(e, x, z, R, falling) {
    x = clampX(x); z = clampZ(z);
    (e.drops ??= []).push({ x, z, t: R.warn, R });
    fx?.ring(x, z, R.radius, R.warn);
    if (falling) fx?.volley(x, z, R.radius, R.warn);
  }
  function fall(e, dt) {
    const up = heroes.filter((h) => h && !h.dead);
    if (e.rain && (e.rain.t -= dt) <= 0) {
      const h = up[e.rain.left % (up.length || 1)];
      e.rain.t = e.rain.R.every;
      if (h) drop(e, ...lead(h, e.rain.R.warn, 0.5), e.rain.R, true);
      if (--e.rain.left <= 0) e.rain = null;
    }
    for (let i = (e.drops?.length ?? 0) - 1; i >= 0; i--) {
      const q = e.drops[i];
      if ((q.t -= dt) > 0) continue;
      e.drops.splice(i, 1);
      fx?.zap(q.x, q.z, q.R.radius); fx?.hitSpark(q.x, q.z, q.R.dmg * 2);
      for (const h of up) if (Math.hypot(h.x - q.x, h.z - q.z) <= q.R.radius && !clearsGround(h, DODGE.slam)) h.hit(q.R.dmg * e.dmgMul);
    }
  }
  // Stands on e's lane: the strip `len` by `w` m along its facing.
  const inLane = (e, h, len, w) => {
    const dx = h.x - e.x, dz = h.z - e.z, s = Math.sin(e.facing), c = Math.cos(e.facing), a = dx * s + dz * c;
    return a > -0.3 && a < len + 0.3 && Math.abs(dx * c - dz * s) < w / 2 + 0.3;
  };
  // Runs down its lane at a rush, hitting each hero it meets once (a jump clears it).
  function lunge(e, dt, K) {
    const v = K.lane.len / K.dash;
    e.x = Math.max(-8.4, Math.min(8.4, e.x + Math.sin(e.facing) * v * dt)); e.z = Math.max(-5.4, Math.min(5.4, e.z + Math.cos(e.facing) * v * dt));
    for (const h of heroes) if (!h.dead && !e.rammed.includes(h) && Math.hypot(h.x - e.x, h.z - e.z) < K.lane.w / 2 + 0.5 && !clears(h, DODGE.blade)) { e.rammed.push(h); h.hit(K.dmg * e.dmgMul, e); }
  }
  // A blade's blow on every hero it reaches.
  function cut(e, B, high, color) {
    fx?.slash(e.x, e.z, e.facing, B.range, B.arc, color, 0.3);
    for (const h of heroes) if (h && !h.dead && inSwing(e, h, B.range, B.arc) && !clears(h, high)) h.hit(B.dmg * e.dmgMul, e);
  }
  // A boss's longer moves (combat.js BOSSES moves): begin one, then act() runs its steps.
  function begin(e, hero, name) { e.seq = BOSSES[e.kind].moves[name]; e.i = -1; e.n++; next(e, hero); }
  function next(e, hero) {
    const last = e.seq[e.i], S = e.seq[++e.i];
    if (!S) {
      e.state = "recover"; e.t = e.dur = (last.rec ?? 0.7) * (last.dizzy ? 1 : BOSS_GAP); e.seq = null;
      if (last.dizzy) e.falterT = last.dizzy;
      if (last.back) { e.kx = -Math.sin(e.facing) * (2 / SLIDE); e.kz = -Math.cos(e.facing) * (2 / SLIDE); fx?.dust(e.x, e.z); }
      return;
    }
    e.state = "step"; e.t = e.dur = S.t * (e.summoned && !S.ram && !S.spin && !S.laser ? 0.85 : 1);
    if (S.vanish) { fx?.smoke(e.x, e.z, 1.4); self.onSound?.("dash"); e.y = -4; e.immune = true; } // out of sight and out of reach
    if (S.ground) {
      const [x, z] = S.leap ? lead(hero, e.t, 0.5) : [e.x, e.z];
      e.x0 = e.x; e.z0 = e.z; e.cx = S.leap ? clampX(x) : x; e.cz = S.leap ? clampZ(z) : z;
      fx?.ring(e.cx, e.cz, S.ground.radius, e.t);
    }
    if (S.ram) { e.rammed = []; e.ax = null; }
    if (S.laser) { e.rammed = []; e.side = -(e.side ?? 1); e.from = null; }
  }
  function act(e, dt, hero, projectiles) {
    const S = e.seq[e.i], fwd = [Math.sin(e.facing), Math.cos(e.facing)];
    if (S.ram) { // straight on, steering a little; a wall or a prop stops it cold
      if (e.ax != null && Math.hypot(e.x - e.ax, e.z - e.az) < S.ram.speed * e.adt * 0.4) {
        interrupt(e); e.falterT = S.ram.dazed;
        fx?.dust(e.x, e.z); fx?.hitSpark(e.x + fwd[0], e.z + fwd[1], 40); self.onSound?.("rumble"); self.onSlamLanded?.();
        return;
      }
      turnSlow(e, hero.x, hero.z, 0.5, dt);
      e.ax = e.x; e.az = e.z; e.adt = dt;
      step(e, fwd[0], fwd[1], S.ram.speed, dt);
      if ((e.dust = (e.dust ?? 0) - dt) <= 0) { e.dust = 0.15; fx?.dust(e.x, e.z); }
      for (const h of heroes) if (!h.dead && !e.rammed.includes(h) && Math.hypot(h.x - e.x, h.z - e.z) < e.radius + 0.7 && !clears(h, DODGE.blade)) { e.rammed.push(h); h.hit(S.ram.dmg, e); }
      if (e.state !== "step") return; // broken off by the hit's answer (a clash)
    } else if (S.spin) { // after you, cutting all round
      if (Math.hypot(hero.x - e.x, hero.z - e.z) > e.radius + 0.6) step(e, hero.x - e.x, hero.z - e.z, S.spin.speed, dt);
      const n = Math.floor((e.dur - e.t) / S.spin.every);
      if (n !== e.cuts) { e.cuts = n; if (n) { cut(e, { dmg: S.spin.dmg, range: S.spin.range, arc: 360 }, DODGE.blade, HUE.goblin_king); fx?.dust(e.x, e.z); } }
      if (e.state !== "step") return;
    } else if (S.lane) { // a flash step to the end of the lane, through whoever stands on it
      if (e.t > S.lane.lock) turn(e, hero.x, hero.z);
      else if (e.t <= 0) {
        const L = BOSSES.zero_day.lane, x0 = e.x, z0 = e.z;
        const hit = heroes.filter((h) => !h.dead && inLane(e, h, L.len, L.w) && !clears(h, DODGE.blade));
        e.x = clampX(x0 + fwd[0] * L.len); e.z = clampZ(z0 + fwd[1] * L.len);
        fx?.tracer(x0, z0, e.x, e.z, "#ff3d8a", 1.2); fx?.arc({ x: x0, z: z0 }, e); fx?.dust(x0, z0); fx?.dust(e.x, e.z);
        self.onSound?.("dash");
        for (const h of hit) h.hit(S.lane.dmg, e);
      }
    } else if (S.laser) { // aims to one side of its prey, then sweeps the beam across to the other
      const Z = BOSSES.zero_day.laser, arc = (Z.arc * Math.PI) / 180, u = (e.dur - e.t - Z.tell) / (e.dur - Z.tell);
      if (u < 0) e.facing = Math.atan2(hero.x - e.x, hero.z - e.z) - (e.side * arc) / 2;
      else {
        if (e.from === null) { e.from = e.facing; self.onSound?.("beam"); }
        e.facing = e.from + e.side * arc * Math.min(1, u);
        for (const h of heroes) if (!h.dead && !e.rammed.includes(h) && inLane(e, h, Z.len, Z.w) && !clears(h, DODGE.blade)) { e.rammed.push(h); h.hit(Z.dmg); }
      }
    } else if (S.vanish) { // comes out behind its prey, wherever that has gone
      if (e.t <= 0) {
        const f = hero.facing ?? 0;
        e.x = clampX(hero.x - Math.sin(f) * S.vanish); e.z = clampZ(hero.z - Math.cos(f) * S.vanish);
        e.y = 0; e.immune = false;
        turn(e, hero.x, hero.z);
        fx?.smoke(e.x, e.z, 1.2);
      }
    } else if (S.leap) {
      const u = Math.max(0, (1 - e.t / e.dur - 0.35) / 0.65);
      turn(e, e.cx, e.cz);
      e.x = e.x0 + (e.cx - e.x0) * u; e.z = e.z0 + (e.cz - e.z0) * u; e.y = Math.max(0, Math.sin(Math.PI * Math.min(1, u))) * S.leap;
    } else if (S.rush && e.t <= S.rush) { if (Math.hypot(hero.x - e.x, hero.z - e.z) > e.radius + 0.9) step(e, fwd[0], fwd[1], S.speed, dt); }
    else if (!S.ground && e.t > 0.12) turn(e, hero.x, hero.z);
    if (S.blade) tell(e, dt, e.kind === "hollow_regent" ? 2.4 : 1.6, 0.9, 0.6);
    if (e.t > 0) return;
    if (S.blade) cut(e, S.blade, DODGE.sweep, HUE[e.kind] ?? "#ff8a3d");
    if (S.bombs) for (let k = 0; k < S.bombs + (e.summoned ? 2 : 0); k++) { // the first where you're heading, the rest around it
      const B = BOSSES[e.kind].bombs, [x, z] = lead(hero, B.flight, 0.6);
      lob(e, B, clampX(x + (k ? (Math.random() - 0.5) * 5 : 0)), clampZ(z + (k ? (Math.random() - 0.5) * 4 : 0)), projectiles);
    }
    if (S.rain) e.rain = { left: S.rain.n, t: 0, R: S.rain };
    if (S.ground) {
      e.y = 0;
      fx?.hitSpark(e.cx, e.cz, S.ground.dmg * 2); fx?.dust(e.cx, e.cz);
      self.onSound?.("rumble"); self.onSlamLanded?.();
      for (const h of heroes) if (!h.dead && Math.hypot(h.x - e.cx, h.z - e.cz) <= S.ground.radius && !clearsGround(h, DODGE.slam)) h.hit(S.ground.dmg);
    }
    if (e.state === "step") next(e, hero); // not if a clash just broke it
  }
  // Time for a longer move? One every moveCd s of walking about, sooner after half its health.
  function ready(e, dt) {
    if ((e.moveCd -= dt) > 0) return false;
    e.moveCd = BOSSES[e.kind].moveCd * (e.summoned ? 0.7 : 1);
    return true;
  }

  // The glint that says a blow is about to land: TELL s before it, on the weapon (ahead and to the side in the model, m).
  function tell(e, dt, y, ahead, side) {
    if (e.t > TELL || e.t + dt <= TELL) return;
    const c = Math.cos(e.facing), s = Math.sin(e.facing);
    fx?.glint(e.x + side * c + ahead * s, y, e.z - side * s + ahead * c);
  }
  const AI = {
    knight(e, dt, hero) {
      const K = ENEMIES.knight, dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz);
      e.t -= dt;
      if (e.state === "move") {
        turn(e, hero.x, hero.z);
        const turnNow = d < K.heavy.reach && myTurn(e), pick = e.n ? Math.random() : 1; // the first cut is always a plain one
        if (turnNow && (d <= K.range || (pick < dt * 0.8 && d > 2.2))) { // from further off, now and then, only the heavy one
          e.big = d > K.range || pick < 0.25; e.again = !e.big && pick < 0.6;
          e.n++;
          e.state = "windup"; e.t = e.dur = e.big ? K.heavy.windup : K.windup;
        } else if (d > K.range + 1.6 || (turnNow && d > K.range)) step(e, dx, dz, K.speed, dt);
        else circle(e, hero, K.range + 1.3, K.speed * 0.5, dt);
      } else if (e.state === "windup") {
        turn(e, hero.x, hero.z);
        tell(e, dt, 1.62, 0.53, 0.42);
        e.y = 0.08 * Math.sin((1 - e.t / e.dur) * Math.PI); // a little hop as it raises the blade
        if (e.big && e.t <= 0.2 && d > 1.1) step(e, dx, dz, K.heavy.rush / 0.2, dt); // the heavy one comes at you
        if (e.t <= 0) {
          e.y = 0;
          e.state = "recover"; e.t = 0.7;
          fx?.slash(e.x, e.z, e.facing, K.range, 90, "#ff5a4a", 0.18);
          if (inSwing(e, hero, K.range + 0.4, 100) && !clears(hero, DODGE.blade)) hero.hit((e.big ? K.heavy.dmg : K.dmg) * e.dmgMul, e);
        }
      } else if (e.again && e.t < 0.55) { e.again = false; e.state = "windup"; e.t = e.dur = K.again; } // straight into the second cut
      else if (e.t <= 0) e.state = "move";
    },
    // Also the bat's (smaller orbit, its own numbers and heights, a jittery wobble).
    gargoyle(e, dt, hero, _p, G = ENEMIES.gargoyle, hover = 0.9, low = 0.15, orbitR = 4) {
      e.t -= dt; e.cd -= dt; e.orbit += dt * 0.8;
      if (e.state === "move") {
        const tx = hero.x + Math.sin(e.orbit) * orbitR, tz = hero.z + Math.cos(e.orbit) * orbitR;
        step(e, tx - e.x, tz - e.z, G.speed * 0.6, dt);
        turn(e, hero.x, hero.z);
        e.y = hover + 0.15 * Math.sin(e.orbit * 4);
        if (e.cd <= 0 && Math.hypot(hero.x - e.x, hero.z - e.z) < 9 && myTurn(e)) {
          e.state = "swoop"; e.hitDone = false;
          const l = Math.hypot(hero.x - e.x, hero.z - e.z) || 1;
          e.dx = (hero.x - e.x) / l; e.dz = (hero.z - e.z) / l;
          e.t = Math.min(1, (l + 2) / (G.speed * 2.2));
        }
      } else if (e.state === "swoop") {
        e.x += e.dx * G.speed * 2.2 * dt;
        e.z += e.dz * G.speed * 2.2 * dt;
        e.facing = Math.atan2(e.dx, e.dz);
        e.y += ((hero.y ?? 0) + low - e.y) * Math.min(1, dt * 10); // dives to the hero's height: jumping won't shake it
        if (!e.hitDone && Math.hypot(hero.x - e.x, hero.z - e.z) < 0.9 && inBody(hero, e.y - low + 0.9)) { e.hitDone = true; hero.hit(G.dmg * e.dmgMul, e); }
        if (e.t <= 0) { e.state = "recover"; e.t = 0.8; }
      } else {
        e.y += (hover - e.y) * Math.min(1, dt * 3);
        if (e.t <= 0) { e.state = "move"; e.cd = G.swoopCd; }
      }
    },
    bat(e, dt, hero) {
      e.orbit += dt * (1.2 + Math.sin(e.orbit * 3.7) * 0.8); // erratic
      AI.gargoyle(e, dt, hero, null, ENEMIES.bat, 1.35, 0.35, 2.5);
    },
    // The Deep Maw (see BOSSES.deep_maw). Burrowed it chases its target (a dust trail shows where), then warns with a
    // ring and erupts under the mark; up, it can be hit and spits a shard spread; then it dives in an arc and its
    // landing sends a shockwave ring along the floor. Eruption and ring hit every hero they reach (jump to clear).
    deep_maw(e, dt, hero, projectiles) {
      const W = BOSSES.deep_maw;
      e.t -= dt;
      const each = (fn) => { for (let i = 0; i < heroes.length; i++) if (!heroes[i].dead) fn(heroes[i]); };
      if (e.state === "move") {
        e.immune = true;
        e.y += (-3.5 - e.y) * Math.min(1, dt * 6);
        step(e, hero.x - e.x, hero.z - e.z, W.speed, dt);
        if ((e.dust = (e.dust ?? 0) - dt) <= 0) { e.dust = 0.18; fx?.dust(e.x, e.z); }
        if ((e.chaseT = (e.chaseT ?? W.chase) - dt) <= 0) {
          const [x, z] = lead(hero, W.erupt.warn, 0.4);
          e.state = "warn"; e.t = W.erupt.warn; e.cx = clampX(x); e.cz = clampZ(z);
          fx?.ring(e.cx, e.cz, W.erupt.radius, W.erupt.warn);
        }
      } else if (e.state === "warn") {
        step(e, e.cx - e.x, e.cz - e.z, W.speed * 2, dt);
        if (e.t <= 0) {
          e.state = "erupt"; e.t = 0.3; e.x = e.cx; e.z = e.cz; e.immune = false;
          fx?.hitSpark(e.cx, e.cz, W.erupt.dmg * 2); fx?.dust(e.cx, e.cz);
          self.onSound?.("rumble"); self.onSlamLanded?.();
          each((h) => { if (Math.hypot(h.x - e.cx, h.z - e.cz) <= W.erupt.radius && !clearsGround(h, DODGE.slam)) h.hit(W.erupt.dmg); });
        }
      } else if (e.state === "erupt") {
        e.y += (1.6 - e.y) * Math.min(1, dt * 14);
        if (e.t <= 0) { e.state = "up"; e.t = W.up; e.spits = 0; }
      } else if (e.state === "up") {
        turn(e, hero.x, hero.z);
        e.y = 1.6 + Math.sin(simT * 3) * 0.1;
        e.biteCd = (e.biteCd ?? BOSS_GAP) - dt;
        if (e.biteCd <= 0 && e.t > 0.8 && Math.hypot(hero.x - e.x, hero.z - e.z) < W.bite.range - 0.6) { // too close: it snaps (jump it, or be gone)
          e.left = e.t; e.state = "bite"; e.t = W.bite.windup;
          return;
        }
        // It rears back (the tell), then spits a fan of crown gems, at each time in spit.at. The gems leave its mouth
        // short of a hero standing in its face, so up close they hit too.
        if (e.spits < W.spit.at.length && W.up - e.t >= W.spit.at[e.spits]) {
          e.spits++;
          const d = Math.hypot(hero.x - e.x, hero.z - e.z), a0 = Math.atan2(hero.x - e.x, hero.z - e.z), r = Math.min(1.2, d * 0.5);
          const all = e.summoned && e.spits === W.spit.at.length, n = all ? 14 : W.spit.n; // past half its health the last fan goes all round
          for (let k = 0; k < n; k++) {
            const a = a0 + (all ? (k / n) * Math.PI * 2 : ((k / (n - 1) - 0.5) * W.spit.spread * Math.PI) / 180);
            projectiles.fire({ x: e.x + Math.sin(a) * r, z: e.z + Math.cos(a) * r, dx: Math.sin(a), dz: Math.cos(a), speed: W.spit.speed, dmg: W.spit.dmg, from: "enemy", kind: "shard",
              slope: aimSlope(SHOT_Y, hero, Math.max(0.5, d - r)) }); // where the hero is (no lead): a sidestep, dash or jump beats it
          }
        }
        if (e.t <= 0) {
          e.state = "dive"; e.t = W.dive.time; e.immune = true; e.sx = e.x; e.sz = e.z;
          e.tx = Math.max(-7.5, Math.min(7.5, hero.x)); e.tz = Math.max(-4.5, Math.min(4.5, hero.z));
          e.facing = Math.atan2(e.tx - e.sx, e.tz - e.sz);
        }
      } else if (e.state === "bite") {
        if (e.t > 0.12) turn(e, hero.x, hero.z);
        tell(e, dt, 2.6, 1.0, 0);
        if (e.t <= 0) {
          cut(e, W.bite, DODGE.sweep, "#7fe6ff");
          if (e.state === "bite") { e.state = "up"; e.t = e.left; e.biteCd = W.bite.cd; }
        }
      } else if (e.state === "dive") {
        const u = 1 - Math.max(0, e.t) / W.dive.time;
        e.x = e.sx + (e.tx - e.sx) * u; e.z = e.sz + (e.tz - e.sz) * u;
        e.y = 1.6 * (1 - u) + Math.sin(Math.PI * u) * W.dive.height - 3.5 * u * u;
        if (e.t <= 0) { e.state = "shock"; e.ringR = 0; e.ringHit = []; fx?.hitSpark(e.x, e.z, 40); self.onSound?.("rumble"); self.onSlamLanded?.(); }
      } else if (e.state === "shock") {
        e.y = -3.5;
        e.ringR += W.dive.speed * dt;
        each((h) => {
          if (!e.ringHit.includes(h) && Math.abs(Math.hypot(h.x - e.x, h.z - e.z) - e.ringR) < 0.5 && !clearsGround(h, DODGE.slam)) { e.ringHit.push(h); h.hit(W.dive.dmg); }
        });
        if (e.ringR >= W.dive.ring) { if (e.summoned) e.rain = { left: W.rain.n, t: 0, R: W.rain }; e.state = "stuck"; e.t = W.stuck; e.immune = false; e.y = -0.3; } // its head wedged in the floor: punish it
      } else if (e.state === "stuck") {
        e.y = -0.3; // half out of the floor (above the -0.5 "underground" line damage uses)
        if (e.t <= 0) { e.state = "move"; e.chaseT = W.chase; }
      }
    },
    // Tunnels toward its target (only a dust trail shows), warns with a ring under it, erupts, stays up a moment.
    burrower(e, dt, hero) {
      const B = ENEMIES.burrower;
      e.t -= dt; e.cd -= dt;
      if (e.state === "move") {
        e.immune = true;
        e.y += (-1.4 - e.y) * Math.min(1, dt * 8);
        step(e, hero.x - e.x, hero.z - e.z, B.speed, dt);
        if ((e.dust = (e.dust ?? 0) - dt) <= 0) { e.dust = 0.3; fx?.dust(e.x, e.z); }
        if (e.cd <= 0 && Math.hypot(hero.x - e.x, hero.z - e.z) < 1.2) {
          e.state = "warn"; e.t = B.warn; [e.cx, e.cz] = lead(hero, B.warn, 0.5); // ahead of a hero who runs
          fx?.ring(e.cx, e.cz, B.radius, B.warn);
        }
      } else if (e.state === "warn") {
        step(e, e.cx - e.x, e.cz - e.z, B.speed * 2, dt); // slides under the mark
        if (e.t <= 0) {
          e.state = "erupt"; e.t = 0.2; e.x = e.cx; e.z = e.cz; e.immune = false;
          fx?.hitSpark(e.cx, e.cz, B.dmg * 2); fx?.dust(e.cx, e.cz);
          self.onSound?.("rumble"); self.onSlamLanded?.(); // heard and felt
          for (const h of heroes) if (!h.dead && Math.hypot(h.x - e.cx, h.z - e.cz) <= B.radius && !clearsGround(h, DODGE.slam)) h.hit(B.dmg * e.dmgMul);
        }
      } else if (e.state === "erupt") {
        e.y += -e.y * Math.min(1, dt * 20);
        if (e.t <= 0) { e.state = "recover"; e.t = B.up; e.y = 0; }
      } else if (e.t <= 0) { e.state = "move"; e.cd = B.rest; } // back under
      turn(e, hero.x, hero.z);
    },
    // Keeps its distance and throws 3 crystal shards in a spread.
    shardling(e, dt, hero, projectiles) {
      const S = ENEMIES.shardling, dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz);
      e.cd -= dt;
      turn(e, hero.x, hero.z);
      if (d < S.keepDist - 1) step(e, -dx, -dz, 2.2, dt);
      else if (d > S.keepDist + 1) step(e, dx, dz, 2.2, dt);
      else step(e, dz, -dx, 0.7, dt);
      if (d >= 13) e.cd = Math.max(e.cd, 0.65); // out of range: waits, arm down
      if (e.cd <= 0 && d < 13 && d > 0.01) {
        e.cd = S.fireCd;
        if (e.n++ % 2) { // every other time three in a row, each slower, at where you are running
          const [x, z] = lead(hero, d / S.shardSpeed, 0.8);
          for (let k = 0; k < 3; k++) projectiles.fire({ x: e.x + (dx / d) * 0.5, z: e.z + (dz / d) * 0.5, dx: x - e.x, dz: z - e.z, speed: S.shardSpeed * (1.2 - k * 0.25), dmg: S.dmg * e.dmgMul, from: "enemy", kind: "shard", slope: aimSlope(SHOT_Y, hero, d, S.shardSpeed) });
          return;
        }
        const a0 = Math.atan2(dx, dz);
        for (let k = -1; k <= 1; k++) {
          const a = a0 + (k * S.spread * Math.PI) / 180;
          projectiles.fire({ x: e.x + Math.sin(a) * 0.5, z: e.z + Math.cos(a) * 0.5, dx: Math.sin(a), dz: Math.cos(a), speed: S.shardSpeed, dmg: S.dmg * e.dmgMul, from: "enemy", kind: "shard", slope: aimSlope(SHOT_Y, hero, d, S.shardSpeed) });
        }
      }
    },
    archer(e, dt, hero, projectiles) {
      const A = ENEMIES.archer, dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz);
      e.cd -= dt;
      turn(e, hero.x, hero.z);
      hop(e, hero, dt, 5);
      if (d < A.keepDist - 1) step(e, -dx, -dz, 2.4, dt);
      else if (d > A.keepDist + 2) step(e, dx, dz, 2.4, dt);
      else step(e, dz, -dx, 0.8, dt); // strafe
      if (d >= 14) e.cd = Math.max(e.cd, 0.65); // out of range: no drawn bow and aim line with no shot coming
      if (e.cd <= 0 && d < 14 && d > 0.01) {
        e.cd = ++e.n % 3 ? A.fireCd : 0.4;
        const [x, z] = lead(hero, d / A.arrowSpeed);
        projectiles.fire({ x: e.x + (dx / d) * 0.5, z: e.z + (dz / d) * 0.5, dx: x - e.x, dz: z - e.z, speed: A.arrowSpeed, dmg: A.dmg * e.dmgMul, from: "enemy", slope: aimSlope(SHOT_Y, hero, d, A.arrowSpeed) }); // leads a jump
      }
    },
    // Darts in, stabs after a short tell, then runs off for a moment before it comes again.
    goblin(e, dt, hero) {
      const G = ENEMIES.goblin, dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz);
      e.t -= dt;
      if (e.state === "move") {
        turn(e, hero.x, hero.z);
        if (hop(e, hero, dt, 4)) return;
        if (d < 3.4 && !myTurn(e)) circle(e, hero, 2.8, G.speed * 0.7, dt);
        else if (d > G.range) step(e, dx, dz, G.speed, dt);
        else {
          e.state = "windup"; e.t = G.windup;
          fx?.glint(e.x + 0.3 * Math.sin(e.facing), 0.9, e.z + 0.3 * Math.cos(e.facing));
        }
      } else if (e.state === "windup") {
        turn(e, hero.x, hero.z);
        if (e.t <= 0) {
          fx?.slash(e.x, e.z, e.facing, G.range, 70, "#b8ff5a", 0.14, 0.8);
          if (inSwing(e, hero, G.range + 0.3, 80) && !clears(hero, DODGE.blade)) hero.hit(G.dmg * e.dmgMul, e);
          e.state = "recover"; e.t = GOBLIN_STAB;
        }
      } else if (e.state === "recover") {
        if (e.t <= 0) { e.state = "flee"; e.t = G.flee; }
      } else { // flee: away from the hero, a little to the side
        step(e, -dx + dz * 0.5, -dz - dx * 0.5, G.speed, dt);
        e.facing = Math.atan2(-dx + dz * 0.5, -dz - dx * 0.5);
        if (e.t <= 0) e.state = "move";
      }
    },
    // Keeps its distance, looses a slow orb that turns toward its target, blinks away from a hero who gets close.
    mage(e, dt, hero, projectiles) {
      const M = ENEMIES.mage, dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz);
      e.cd -= dt; e.blinkT = (e.blinkT ?? 0) - dt;
      turn(e, hero.x, hero.z);
      if (d < M.blinkAt && e.blinkT <= 0 && d > 1e-6) { // a flash, and it stands M.blink m off: away, or to a side with more room
        fx?.zap(e.x, e.z, 0.8);
        let bx = e.x, bz = e.z, best = -1;
        for (let k = 0; k < 3; k++) {
          const a = Math.atan2(-dx, -dz) + (k === 1 ? 1.57 : k === 2 ? -1.57 : 0), x = clampX(hero.x + Math.sin(a) * M.blink), z = clampZ(hero.z + Math.cos(a) * M.blink);
          const away = Math.hypot(x - hero.x, z - hero.z);
          if (away > best + 0.5) { best = away; bx = x; bz = z; } // straight away unless a side is clearly roomier
        }
        e.x = bx; e.z = bz;
        fx?.zap(e.x, e.z, 0.8);
        e.blinkT = M.blinkCd;
        return;
      }
      if (d < M.keepDist - 1) step(e, -dx, -dz, 1.8, dt);
      else if (d > M.keepDist + 2) step(e, dx, dz, 1.8, dt);
      else step(e, dz, -dx, 0.6, dt);
      if (d >= 15) e.cd = Math.max(e.cd, 0.65);
      if (e.cd <= 0 && d > 0.01) {
        e.cd = M.fireCd;
        if (e.n++ % 2) return drop(e, ...lead(hero, M.rune.warn, 0.4), M.rune); // every other cast: a rune under you
        projectiles.fire({ x: e.x + (dx / d) * 0.6, z: e.z + (dz / d) * 0.6, dx, dz, speed: M.orbSpeed, dmg: M.dmg * e.dmgMul, from: "enemy", kind: "orb", home: M.home, slope: aimSlope(SHOT_Y, hero, d) });
      }
    },
    // Lumbers after its target, slow to turn; close up it raises both fists (a ring round it) and slams.
    golem(e, dt, hero) {
      const G = ENEMIES.golem, dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz);
      e.t -= dt; e.cd -= dt;
      if (e.state === "move") {
        turnSlow(e, hero.x, hero.z, 1.5, dt);
        if (d > G.radius - 0.6) step(e, Math.sin(e.facing), Math.cos(e.facing), G.speed, dt); // walks where it faces
        const F = G.punch;
        if (e.n % 2 && e.cd <= 0 && d < F.range - 0.3 && inSwing(e, hero, F.range, 60)) { e.state = "punch"; e.t = F.windup; e.n++; }
        else if (d < G.radius - 0.2 && e.cd <= 0) { e.n = 1; e.state = "windup"; e.t = G.windup; fx?.ring(e.x, e.z, G.radius, G.windup); }
      } else if (e.state === "punch") { // a straight blow at whoever stands before it
        turnSlow(e, hero.x, hero.z, 1, dt);
        tell(e, dt, 1.5, 0.6, 0.7);
        if (e.t <= 0) {
          e.state = "punched"; e.t = GOLEM_REC; e.cd = G.cd * 0.5;
          cut(e, G.punch, DODGE.blade, "#c8d0b0");
        }
      } else if (e.state === "windup") {
        if (e.t <= 0) {
          fx?.hitSpark(e.x, e.z, G.dmg * 2); fx?.dust(e.x, e.z);
          self.onSound?.("rumble"); self.onSlamLanded?.();
          for (let i = 0; i < heroes.length; i++) { const h = heroes[i]; if (!h.dead && Math.hypot(h.x - e.x, h.z - e.z) <= G.radius && !clearsGround(h, DODGE.slam)) h.hit(G.dmg * e.dmgMul); }
          e.state = "recover"; e.t = GOLEM_REC; e.cd = G.cd;
        }
      } else if (e.t <= 0) e.state = "move";
    },
    // Buzzes about on the wing, rears back, and dives, horn first; a moment later it does it again, back the other way.
    beetle(e, dt, hero) {
      const B = ENEMIES.beetle;
      if (e.state === "windup") { // the dive it is about to make is already aimed
        if ((e.t -= dt) <= 0) { e.state = "swoop"; e.t = e.dive; }
        return;
      }
      e.orbit += dt * Math.sin(e.orbit * 2.9) * 1.6;
      const was = e.state;
      AI.gargoyle(e, dt, hero, null, B, 1.4, 0.35, 3);
      if (e.state === was) return;
      if (e.state === "swoop") { e.dive = e.t; e.state = "windup"; e.t = B.windup; e.facing = Math.atan2(e.dx, e.dz); fx?.glint(e.x, e.y + 0.4, e.z); }
      else if (e.state === "recover") e.t = (e.twice = !e.twice) ? 0.25 : 0.8;
      else if (e.twice) e.cd = 0.1;
    },
    // The Goblin King (BOSSES.goblin_king): in and out on quick feet. Cuts close up, bombs from afar, a longer move now and
    // then by where you stand; a spin leaves him dizzy, a rush into a wall dazed.
    goblin_king(e, dt, hero, projectiles) {
      const K = BOSSES.goblin_king, dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz);
      e.t -= dt; e.slamCd -= dt; e.sweepCd -= dt; // slamCd: his bombs' cooldown, sweepCd: his cuts'
      if (e.state === "move") {
        if (hop(e, hero, dt, K.hop)) return turn(e, hero.x, hero.z);
        if (d > 2.2) { turn(e, hero.x, hero.z); step(e, dx, dz, K.speed, dt); }
        else circle(e, hero, 2, K.speed * 0.5, dt);
        if (ready(e, dt)) return begin(e, hero, d > 5 ? (e.n % 2 ? "rush" : "pounce") : ["flurry", "spin", "vanish"][e.moves = ((e.moves ?? -1) + 1) % 3]);
        if (d < 2.6 && e.sweepCd <= 0) { e.sweepCd = K.cutCd; begin(e, hero, "cuts"); }
        else if (d > 3.6 && e.slamCd <= 0) { e.slamCd = K.bombCd; begin(e, hero, "bomb"); }
      } else if (e.state === "step") act(e, dt, hero, projectiles);
      else if (e.t <= 0) e.state = "move";
    },
    // The Neon Sprawl (see combat.js). A street blade lights a lane at you and dashes down it, now and then straight back.
    ganger(e, dt, hero) {
      const G = ENEMIES.ganger, dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz);
      e.t -= dt; e.cd -= dt;
      if (e.state === "move") {
        turn(e, hero.x, hero.z);
        if (hop(e, hero, dt, 5)) return;
        if (d < G.reach && e.cd <= 0 && myTurn(e)) { e.state = "windup"; e.t = e.dur = G.windup; e.again = ++e.n % 3 === 0; }
        else if (d > G.reach + 0.5) step(e, dx, dz, G.speed, dt);
        else circle(e, hero, 3.4, G.speed * 0.6, dt);
      } else if (e.state === "windup") {
        if (e.t > G.lock) turn(e, hero.x, hero.z);
        tell(e, dt, 1.2, 0.5, 0.4);
        if (e.t <= 0) { e.state = "lunge"; e.t = G.dash; e.rammed = []; fx?.tracer(e.x, e.z, e.x + Math.sin(e.facing) * G.lane.len, e.z + Math.cos(e.facing) * G.lane.len, "#2fe6ff", 1); self.onSound?.("swing"); }
      } else if (e.state === "lunge") {
        lunge(e, dt, G);
        if (e.t <= 0 && e.state === "lunge") {
          if (e.again) { e.again = false; e.state = "windup"; e.t = e.dur = G.again; } else { e.state = "recover"; e.t = G.rest; }
        }
      } else if (e.t <= 0) { e.state = "move"; e.cd = 0.4 + Math.random() * 0.6; }
    },
    // Keeps its distance, takes aim (a red line), then sweeps a burst across you, from one side and then the other.
    gunner(e, dt, hero, projectiles) {
      const G = ENEMIES[e.kind], dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz) || 1;
      e.t -= dt; e.cd -= dt;
      if (e.state === "burst") {
        const k = G.n - e.left, a = e.from + ((k / Math.max(1, G.n - 1) - 0.5) * e.side * G.spread * Math.PI) / 180;
        e.facing = a;
        if (e.t > 0) return;
        e.t = G.every;
        projectiles.fire({ x: e.x + Math.sin(a) * 0.7, z: e.z + Math.cos(a) * 0.7, dx: Math.sin(a), dz: Math.cos(a), speed: G.shotSpeed, dmg: G.dmg * e.dmgMul, from: "enemy", kind: "slug", slope: aimSlope(SHOT_Y, hero, d, G.shotSpeed) });
        if (--e.left <= 0) { e.state = "recover"; e.t = 0.4; e.cd = G.fireCd; }
        return;
      }
      if (e.state === "aim") {
        turn(e, hero.x, hero.z);
        if (e.t <= 0) { e.state = "burst"; e.t = 0; e.left = G.n; e.side = ++e.n % 2 ? 1 : -1; e.from = Math.atan2(dx, dz); }
        return;
      }
      if (e.state === "recover") { if (e.t <= 0) e.state = "move"; return; }
      turn(e, hero.x, hero.z);
      if (d < G.keepDist - 1.5) step(e, -dx, -dz, G.speed, dt);
      else if (d > G.keepDist + 1.5) step(e, dx, dz, G.speed, dt);
      else step(e, dz, -dx, G.speed * 0.4, dt);
      if (e.cd <= 0 && d < 12) { e.state = "aim"; e.t = G.aim; }
    },
    // Circles out of reach, burns a beam down its lane, then hangs low while it cools: that's when to hit it.
    drone(e, dt, hero) {
      const G = ENEMIES.drone, d = Math.hypot(hero.x - e.x, hero.z - e.z);
      e.t -= dt; e.cd -= dt; e.orbit += dt * 0.7;
      const hot = e.state === "recover";
      e.y += ((hot ? G.low : G.hover + 0.12 * Math.sin(e.orbit * 5)) - e.y) * Math.min(1, dt * (hot ? 5 : 3));
      if (e.state === "move") {
        step(e, hero.x + Math.sin(e.orbit) * 4.5 - e.x, hero.z + Math.cos(e.orbit) * 4.5 - e.z, G.speed, dt);
        turn(e, hero.x, hero.z);
        if (e.cd <= 0 && d < 9 && myTurn(e)) { e.state = "windup"; e.t = G.windup; }
      } else if (e.state === "windup") {
        if (e.t > G.lock) turn(e, hero.x, hero.z);
        if (e.t <= 0) {
          fx?.beam(e.x, e.z, e.x + Math.sin(e.facing) * G.lane.len, e.z + Math.cos(e.facing) * G.lane.len, "#ff4fa8");
          self.onSound?.("beam");
          for (const h of heroes) if (!h.dead && inLane(e, h, G.lane.len, G.lane.w) && !clears(h, DODGE.blade)) h.hit(G.dmg);
          e.state = "recover"; e.t = G.hot;
        }
      } else if (e.t <= 0) { e.state = "move"; e.cd = G.fireCd; }
    },
    // Walks you down behind its shield (damage() has the shield), slow to turn, and charges with it.
    riot(e, dt, hero) {
      const G = ENEMIES.riot, d = Math.hypot(hero.x - e.x, hero.z - e.z);
      e.t -= dt; e.cd -= dt;
      if (e.state === "move") {
        turnSlow(e, hero.x, hero.z, 1.6, dt);
        if (d > 1.6) step(e, Math.sin(e.facing), Math.cos(e.facing), G.speed, dt);
        if (d < G.reach && e.cd <= 0 && inSwing(e, hero, G.reach + 0.5, 70) && myTurn(e)) { e.state = "windup"; e.t = G.windup; }
      } else if (e.state === "windup") {
        if (e.t > G.lock) turnSlow(e, hero.x, hero.z, 1.2, dt);
        tell(e, dt, 1.3, 0.6, 0);
        if (e.t <= 0) { e.state = "lunge"; e.t = G.dash; e.rammed = []; fx?.dust(e.x, e.z); }
      } else if (e.state === "lunge") {
        lunge(e, dt, G);
        if (e.t <= 0 && e.state === "lunge") { e.state = "recover"; e.t = G.rest; fx?.dust(e.x, e.z); }
      } else if (e.t <= 0) { e.state = "move"; e.cd = 0.8; }
    },
    // Apocalypse (see combat.js). Sprints in, draws back, springs with both arms.
    husk(e, dt, hero) {
      const G = ENEMIES.husk, dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz);
      e.t -= dt;
      if (e.state === "move") {
        turn(e, hero.x, hero.z);
        if (d < 3.4 && !myTurn(e)) return circle(e, hero, 2.8, G.speed * 0.6, dt);
        if (d < G.range) { e.state = "windup"; e.t = G.windup; } else step(e, dx, dz, G.speed, dt);
      } else if (e.state === "windup") {
        turn(e, hero.x, hero.z);
        if (e.t <= 0) { e.state = "strike"; e.t = GOBLIN_STAB; e.hitDone = false; }
      } else if (e.state === "strike") {
        step(e, Math.sin(e.facing), Math.cos(e.facing), G.spring, dt);
        if (!e.hitDone && d < 1 && !clears(hero, DODGE.blade)) { e.hitDone = true; hero.hit(G.dmg * e.dmgMul, e); if (e.state !== "strike") return; }
        if (e.t <= 0) { e.state = "recover"; e.t = G.rest; }
      } else if (e.t <= 0) e.state = "move";
    },
    // Blind: only a noise tells it where to go, and it strikes at the place, not at you.
    listener(e, dt) {
      const G = ENEMIES.listener;
      e.t -= dt; e.heard = (e.heard ?? 0) - dt;
      if (e.state === "move") {
        let near = G.hear;
        for (const h of [...heroes, ...ghosts]) {
          const v = seen.get(h), d = Math.hypot(h.x - e.x, h.z - e.z);
          const loud = v && Math.hypot(v.vx, v.vz) > 2 || (h.anim?.action ?? "none") !== "none" || (h.y ?? 0) > (h.floorY ?? 0) + 0.1 || ghosts.includes(h);
          if (h.dead || !loud || d > near) continue;
          if (e.heard < -1) { fx?.glint(e.x, 2.1, e.z); self.onSound?.("block"); } // it jerks up its head
          near = d; e.ax = h.x; e.az = h.z; e.heard = G.keep;
        }
        if (e.heard > 0) {
          turn(e, e.ax, e.az);
          if (Math.hypot(e.ax - e.x, e.az - e.z) < G.range) { e.state = "windup"; e.t = G.windup; } else step(e, e.ax - e.x, e.az - e.z, G.speed, dt);
        } else { // back and forth, head cocked
          e.orbit += dt * 0.5 * Math.sin(e.orbit * 5);
          if (Math.abs(e.x) > 7 || Math.abs(e.z) > 4) e.orbit = Math.atan2(-e.x, -e.z);
          e.facing = e.orbit;
          step(e, Math.sin(e.orbit), Math.cos(e.orbit), G.stroll, dt);
        }
      } else if (e.state === "windup") {
        tell(e, dt, 1.4, 0.5, 0.3);
        if (e.t <= 0) { e.state = "strike"; e.t = GOBLIN_STAB; cut(e, { dmg: G.dmg, range: G.range + 0.5, arc: 130 }, DODGE.blade, "#ffb24a"); }
      } else if (e.t <= 0) {
        if (e.state === "strike") { e.state = "recover"; e.t = G.rest; } else e.state = "move";
      }
    },
    // Waddles about at a distance and lobs spore sacs at where you're heading.
    puffer(e, dt, hero, projectiles) {
      const G = ENEMIES.puffer, dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz);
      e.cd -= dt;
      turn(e, hero.x, hero.z);
      if (d < G.keepDist - 1.5) step(e, -dx, -dz, G.speed, dt);
      else if (d > G.keepDist + 1.5) step(e, dx, dz, G.speed, dt);
      if (d > 11) e.cd = Math.max(e.cd, DRAW + 0.1); // out of range it waits, arms down
      if (e.cd > 0) return;
      e.cd = G.fireCd;
      const [x, z] = lead(hero, G.sac.flight, 0.5);
      lob(e, G.sac, clampX(x), clampZ(z), projectiles);
    },
    // Aims as the gunner does, but one shot, and it won't let you near.
    scavenger(e, dt, hero, projectiles) {
      if (e.state === "move" && hop(e, hero, dt, 4)) return turn(e, hero.x, hero.z);
      AI.gunner(e, dt, hero, projectiles);
    },
    // The First Host (BOSSES.first_host).
    first_host(e, dt, hero, projectiles) {
      const K = BOSSES.first_host, dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz);
      e.t -= dt; e.slamCd -= dt; e.sweepCd -= dt; // slamCd: its sacs' cooldown, sweepCd: its blows'
      if (e.state === "move") {
        turnSlow(e, hero.x, hero.z, 3, dt);
        if (d > 2.4) step(e, dx, dz, K.speed, dt);
        if (ready(e, dt)) return begin(e, hero, d > 4.5 ? (e.n % 2 ? "charge" : "leap") : ["combo", "stomp", "bloom"][e.moves = ((e.moves ?? -1) + 1) % 3]);
        if (d < 3 && e.sweepCd <= 0) { e.sweepCd = K.cutCd; begin(e, hero, "cuts"); }
        else if (d > 4 && e.slamCd <= 0) { e.slamCd = K.bombCd; begin(e, hero, "bomb"); }
      } else if (e.state === "step") act(e, dt, hero, projectiles);
      else if (e.t <= 0) e.state = "move";
    },
    // Zero-Day (BOSSES.zero_day): walks you down and cuts; from afar flash steps, missiles or its laser, up close a combo,
    // a shock landing or the laser. The laser leaves it overheated.
    zero_day(e, dt, hero, projectiles) {
      const K = BOSSES.zero_day, dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz);
      e.t -= dt; e.sweepCd -= dt;
      if (e.state !== "move") e.moveCd -= dt; // cutting away up close never puts off its longer moves
      if (e.state === "move") {
        turn(e, hero.x, hero.z);
        if (d > 2.4) step(e, dx, dz, K.speed, dt); else circle(e, hero, 2.2, K.speed * 0.5, dt);
        if (ready(e, dt)) {
          const m = (d > 4.5 ? ["flash", "missiles", "laser"] : ["combo", "laser", "shock", "flash"]), name = m[(e.moves = (e.moves ?? -1) + 1) % m.length];
          return begin(e, hero, name === "laser" && e.summoned ? "laser2" : name);
        }
        if (d < 3 && e.sweepCd <= 0) { e.sweepCd = K.cutCd; begin(e, hero, "cuts"); }
      } else if (e.state === "step") act(e, dt, hero, projectiles);
      else if (e.t <= 0) e.state = "move";
    },
    hollow_regent(e, dt, hero) {
      const dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz);
      e.t -= dt; e.slamCd -= dt; e.sweepCd -= dt;
      if (e.state === "move") {
        turn(e, hero.x, hero.z);
        if (d > 2.2) step(e, dx, dz, 1.5, dt);
        if (ready(e, dt)) return begin(e, hero, e.summoned && e.n % 3 === 0 ? "blades" : d > 5.5 ? "leap" : d > 3.2 ? "lunge" : "chain");
        if (e.next === "slam" && e.slamCd <= 0) {
          e.state = "slam"; e.t = 0.8; e.cx = hero.x; e.cz = hero.z;
          fx?.ring(e.cx, e.cz, BOSS.slam.radius, 0.8); // telegraph: the ring fills over 0.8 s
        } else if (e.next === "sweep" && e.sweepCd <= 0 && d < BOSS.sweep.range + 0.5) {
          e.state = "sweep"; e.t = 0.6;
        }
      } else if (e.state === "step") act(e, dt, hero);
      else if (e.state === "slam") {
        if (e.t <= 0) {
          fx?.hitSpark(e.cx, e.cz, BOSS.slam.dmg * 2); // a slam reads bigger than its damage
          self.onSlamLanded?.();
          for (const h of heroes) if (!h.dead && Math.hypot(h.x - e.cx, h.z - e.cz) <= BOSS.slam.radius && !clearsGround(h, DODGE.slam)) h.hit(BOSS.slam.dmg); // everyone under it
          e.state = "recover"; e.t = e.dur = 0.6 * BOSS_GAP; e.slamCd = BOSS.slam.cd; e.next = "sweep";
        }
      } else if (e.state === "sweep") {
        turn(e, hero.x, hero.z);
        tell(e, dt, 2.4, 0.9, 0.6);
        if (e.t <= 0) {
          e.state = "recover"; e.t = e.dur = 0.7 * BOSS_GAP; e.sweepCd = BOSS.sweep.cd; e.next = "slam";
          cut(e, { ...BOSS.sweep, arc: 180 }, DODGE.sweep, "#ff8a3d");
        }
      } else if (e.t <= 0) e.state = "move";
    },
  };
  return self;
}
