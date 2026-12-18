import { makeHero } from "../world/models.js";
import { HERO, RIFT_BLADE, hitDamage, takeDamage, inSwing } from "../core/combat.js";
import { pickTarget, isTopDown } from "../core/aim.js";
import { collide, moveCollide } from "../core/collide.js";
import { createRng } from "../core/rng.js";

const R = 0.4, HURT = 0.15, CYAN = "#5ff4ff", ARC_RANGE = 5, ARC_DMG = 6;

// Facing f points along (sin f, cos f); 0 is +z, as in core/combat.js.
export function createHero(scene, stats, rng = createRng(Date.now() >>> 0)) {
  const obj = makeHero();
  scene.add(obj);
  const mats = [];
  obj.userData.body.traverse((m) => { if (m.isMesh && m.material.emissive && !mats.includes(m.material)) mats.push(m.material); });
  const emissive0 = mats.map((m) => m.emissive.clone());
  const aim = { x: 0, z: 1 }, fwd = { x: 0, z: -1 };

  let swingT = 0, swingDur = 0, hitAt = 0, hitDone = true, combo = 0, sinceSwing = 9;
  let skillCd = 0, dashT = 0, dashDx = 0, dashDz = 0, iT = 0, hurtT = 0, dashX0 = 0, dashZ0 = 0;
  let charges = stats.dashCharges;

  const self = {
    obj, x: 0, z: 0, facing: Math.PI, hp: stats.maxHp, stats, dead: false, god: false,
    onSound: null, // (name) for "swing", "dash" and "hurt"
    get dashCharges() { return Math.floor(charges); },
    get skillCooldown() { return Math.max(0, skillCd); },
    setStats(s) {
      self.hp = Math.min(s.maxHp, self.hp + Math.max(0, s.maxHp - self.stats.maxHp));
      self.stats = s;
      charges = Math.min(charges, s.dashCharges);
    },
    // Moves the hero (door transitions) without touching hp or cooldowns. Ends a dash, so it cannot
    // carry on (or lay a fire strip from old-room coordinates) after a door.
    place(x, z, facing = self.facing) {
      self.x = x; self.z = z; self.facing = facing;
      dashT = 0;
      obj.position.set(x, 0, z);
      obj.rotation.y = facing;
    },
    // A fresh hero for a new run: full hp and dash charges, no swing, cooldowns or i-frames.
    reset({ x = 0, z = 0, facing = Math.PI } = {}) {
      self.hp = self.stats.maxHp;
      self.dead = false;
      charges = self.stats.dashCharges;
      swingT = swingDur = hitAt = 0; hitDone = true; combo = 0; sinceSwing = 9;
      skillCd = dashT = iT = hurtT = 0;
      for (let i = 0; i < mats.length; i++) mats[i].emissive.copy(emissive0[i]); // no hurt tint left from a death
      self.place(x, z, facing);
    },
    heal(n) { if (!self.dead) self.hp = Math.min(self.stats.maxHp, self.hp + n); },
    onKill() { self.heal(self.stats.healOnKill); },
    // Enemies call this. I-frames (dash) and god mode ignore it.
    hit(dmg) {
      if (self.dead) return;
      const hp = takeDamage(self.hp, dmg, self.stats, iT > 0 || self.god);
      if (hp === self.hp) return;
      self.hp = hp;
      hurtT = HURT;
      self.onSound?.("hurt");
      if (hp <= 0) self.dead = true;
    },
    update(dt, input, cam, room, enemies, fx) {
      const s = self.stats;
      iT -= dt; skillCd -= dt; sinceSwing += dt;
      charges = Math.min(s.dashCharges, charges + dt / HERO.dashCd);
      hurtT -= dt;
      for (let i = 0; i < mats.length; i++) {
        if (hurtT > 0) mats[i].emissive.setRGB(0.9, 0.12, 0.1);
        else mats[i].emissive.copy(emissive0[i]);
      }
      if (self.dead) return;

      // Camera-relative move: stick up is the camera's forward, stick right is its right.
      fwd.x = -Math.sin(cam.yaw); fwd.z = -Math.cos(cam.yaw); // same as cam.forward(), without allocating
      const mx = input.move.x, my = input.move.y;
      const vx = -fwd.z * mx + fwd.x * my, vz = fwd.x * mx + fwd.z * my, moving = Math.hypot(vx, vz) > 0.05;

      if (input.pressed.has("dash") && charges >= 1 && dashT <= 0) {
        charges -= 1;
        dashT = HERO.dashTime;
        iT = HERO.iframes;
        const l = moving ? Math.hypot(vx, vz) : 0;
        dashDx = moving ? vx / l : Math.sin(self.facing);
        dashDz = moving ? vz / l : Math.cos(self.facing);
        dashX0 = self.x; dashZ0 = self.z;
        self.onSound?.("dash");
      }
      if (dashT > 0) {
        const step = (HERO.dashDist / HERO.dashTime) * Math.min(dt, dashT); // exactly dashDist in total
        moveCollide(self, dashDx * step, dashDz * step, R, room.solids, room.doors);
        dashT -= dt;
        if (dashT <= 0 && s.dashTrail) fx.fireStrip(dashX0, dashZ0, self.x, self.z);
      } else if (moving) {
        self.x += vx * s.moveSpeed * dt;
        self.z += vz * s.moveSpeed * dt;
        if (swingT <= 0) self.facing = Math.atan2(vx, vz);
      }
      collide(self, R, room.solids, room.doors);
      if (cam.firstPerson && swingT <= 0) self.facing = Math.atan2(fwd.x, fwd.z); // the body looks where the eye does

      const list = enemies.list();
      const range = RIFT_BLADE.range * s.rangeMul;
      if (sinceSwing > RIFT_BLADE.comboWindow) combo = 0;
      if (swingT <= 0 && input.held.has("attack")) {
        // Aim: auto-target in top-down; otherwise the camera's forward, nudged to the assist target.
        let i;
        if (isTopDown(cam.pitchDeg())) {
          aim.x = moving ? vx : Math.sin(self.facing);
          aim.z = moving ? vz : Math.cos(self.facing);
          i = pickTarget(self, aim, list, true);
          if (i < 0) self.facing = Math.atan2(aim.x, aim.z);
        } else {
          i = pickTarget(self, fwd, list, false);
          if (i < 0) {
            // No assist target: swing where the stick points (else the camera's forward), then let
            // melee magnetism snap to the nearest enemy within 1.5x range and +-60 degrees of that.
            self.facing = moving ? Math.atan2(vx, vz) : Math.atan2(fwd.x, fwd.z);
            i = magnet(list, range * 1.5);
          }
        }
        if (i >= 0) self.facing = Math.atan2(list[i].x - self.x, list[i].z - self.z);
        swingDur = swingT = RIFT_BLADE.swing / s.attackSpeedMul;
        hitAt = swingDur * 0.6;
        hitDone = false;
        fx.slash(self.x, self.z, self.facing, range, RIFT_BLADE.arcDeg, CYAN, swingDur * 0.8);
        self.onSound?.("swing");
      }
      if (swingT > 0) {
        swingT -= dt;
        if (!hitDone && swingT <= hitAt) {
          hitDone = true;
          const base = RIFT_BLADE.combo[combo];
          for (let j = list.length - 1; j >= 0; j--) {
            const e = list[j];
            if (e.alive && inSwing(self, e, range + e.radius, RIFT_BLADE.arcDeg)) strike(e, base, enemies, fx);
          }
        }
        if (swingT <= 0) { combo = (combo + 1) % RIFT_BLADE.combo.length; sinceSwing = 0; }
      }

      if (input.pressed.has("skill") && skillCd <= 0) {
        const K = RIFT_BLADE.skill;
        skillCd = K.cd * s.skillCdMul;
        fx.slash(self.x, self.z, self.facing, K.radius, 360, CYAN, 0.35);
        self.onSound?.("swing");
        for (let j = list.length - 1; j >= 0; j--) {
          const e = list[j];
          if (e.alive && Math.hypot(e.x - self.x, e.z - self.z) <= K.radius + e.radius) strike(e, K.dmg, enemies, fx);
        }
      }

      obj.position.set(self.x, 0, self.z);
      obj.rotation.y = self.facing;
    },
  };

  const COS60 = 0.5;
  function magnet(list, reach) {
    const fx = Math.sin(self.facing), fz = Math.cos(self.facing);
    let best = -1, bestD = Infinity;
    for (let j = 0; j < list.length; j++) {
      const e = list[j];
      if (!e.alive) continue;
      const dx = e.x - self.x, dz = e.z - self.z, d = Math.hypot(dx, dz);
      if (d > reach + e.radius || d >= bestD) continue;
      if (d > 1e-6 && (dx * fx + dz * fz) / d < COS60) continue;
      best = j; bestD = d;
    }
    return best;
  }

  // One hit with item procs: burn from hitDamage, and an arc of 6 to up to arcTargets foes within 5 m.
  function strike(e, base, enemies, fx) {
    const r = hitDamage(base, self.stats, rng);
    enemies.damage(e, r.dmg, r.burn);
    if (!r.arc) return;
    const list = enemies.list();
    for (let j = 0, n = 0; j < list.length && n < self.stats.arcTargets; j++) {
      const o = list[j];
      if (o === e || !o.alive || Math.hypot(o.x - e.x, o.z - e.z) > ARC_RANGE) continue;
      fx.arc(e, o);
      enemies.damage(o, ARC_DMG);
      n++;
    }
  }
  self.place(0, 0);
  return self;
}
