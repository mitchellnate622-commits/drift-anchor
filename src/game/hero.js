import { makeHero, applyHeroPose, poseWings } from "../world/models.js";
import { createPose, heroPose, copyPose, crossfade, strideStep } from "../core/heroPose.js";
import { HERO, JUMP, kitOf, perHit, behind, hitDamage, takeDamage, inSwing, reachY } from "../core/combat.js";
import { pickTarget, rayToWall, rayHits } from "../core/aim.js";
import { collide, moveCollide, groundAt } from "../core/collide.js";
import { createRng } from "../core/rng.js";

const EMBER = "#ff7a2a"; // Ember Weapon's glow
const R = 0.4, HURT = 0.15, SPIN = 0.35, FADE = 0.12, TAU = Math.PI * 2, ARC_RANGE = 5, ARC_DMG = 6;
// The swing crescent's roll about the facing (fx.slash tilt) per combo hit, by kit. Near 0: a flat sweep from the
// right; near pi: mirrored, from the left (a backhand); -pi/2: on edge, top to bottom (an overhead or a thrust);
// pi/2: bottom to top (a kick).
const H = Math.PI / 2, TILT = { wanderer: [-0.25, Math.PI - 0.35, -H], rogue: [0.5, Math.PI - 0.5, 0.4, 0], spear: [-H, -H, -0.15], monk: [0.2, Math.PI - 0.2, 0.6, H, -0.1] };
const THUNDER = { n: 3, range: 12, dmg: 30 }, ANCHOR_IFRAMES = 1;

