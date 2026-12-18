import * as THREE from "three";
import { makeEnemy, createBlobs } from "../world/models.js";
import { ENEMIES, BOSS, inSwing } from "../core/combat.js";
import { collide } from "../core/collide.js";

const RADIUS = { knight: 0.45, gargoyle: 0.45, archer: 0.4, hollow_regent: 1.0 };
const DIE = 0.35, FLASH = 0.1;
export const flashMat = new THREE.MeshBasicMaterial({ color: "#ffffff" }); // shared: hit flash swaps to it, never edits a material

const turn = (e, tx, tz) => { e.facing = Math.atan2(tx - e.x, tz - e.z); };

// Enemy: { kind, obj, x, z, facing, hp, maxHp, alive, radius, flying, ... }.
// Callbacks (set by the game): onKill({kind, x, z}) on every death, onBossDead() when the Hollow Regent dies,
// onSound(name) for "hit" and "kill".
export function createEnemies(scene, quality = "low") {
  const list = [];
  const blobs = createBlobs(48);
  scene.add(blobs.mesh);
  const killInfo = { kind: "", x: 0, z: 0 };

  const self = {
    quality,
    onKill: null,
    onBossDead: null,
    onSound: null,
    list: () => list,
    aliveCount() { let n = 0; for (const e of list) if (e.alive) n++; return n; },
    spawn(kind, x, z) {
      const obj = makeEnemy(kind);
      const def = kind === BOSS.id ? { hp: BOSS.hp } : ENEMIES[kind];
      const e = {
        kind, obj, mesh: obj.children[0], x, z, y: 0, facing: Math.PI, hp: def.hp, maxHp: def.hp, alive: true,
        radius: RADIUS[kind], flying: kind === "gargoyle", blobR: obj.userData.blobR, s0: obj.scale.x,
        state: "move", t: 0, cd: 0.5 + Math.random() * 1.5, flashT: 0, dieT: 0,
        burnT: 0, burnAcc: 0, stripAcc: 0, burnFx: null, hitDone: false,
        dx: 0, dz: 0, orbit: Math.random() * 6.28, cx: 0, cz: 0, next: "slam", slamCd: 2, sweepCd: 3, summoned: false, staggerT: 0,
      };
      e.mat0 = e.mesh.material;
      obj.position.set(x, 0, z);
      scene.add(obj);
      list.push(e);
      return e;
    },
    // Applies damage, shows it, and handles death. burn starts (or refreshes) a 5 dps, 3 s burn.
    damage(e, n, burn = false) {
      if (!e.alive) return;
      e.hp -= n;
      e.flashT = FLASH;
      fx?.damageNumber(e.x, e.z, n);
      fx?.hitSpark(e.x, e.z);
      self.onSound?.("hit");
      if (burn) { e.burnT = 3; fx?.burn(e); }
      if (e.kind === BOSS.id && !e.summoned && e.hp > 0 && e.hp <= e.maxHp * BOSS.summonAt) {
        e.summoned = true; e.staggerT = 0.6;
        for (let i = 0; i < BOSS.summon; i++) self.spawn("knight", e.x + (i ? 1.8 : -1.8), e.z + 0.5);
      }
      if (e.hp > 0) return;
      e.hp = 0;
      e.alive = false;
      e.dieT = DIE;
      self.onSound?.("kill");
      killInfo.kind = e.kind; killInfo.x = e.x; killInfo.z = e.z;
      self.onKill?.(killInfo);
      if (e.kind === BOSS.id) self.onBossDead?.();
    },
    update(dt, hero, room, projectiles, fxSys) {
      fx = fxSys;
      blobs.begin();
      if (!hero.dead) blobs.add(hero.x, hero.z, hero.obj.userData.blobR);
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (!e.alive) continue;
        if (e.staggerT > 0) e.staggerT -= dt;
        if (e.burnT > 0) {
          e.burnT -= dt;
          e.burnAcc += 5 * dt;
          if (e.burnAcc >= 5) { e.burnAcc -= 5; self.damage(e, 5); if (!e.alive) continue; }
        }
        if (hero.dead) e.state = "move";
        else AI[e.kind](e, dt, hero, projectiles);
        collide(e, e.radius, room.solids, room.doors, e.flying);
      }
      separate(hero);
      for (let i = list.length - 1; i >= 0; i--) {
        const e = list[i];
        if (!e.alive) {
          e.dieT -= dt;
          if (e.dieT <= 0) { scene.remove(e.obj); list[i] = list[list.length - 1]; list.pop(); continue; }
          e.obj.scale.setScalar(e.s0 * Math.max(0.01, e.dieT / DIE));
        }
        e.flashT -= dt;
        e.mesh.material = e.flashT > 0 ? flashMat : e.mat0;
        e.obj.position.set(e.x, e.y, e.z);
        e.obj.rotation.y = e.facing;
        blobs.add(e.x, e.z, e.blobR);
      }
      blobs.end();
    },
    clear() {
      for (const e of list) scene.remove(e.obj);
      list.length = 0;
    },
  };
  let fx = null;

  // Enemies keep apart from each other and from the hero (fliers pass over).
  function separate(hero) {
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a.alive || a.flying) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (!b.alive || b.flying) continue;
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), min = a.radius + b.radius;
        if (d >= min || d < 1e-6) continue;
        const k = (min - d) / d / 2;
        a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k;
      }
      if (hero.dead) continue;
      const dx = a.x - hero.x, dz = a.z - hero.z, d = Math.hypot(dx, dz), min = a.radius + 0.4;
      if (d < min && d > 1e-6) { a.x += (dx / d) * (min - d); a.z += (dz / d) * (min - d); }
    }
  }

  const step = (e, dx, dz, speed, dt) => {
    const l = Math.hypot(dx, dz);
    if (l < 1e-6) return;
    e.x += (dx / l) * speed * dt;
    e.z += (dz / l) * speed * dt;
  };

  const AI = {
    knight(e, dt, hero) {
      const K = ENEMIES.knight, dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz);
      e.t -= dt;
      if (e.state === "move") {
        turn(e, hero.x, hero.z);
        if (d > K.range) step(e, dx, dz, K.speed, dt);
        else { e.state = "windup"; e.t = K.windup; }
      } else if (e.state === "windup") {
        turn(e, hero.x, hero.z);
        e.y = 0.08 * Math.sin((1 - e.t / K.windup) * Math.PI); // a little hop as it raises the blade
        if (e.t <= 0) {
          e.y = 0;
          fx?.slash(e.x, e.z, e.facing, K.range, 90, "#ff5a4a", 0.18);
          if (inSwing(e, hero, K.range + 0.4, 100)) hero.hit(K.dmg);
          e.state = "recover"; e.t = 0.7;
        }
      } else if (e.t <= 0) e.state = "move";
    },
    gargoyle(e, dt, hero) {
      const G = ENEMIES.gargoyle;
      e.t -= dt; e.cd -= dt; e.orbit += dt * 0.8;
      if (e.state === "move") {
        const tx = hero.x + Math.sin(e.orbit) * 4, tz = hero.z + Math.cos(e.orbit) * 4;
        step(e, tx - e.x, tz - e.z, G.speed * 0.6, dt);
        turn(e, hero.x, hero.z);
        e.y = 0.9 + 0.15 * Math.sin(e.orbit * 4);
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
        e.y += (0.15 - e.y) * Math.min(1, dt * 10);
        if (!e.hitDone && Math.hypot(hero.x - e.x, hero.z - e.z) < 0.9) { e.hitDone = true; hero.hit(G.dmg); }
        if (e.t <= 0) { e.state = "recover"; e.t = 0.8; }
      } else {
        e.y += (0.9 - e.y) * Math.min(1, dt * 3);
        if (e.t <= 0) { e.state = "move"; e.cd = G.swoopCd; }
      }
    },
    archer(e, dt, hero, projectiles) {
      const A = ENEMIES.archer, dx = hero.x - e.x, dz = hero.z - e.z, d = Math.hypot(dx, dz);
      e.cd -= dt;
      turn(e, hero.x, hero.z);
      if (d < A.keepDist - 1) step(e, -dx, -dz, 2.4, dt);
      else if (d > A.keepDist + 2) step(e, dx, dz, 2.4, dt);
      else step(e, dz, -dx, 0.8, dt); // strafe
      if (e.cd <= 0 && d < 14 && d > 0.01) {
        e.cd = A.fireCd;
        projectiles.fire({ x: e.x + (dx / d) * 0.5, z: e.z + (dz / d) * 0.5, dx, dz, speed: A.arrowSpeed, dmg: A.dmg, from: "enemy" });
      }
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
          fx?.hitSpark(e.cx, e.cz);
          if (Math.hypot(hero.x - e.cx, hero.z - e.cz) <= BOSS.slam.radius) hero.hit(BOSS.slam.dmg);
          e.state = "recover"; e.t = 0.6; e.slamCd = BOSS.slam.cd; e.next = "sweep";
        }
      } else if (e.state === "sweep") {
        turn(e, hero.x, hero.z);
        if (e.t <= 0) {
          fx?.slash(e.x, e.z, e.facing, BOSS.sweep.range, 180, "#ff8a3d", 0.3);
          if (inSwing(e, hero, BOSS.sweep.range, 180)) hero.hit(BOSS.sweep.dmg);
          e.state = "recover"; e.t = 0.7; e.sweepCd = BOSS.sweep.cd; e.next = "slam";
        }
      } else if (e.t <= 0) e.state = "move";
    },
  };
  return self;
}
