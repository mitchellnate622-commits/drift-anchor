import * as THREE from "three";
import { enemyTemplate, createBlobs } from "../world/models.js";
import { createActorMaterial, createActorOutline, createActorDepthMaterial } from "../render/actorShader.js";
import { GUARD, ENEMIES, BOSS, BOSSES, isBoss, DODGE, inSwing, clears, clearsGround, aimSlope, inBody, SHOT_Y, behind } from "../core/combat.js";
import { collide } from "../core/collide.js";
import { enemyPose, ACTIONS, GOBLIN_STAB, GOLEM_REC, TROLL_REC } from "../core/enemyPose.js";
import { MOTE_DROPS } from "../core/meta.js";
import { createWormBody } from "./worm.js";

const RADIUS = { knight: 0.45, gargoyle: 0.45, archer: 0.4, burrower: 0.5, shardling: 0.4, bat: 0.28, hollow_regent: 1.0, deep_maw: 1.2,
  goblin: 0.35, mage: 0.4, golem: 0.75, beetle: 0.3, troll: 1.1 };
const SLOT = { bat: 3, goblin: 2, beetle: 3 }; // enemies per spawn slot (others 1)
const DIE = 0.35, FLASH = 0.1, SQUASH = 0.12;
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
// Position, facing (about y) and the hit squash (1.15, 0.85, 1.15 easing back over SQUASH s) into m16.
function compose(e) {
  const k = e.squashT > 0 ? e.squashT / SQUASH : 0, sx = e.s0 * (1 + 0.15 * k), sy = e.s0 * (1 - 0.15 * k);
  const c = Math.cos(e.facing), s = Math.sin(e.facing);
  m16[0] = c * sx; m16[2] = -s * sx; m16[5] = sy; m16[8] = s * sx; m16[10] = c * sx;
  m16[12] = e.x; m16[13] = e.y; m16[14] = e.z;
}

const turn = (e, tx, tz) => { e.facing = Math.atan2(tx - e.x, tz - e.z); };