// Facing f points along (sin f, cos f); 0 is +z, as in core/combat.js.
// kind: the hero (core/combat KITS); setKind swaps the body and kit in place (the hub's hero picker).
export function createHero(scene, stats, rng = createRng(Date.now() >>> 0), kind = "wanderer") {
  let obj, kit, mats, emissive0, bladeI, glow, gear, halo;
  const fwd = { x: 0, z: -1 };

  let swingT = 0, swingDur = 0, hitAt = 0, hitDone = true, combo = 0, sinceSwing = 9;
  let skillCd = 0, dashT = 0, dashDx = 0, dashDz = 0, iT = 0, hurtT = 0, dashX0 = 0, dashZ0 = 0;
  let charges = stats.dashCharges;
  // Jump: vertical speed, feet on the floor or a block, jumps left in the air (Rift Wings), air slashes left this airtime.
  let vy = 0, onGround = true, airJumps = 0, airSwing = false, airSlashes = 1, lungeT = 0;
  let shieldCd = 0; // Bulwark: ready at <= 0
  // Newer perks and boons: Iron Skin's hit this room; Leech, Spite and Meteor Fall wait for the enemy list in update.
  let ironReady = true, leech = 0, spite = 0, meteor = false;
  // Kit state: the Rogue's sure backstab, the Martial Artist's Flow, the Spear's charge, Arrow Rain on its way,
  // the Archer's shot count (every third pierces). E and FX: the last update's enemies and effects (arrow hits).
  let backNext = false, flow = 0, chargeT = 0, rain = null, shots = 0, E = null, FX = null;
  const chargeHit = [], lineHits = [];
  // Animation: heroPose state (read by tests and effects), filled from the timers above; never drives them.
  const anim = { ready: 0, wingT: -1, air: 0, vy: 0, landT: Infinity, t: 0, phase: 0, speed: 0, turn: 0, action: "none", combo: 0, p: 0, hitFrac: 0.4, hurtT: Infinity, deathP: -1, victoryP: -1, dashP: -1 };
  const pose = createPose(), from = createPose();
  let killed = false; // set by strike(): this hit or its arcs killed something
  let skillT = 0, px = 0, pz = 0, pf = 0, fadeT = 0, lastAction = "none"; // fade: crossfade from the pose shown at an action switch

  const self = {
    obj: null, x: 0, z: 0, y: 0, facing: Math.PI, hp: stats.maxHp, stats, dead: false, god: false,
    projectiles: null, // the run's projectiles (the Archer's arrows); set by whoever makes the hero
    get kind() { return kit.id; },
    get kit() { return kit; },
    // Swaps the body and kit (the hub). The caller sets the kit's stats (computeStats with the kind).
    setKind(k) { if (kitOf(k) === kit) return; build(k); self.setStats(self.stats); self.place(self.x, self.z, self.facing); animate(0); },
    onSound: null, // (name) for "swing", "dash" and "hurt"
    onDash: null, // (x, z, facing) when a dash starts
    onSwing: null, // (combo) when a swing starts
    onAnchor: null, // () when Second Anchor saves the hero
    anchor: 0, // Second Anchor saves left (the run sets it from its boons)
    skillKind: "spin", // "spin" (Spin slash) or "thunder" (Thunder Strike, from the thunder_rite boon)
    anim, pose,
    // Aim settings (main.js sets them from the save). Shift lock: the hero faces where the camera looks.
    // Target: a lock-on; the camera turns to keep the locked enemy ahead and the hero faces and swings at it.
    // "auto" picks the nearest enemy and re-picks as they move or die; "manual" keeps the player's pick.
    shiftLock: false, targetMode: "auto",
    target: null, // the locked-on enemy record
    lockOn: false, // auto mode: lock-on stays on (through kills and rooms) until the player turns it off
    // The Target button. Auto: turn lock-on on (nearest enemy) or off. Manual: step nearest-first through
    // living enemies within 20 m; past the farthest, let go.
    pressTarget(list) {
      const near = nearest(list);
      if (self.targetMode === "auto") { self.lockOn = !self.lockOn; self.target = self.lockOn ? near[0] ?? null : null; }
      else self.target = near[near.indexOf(self.target) + 1] ?? null;
    },
    get locking() { return self.targetMode === "auto" ? self.lockOn : !!self.target; },
    setVictory(on) { anim.victoryP = on ? 0 : -1; if (on) swingT = dashT = 0; }, // ends a swing/dash so the pose and trail do not freeze
    get dashCharges() { return Math.floor(charges); },
    get skillCooldown() { return Math.max(0, skillCd); },
    setStats(s) {
      self.hp = Math.min(s.maxHp, self.hp + Math.max(0, s.maxHp - self.stats.maxHp));
      self.stats = s;
      charges = Math.min(charges, s.dashCharges);
      if (bladeI >= 0) emissive0[bladeI].set(s.emberBlade ? EMBER : glow); // Ember Weapon: the weapon glows orange
    },
    // Moves the hero (door transitions) without touching hp or cooldowns. Ends a dash, so it cannot
    // carry on (or lay a fire strip from old-room coordinates) after a door.
    place(x, z, facing = self.facing) {
      self.x = x; self.z = z; self.facing = facing;
      self.y = vy = lungeT = 0; airSwing = false; land(); // doors and resets land on the floor
      dashT = chargeT = 0; rain = null; // nothing carries through a door (a dash, a charge, a pending Arrow Rain)
      self.target = null; // a new room's enemies are new records
      ironReady = true; // Iron Skin: one free hit per room
      px = x; pz = z; pf = facing; // a teleport is not a run
      obj.position.set(x, 0, z);
      obj.rotation.y = facing;
    },
    get airborne() { return !onGround; }, // standing on a block is not airborne
    get vy() { return vy; }, // vertical speed: archers lead a jump
    // A fresh hero for a new run: full hp and dash charges, no swing, cooldowns or i-frames.
    reset({ x = 0, z = 0, facing = Math.PI } = {}) {
      self.hp = self.stats.maxHp;
      self.dead = false;
      charges = self.stats.dashCharges;
      swingT = swingDur = hitAt = 0; hitDone = true; combo = 0; sinceSwing = 9;
      backNext = false; flow = chargeT = shots = 0; rain = null;
      spite = leech = 0; meteor = false; // nothing queued from the last run's final frame
      skillCd = dashT = iT = hurtT = shieldCd = 0;
      for (let i = 0; i < mats.length; i++) mats[i].emissive.copy(emissive0[i]); // no hurt tint left from a death
      skillT = fadeT = 0;
      lastAction = "none";
      Object.assign(anim, { phase: 0, speed: 0, turn: 0, action: "none", combo: 0, p: 0, hurtT: Infinity, deathP: -1, victoryP: -1, dashP: -1 });
      self.place(x, z, facing);
      animate(0); // back to the idle pose, blade in hand
    },
    heal(n) { if (!self.dead) self.hp = Math.min(self.stats.maxHp, self.hp + n); },
    // Co-op: back up from downed with hp and a moment of i-frames.
    revive(hp) { self.dead = false; self.hp = hp; anim.deathP = -1; iT = 1; },
    // Enemies call this. I-frames (dash) and god mode ignore it.
    get bulwarkReady() { return self.stats.bulwark && shieldCd <= 0; },
    // Co-op guest: the host decides the shield; a break shows here (spark, sound) when the host says it's down.
    syncShield(ready) {
      if (!self.stats.bulwark) return;
      if (ready) shieldCd = 0;
      else if (shieldCd <= 0) { shieldCd = 10; self.onBulwark?.(); }
    },
    hit(dmg) {
      if (self.dead || anim.victoryP >= 0) return; // a boulder still in the air cannot kill a winner
      if (self.bulwarkReady && !(iT > 0 || self.god)) { // Bulwark takes any one hit, before Second Anchor
        shieldCd = 10;
        self.onBulwark?.();
        return;
      }
      if (self.stats.ironSkin && ironReady && !(iT > 0 || self.god)) { ironReady = false; self.onBulwark?.(); return; } // Iron Skin
      const hp = takeDamage(self.hp, dmg, self.stats, iT > 0 || self.god);
      if (hp === self.hp) return;
      flow = 0; // the Martial Artist's Flow breaks
      spite += self.stats.spiteDmg; // Spite: bursts around the hero in update, where the enemies are
      self.onHeroHit?.(self.hp - hp);
      hurtT = HURT;
      anim.hurtT = 0;
      self.onSound?.("hurt");
      if (hp <= 0 && self.anchor > 0) { // Second Anchor: the killing blow leaves half health instead, once
        self.anchor = 0;
        self.hp = Math.round(self.stats.maxHp / 2);
        iT = ANCHOR_IFRAMES;
        self.onAnchor?.();
        return;
      }
      self.hp = hp;
      if (hp <= 0) { self.dead = true; anim.deathP = 0; }
    },
    update(dt, input, cam, room, enemies, fx) {
      const s = self.stats;
      iT -= dt; skillCd -= dt; sinceSwing += dt; shieldCd -= dt;
      charges = Math.min(s.dashCharges, charges + dt / HERO.dashCd);
      fall(dt, room); // first, so a hero downed in the air still drops
      if (self.dead || anim.victoryP >= 0) { obj.position.y = self.y; return animate(dt); } // pose only: death and victory play under the end dialog
      if (input.pressed.has("jump") && dashT <= 0 && (onGround || airJumps > 0)) {
        if (!onGround) { airJumps--; anim.wingT = 0; } // Rift Wings: a second jump in mid-air, on glowing wings
        vy = JUMP.v; onGround = false; self.onSound?.("dash");
      }

      // Camera-relative move: stick up is the camera's forward, stick right is its right.
      fwd.x = -Math.sin(cam.yaw); fwd.z = -Math.cos(cam.yaw); // same as cam.forward(), without allocating
      const mx = input.move.x, my = input.move.y;
      const vx = -fwd.z * mx + fwd.x * my, vz = fwd.x * mx + fwd.z * my, moving = Math.hypot(vx, vz) > 0.05;

      E = enemies; FX = fx;
      const M = kit.melee, S = kit.shot, flowK = 1 + flow * (M?.flow?.per ?? 0); // Flow: faster swings and steps
      if (input.pressed.has("dash") && charges >= 1 && dashT <= 0 && chargeT <= 0) {
        charges -= 1;
        dashT = HERO.dashTime;
        iT = HERO.iframes;
        const l = moving ? Math.hypot(vx, vz) : 0;
        dashDx = moving ? vx / l : Math.sin(self.facing);
        dashDz = moving ? vz / l : Math.cos(self.facing);
        dashX0 = self.x; dashZ0 = self.z;
        self.onSound?.("dash");
        self.onDash?.(self.x, self.z, Math.atan2(dashDx, dashDz));
        if (s.echoStep) self.onEcho?.(self.x, self.z, self.facing); // the run leaves a ghost here
      }
      if (lungeT > 0) { // the air slash carries the hero forward
        const k = JUMP.air.lunge * Math.min(dt, lungeT);
        moveCollide(self, Math.sin(self.facing) * k, Math.cos(self.facing) * k, R, room.solids, room.doors);
        lungeT -= dt;
      }
      if (dashT > 0) {
        const step = (HERO.dashDist / HERO.dashTime) * Math.min(dt, dashT); // exactly dashDist in total
        moveCollide(self, dashDx * step, dashDz * step, R, room.solids, room.doors);
        dashT -= dt;
        if (dashT <= 0 && s.dashTrail) fx.fireStrip(dashX0, dashZ0, self.x, self.z);
      } else if (chargeT > 0) charge(dt, room, enemies, fx); // Skewer Charge carries the Spear forward
      else if (moving) {
        self.x += vx * s.moveSpeed * flowK * dt;
        self.z += vz * s.moveSpeed * flowK * dt;
        if (swingT <= 0) self.facing = Math.atan2(vx, vz);
      }
      collide(self, R, room.solids, room.doors);
      const list = enemies.list();
      if (swingT <= 0 && sinceSwing > (M ? M.comboWindow : 0)) combo = 0; // never mid-swing: the finisher that started is the one that hits
      const range = M ? perHit(M.range, combo) * s.rangeMul : S.range; // this combo hit's reach (a shot's range)
      keepLock(list, dt);
      const t = self.target;
      const camAim = cam.firstPerson || self.shiftLock;
      if (swingT <= 0 && chargeT <= 0) {
        if (t) self.facing = Math.atan2(t.x - self.x, t.z - self.z); // locked on: face the target, strafe around it
        else if (camAim) self.facing = Math.atan2(fwd.x, fwd.z); // shift lock: the body looks where the camera does
      }
      const inAir = self.y > groundAt(self.x, self.z, self.y, room.solids) + 0.3, A = JUMP.air;
      if (swingT <= 0 && chargeT <= 0 && input.held.has("attack") && !(inAir && M && airSlashes <= 0)) {
        // Aim: the locked target first; with shift lock (or in first person) the camera's forward, nudged to
        // the assist target; otherwise where the hero moves or faces. With no target, magnetism snaps to the
        // nearest enemy within 1.5x melee range (a shot's whole range) and +-60 degrees.
        const pull = M ? range * 1.5 : range;
        let i = t ? list.indexOf(t) : -1;
        if (i < 0 && camAim) {
          i = pickTarget(self, fwd, list, false);
          if (i < 0) { self.facing = Math.atan2(fwd.x, fwd.z); i = magnet(list, pull); }
        } else if (i < 0) {
          if (moving) self.facing = Math.atan2(vx, vz);
          i = magnet(list, pull);
        }
        if (i >= 0) self.facing = Math.atan2(list[i].x - self.x, list[i].z - self.z);
        airSwing = inAir && !!M; // a shot in the air is a shot
        swingDur = swingT = (S ? S.every : airSwing ? A.swing : M.swing) / (s.attackSpeedMul * flowK);
        hitAt = swingDur * (S ? 0.7 : airSwing ? 0.55 : 0.6); // a shot is loosed 30% in, after the draw
        hitDone = false;
        if (airSwing) { airSlashes--; lungeT = A.lungeT; vy = Math.max(vy, A.lift); } // a lunge and a moment's hang (a shot in the air costs nothing)
        if (M) fx.slash(self.x, self.z, self.facing, airSwing ? A.range * s.rangeMul : range, airSwing ? A.arc : perHit(M.arcDeg, combo), bladeColor(), swingDur * 0.8,
          self.y + (kit.id === "monk" && combo === 3 ? 0.6 : 1.0), airSwing ? 0 : TILT[kit.id]?.[combo] ?? 0);
        self.onSound?.("swing");
        self.onSwing?.(airSwing ? 0 : combo);
      }
      if (swingT > 0) {
        swingT -= dt;
        if (!hitDone && swingT <= hitAt) {
          hitDone = true;
          let landed = 0;
          killed = false;
          if (S) landed = shoot(list, room, S.dmg, false);
          else {
            const base = airSwing ? A.dmg : M.combo[combo];
            const reach = airSwing ? A.range * s.rangeMul : range, arc = airSwing ? A.arc : perHit(M.arcDeg, combo);
            for (let j = list.length - 1; j >= 0; j--) {
              const e = list[j];
              if (!e.alive || !reachY(e, self.y, airSwing) || !inSwing(self, e, reach + e.radius, arc)) continue;
              const back = M.backstab && (backNext || behind(self, e)); // the Rogue: double from behind
              if (back && !e.immune) fx.backstab(e.x, e.z);
              landed = Math.max(landed, strike(e, back ? base * M.backstab : base, enemies, fx));
              if (kit.id === "monk") fx.punch(e.x, e.z);
            }
            if (landed) backNext = false;
          }
          if (landed) { self.onHitLanded?.(landed, false, killed); if (M?.flow) flow = Math.min(M.flow.max, flow + 1); }
        }
        if (swingT <= 0) { if (!airSwing) combo = (combo + 1) % (M ? M.combo.length : 1); airSwing = false; sinceSwing = 0; }
      }

      if (input.pressed.has("skill") && skillCd <= 0 && chargeT <= 0) {
        const K = kit.skill;
        skillCd = K.cd * s.skillCdMul;
        if (s.skillHpCost) self.hp = Math.max(1, self.hp - s.skillHpCost); // Overcharge
        skillT = SPIN;
        self.onSound?.("swing");
        let landed = 0;
        killed = false;
        if (self.skillKind === "thunder") {
          // Thunder Strike: the THUNDER.n nearest living enemies within range, each picked before any is hit.
          zapped.length = 0;
          for (let k = 0; k < THUNDER.n; k++) {
            let best = null, bestD = THUNDER.range;
            for (let j = 0; j < list.length; j++) {
              const e = list[j], d = dist(e);
              if (e.alive && !e.immune && e.y >= -0.5 && d <= bestD && !zapped.includes(e)) { best = e; bestD = d; }
            }
            if (!best) break;
            zapped.push(best);
          }
          for (let j = 0; j < zapped.length; j++) { if (!zapped[j].alive) continue; fx.arc(self, zapped[j]); landed = Math.max(landed, strike(zapped[j], THUNDER.dmg, enemies, fx)); }
          fx.zap(self.x, self.z, 2.5);
          zapped.length = 0; // no enemy records held past the strike
        } else if (K.kind === "spin") {
          fx.slash(self.x, self.z, self.facing, K.radius, 360, bladeColor(), 0.35);
          for (let j = list.length - 1; j >= 0; j--) {
            const e = list[j];
            if (e.alive && reachY(e, self.y, false) && Math.hypot(e.x - self.x, e.z - self.z) <= K.radius + e.radius) landed = Math.max(landed, strike(e, K.dmg, enemies, fx));
          }
        } else if (K.kind === "rain") { // Arrow Rain: on the target (or the nearest in range, or 6 m ahead) after a moment
          const e = t?.alive && dist(t) <= K.range ? t : nearest(list).find((q) => dist(q) <= K.range);
          const x = e ? e.x : self.x + Math.sin(self.facing) * 6, z = e ? e.z : self.z + Math.cos(self.facing) * 6;
          rain = { t: K.delay, x, z };
          fx.volley(x, z, K.radius, K.delay);
        } else if (K.kind === "smoke") { // Smoke Step: behind the nearest enemy within range, unhittable for a moment
          const e = nearest(list).find((q) => dist(q) <= K.range);
          fx.smoke(self.x, self.z);
          if (e) {
            const back = e.radius + 0.7;
            self.x = e.x - Math.sin(e.facing ?? 0) * back; self.z = e.z - Math.cos(e.facing ?? 0) * back;
            collide(self, R, room.solids, room.doors);
            self.facing = Math.atan2(e.x - self.x, e.z - self.z);
          } else moveCollide(self, Math.sin(self.facing) * 4, Math.cos(self.facing) * 4, R, room.solids, room.doors);
          fx.smoke(self.x, self.z);
          px = self.x; pz = self.z; // a blink is not a run
          iT = Math.max(iT, K.iframes);
          backNext = true;
        } else if (K.kind === "charge") { // Skewer Charge: a lunge along the facing, hitting each enemy on the way once
          chargeT = K.time;
          iT = Math.max(iT, K.time);
          chargeHit.length = 0;
          fx.slash(self.x, self.z, self.facing, K.dist, 16, bladeColor(), K.time, self.y + 1.0, -H);
        } else if (K.kind === "palm") { // Palm Burst: a shockwave cone
          fx.cone(self.x, self.z, self.facing, K.range, K.arcDeg, bladeColor());
          for (let j = list.length - 1; j >= 0; j--) {
            const e = list[j];
            if (e.alive && reachY(e, self.y, true) && inSwing(self, e, K.range + e.radius, K.arcDeg)) landed = Math.max(landed, strike(e, K.dmg, enemies, fx));
          }
        } else if (K.kind === "round") landed = shoot(list, room, K.dmg, true); // Overcharged Round
        if (landed) self.onHitLanded?.(landed, true, killed);
      }
      if (rain && (rain.t -= dt) <= 0) { // Arrow Rain lands: fliers too
        const K = kit.skill;
        let landed = 0;
        killed = false;
        for (let j = list.length - 1; j >= 0; j--) {
          const e = list[j];
          if (e.alive && Math.hypot(e.x - rain.x, e.z - rain.z) <= K.radius + e.radius) landed = Math.max(landed, strike(e, K.dmg, enemies, fx));
        }
        fx.dust(rain.x, rain.z);
        rain = null;
        if (landed) self.onHitLanded?.(landed, true, killed);
      }

      // Leech Thread's heal, then Spite's and Meteor Fall's bursts (3 m and 2.5 m around the hero).
      if (leech) { self.heal(leech); fx.healNumber(self.x, self.z, leech); leech = 0; }
      const burst = (dmg, r, ground = false) => { // ground: a shockwave along the floor, flying enemies are above it
        const list = enemies.list();
        for (let j = list.length - 1; j >= 0; j--) { const e = list[j]; if (e.alive && !(ground && e.flying) && Math.hypot(e.x - self.x, e.z - self.z) <= r + e.radius) enemies.damage(e, dmg); }
        fx.shared("zap", self.x, self.z, r); // drawn for every player: guests don't predict these bursts
      };
      if (spite) { burst(spite, 3); spite = 0; }
      if (meteor) { if (s.meteorDmg) { burst(s.meteorDmg, 2.5, true); fx.dust(self.x, self.z); } meteor = false; }

      obj.position.set(self.x, self.y, self.z);
      obj.rotation.y = self.facing;
      animate(dt);
    },
    animate, // pose only, for when update is not called (the hub, the death screen)
  };

  // Feet down: the air jumps and air slashes come back.
  function land() { onGround = true; airJumps = self.stats.jumps - 1; airSlashes = self.stats.jumps; anim.wingT = -1; }
  const bladeColor = () => (self.stats.emberBlade ? EMBER : glow);

  // A shot along the facing from chest height. The Archer looses an arrow (its hit lands later, through arrowHit);
  // the Marksman's is instant: every enemy on the line to the first wall, +50% past 8 m. over: the Overcharged
  // Round, which also bursts where it stops. Returns the most damage dealt to one enemy now.
  function shoot(list, room, base, over) {
    const S = kit.shot, dx = Math.sin(self.facing), dz = Math.cos(self.facing), y = self.y + 1.2;
    const x0 = self.x + dx * 0.5, z0 = self.z + dz * 0.5;
    if (!S.hitscan) {
      shots++;
      self.projectiles?.fire({ x: x0, z: z0, dx, dz, speed: S.speed, dmg: base, from: "hero", kind: "bolt", y, hit: arrowHit, pierce: shots % S.pierceEvery === 0 });
      return 0;
    }
    const len = rayToWall(x0, z0, dx, dz, S.range, room.solids, y);
    let landed = 0;
    FX.aim(self.facing);
    for (const e of rayHits(x0, z0, dx, dz, len, list, 0.3, lineHits)) {
      const far = Math.hypot(e.x - self.x, e.z - self.z) > S.far.dist ? S.far.mul : 1;
      landed = Math.max(landed, strike(e, Math.round(base * far), E, FX));
    }
    const m = Math.min(len, 0.75); // from the muzzle, at the shouldered rifle's height
    FX.tracer(x0 + dx * m, z0 + dz * m, x0 + dx * len, z0 + dz * len, over ? EMBER : bladeColor(), self.y + 1.35);
    if (over) { // the burst: at the last enemy it went through, else where it stopped
      const last = lineHits[lineHits.length - 1], bx = last ? last.x : x0 + dx * len, bz = last ? last.z : z0 + dz * len, K = kit.skill;
      FX.spinBurst(bx, bz, K.radius);
      for (let j = list.length - 1; j >= 0; j--) {
        const e = list[j];
        if (e.alive && Math.hypot(e.x - bx, e.z - bz) <= K.radius + e.radius) landed = Math.max(landed, strike(e, K.burst, E, FX));
      }
    }
    lineHits.length = 0; // no enemy records held past the shot
    return landed;
  }
  // An Archer's arrow meets an enemy: the hero's strike (procs, Leech), credited to this hero in co-op.
  function arrowHit(e, p) {
    if (!E) return;
    FX.aim(Math.atan2(p.dx, p.dz)); // its sparks fly on along the arrow
    const by = E.by;
    E.by = self;
    killed = false;
    const d = strike(e, kit.shot.dmg, E, FX);
    E.by = by;
    if (d) self.onHitLanded?.(d, false, killed);
  }
  // Skewer Charge, one frame: dist m over time s along the facing; each enemy within width is hit once.
  function charge(dt, room, enemies, fx) {
    const K = kit.skill, step = (K.dist / K.time) * Math.min(dt, chargeT);
    moveCollide(self, Math.sin(self.facing) * step, Math.cos(self.facing) * step, R, room.solids, room.doors);
    chargeT -= dt;
    const list = enemies.list();
    let landed = 0;
    killed = false;
    for (let j = list.length - 1; j >= 0; j--) {
      const e = list[j];
      if (!e.alive || chargeHit.includes(e) || !reachY(e, self.y, false) || Math.hypot(e.x - self.x, e.z - self.z) > K.width + e.radius) continue;
      chargeHit.push(e);
      landed = Math.max(landed, strike(e, K.dmg, enemies, fx));
    }
    if (landed) self.onHitLanded?.(landed, true, killed);
    if (chargeT <= 0) chargeHit.length = 0;
  }

  // Gravity and landing (on the floor or on top of a low block).
  function fall(dt, room) {
    const y0 = self.y, floor = groundAt(self.x, self.z, y0, room.solids);
    self.floorY = floor; // the ground under the feet: ground attacks measure a jump from here (combat.js clearsGround)
    if (y0 <= floor + 1e-4 && vy <= 0) { self.y = floor; vy = 0; onGround = true; return; }
    onGround = false;
    self.y += vy * dt - 0.5 * JUMP.g * dt * dt; // exact under constant gravity: the same peak at any frame rate
    vy -= JUMP.g * dt;
    const g = groundAt(self.x, self.z, y0, room.solids); // what was under the feet before this step
    if (self.y > g) return;
    if (vy < -3) { anim.landT = 0; meteor = true; } // a real drop, not a step off a ledge's lip (Meteor Fall lands it)
    self.y = g; vy = 0; land();
  }

  // Advances the pose clock and applies heroPose. Paused means not called, so every pose freezes.
  function animate(dt) {
    const a = anim, k = 1 - Math.exp(-12 * dt);
    a.kit = kit.id;
    a.t += dt;
    const up = kit.shot && (swingT > 0 || sinceSwing < 0.6) ? 1 : 0; // a ranged hero keeps the weapon up between shots
    a.ready += (up - a.ready) * Math.min(1, dt * (up ? 14 : 6));
    a.air += ((self.airborne ? 1 : 0) - a.air) * Math.min(1, dt * 14);
    a.vy = vy / JUMP.v;
    a.landT += dt;
    const dist = Math.hypot(self.x - px, self.z - pz);
    const v = dt > 0 ? Math.hypot(self.x - px, self.z - pz) / (dt * self.stats.moveSpeed) : 0;
    let df = self.facing - pf;
    df -= Math.round(df / TAU) * TAU;
    a.speed += (Math.min(1, v) - a.speed) * k;
    a.turn += ((dt > 0 ? df / dt : 0) - a.turn) * k;
    px = self.x; pz = self.z; pf = self.facing;
    if (!self.airborne && dashT <= 0 && lungeT <= 0) a.phase += strideStep(dist, a.speed); // steps follow the ground covered
    a.hurtT += dt;
    hurtT -= dt; // the red hurt tint, here so it also fades on the death screen
    for (let i = 0; i < mats.length; i++) {
      if (hurtT > 0) mats[i].emissive.setRGB(0.9, 0.12, 0.1);
      else mats[i].emissive.copy(emissive0[i]);
    }
    skillT -= dt;
    if (a.deathP >= 0) a.deathP = Math.min(1, a.deathP + dt / 0.9);
    if (a.victoryP >= 0) a.victoryP = Math.min(1, a.victoryP + dt / 0.8);
    a.dashP = dashT > 0 ? 1 - dashT / HERO.dashTime : -1; // dash progress even while a swing owns the pose
    if (skillT > 0) { a.action = "skill"; a.p = 1 - skillT / SPIN; }
    else if (swingT > 0) { a.action = airSwing ? "airslash" : "swing"; a.p = 1 - swingT / swingDur; a.combo = airSwing ? 0 : combo; a.hitFrac = 1 - hitAt / swingDur; } // a swing under a dash keeps its pose and trail
    else if (dashT > 0) { a.action = "dash"; a.p = 1 - dashT / HERO.dashTime; }
    else { a.action = "none"; a.p = 0; }
    if (a.action !== lastAction) { copyPose(pose, from); fadeT = FADE; lastAction = a.action; } // e.g. a dash mid-swing
    heroPose(a, pose);
    if (fadeT > 0) { fadeT -= dt; crossfade(from, pose, Math.max(fadeT, 0) / FADE); }
    applyHeroPose(obj, pose);
    if (a.wingT >= 0) a.wingT += dt;
    poseWings(obj, a.wingT);
    // The Anchor gear pulses; on death it flickers out.
    const life = a.deathP < 0 ? 1 : (1 - a.deathP) * (Math.sin(a.t * 47) > 0.3 ? 1 : 0.3), pulse = 0.8 + 0.2 * Math.sin(a.t * 2.4);
    gear.emissiveIntensity = 1.6 * pulse * life;
    halo.material.opacity = pulse * life;
    halo.scale.setScalar(self.bulwarkReady ? 1.35 : 1); // Bulwark's shimmer: a larger halo while the shield is up
  }

  const COS60 = 0.5, zapped = [];
  const TARGET_RANGE = 20;
  const dist = (e) => Math.hypot(e.x - self.x, e.z - self.z);
  // Living enemies within lock range, nearest first (only on a Target press or a re-pick: allocation is fine).
  const nearest = (list) => list.filter((e) => e.alive && !e.immune && dist(e) <= TARGET_RANGE).sort((a, b) => dist(a) - dist(b)); // not a burrower underground
  // Keeps the lock valid. Manual: a dead or far target lets go. Auto with lock-on: a dead or far target
  // (or none) re-picks the nearest, and every half second it switches to an enemy clearly closer.
  let repickT = 0;
  function keepLock(list, dt) {
    const t = self.target;
    const lost = !t || !t.alive || t.immune || dist(t) > TARGET_RANGE + 5;
    if (self.targetMode !== "auto") { if (t && lost) self.target = null; return; }
    if (!self.lockOn) { self.target = null; return; }
    repickT -= dt;
    if (!lost && repickT > 0) return;
    repickT = lost ? 0.15 : 0.5; // with nothing to lock, look again soon (new enemies, the next room)
    const near = nearest(list)[0] ?? null;
    if (lost || (near && dist(near) < dist(t) * 0.6)) self.target = near;
  }
  function magnet(list, reach) {
    const fx = Math.sin(self.facing), fz = Math.cos(self.facing);
    let best = -1, bestD = Infinity;
    for (let j = 0; j < list.length; j++) {
      const e = list[j];
      if (!e.alive || e.immune) continue;
      const dx = e.x - self.x, dz = e.z - self.z, d = Math.hypot(dx, dz);
      if (d > reach + e.radius || d >= bestD) continue;
      if (d > 1e-6 && (dx * fx + dz * fz) / d < COS60) continue;
      best = j; bestD = d;
    }
    return best;
  }

  // One hit with item procs: burn from hitDamage, and an arc of 6 to up to arcTargets foes within 5 m.
  function strike(e, base, enemies, fx) {
    if (e.immune || e.y < -0.5) return 0; // underground: enemies.damage would ignore it, so no procs and no Leech
    const r = hitDamage(base, self.stats, rng, { targetFrac: e.hp / e.maxHp, heroFrac: self.hp / self.stats.maxHp });
    enemies.damage(e, r.dmg, r.burn);
    leech += self.stats.healOnHit; // Leech Thread: per enemy hit, healed once per frame
    if (!e.alive) killed = true;
    if (!r.arc) return r.dmg;
    const list = enemies.list();
    for (let j = 0, n = 0; j < list.length && n < self.stats.arcTargets; j++) {
      const o = list[j];
      if (o === e || !o.alive || Math.hypot(o.x - e.x, o.z - e.z) > ARC_RANGE) continue;
      fx.arc(e, o);
      enemies.damage(o, ARC_DMG);
      if (!o.alive) killed = true;
      n++;
    }
    return r.dmg; // the damage dealt to the target itself
  }
  // Builds the kit's body (models.js) and finds its glowing parts: the weapon's glow (Ember Weapon, the hurt flash).
  function build(k) {
    if (obj) { // sprites share one geometry and their glow texture: kept
      scene.remove(obj);
      obj.traverse((m) => { if (m.isSprite) return; m.geometry?.dispose(); m.material?.dispose?.(); });
      obj.userData.ghost.dispose();
    }
    kit = kitOf(k);
    obj = self.obj = makeHero(kit.id);
    scene.add(obj);
    mats = [];
    obj.userData.body.traverse((m) => { if (m.isMesh && m.material.emissive && !mats.includes(m.material)) mats.push(m.material); });
    emissive0 = mats.map((m) => m.emissive.clone());
    bladeI = mats.findIndex((m) => m.userData.weaponGlow);
    ({ gear, halo, glow } = obj.userData);
  }
  build(kind);
  self.place(0, 0);
  return self;
}