// Enemy: { kind, obj, x, z, facing, hp, maxHp, alive, radius, flying, ... }.
// Heroes: update() takes one hero or an array (co-op); each enemy goes after the nearest living one.
// Co-op: hpMul scales spawned health; by (the hero whose hit is being applied) is kept on the enemy as e.by,
// so killInfo.by names the last hero to hit it. puppet: a guest's copy, drawn from host snapshots
// (records hold pose = [walk, action, p, flash]); no AI, and damage() does nothing.
// Callbacks (set by the game): onKill({kind, x, z}) on every death, onBossDead() when the Hollow Regent dies,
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
    onKill: null,
    onBossDead: null,
    onSound: null,
    hpMul: 1, by: null, puppet: false,
    showBars: false, // Seer's Lens
    barCount: () => bars.mesh.count,
    barFills: () => bars.fills(),
    list: () => list,
    // Kills one outright, even a burrower underground (a boss's fall takes its summons with it).
    kill(e) { if (!e.alive) return; e.immune = false; e.y = Math.max(e.y, 0); self.damage(e, e.hp, false, true); },
    // One spawn slot: most kinds are one enemy; bats and beetles come three to a slot, goblins two.
    spawnSlot(kind, x, z) {
      const n = SLOT[kind] ?? 1;
      if (n === 1) return self.spawn(kind, x, z);
      for (let i = 0; i < n; i++) self.spawn(kind, x + Math.cos(i * 2.1) * 0.7, z + Math.sin(i * 2.1) * 0.7);
    },
    aliveCount() { let n = 0; for (const e of list) if (e.alive) n++; return n; },
    spawn(kind, x, z) {
      const tpl = enemyTemplate(kind);
      const def = BOSSES[kind] ?? ENEMIES[kind], hp = Math.round(def.hp * self.hpMul);
      const e = {
        kind, x, z, y: 0, facing: Math.PI, hp, maxHp: hp, alive: true, by: null, pose: null,
        radius: RADIUS[kind], flying: kind === "gargoyle" || kind === "bat", blobR: tpl.blobR, s0: tpl.scale,
        immune: kind === "burrower" || kind === "deep_maw", // underground: no damage, not targeted, not in the way (until it surfaces)
        state: "move", t: 0, cd: 0.5 + Math.random() * 1.2, hitT: 0, flashT: 0, squashT: 0, dieT: 0, act: 0, actP: 0, // cd below an archer's 1.75 s "just shot" pose
        burnT: 0, burnAcc: 0, stripAcc: 0, burnFx: null, hitDone: false, aimX: 0, aimZ: 0,
        dx: 0, dz: 0, orbit: Math.random() * 6.28, cx: 0, cz: 0, next: "slam", slamCd: 2, sweepCd: 3, summoned: false, staggerT: 0,
      };
      list.push(e);
      return e;
    },
    // Slows one for t s (frost): it moves, winds up and recovers at half speed (a boss at 0.8).
    slow(e, t) { if (!self.puppet) e.slowT = Math.max(e.slowT ?? 0, t); },
    // A hit's weight: slides e back along (dx, dz), further the harder it was; a heavy one makes it falter a moment
    // (no wind-up, no step). Bosses, stone golems and whatever is underground stand fast.
    shove(e, dx, dz, dmg) {
      if (self.puppet || !e.alive || e.immune || isBoss(e.kind) || e.kind === "golem") return;
      const l = Math.hypot(dx, dz) || 1, v = (dmg < HEAVY ? 0.15 : Math.min(1.2, 0.4 + dmg / 60)) / SLIDE; // metres over the slide's decay time
      e.kx = (dx / l) * v; e.kz = (dz / l) * v;
      if (dmg >= HEAVY) e.falterT = Math.max(e.falterT ?? 0, 0.3);
    },
    // Parried: e stands open for t s. A boss only on every GUARD.posture-th parry, a little longer.
    stagger(e, t) {
      if (self.puppet || !e.alive) return;
      if (isBoss(e.kind)) {
        e.posture = (e.posture ?? 0) + 1;
        if (e.posture < GUARD.posture) return;
        e.posture = 0; t = GUARD.bossStagger;
        fx?.shared?.("ring", e.x, e.z, 1.6, t);
      }
      e.falterT = Math.max(e.falterT ?? 0, t);
    },
    // Applies damage, shows it, and handles death. burn starts (or refreshes) a 5 dps, 3 s burn.
    damage(e, n, burn = false, sure = false) { // sure: the whole hit lands (no crown or stone front)
      if (!e.alive || e.immune || e.y < -0.5) return; // a burrower underground (a guest's copy shows it below the floor)
      if (self.puppet) { // a guest's own hit (by is its hero): feedback now, damage on the host; strips and burns are the host's to show
        if (self.by) { fx?.damageNumber(e.x, e.z, n); fx?.hitSpark(e.x, e.z, n); } // shortcut: a guest's own number skips the Maw's crown (no state on a copy), fix if guests notice
        return;
      }

      if (self.by) e.by = self.by;
      // The Maw's crystal crown, or a golem's stone front facing whoever hit it, turns most of a hit (grey number).
      let crown = !sure && e.kind === "deep_maw" && e.state === "up";
      if (crown) n = Math.max(1, Math.round(n * BOSSES.deep_maw.crown));
      else if (!sure && e.kind === "golem") {
        const h = self.by ?? nearestHero(e);
        if (h && !behind(h, e) && Math.hypot(h.x - e.x, h.z - e.z) > 1e-6
          && ((h.x - e.x) * Math.sin(e.facing) + (h.z - e.z) * Math.cos(e.facing)) / Math.hypot(h.x - e.x, h.z - e.z) > 0.35) {
          crown = true; n = Math.max(1, Math.round(n * ENEMIES.golem.shell));
        }
      }
      e.hp -= n;
      e.hitT = 0;
      e.flashT = FLASH;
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
      e.dieT = DIE;
      self.onSound?.("kill");
      killInfo.kind = e.kind; killInfo.x = e.x; killInfo.z = e.z; killInfo.by = e.by;
      self.onKill?.(killInfo);
      if (isBoss(e.kind)) self.onBossDead?.();
    },
    update(dt, hero, room, projectiles, fxSys, decoys = null) {
      fx = fxSys;
      simT += dt;
      ghosts = decoys ? decoys.list() : noGhosts;
      if (Array.isArray(hero)) heroes = hero; else { solo[0] = hero; heroes = solo; }
      blobs.begin();
      for (let i = 0; i < heroes.length; i++) if (!heroes[i].dead) blobs.add(heroes[i].x, heroes[i].z, 0.45);
      for (let i = 0; i < list.length && !self.puppet; i++) {
        const e = list[i];
        if (!e.alive) continue;
        const hero = target(e);
        if (e.staggerT > 0 && e.state !== "slam" && e.state !== "sweep") e.staggerT -= dt; // a slam or sweep in progress shows over it, so it waits
        if (e.slowT > 0) { e.slowT -= dt; if ((e.frostT = (e.frostT ?? 0) - dt) <= 0) { e.frostT = 0.35; fx?.frost(e.x, e.z); } }
        if (e.burnT > 0) {
          e.burnT -= dt;
          e.burnAcc += 5 * dt;
          if (e.burnAcc >= 5) { e.burnAcc -= 5; self.damage(e, 5); if (!e.alive) continue; }
        }
        if (e.kx || e.kz) { // sliding back from a hit
          e.x += e.kx * dt; e.z += e.kz * dt;
          const k = Math.exp(-dt / SLIDE);
          e.kx *= k; e.kz *= k;
          if (Math.abs(e.kx) + Math.abs(e.kz) < 0.05) e.kx = e.kz = 0;
        }
        if (e.falterT > 0) e.falterT -= dt;
        else if (!hero) e.state = "move";
        else if (!e.idle) AI[e.kind](e, e.slowT > 0 ? dt * (isBoss(e.kind) ? 0.8 : 0.5) : dt, hero, projectiles); // idle: test-only static crowds
        collide(e, e.radius, room.solids, room.doors, e.flying || e.immune); // fliers and a burrower underground pass over/under props
      }
      if (!self.puppet) separate();
      for (let i = list.length - 1; i >= 0 && !self.puppet; i--) {
        const e = list[i];
        if (!e.alive) {
          e.dieT -= dt;
          if (e.dieT <= 0) { // the crumble is over: burst into the Motes it dropped
            fx?.moteBurst(e.x, e.z, MOTE_DROPS[isBoss(e.kind) ? "boss" : e.kind] ?? 0);
            list[i] = list[list.length - 1]; list.pop(); continue;
          }
          e.y = Math.max(0, e.y - dt * 4); // a gargoyle drops to the floor as it crumbles
        }
        e.flashT -= dt;
        e.squashT -= dt;
      }
      for (const k of KINDS) crowds[k].begin();
      bars.begin();
      let maw = null;
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e.pose) for (let k = 0; k < 4; k++) out[k] = e.pose[k]; // puppet: the host's pose
        else enemyPose(e, simT, out);
        e.act = out[1]; e.actP = out[2]; // for the test hooks and telegraphs
        const hero = e.act === ACTIONS.draw && target(e);
        if (hero) { // the archer's aim line, tracking the hero until the shot
          e.aimX = hero.x; e.aimZ = hero.z;
          const dx = e.aimX - e.x, dz = e.aimZ - e.z, l = Math.hypot(dx, dz) || 1;
          fx?.bowLine(e.x + (dx / l) * 0.5, e.z + (dz / l) * 0.5, e.aimX, e.aimZ, e.actP);
        }
        for (let k = 0; k < 4; k++) p4[k] = out[k];
        compose(e);
        crowds[e.kind].add(m16, p4);
        blobs.add(e.x, e.z, e.blobR);
        if (self.showBars && e.alive && !e.immune && e.y > -0.5) bars.add(e.x, e.y + barY[e.kind], e.z, Math.max(0, e.hp / e.maxHp));
        if (e.kind === "deep_maw") maw = e;
      }
      worm.update(maw, dt);
      for (const k of KINDS) crowds[k].end();
      bars.end();
      blobs.end();
    },
    clear() {
      list.length = 0;
      for (const k of KINDS) { crowds[k].begin(); crowds[k].end(); }
      bars.begin(); bars.end();
      worm.reset();
    },
    // Shows one instance of each kind (out of sight below the floor) so a warm-up frame compiles and draws
    // every crowd's programs; warm(false) hides them again.
    warm(on) {
      p4.fill(0);
      for (const k of KINDS) {
        crowds[k].begin();
        if (on) { compose({ squashT: 0, s0: 1, facing: 0, x: 0, y: -50, z: 0 }); crowds[k].add(m16, p4); }
        crowds[k].end();
      }
    },
  };
  let fx = null;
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
        if (hero.dead) continue;
        const dx = a.x - hero.x, dz = a.z - hero.z, d = Math.hypot(dx, dz), min = a.radius + 0.4;
        if (d < min && d > 1e-6) { a.x += (dx / d) * (min - d); a.z += (dz / d) * (min - d); }
      }
    }
  }

  const step = (e, dx, dz, speed, dt) => {
    const l = Math.hypot(dx, dz);
    if (l < 1e-6) return;
    e.x += (dx / l) * speed * dt;
    e.z += (dz / l) * speed * dt;
  };

  // A boulder from the troll's raised hand that lands on (tx, tz) after rock.flight s, hitting every hero in its ring
  // who isn't in the air.
  function throwRock(e, tx, tz, projectiles) {
    const R = BOSSES.troll.rock, y0 = 3, dist = Math.max(0.5, Math.hypot(tx - e.x, tz - e.z)), T = R.flight, g = 12, speed = dist / T;
    projectiles.fire({ x: e.x, z: e.z, y: y0, dx: tx - e.x, dz: tz - e.z, speed, dmg: R.dmg, from: "enemy", kind: "rock", g,
      slope: (0.5 * g * T * T - y0) / dist,
      land: (p) => {
        fx?.hitSpark(p.x, p.z, R.dmg * 2); fx?.dust(p.x, p.z);
        self.onSound?.("rumble"); self.onSlamLanded?.();
        for (let i = 0; i < heroes.length; i++) { const h = heroes[i]; if (!h.dead && Math.hypot(h.x - p.x, h.z - p.z) <= R.radius && !clearsGround(h, DODGE.slam)) h.hit(R.dmg); }
      } });
  }

  // The glint that says "guard now": TELL s before the blow, on the weapon (ahead and to the side in the model, m).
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
        if (d > K.range) step(e, dx, dz, K.speed, dt);
        else {
          e.state = "windup"; e.t = K.windup;
        }
      } else if (e.state === "windup") {
        turn(e, hero.x, hero.z);
        tell(e, dt, 1.62, 0.53, 0.42);
        e.y = 0.08 * Math.sin((1 - e.t / K.windup) * Math.PI); // a little hop as it raises the blade
        if (e.t <= 0) {
          e.y = 0;
          fx?.slash(e.x, e.z, e.facing, K.range, 90, "#ff5a4a", 0.18);
          if (inSwing(e, hero, K.range + 0.4, 100) && !clears(hero, DODGE.blade)) hero.hit(K.dmg, e);
          e.state = "recover"; e.t = 0.7;
        }
      } else if (e.t <= 0) e.state = "move";
    },
    // Also the bat's (smaller orbit, its own numbers and heights, a jittery wobble).
    gargoyle(e, dt, hero, _p, G = ENEMIES.gargoyle, hover = 0.9, low = 0.15, orbitR = 4) {
      e.t -= dt; e.cd -= dt; e.orbit += dt * 0.8;
      if (e.state === "move") {
        const tx = hero.x + Math.sin(e.orbit) * orbitR, tz = hero.z + Math.cos(e.orbit) * orbitR;
        step(e, tx - e.x, tz - e.z, G.speed * 0.6, dt);
        turn(e, hero.x, hero.z);
        e.y = hover + 0.15 * Math.sin(e.orbit * 4);
        if (e.cd <= 0 && Math.hypot(hero.x - e.x, hero.z - e.z) < 9) {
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
        if (!e.hitDone && Math.hypot(hero.x - e.x, hero.z - e.z) < 0.9 && inBody(hero, e.y - low + 0.9)) { e.hitDone = true; hero.hit(G.dmg, e); }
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
          e.state = "warn"; e.t = W.erupt.warn; e.cx = Math.max(-7.5, Math.min(7.5, hero.x)); e.cz = Math.max(-4.5, Math.min(4.5, hero.z));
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
        // It rears back (the tell), then spits a fan of crown gems, at each time in spit.at. The gems leave its mouth
        // short of a hero standing in its face, so up close they hit too.
        if (e.spits < W.spit.at.length && W.up - e.t >= W.spit.at[e.spits]) {
          e.spits++;
          const d = Math.hypot(hero.x - e.x, hero.z - e.z), a0 = Math.atan2(hero.x - e.x, hero.z - e.z), r = Math.min(1.2, d * 0.5);
          for (let k = 0; k < W.spit.n; k++) {
            const a = a0 + ((k / (W.spit.n - 1) - 0.5) * W.spit.spread * Math.PI) / 180;
            projectiles.fire({ x: e.x + Math.sin(a) * r, z: e.z + Math.cos(a) * r, dx: Math.sin(a), dz: Math.cos(a), speed: W.spit.speed, dmg: W.spit.dmg, from: "enemy", kind: "shard",
              slope: aimSlope(SHOT_Y, hero, Math.max(0.5, d - r)) }); // where the hero is (no lead): a sidestep, dash or jump beats it
          }
        }
        if (e.t <= 0) {
          e.state = "dive"; e.t = W.dive.time; e.immune = true; e.sx = e.x; e.sz = e.z;
          e.tx = Math.max(-7.5, Math.min(7.5, hero.x)); e.tz = Math.max(-4.5, Math.min(4.5, hero.z));
          e.facing = Math.atan2(e.tx - e.sx, e.tz - e.sz);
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
        if (e.ringR >= W.dive.ring) { e.state = "stuck"; e.t = W.stuck; e.immune = false; e.y = -0.3; } // its head wedged in the floor: punish it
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
          e.state = "warn"; e.t = B.warn; e.cx = hero.x; e.cz = hero.z;
          fx?.ring(e.cx, e.cz, B.radius, B.warn);
        }
      } else if (e.state === "warn") {
        step(e, e.cx - e.x, e.cz - e.z, B.speed * 2, dt); // slides under the mark
        if (e.t <= 0) {
          e.state = "erupt"; e.t = 0.2; e.x = e.cx; e.z = e.cz; e.immune = false;
          fx?.hitSpark(e.cx, e.cz, B.dmg * 2); fx?.dust(e.cx, e.cz);
          self.onSound?.("rumble"); self.onSlamLanded?.(); // heard and felt
          for (const h of heroes) if (!h.dead && Math.hypot(h.x - e.cx, h.z - e.cz) <= B.radius && !clearsGround(h, DODGE.slam)) h.hit(B.dmg);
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
        const a0 = Math.atan2(dx, dz);
        for (let k = -1; k <= 1; k++) {
          const a = a0 + (k * S.spread * Math.PI) / 180;
          projectiles.fire({ x: e.x + Math.sin(a) * 0.5, z: e.z + Math.cos(a) * 0.5, dx: Math.sin(a), dz: Math.cos(a), speed: S.shardSpeed, dmg: S.dmg, from: "enemy", kind: "shard", slope: aimSlope(SHOT_Y, hero, d, S.shardSpeed) });
        }
      }
    },
    archer(e, dt, hero, projectiles) {
      const A = ENEMIES.archer, dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz);
      e.cd -= dt;
      turn(e, hero.x, hero.z);
      if (d < A.keepDist - 1) step(e, -dx, -dz, 2.4, dt);
      else if (d > A.keepDist + 2) step(e, dx, dz, 2.4, dt);
      else step(e, dz, -dx, 0.8, dt); // strafe
      if (d >= 14) e.cd = Math.max(e.cd, 0.65); // out of range: no drawn bow and aim line with no shot coming
      if (e.cd <= 0 && d < 14 && d > 0.01) {
        e.cd = A.fireCd;
        projectiles.fire({ x: e.x + (dx / d) * 0.5, z: e.z + (dz / d) * 0.5, dx, dz, speed: A.arrowSpeed, dmg: A.dmg, from: "enemy", slope: aimSlope(SHOT_Y, hero, d, A.arrowSpeed) }); // leads a jump
      }
    },
    // Darts in, stabs after a short tell, then runs off for a moment before it comes again.
    goblin(e, dt, hero) {
      const G = ENEMIES.goblin, dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz);
      e.t -= dt;
      if (e.state === "move") {
        turn(e, hero.x, hero.z);
        if (d > G.range) step(e, dx, dz, G.speed, dt);
        else {
          e.state = "windup"; e.t = G.windup;
          fx?.glint(e.x + 0.3 * Math.sin(e.facing), 0.9, e.z + 0.3 * Math.cos(e.facing));
        }
      } else if (e.state === "windup") {
        turn(e, hero.x, hero.z);
        if (e.t <= 0) {
          fx?.slash(e.x, e.z, e.facing, G.range, 70, "#b8ff5a", 0.14, 0.8);
          if (inSwing(e, hero, G.range + 0.3, 80) && !clears(hero, DODGE.blade)) hero.hit(G.dmg, e);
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
        projectiles.fire({ x: e.x + (dx / d) * 0.6, z: e.z + (dz / d) * 0.6, dx, dz, speed: M.orbSpeed, dmg: M.dmg, from: "enemy", kind: "orb", home: M.home, slope: aimSlope(SHOT_Y, hero, d) });
      }
    },
    // Lumbers after its target, slow to turn; close up it raises both fists (a ring round it) and slams.
    golem(e, dt, hero) {
      const G = ENEMIES.golem, dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz);
      e.t -= dt; e.cd -= dt;
      if (e.state === "move") {
        turnSlow(e, hero.x, hero.z, 1.5, dt);
        if (d > G.radius - 0.6) step(e, Math.sin(e.facing), Math.cos(e.facing), G.speed, dt); // walks where it faces
        if (d < G.radius - 0.2 && e.cd <= 0) { e.state = "windup"; e.t = G.windup; fx?.ring(e.x, e.z, G.radius, G.windup); }
      } else if (e.state === "windup") {
        if (e.t <= 0) {
          fx?.hitSpark(e.x, e.z, G.dmg * 2); fx?.dust(e.x, e.z);
          self.onSound?.("rumble"); self.onSlamLanded?.();
          for (let i = 0; i < heroes.length; i++) { const h = heroes[i]; if (!h.dead && Math.hypot(h.x - e.x, h.z - e.z) <= G.radius && !clearsGround(h, DODGE.slam)) h.hit(G.dmg); }
          e.state = "recover"; e.t = GOLEM_REC; e.cd = G.cd;
        }
      } else if (e.t <= 0) e.state = "move";
    },
    // Zigzags in low and fast, rears up and nips.
    beetle(e, dt, hero) {
      const B = ENEMIES.beetle, dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz) || 1;
      e.t -= dt; e.orbit += dt * 7;
      if (e.state === "move") {
        const w = Math.sin(e.orbit) * 0.9; // the zigzag, sideways to its path
        step(e, dx / d - (dz / d) * w, dz / d + (dx / d) * w, B.speed, dt);
        turn(e, hero.x, hero.z);
        if (d < B.range) { e.state = "windup"; e.t = B.windup; }
      } else if (e.state === "windup") {
        turn(e, hero.x, hero.z);
        if (e.t <= 0) {
          if (d < B.range + 0.4 && !clearsGround(hero, DODGE.slam)) hero.hit(B.dmg, e); // height above the block it stands on
          e.state = "recover"; e.t = B.cd;
        }
      } else {
        step(e, -dx, -dz, B.speed * 0.4, dt); // backs off a little
        if (e.t <= 0) e.state = "move";
      }
    },
    // The Mossback Troll (BOSSES.troll): sweeps its club up close, else hurls boulders that land on their rings.
    // Left alone for regen.after s it knits back together (green numbers).
    troll(e, dt, hero, projectiles) {
      const T = BOSSES.troll, dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz);
      e.t -= dt; e.slamCd -= dt; e.sweepCd -= dt; e.hitT += dt;
      if (e.hitT > T.regen.after && e.hp < e.maxHp) {
        e.regenAcc = (e.regenAcc ?? 0) + T.regen.per * dt;
        if (e.regenAcc >= T.regen.per) { e.regenAcc -= T.regen.per; e.hp = Math.min(e.maxHp, e.hp + T.regen.per); fx?.healNumber(e.x, e.z, T.regen.per); }
      }
      if (e.state === "move") {
        turn(e, hero.x, hero.z);
        if (d > 2.6) step(e, dx, dz, T.speed, dt);
        if (d < T.sweep.range && e.sweepCd <= 0) { e.state = "sweep"; e.t = T.sweep.windup; }
        else if (d > 4 && e.slamCd <= 0) { // slamCd: the boulder's cooldown
          e.state = "throw"; e.t = T.rock.windup;
          const two = e.summoned, n = two ? 2 : 1;
          e.marks = [];
          for (let k = 0; k < n; k++) {
            const tx = clampX(hero.x + (k ? (Math.random() - 0.5) * 5 : 0)), tz = clampZ(hero.z + (k ? (Math.random() - 0.5) * 4 : 0));
            e.marks.push(tx, tz);
            fx?.ring(tx, tz, T.rock.radius, T.rock.windup + T.rock.flight);
          }
        }
      } else if (e.state === "sweep") {
        turn(e, hero.x, hero.z);
        tell(e, dt, 2.4, 0.9, 0.6);
        if (e.t <= 0) {
          fx?.slash(e.x, e.z, e.facing, T.sweep.range, T.sweep.arc, "#9be05a", 0.3);
          for (let i = 0; i < heroes.length; i++) { const h = heroes[i]; if (!h.dead && inSwing(e, h, T.sweep.range, T.sweep.arc) && !clears(h, DODGE.sweep)) h.hit(T.sweep.dmg, e); }
          e.state = "recover"; e.t = TROLL_REC; e.sweepCd = T.sweep.cd; e.threw = false;
        }
      } else if (e.state === "throw") {
        if (e.t <= 0) {
          for (let k = 0; k < e.marks.length; k += 2) throwRock(e, e.marks[k], e.marks[k + 1], projectiles);
          e.state = "recover"; e.t = TROLL_REC; e.slamCd = T.rock.cd; e.threw = true;
        }
      } else if (e.t <= 0) e.state = "move";
    },
    hollow_regent(e, dt, hero) {
      const dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz);
      e.t -= dt; e.slamCd -= dt; e.sweepCd -= dt;
      if (e.state === "move") {
        turn(e, hero.x, hero.z);
        if (d > 2.2) step(e, dx, dz, 1.5, dt);
        if (e.next === "slam" && e.slamCd <= 0) {
          e.state = "slam"; e.t = 0.8; e.cx = hero.x; e.cz = hero.z;
          fx?.ring(e.cx, e.cz, BOSS.slam.radius, 0.8); // telegraph: the ring fills over 0.8 s
        } else if (e.next === "sweep" && e.sweepCd <= 0 && d < BOSS.sweep.range + 0.5) {
          e.state = "sweep"; e.t = 0.6;
        }
      } else if (e.state === "slam") {
        if (e.t <= 0) {
          fx?.hitSpark(e.cx, e.cz, BOSS.slam.dmg * 2); // a slam reads bigger than its damage
          self.onSlamLanded?.();
          for (const h of heroes) if (!h.dead && Math.hypot(h.x - e.cx, h.z - e.cz) <= BOSS.slam.radius && !clearsGround(h, DODGE.slam)) h.hit(BOSS.slam.dmg); // everyone under it
          e.state = "recover"; e.t = 0.6; e.slamCd = BOSS.slam.cd; e.next = "sweep";
        }
      } else if (e.state === "sweep") {
        turn(e, hero.x, hero.z);
        tell(e, dt, 2.4, 0.9, 0.6);
        if (e.t <= 0) {
          fx?.slash(e.x, e.z, e.facing, BOSS.sweep.range, 180, "#ff8a3d", 0.3);
          for (const h of heroes) if (!h.dead && inSwing(e, h, BOSS.sweep.range, 180) && !clears(h, DODGE.sweep)) h.hit(BOSS.sweep.dmg, e);
          e.state = "recover"; e.t = 0.7; e.sweepCd = BOSS.sweep.cd; e.next = "slam";
        }
      } else if (e.t <= 0) e.state = "move";
    },
  };
  return self;
}
