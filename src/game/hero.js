import { makeHero, applyHeroPose, poseWings } from "../world/models.js";
import { HEART, HALF, MERCY, halvesUp } from "../core/hearts.js";
import { createPose, heroPose, copyPose, crossfade, strideStep, createSway, sway } from "../core/heroPose.js";
import { HERO, JUMP, CLASH, WINDUP, kitOf, perHit, behind, hitDamage, takeDamage, inSwing, reachY, isBoss, heavy, launches, aloft } from "../core/combat.js";
import { pickTarget, rayToWall, rayHits } from "../core/aim.js";
import { collide, moveCollide, groundAt } from "../core/collide.js";
import { createRng } from "../core/rng.js";

const EMBER = "#ff7a2a"; // Ember Weapon's glow
const R = 0.4, HURT = 0.15, SPIN = 0.35, FADE = 0.12, TAU = Math.PI * 2, ARC_RANGE = 5, ARC_DMG = 6;
// The swing crescent's roll about the facing (fx.slash tilt) per combo hit, by kit. Near 0: a flat sweep from the
// right; near pi: mirrored, from the left (a backhand); -pi/2: on edge, top to bottom (an overhead or a thrust);
// pi/2: bottom to top (a kick).
const H = Math.PI / 2, TILT = { wanderer: [-0.25, Math.PI - 0.35, -H], rogue: [0.5, Math.PI - 0.5, 0.4, 0], spear: [-H, -H, -0.15, -H], monk: [0.2, Math.PI - 0.2, 0.6, H, -0.1], samurai: [0.35, Math.PI - 0.35, -H, 0], cyborg: [0.4, Math.PI - 0.4, 0, -H], wolf: [0.55, Math.PI - 0.55, -H], parasite: [0.35, Math.PI - 0.35, -H, 0.1] };
const THUNDER = { n: 3, range: 12, dmg: 20, hold: 0.5 },  ANCHOR_IFRAMES = 1;

// Facing f points along (sin f, cos f); 0 is +z, as in core/combat.js.
// kind: the hero (core/combat KITS); setKind swaps the body and kit in place (the hub's hero picker).
export function createHero(scene, stats, rng = createRng(Date.now() >>> 0), kind = "wanderer", color = 0) {
  let obj, kit, mats, emissive0, bladeI, glow, gear, halo;
  const fwd = { x: 0, z: -1 };

  let swingT = 0, swingDur = 0, hitAt = 0, hitDone = true, combo = 0, sinceSwing = 9;
  let skillCd = 0, dashT = 0, dashDx = 0, dashDz = 0, iT = 0, hurtT = 0, dashX0 = 0, dashZ0 = 0;
  let charges = stats.dashCharges;
  // Jump: vertical speed, feet on the floor or a block, jumps left in the air (Rift Wings), air slashes left this airtime.
  let vy = 0, onGround = true, airJumps = 0, airSwing = false, airSlashes = 1, lungeT = 0;
  let shieldCd = 0; // Bulwark: ready at <= 0
  // Newer perks and boons: Iron Skin's hit this room; Spite and Meteor Fall wait for the enemy list in update.
  let ironReady = true, fed = 0, mercyT = 0, // fed: enemies defeated toward Leech Thread's next half heart; mercyT: s left that nothing hurts (after a hit)
    spite = 0, meteor = false;
  // Kit state: the Rogue's sure backstab and Shadow Flurry ({ n: cuts left, t, seen: enemies cut this round }), the
  // Martial Artist's Flow, the Spear's leap to its thrown spear (chargeT), the Archer's and Mage's shot count, the
  // Samurai's draw cut (iai) and stance ({ t } while it lasts), the Mage's Gravity Well. jobs: what a skill still has
  // to do in t s (a volley landing, a bomb going off). E, FX, RM: the last update's enemies, effects and room.
  let backNext = false, flurry = null, flow = 0, chargeT = 0, chargeV = 0, shots = 0, iai = false, sheathed = false, stance = null, well = null, E = null, FX = null, RM = null;
  const chargeHit = [], lineHits = [], jobs = [];
  let perfectT = 0, pushAt = null; // perfectT: s left of a perfect dodge's stronger hit; pushAt: where a blow pushes enemies away from
  // The Spear's thrown spear ({ out | stuck | back, t: s left of that, x, z: where it sticks, shot: its projectile }); the
  // Martial Artist: s since the last dash, and whether its uppercut is still to come (tapped: "zap").
  let lance = null, dashAge = 9, rise = "";
  // The other skills (combat.js extra; each state keeps its skill as K): their cooldowns; the pose a skill shows (animate);
  // the Rogue's sure backstabs left (s); the enemies the Archer tied together; the flame the Mage left behind; the Spear's
  // spin; the Mage's ball of lightning; body: what has
  // the body for a moment (a leap, a great blow winding up, a silent step).
  const extraCd = [0, 0];
  let skillC = 0, backT = 0, tie = null, flame = null, whirl = null, ball = null, body = null, rushT = 0, castK = null, castAge = 9; // castK, castAge: the last skill used, and s since
  // The Cyborg: s of Overclock left, and the enemies its wire reels in. The Werewolf: the Rage meter (0..100), s left as the
  // beast, and the skill that lets it out (combat.js kind "moon").
  let clockT = 0, clockN = 0, reel = null, rage = 0, beastT = 0, moon = null, restT = 0; // restT: s before Rage builds again
  // The Martial Artist's second kick ({ K, t } while it can still be pressed). The Parasite: s to the arm's next lash, and its
  // tendrils while they're out. The Arsonist's pools of fire; the Bomber's satchel ({ K, x, z, t, shot }).
  let star = null, lashT = 0, tendrils = null, satchel = null;
  const pools = [];
  const later = (t, run) => { const q = { t, run, hold: false }; jobs.push(q); return q; }; // hold: no attack until it is done
  // Animation: heroPose state (read by tests and effects), filled from the timers above; never drives them.
  const anim = { ready: 0, wingT: -1, air: 0, vy: 0, landT: Infinity, t: 0, phase: 0, speed: 0, push: 0, turn: 0, action: "none", combo: 0, p: 0, hitFrac: 0.4, hurtT: Infinity, deathP: -1, victoryP: -1, dashP: -1, cut: 0 };
  const pose = createPose(), from = createPose(), cloth = createSway();
  let killed = false; // set by strike(): this hit or its arcs killed something
  let skillT = 0, skillDur = SPIN, lungeV = 0, px = 0, pz = 0, pf = 0, fadeT = 0, lastAction = "none"; // fade: crossfade from the pose shown at an action switch

  const self = {
    obj: null, x: 0, z: 0, y: 0, facing: Math.PI, hp: stats.maxHp, stats, dead: false, god: false,
    projectiles: null, // the run's projectiles (the Archer's arrows); set by whoever makes the hero
    get kind() { return kit.id; },
    get kit() { return kit; },
    // Swaps the body and kit (the hub). The caller sets the kit's stats (computeStats with the kind).
    get color() { return color; }, // its palette (core/colors)
    setKind(k, c = 0) { if (kitOf(k) === kit && c === color) return; color = c; build(k); self.setStats(self.stats); self.place(self.x, self.z, self.facing); animate(0); },
    onSound: null, // (name, kit) for "swing", "skill", "dash" and "hurt"
    onDash: null, // (x, z, facing) when a dash starts
    onSwing: null, // (combo) when a swing starts
    onClash: null, // () when a blow is met blade on blade
    harm: 1, // worldScale sets this for every world
    onAnchor: null, // () when Second Anchor saves the hero
    anchor: 0, // Second Anchor saves left (the run sets it from its boons)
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
    get skillCooldown() { return waitOf(kit.skill, skillCd); },
    get cooldowns() { return [lance || star || satchel ? 0 : waitOf(kit.skill, skillCd), ...kit.extra.map((K, i) => (K.rage ? (beastT > 0 ? beastT : rage < 100 ? 1 : 0) : flame && K.kind === "blink" ? 0 : waitOf(K, extraCd[i])))]; }, // every skill this hero has
    // The Rage meter for the HUD, or null for the other heroes. rage and beastT can be set: the host's word for a guest, tests.
    get meter() { return moon && { v: beastT > 0 ? (beastT / (moon.time + self.stats.moonMore)) * 100 : rage, beast: beastT > 0, rest: restT > 0 }; },
    get rage() { return rage; }, set rage(v) { rage = v; },
    get beastT() { return beastT; }, set beastT(v) { if (beastT > 0 && v <= 0) rest(); beastT = v; },
    get rushing() { return rushT > 0; }, // a guest: a dash or blink the host has not seen yet (main.js leaves it be)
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
      letGo(); // nothing carries through a door (a dash, a charge, a pending Arrow Rain)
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
      backNext = iai = sheathed = false; flow = chargeT = shots = 0;
      spite = fed = mercyT = 0; meteor = false; // nothing queued from the last run's final frame
      extraCd.fill(0); beastT = restT = lashT = 0; rage = self.stats.moonborn ? 50 : 0;
      skillCd = rushT = dashT = iT = hurtT = shieldCd = 0;
      for (let i = 0; i < mats.length; i++) mats[i].emissive.copy(emissive0[i]); // no hurt tint left from a death
      skillT = fadeT = 0;
      lastAction = "none";
      Object.assign(anim, { phase: 0, speed: 0, push: 0, turn: 0, action: "none", combo: 0, p: 0, hurtT: Infinity, deathP: -1, victoryP: -1, dashP: -1, cut: 0 });
      self.place(x, z, facing);
      animate(0); // back to the idle pose, blade in hand
    },
    heal(n) { if (!self.dead) self.hp = Math.min(self.stats.maxHp, self.hp + n); },
    // An enemy this hero defeated (enemies.js killInfo): Leech Thread counts it, the beast feeds on it, Wildfire spreads from it.
    slain(k) {
      let halves = beastT > 0 ? moon.heal : 0;
      if (self.stats.leechKills && ++fed >= self.stats.leechKills) { fed = 0; halves++; }
      feed(halves);
      if (!self.stats.wildfire || !k?.burning) return;
      const { x, z } = k; // k is used again by whoever this kills
      const by = E.by;
      E.by = self; // a burn has no one behind it at the moment it kills: what this does is this hero's
      FX.shared("boom", x, z, 1.6);
      for (const e of [...E.list()]) if (e.alive && Math.hypot(e.x - x, e.z - z) <= 3 + e.radius) E.damage(e, 5, true);
      E.by = by;
    },
    // Co-op: back up from downed with hp and a moment of i-frames.
    revive(hp) { letGo(); self.dead = false; self.hp = hp; anim.deathP = -1; iT = 1; },
    // Enemies call this. I-frames (dash) and god mode ignore it.
    get bulwarkReady() { return self.stats.bulwark && shieldCd <= 0; },
    // Co-op guest: the host decides the shield; a break shows here (spark, sound) when the host says it's down.
    syncShield(ready) {
      if (!self.stats.bulwark) return;
      if (ready) shieldCd = 0;
      else if (shieldCd <= 0) { shieldCd = 10; self.onBulwark?.(); }
    },
    get flow() { return flow; }, // the Martial Artist's
    get dashWait() { return charges < self.stats.dashCharges ? (1 - (charges % 1)) * HERO.dashCd : 0; }, // s until the next dash charge
    // from: the enemy whose blade it is, or the shot itself; none for ground attacks.
    // True: a shot was turned round and flies on.
    hit(dmg, from = null) {
      if (self.dead || anim.victoryP >= 0) return; // a boulder still in the air cannot kill a winner
      if (dashT > 0 && !perfectT) { perfectT = 2; FX?.shared("glint", self.x, self.y + 1.2, self.z); E?.onSound?.("parry"); } // a perfect dodge
      if (stance && iT <= 0) { stance.turned = true; iT = 0.5; return; } // Still Water: answered in update, where the enemies are
      if (whirl && from && iT <= 0) { // Spinning Wall: shots fly back, blades mostly glance off
        E?.onSound?.("block");
        if (from.from === "enemy") { sendBack(from); return true; }
        dmg = Math.max(1, dmg * CLASH.glance);
      } else if (from && iT <= 0 && clash(from)) return;
      if (mercyT > 0) return;
      if (self.bulwarkReady && !(iT > 0 || self.god)) { // Bulwark takes any one hit, before Second Anchor
        shieldCd = 10;
        self.onBulwark?.();
        return;
      }
      if (self.stats.ironSkin && ironReady && !(iT > 0 || self.god)) { ironReady = false; self.onBulwark?.(); return; } // Iron Skin
      const hp = takeDamage(self.hp, dmg * self.harm * (beastT > 0 ? moon.take : 1), self.stats, iT > 0 || self.god);
      if (hp === self.hp) return;
      if (moon) gainRage(kit.melee.rage.hurt);
      if (!self.stats.unbroken) flow >>= 1; // half the Martial Artist's Flow is lost
      spite += self.stats.spiteDmg; // Spite: bursts around the hero in update, where the enemies are
      self.onHeroHit?.(self.hp - hp);
      hurtT = HURT; mercyT = MERCY;
      anim.hurtT = 0;
      self.onSound?.("hurt");
      if (hp <= 0 && self.anchor > 0) { // Second Anchor: the killing blow leaves half health instead, once
        self.anchor = 0;
        self.hp = halvesUp(self.stats.maxHp / 2);
        iT = ANCHOR_IFRAMES;
        self.onAnchor?.();
        return;
      }
      self.hp = hp;
      if (hp <= 0) { self.dead = true; anim.deathP = 0; unload(); }
    },
    update(dt, input, cam, room, enemies, fx) {
      const s = self.stats;
      iT -= dt; mercyT -= dt; restT -= dt; skillCd -= beastT > 0 ? 2 * dt : dt; extraCd[0] -= dt; extraCd[1] -= dt; backT -= dt; castAge += dt; rushT -= dt; dashAge += dt; sinceSwing += dt; shieldCd -= dt;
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

      E = enemies; FX = fx; RM = room; pushAt = self;
      const M = kit.melee, S = kit.shot, flowK = 1 + flow * (M?.flow?.per ?? 0) + (clockT > 0 ? kit.skill.haste : 0) + (beastT > 0 ? moon.haste : moon ? (rage / 100) * M.rage.per : 0); // Flow, Overclock, Rage: faster swings and steps
      const busy = () => chargeT > 0 || flurry || stance || body; // a skill has the body
      if (input.pressed.has("dash") && charges >= 1 && dashT <= 0 && !busy()) {
        charges -= 1;
        dashT = HERO.dashTime;
        rushT = 0.35;
        dashAge = 0; rise = M?.rising ? "held" : "";
        iT = HERO.iframes;
        const l = moving ? Math.hypot(vx, vz) : 0;
        dashDx = moving ? vx / l : Math.sin(self.facing);
        dashDz = moving ? vz / l : Math.cos(self.facing);
        dashX0 = self.x; dashZ0 = self.z;
        self.onSound?.("dash");
        self.onDash?.(self.x, self.z, Math.atan2(dashDx, dashDz));
        if (s.echoStep) self.onEcho?.(self.x, self.z, self.facing); // the run leaves a ghost here
      }
      const free = dashT <= 0 && skillT <= 0 && !busy() && !jobs.some((j) => j.hold);
      if (lungeT > 0) { // an air slash or the Samurai's draw carries the hero forward
        const k = lungeV * Math.min(dt, lungeT);
        moveCollide(self, Math.sin(self.facing) * k, Math.cos(self.facing) * k, R, room.solids, room.doors);
        lungeT -= dt;
      }
      if (dashT > 0) {
        const step = (HERO.dashDist / HERO.dashTime) * Math.min(dt, dashT); // exactly dashDist in total
        moveCollide(self, dashDx * step, dashDz * step, R, room.solids, room.doors);
        dashT -= dt;
        if (dashT <= 0 && s.dashTrail) fx.fireStrip(dashX0, dashZ0, self.x, self.z);
      } else if (chargeT > 0) charge(dt, room, enemies, fx); // the leap to the thrown spear
      else if (moving && !busy()) {
        const v = s.moveSpeed * flowK * dt;
        self.x += vx * v;
        self.z += vz * v;
        if (swingT <= 0) self.facing = Math.atan2(vx, vz);
      }
      collide(self, R, room.solids, room.doors);
      const list = enemies.list();
      if (swingT <= 0 && sinceSwing > (M ? M.comboWindow : 0)) combo = 0; // never mid-swing: the finisher that started is the one that hits
      if (perfectT > 0) perfectT = Math.max(0, perfectT - dt);
      // The Samurai's sheathed blade: the next ground cut is the draw (iai from its start to its end).
      const rested = !!M?.iai && swingT <= 0 && sinceSwing >= M.iai.after - s.iaiSooner;
      if (rested && !sheathed) fx.glint(self.x, self.y + 1, self.z);
      sheathed = rested;
      const draw = iai || rested, range = M ? (draw ? M.iai.range : perHit(M.range, combo)) * s.rangeMul : S.range; // this combo hit's reach (a shot's range)
      keepLock(list, dt);
      const t = self.target;
      const camAim = cam.firstPerson || self.shiftLock;
      if (swingT <= 0 && !busy()) {
        if (t) self.facing = Math.atan2(t.x - self.x, t.z - self.z); // locked on: face the target, strafe around it
        else if (camAim) self.facing = Math.atan2(fwd.x, fwd.z); // shift lock: the body looks where the camera does
      }
      if (rise) { // the Martial Artist's uppercut out of a dash: held it comes by itself with someone in front, tapped it is lightning
        if (dashAge > 0.02 && input.pressed.has("attack")) rise = "zap";
        if (dashAge > M.rising.after || busy()) rise = "";
        else if (dashT <= 0 && free && onGround && (rise === "zap" || (input.held.has("attack") && nearest(list, M.rising.range + 1.2)[0]))) uppercut(list, room);
      }
      const inAir = self.y > groundAt(self.x, self.z, self.y, room.solids) + 0.3, A = JUMP.air;
      if (swingT <= 0 && !lance && !(rise && dashT > 0) && !busy() && !jobs.some((j) => j.hold) && input.held.has("attack") && !(inAir && M && airSlashes <= 0)) {
        // Aim: the locked target first; with shift lock (or in first person) the camera's forward, nudged to
        // the assist target; otherwise where the hero moves or faces. With no target, magnetism snaps to the
        // nearest enemy within 1.5x melee range (a shot's whole range) and +-60 degrees.
        const pull = M ? M.pull ?? range * 1.5 : range;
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
        if (M?.step && i >= 0 && !airSwing) { // a step in, to arm's length
          const gap = Math.min(M.step, dist(list[i]) - list[i].radius - 0.9);
          if (gap > 0) { lungeV = M.stepV ?? 9; lungeT = gap / lungeV; if (M.stepV) rushT = 0.3; }
        }
        swingDur = swingT = (S ? S.every : airSwing ? A.swing : M.swing) / (s.attackSpeedMul * flowK);
        hitAt = swingDur * (S ? 0.7 : airSwing ? 0.55 : 0.6); // a shot is loosed 30% in, after the draw
        hitDone = false;
        if (airSwing) { airSlashes--; lungeT = A.lungeT; lungeV = A.lunge; vy = Math.max(vy, A.lift); } // a lunge and a moment's hang (a shot in the air costs nothing)
        iai = rested && !airSwing;
        if (iai) { // a step in, unless the enemy is already at the blade
          const e = i >= 0 ? list[i] : null, gap = e ? dist(e) - e.radius - 1.2 : 1;
          lungeV = M.iai.lunge; lungeT = Math.max(0, Math.min(0.22, gap / lungeV));
          fx.afterimage(self.x, self.z, self.facing);
        }
        if (M) fx.slash(self.x, self.z, self.facing, airSwing ? A.range * s.rangeMul : range, airSwing ? A.arc : iai ? M.iai.arcDeg : perHit(M.arcDeg, combo), bladeColor(), swingDur * 0.8,
          self.y + (kit.id === "monk" && combo === 3 ? 0.6 : 1.0), airSwing || iai ? 0 : TILT[kit.id]?.[combo] ?? 0);
        if (S?.stream && sinceSwing > 0.3) shots = 0;
        if (!S?.stream || shots % 5 === 0) self.onSound?.("swing", kit.id); // a jet of fire roars once a second, not at every tick
        self.onSwing?.(airSwing ? 0 : combo);
      }
      if (swingT > 0) {
        swingT -= dt;
        if (!hitDone && swingT <= hitAt) {
          hitDone = true;
          let landed = 0;
          killed = false;
          if (S) landed = shoot(list, room, S.dmg);
          else {
            const base = airSwing ? A.dmg : iai ? M.iai.dmg * (1 + s.iaiMul) : M.combo[combo];
            const reach = airSwing ? A.range * s.rangeMul : range, arc = airSwing ? A.arc : iai ? M.iai.arcDeg : perHit(M.arcDeg, combo);
            for (let j = list.length - 1; j >= 0; j--) {
              const e = list[j];
              if (!e.alive || !reachY(e, self.y, airSwing) || !inSwing(self, e, reach + e.radius, arc)) continue;
              const back = M.backstab && (backNext || backT > 0 || behind(self, e) || (s.firstBlood && !e.bled)); // the Rogue: double from behind
              if (back && !e.immune) { fx.backstab(e.x, e.z); skillCd -= s.backCd; }
              if (!e.immune) e.bled = true;
              const tip = M.tip && !airSwing && dist(e) - e.radius > M.tip.from ? M.tip.mul + s.tipMul : 1; // the last of the spear's reach
              if (tip > 1) fx.glint(e.x, e.y + 1.2, e.z);
              landed = Math.max(landed, strike(e, (back ? base * M.backstab : base) * tip, enemies, fx));
              if (kit.id === "monk") fx.punch(e.x, e.z);
              if (M.volt && combo === 3 && !airSwing) for (const o of others(e, ARC_RANGE).slice(0, M.volt.n + s.voltMore)) { fx.arc(e, o); strike(o, M.volt.dmg + 3 * s.voltMore, enemies, fx); }
              if (kit.id === "spear" && combo === 3 && !airSwing) fx.dust(e.x, e.z);
            }
            if (landed) backNext = false;
            if (s.waveDmg && combo === 2 && !airSwing) { // Rift Wave: on from the third slash
              fx.slash(self.x, self.z, self.facing, 7, 22, bladeColor(), 0.3, self.y + 0.5);
              for (let j = list.length - 1; j >= 0; j--) { const e = list[j]; if (e.alive && reachY(e, self.y, false) && dist(e) > reach + e.radius && inSwing(self, e, 7 + e.radius, 22)) landed = Math.max(landed, strike(e, s.waveDmg, enemies, fx)); }
            }
          }
          if (landed) { if (!S?.stream || killed) self.onHitLanded?.(landed, false, killed); if (M?.flow) flow = Math.min(M.flow.max + s.flowMax, flow + 1); if (M?.rage) gainRage(combo === 2 ? M.rage.end : M.rage.hit); if (M?.hunt && combo === 2) charges = Math.min(s.dashCharges, charges + 1); }
        }
        if (swingT <= 0) { iai = false; if (!airSwing) combo = (combo + 1) % (M ? M.combo.length : 1); airSwing = false; sinceSwing = 0; }
      }

      if (flame && !flame.gone && input.pressed.has("skill" + (flame.i + 2)) && dashT <= 0 && !busy()) swapBack();
      else for (let i = 0; i < kit.extra.length; i++) if (input.pressed.has("skill" + (i + 2)) && (kit.extra[i].rage ? rage >= 100 && beastT <= 0 : ready(kit.extra[i], extraCd[i])) && dashT <= 0 && !busy() && !jobs.some((j) => j.hold)) { extraCd[i] = spend(kit.extra[i], extraCd[i]); cast(i, list, room, moving ? [vx, vz] : null); }
      if (lance && input.pressed.has("skill") && !busy() && !whirl) leapToSpear();
      else if (star && input.pressed.has("skill") && !busy()) { // the Falling Star: up after what the kick threw into the air, and down on it
        const near = nearest(list, star.K.range + 2);
        swingT = 0; hitDone = true;
        self.onSound?.("skill", kit.id);
        leap(star.K, near.find(aloft) ?? near[0]);
        star = null;
      } else if (satchel && input.pressed.has("skill") && !busy()) satchel.go = true; // stepExtra() blows it up, once it has landed
      else if (input.pressed.has("skill") && ready(kit.skill, skillCd) && !lance && !busy() && !whirl) {
        const K = kit.skill;
        skillCd = spend(K, skillCd);
        skillT = skillDur = K.pose ?? SPIN; skillC = 0;
        if (K.kind !== "deadeye" && K.kind !== "molotov") self.onSound?.("skill", kit.id); // Deadeye is heard shot by shot, the bottle as it breaks
        let landed = 0;
        killed = false;
        if (K.kind === "spin") {
          const spin = () => { fx.slash(self.x, self.z, self.facing, K.radius + s.spinR, 360, bladeColor(), 0.35); return blast(self.x, self.z, K.radius + s.spinR, K.dmg, true); };
          landed = spin();
          if (s.spinAgain) later(0.4, () => { skillT = skillDur = SPIN; skillC = 0; return spin(); }); // Riftstorm
        } else if (K.kind === "rain") { // Arrow Rain: on the target (or the nearest in range, or 6 m ahead) after a moment
          const [x, z] = spot(list, K.range);
          fx.volley(x, z, K.radius, K.delay);
          for (let n = 0; n <= s.rainAgain; n++) later(K.delay + n * 0.5, () => { // Long Rain: again, for half
            fx.dust(x, z);
            if (n < s.rainAgain) fx.volley(x, z, K.radius, 0.5);
            return blast(x, z, K.radius, n ? K.dmg / 2 : K.dmg);
          });
        } else if (K.kind === "flurry") { // Shadow Flurry: cut by cut in step(), gone from sight meanwhile
          fx.smoke(self.x, self.z);
          iT = Math.max(iT, K.iframes);
          if (nearest(list).some((q) => dist(q) <= K.range)) { flurry = { n: K.hits + s.flurryHits, t: 0, seen: [] }; skillT = skillDur = flurry.n * K.every + 0.15; }
          else { // no one to cut: a leap out of trouble, the next hit sure
            moveCollide(self, Math.sin(self.facing) * 4, Math.cos(self.facing) * 4, R, room.solids, room.doors);
            fx.smoke(self.x, self.z);
            px = self.x; pz = self.z; // a blink is not a run
            backNext = true;
          }
        } else if (K.kind === "guard") { // Still Water: the stance, answered or ended below
          stance = { t: K.time, turned: false };
          skillT = skillDur = K.time;
          swingT = 0; iai = false;
          fx.spinBurst(self.x, self.z, 1);
        } else if (K.kind === "well") { // Gravity Well
          const [x, z] = spot(list, K.range);
          well = { t: K.time, x, z };
          fx.well(x, z, K.radius, K.time);
        } else if (K.kind === "deadeye") { // stepExtra() fires
          swingT = 0; hitDone = true;
          const n = K.n + s.moreRounds;
          skillT = skillDur = K.wind + n * K.every + 0.25;
          body = { K, t: 0, n, next: K.wind, had: new Map(), x: self.x, z: self.z, facing: self.facing }; // who is in sight goes by where he looked at the start
          fx.glint(self.x + Math.sin(self.facing) * 0.6, self.y + 1.5, self.z + Math.cos(self.facing) * 0.6);
        } else if (K.kind === "lance") { // Spear Throw: through everything, to the first wall or its range
          swingT = 0;
          const e = t?.alive ? t : list[magnet(list, 12)];
          if (e) self.facing = Math.atan2(e.x - self.x, e.z - self.z);
          const dx = Math.sin(self.facing), dz = Math.cos(self.facing), d = Math.max(0.6, rayToWall(self.x, self.z, dx, dz, K.dist + 1.5 * s.throwMore, room.solids, self.y + 1.2) - 0.4);
          lance = { is: "out", t: d / K.speed, x: self.x + dx * d, z: self.z + dz * d, shot: hurl(self.x, self.z, dx, dz, K.dmg + 8 * s.throwMore, d / K.speed) };
          fx.slash(self.x, self.z, self.facing, 3, 20, bladeColor(), 0.2, self.y + 1.2, -H);
        } else if (K.kind === "clock") { // Overclock: tick() keeps everyone else slow
          clockT = K.time + s.clockMore; clockN = 0;
          fx.zap(self.x, self.z, K.range); fx.spinBurst(self.x, self.z, K.radius);
          landed = blast(self.x, self.z, K.radius, K.dmg, true);
        } else if (K.kind === "maul") { // stepExtra() does the rushing and the tearing
          swingT = 0; hitDone = true; airSwing = false;
          const low = list.filter((q) => q.alive && !q.immune && reachY(q, self.y, false)), e = t?.alive && low.includes(t) && dist(t) <= K.range + 2 ? t : low[magnet(low, K.range)] ?? nearest(low, K.range)[0];
          skillT = skillDur = 0.36;
          fx.afterimage(self.x, self.z, self.facing); fx.dust(self.x, self.z);
          if (e) body = { K, t: 0, e, n: 0, next: 0, near: false, stuck: 0 };
          else { lungeV = 20; lungeT = 0.25; iT = Math.max(iT, 0.3); rushT = 0.5; } // no one to seize: a low rush ahead
        } else if (K.kind === "dragon") { // stepExtra() lands it
          swingT = 0; hitDone = true; airSwing = false;
          const e = t?.alive && dist(t) <= K.range + 2 ? t : list[magnet(list, K.range)] ?? nearest(list, K.range)[0];
          if (e) self.facing = Math.atan2(e.x - self.x, e.z - self.z);
          lungeV = K.speed; lungeT = (e ? Math.max(0.5, dist(e) - e.radius - 0.7) : K.range * 0.7) / K.speed;
          vy = Math.max(vy, (JUMP.g * lungeT) / 2); onGround = false;
          rushT = lungeT + 0.4; iT = Math.max(iT, lungeT + 0.2);
          skillT = skillDur = lungeT + 0.3;
          body = { K, t: 0 };
          fx.afterimage(self.x, self.z, self.facing); fx.dust(self.x, self.z);
        } else if (K.kind === "devour") { // dragged in, or, too heavy to drag, the hero is; then the bite
          swingT = 0; hitDone = true; airSwing = false;
          const e = t?.alive && dist(t) <= K.range + 1 ? t : list[magnet(list, K.range)] ?? nearest(list, K.range)[0];
          skillT = skillDur = 0.6;
          if (e) self.facing = Math.atan2(e.x - self.x, e.z - self.z);
          const foes = e ? [e, ...nearest(list, K.range).filter((q) => q !== e && inSwing(self, q, K.range, K.arcDeg))].slice(0, s.manyMouths ? 3 : K.n) : [], light = foes.filter((q) => !isBoss(q.kind) && !heavy(q.kind));
          for (const q of foes) { fx.whip(self.x, self.z, q.x, q.z, bladeColor()); enemies.hold?.(q, K.hold); }
          if (light.length) reel = { foes: light, t: K.bite - 0.04, v: 17 };
          else if (e) { lungeV = 24; lungeT = Math.max(0, dist(e) - e.radius - 1) / lungeV; iT = Math.max(iT, lungeT + 0.1); rushT = lungeT + 0.3; }
          else fx.whip(self.x, self.z, self.x + Math.sin(self.facing) * K.range, self.z + Math.cos(self.facing) * K.range, bladeColor());
          later(K.bite - 0.1, () => { for (const q of foes) if (q.alive && dist(q) <= q.radius + 2.2) fx.jaws(q.x, q.z, bladeColor()); return 0; }); // shut as the bite lands
          later(K.bite, () => {
            let landed = 0;
            for (const q of foes) {
              if (!q.alive || dist(q) > q.radius + 2.2) continue;
              landed = Math.max(landed, strike(q, K.dmg * (q.hp / q.maxHp < K.low ? K.mul : 1), enemies, fx));
              if (!q.alive) feed(K.heal);
            }
            return landed;
          }).hold = true;
        } else if (K.kind === "molotov") { // the pool is the hero's own (stepExtra), so a co-op guest sees it at once
          const [x, z] = spot(list, K.range), R1 = K.radius + 0.5 * s.poolMore, T = K.time + s.poolMore;
          swingT = 0; skillT = skillDur = 0.45;
          self.facing = Math.atan2(x - self.x, z - self.z);
          self.onSound?.("dash");
          later(WINDUP, () => { lob("bottle", x, z, K.flight); return 0; });
          later(WINDUP + K.flight, () => {
            fx.blaze(x, z, R1, T);
            self.onSound?.("skill", kit.id);
            pools.push({ K, x, z, r: R1, t: T, next: K.every - 0.1 });
            return blast(x, z, R1, K.dmg, false, true);
          });
        } else if (K.kind === "satchel") {
          const e = t?.alive && dist(t) <= K.range ? t : nearest(list, K.range)[0], { x, z } = e ?? self, mine = { K, x, z, t: K.stay + K.flight + WINDUP, shot: null };
          swingT = 0; skillT = skillDur = 0.4;
          if (e) self.facing = Math.atan2(x - self.x, z - self.z);
          satchel = mine;
          later(WINDUP, () => { mine.shot = lob("satchel", x, z, K.flight, () => { if (satchel === mine) mine.shot = lie("satchel", x, z, K.stay + 1); }); return 0; });
        }
        if (landed) self.onHitLanded?.(landed, true, killed);
      }
      for (let i = 0; i < jobs.length; i++) { // what skills left to do
        const q = jobs[i];
        if ((q.t -= dt) > 0) continue;
        jobs.splice(i--, 1);
        killed = false;
        const landed = q.run();
        if (landed) self.onHitLanded?.(landed, true, killed);
      }
      if (flurry || stance || well) step(dt, room, list);
      if (M?.lash && (lashT -= dt) <= 0) { // the Parasite's arm, by itself
        const e = nearest(list, M.lash.range + 1).find((q) => dist(q) <= M.lash.range + q.radius);
        if (e) {
          lashT = M.lash.every / (1 + s.lashHaste);
          killed = false;
          fx.whip(self.x, self.z, e.x, e.z, bladeColor());
          strike(e, M.lash.dmg, enemies, fx);
          if (killed) self.onHitLanded?.(M.lash.dmg, false, true);
        }
      }
      if (tie || flame || whirl || ball || body || reel || star || tendrils || satchel || pools.length) stepExtra(dt, list);
      if (clockT > 0 || beastT > 0) tick(dt, list);
      if (lance) stepLance(dt, input);

      // Spite's and Meteor Fall's bursts (3 m and 2.5 m around the hero).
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

  // Blade on blade: a melee hero's swing at its hit as the enemy's lands. True: they clash, and nobody is hurt.
  function clash(from) {
    if (from.from === "enemy" || !kit.melee || swingT <= 0 || airSwing || Math.abs(swingT - hitAt) > CLASH.at * swingDur || !inSwing(self, from, 99, 120)) return false;
    const to = Math.atan2(from.x - self.x, from.z - self.z);
    iT = 0.25;
    FX?.shared("clash", self.x + Math.sin(to) * 0.7, self.y + 1.2, self.z + Math.cos(to) * 0.7, 0.8);
    if (RM) moveCollide(self, -Math.sin(to) * 0.5, -Math.cos(to) * 0.5, R, RM.solids, RM.doors);
    E.shove?.(from, from.x - self.x, from.z - self.z, 20); // heavy enough to make it falter
    E.onSound?.("clash");
    self.onClash?.();
    return true;
  }
  // Half hearts back, shown over the hero.
  function feed(halves) {
    if (!halves || self.dead || self.hp >= self.stats.maxHp) return;
    self.heal(halves * HALF);
    FX?.healNumber?.(self.x, self.z);
  }
  function rest() { restT = moon ? moon.rest * (moon.time + self.stats.moonMore) : 0; }
  function gainRage(n) {
    if (beastT > 0 || rage >= 100 || restT > 0) return;
    rage = Math.min(100, rage + n * (1 + self.stats.rageMul));
    if (rage >= 100) { FX?.zap(self.x, self.z, 1.4); self.onSound?.("pickup"); }
  }
  // One frame of Overclock and of the beast.
  function tick(dt, list) {
    if (clockT > 0) {
      clockT -= dt;
      if ((clockN -= dt) <= 0) {
        clockN = 0.1;
        for (const e of list) if (e.alive && dist(e) <= kit.skill.range) E.slow?.(e, 0.25);
        if (anim.speed > 0.3 || swingT > 0) FX.afterimage(self.x, self.z, self.facing);
      }
    }
    if (beastT > 0 && (beastT -= dt) <= 0) { beastT = 0; rest(); rage = self.stats.moonborn ? 50 : 0; FX.smoke(self.x, self.z); FX.dust(self.x, self.z); }
  }
  // A shot turned round: back at whoever stands where it came from, faster and twice as hard.
  function sendBack(from) {
    const list = E?.list() ?? [], back = { x: -from.dx, z: -from.dz }, e = list[pickTarget(self, back, list, false)]; // back at whoever stands where it came from
    const l = Math.hypot(back.x, back.z) || 1, dx = e ? e.x - from.x : back.x / l, dz = e ? e.z - from.z : back.z / l, d = Math.hypot(dx, dz) || 1;
    Object.assign(from, { from: "hero", dx: dx / d, dz: dz / d, speed: from.speed * 1.5, dmg: from.dmg * 2, slope: e ? (e.y + 1 - from.y) / d : 0, home: 0, t: 0, hit: landShot });
  }
  // The Martial Artist's uppercut out of a dash: a step in, up through whatever is ahead, and it leaves the floor.
  function uppercut(list, room) {
    const U = kit.melee.rising, zap = rise === "zap", e = self.target?.alive && dist(self.target) < 4 ? self.target : nearest(list, 4)[0];
    rise = "";
    if (e) {
      self.facing = Math.atan2(e.x - self.x, e.z - self.z);
      const d = Math.max(0, Math.min(1.5, dist(e) - e.radius - 0.9));
      moveCollide(self, Math.sin(self.facing) * d, Math.cos(self.facing) * d, R, room.solids, room.doors);
    }
    px = self.x; pz = self.z;
    swingT = 0; hitDone = true; iai = airSwing = false; combo = 0;
    skillT = skillDur = 0.36; skillC = 1;
    if (zap) iT = Math.max(iT, 0.25);
    self.onSound?.("swing", kit.id); if (zap) self.onSound?.("skill", kit.id);
    later(0.07, () => {
      let landed = 0;
      FX.slash(self.x, self.z, self.facing, U.range, U.arcDeg, zap ? "#b9a6ff" : bladeColor(), 0.26, self.y + 1.1, H);
      if (zap) FX.zap(self.x + Math.sin(self.facing), self.z + Math.cos(self.facing), 1.6);
      for (let j = list.length - 1; j >= 0; j--) {
        const q = list[j];
        if (!q.alive || !reachY(q, self.y, true) || !inSwing(self, q, U.range + q.radius, U.arcDeg)) continue;
        landed = Math.max(landed, strike(q, (zap ? U.zap : U.dmg) * (launches(q) ? 1 : U.solid), E, FX)); // what can't be thrown takes it all
        FX.punch(q.x, q.z);
        E.launch?.(q, U.v);
        if (zap) for (const o of others(q, ARC_RANGE).slice(0, U.n)) { FX.arc(q, o); strike(o, U.jump, E, FX); }
      }
      if (landed) flow = Math.min(kit.melee.flow.max + self.stats.flowMax, flow + (zap ? 2 : 1));
      return landed;
    }).hold = true;
  }
  // The Spear, thrown. toss: a spear shot, or null on a co-op guest, which sees the host's (its own would show twice).
  const toss = (o) => (!E.puppet && self.projectiles?.fire(o)) || null;
  const hurl = (x, z, dx, dz, dmg, life, ghost = false) => toss({ x, z, dx, dz, y: self.y + 1.2, speed: kit.skill.speed, dmg, from: "hero", kind: "spear", hit: landShot, pierce: true, life, ghost });
  function drop() { if (lance?.shot?.kind === "stuck" || lance?.shot?.kind === "spear") lance.shot.t = 99; lance = null; } // back in hand
  function stepLance(dt, input) {
    const K = kit.skill, L = lance;
    L.t -= dt;
    if (L.is === "out" && L.t <= 0) {
      L.is = "stuck"; L.t = K.stay;
      if (L.shot?.kind === "spear") L.shot.t = 99;
      L.shot = toss({ x: L.x, z: L.z, y: 0.75, dx: Math.sin(self.facing), dz: Math.cos(self.facing), slope: -1.3, speed: 0, dmg: 0, from: "hero", kind: "stuck", hit: () => 0, pierce: true, ghost: true });
      FX.dust(L.x, L.z); FX.punch(L.x, L.z);
      self.onSound?.("clash");
    } else if (L.is === "stuck" && (L.t <= 0 || input.pressed.has("attack") || (input.held.has("attack") && L.t < K.stay - 0.6))) {
      const d = dist(L);
      drop(); lance = L;
      L.is = "back"; L.t = Math.min(1.2, d / K.speed);
      L.shot = hurl(L.x, L.z, self.x - L.x, self.z - L.z, K.back + 8 * self.stats.throwMore, L.t + 0.3, true);
      self.onSound?.("swing", kit.id);
    } else if (L.is === "back") {
      const p = L.shot, d = p?.kind === "spear" ? dist(p) : 0;
      if (d > 0.1) { p.dx = (self.x - p.x) / d; p.dz = (self.z - p.z) / d; } // it follows the hand
      if (L.t <= 0) { drop(); FX.glint(self.x, self.y + 1.2, self.z); sinceSwing = 9; }
    }
  }
  // Skill again: a leap to where the spear stuck, through whatever is on the way, and a blow where it stands.
  function leapToSpear() {
    const K = kit.skill, L = lance, d = dist(L);
    if (L.is === "back") return;
    if (d > 0.2) self.facing = Math.atan2(L.x - self.x, L.z - self.z);
    chargeV = K.speed; chargeT = Math.max(0.08, d / K.speed);
    rushT = chargeT + 0.3;
    iT = Math.max(iT, chargeT + 0.15);
    chargeHit.length = 0;
    skillT = skillDur = chargeT; skillC = 1;
    FX.afterimage(self.x, self.z, self.facing);
    self.onSound?.("dash"); self.onSound?.("skill", kit.id);
  }
  function letGo() { // of everything a skill was still doing
    dashT = chargeT = lungeT = 0; jobs.length = 0; flurry = stance = well = tie = flame = whirl = ball = body = reel = star = tendrils = null; pools.length = 0; unload(); backT = clockT = 0; drop(); rise = "";
  }
  // How long until skill K can be used again, with cd of its wait left. Overcharge's second charge lets one more wait
  // stand, but not cut short what the first is still doing (a well, a storm, an Overclock).
  const lasting = { well: () => well?.t ?? 0, ball: () => ball?.t ?? 0, clock: () => clockT, tendrils: () => tendrils?.t ?? 0 };
  const waitOf = (K, cd) => (self.stats.overcharge ? Math.max(0, cd - K.cd * self.stats.skillCdMul, lasting[K.kind]?.() ?? 0) : Math.max(0, cd));
  const ready = (K, cd) => cd <= 0 || (waitOf(K, cd) <= 0 && (castK !== K || castAge > 0.6)); // a doubled press is not a second skill
  // A skill is used: its wait goes on top of what is left. Every one calls Thunder Rite's lightning.
  function spend(K, cd) {
    castK = K; castAge = 0;
    if (self.stats.thunder) later(0.15, thunder);
    return Math.max(0, cd) + K.cd * self.stats.skillCdMul;
  }
  function thunder() {
    let landed = 0;
    for (const e of nearest(E.list(), THUNDER.range).slice(0, THUNDER.n)) { // picked before any is hit
      if (!e.alive) continue;
      FX.arc(self, e); FX.zap(e.x, e.z, 1);
      landed = Math.max(landed, strike(e, THUNDER.dmg, E, FX));
      E.hold?.(e, THUNDER.hold);
    }
    return landed;
  }
  // One of the other skills (combat.js extra). dir: the way the hero is running, or null.
  function cast(i, list, room, dir) {
    const K = kit.extra[i], t = self.target?.alive ? self.target : nearest(list, 12)[0], S = Math.sin(self.facing), C = Math.cos(self.facing);
    swingT = 0; hitDone = true; iai = airSwing = false; combo = 0; rise = ""; drop();
    skillC = 2;
    if (K.kind !== "ignite") self.onSound?.("skill", kit.id); // it is heard as it goes off
    const face = (e) => { if (e) self.facing = Math.atan2(e.x - self.x, e.z - self.z); };
    if (K.kind === "leap") { // Anchorfall: up and over, down on the target
      leap(K, t);
    } else if (K.kind === "bind") { // Binding Arrow: bind() does the rest where it lands
      face(t);
      skillT = skillDur = 0.4;
      later(0.16, () => {
        const dx = Math.sin(self.facing), dz = Math.cos(self.facing);
        self.projectiles?.fire({ x: self.x + dx * 0.5, z: self.z + dz * 0.5, dx, dz, speed: K.speed, dmg: K.dmg, from: "hero", kind: "bolt", y: self.y + 1.2, hit: bind, land: bind });
        self.onSound?.("swing", kit.id);
        return 0;
      }).hold = true;
    } else if (K.kind === "beam") { // Arm Cannon
      face(t);
      skillT = skillDur = K.wind + 0.4 + (self.stats.twinBeam ? 0.3 : 0);
      FX.glint(self.x + S * 0.8, self.y + 1.3, self.z + C * 0.8);
      const fire = () => {
        if (t?.alive) face(t);
        const dx = Math.sin(self.facing), dz = Math.cos(self.facing), x = self.x + dx * 0.7, z = self.z + dz * 0.7, len = rayToWall(x, z, dx, dz, K.range, RM.solids, self.y + 1.3);
        let landed = 0;
        for (const e of rayHits(x, z, dx, dz, len, list, K.width, lineHits)) landed = Math.max(landed, strike(e, K.dmg, E, FX));
        lineHits.length = 0;
        FX.beam(x, z, x + dx * len, z + dz * len, bladeColor()); FX.boom(x + dx * len, z + dz * len, 0.9);
        self.onSound?.("beam");
        moveCollide(self, -dx * K.kick, -dz * K.kick, R, RM.solids, RM.doors);
        return landed;
      };
      later(K.wind, fire).hold = true;
      if (self.stats.twinBeam) later(K.wind + 0.3, fire).hold = true; // Double Barrel
    } else if (K.kind === "wire") { // Hook Wire
      face(t);
      skillT = skillDur = 0.45; skillC = 3;
      later(0.12, () => {
        const foes = nearest(list, K.range + 1).filter((e) => inSwing(self, e, K.range + e.radius, K.arcDeg)).slice(0, K.n), light = foes.filter((e) => launches(e)), heavy = foes.find((e) => !launches(e));
        let landed = 0;
        for (const e of foes) { FX.arc(self, e); E.hold?.(e, K.hold); landed = Math.max(landed, strike(e, K.dmg, E, FX)); }
        if (light.length) reel = { foes: light, t: 0.3 };
        else { // nothing it can pull: the wire pulls the hero, to the heavy one or straight ahead
          if (heavy) face(heavy);
          const d = heavy ? Math.max(0, dist(heavy) - heavy.radius - 1) : K.zip;
          lungeV = 24; lungeT = d / lungeV; iT = Math.max(iT, lungeT + 0.1); rushT = lungeT + 0.3;
          if (!heavy) FX.tracer(self.x, self.z, self.x + Math.sin(self.facing) * d, self.z + Math.cos(self.facing) * d, bladeColor(), 1.2);
        }
        return landed;
      }).hold = true;
    } else if (K.kind === "moon") { // Blood Moon: the howl, and the beast is out (tick() counts it down)
      rage = 0; beastT = K.time + self.stats.moonMore;
      skillT = skillDur = 0.6;
      iT = Math.max(iT, 0.7);
      FX.smoke(self.x, self.z); FX.spinBurst(self.x, self.z, K.radius); FX.zap(self.x, self.z, K.radius);
      self.onSound?.("howl");
      later(0.15, () => { for (const e of list) if (e.alive && dist(e) <= K.radius + e.radius) E.hold?.(e, K.hold); return blast(self.x, self.z, K.radius, K.dmg); }).hold = true;
    } else if (K.kind === "double") {
      const { x, z } = self;
      skillT = skillDur = SPIN; skillC = 0;
      FX.smoke(x, z);
      self.onEcho?.(x, z, self.facing); // the double: a ghost that enemies go after (decoys.js)
      backT = K.time; iT = Math.max(iT, 0.4);
      later(K.time, () => { FX.smoke(x, z); FX.spinBurst(x, z, K.radius); return blast(x, z, K.radius, K.dmg); });
    } else if (K.kind === "whirl") {
      whirl = { K, t: K.time, next: 0 };
      skillT = skillDur = K.time;
      later(K.time, () => 0).hold = true; // no other blow meanwhile
    } else if (K.kind === "fists") { // stepExtra() throws them
      face(t);
      const n = K.n + flow, gap = t ? Math.min(K.step, dist(t) - t.radius - 0.9) : 0;
      flow = 0;
      if (gap > 0) { lungeV = 14; lungeT = gap / lungeV; rushT = lungeT + 0.3; }
      skillT = skillDur = n * K.every + 0.45;
      body = { K, t: 0, n, next: 0.08 };
    } else if (K.kind === "kickback") {
      face(t);
      skillT = skillDur = 0.5;
      iT = Math.max(iT, 0.4); rushT = 0.6;
      const shot = (body = { K, t: 0, fired: false }), { x, z } = self, f = self.facing;
      later(0.1, () => { // the rifle is down at the hip: the shot and its kick are one
        let landed = 0;
        shot.fired = true;
        lungeV = -K.speed; lungeT = K.back / K.speed; // backward
        vy = Math.max(vy, (JUMP.g * lungeT) / 2); onGround = false;
        FX.cone(x, z, f, K.range, K.arcDeg, bladeColor()); FX.tracer(x, z, x + S * K.range, z + C * K.range, bladeColor()); FX.smoke(x, z);
        for (const q of [...list]) {
          if (!q.alive || !inSwing({ x, z, facing: f }, q, K.range + q.radius, K.arcDeg)) continue;
          landed = Math.max(landed, strike(q, K.dmg, E, FX));
          E.shove?.(q, q.x - x, q.z - z, K.push); E.hold?.(q, K.hold);
        }
        return landed;
      }).hold = true;
    } else if (K.kind === "tendrils") {
      skillT = skillDur = 0.5;
      FX.spinBurst(self.x, self.z, 1.6); FX.smoke(self.x, self.z);
      tendrils = { K, t: K.time, next: 0.25 };
    } else if (K.kind === "ignite") {
      skillT = skillDur = 0.5;
      later(0.12, () => { if (!E.puppet) flashpoint(null, { dx: S, dz: C }); return 0; }); // only the host knows who burns
    } else if (K.kind === "mines") {
      skillT = skillDur = 0.4;
      const n = K.n + self.stats.mineMore;
      for (let j = 0; j < n; j++) {
        const a = self.facing + (j * TAU) / n, dx = Math.sin(a), dz = Math.cos(a), d = Math.max(0, Math.min(K.ring, rayToWall(self.x, self.z, dx, dz, K.ring + 0.5, room.solids, 0.3) - 0.4));
        lie("mine", self.x + dx * d, self.z + dz * d, K.time, mineHit);
        FX.dust(self.x + dx * d, self.z + dz * d);
      }
    } else if (K.kind === "big") {
      const [x, z] = spot(list, K.range), r = K.radius + self.stats.blastR;
      self.facing = Math.atan2(x - self.x, z - self.z);
      skillT = skillDur = 0.55; skillC = 3;
      later(WINDUP, () => { lob("big", x, z, K.flight, () => lie("big", x, z, K.fuse)); return 0; });
      later(WINDUP + K.flight, () => { FX.ring(x, z, r, K.fuse); return 0; });
      later(WINDUP + K.flight + K.fuse, () => { FX.boom(x, z, r); FX.zap(x, z, r); loud("boom"); loud("rumble"); return blast(x, z, r, K.dmg); });
    } else if (K.kind === "ball") {
      face(t);
      const dx = Math.sin(self.facing), dz = Math.cos(self.facing), x = self.x + dx * 0.6, z = self.z + dz * 0.6;
      skillT = skillDur = SPIN; skillC = 0;
      ball = { K, x, z, dx, dz, t: Math.min(K.time, rayToWall(x, z, dx, dz, K.time * K.speed, room.solids, self.y + 1.2) / K.speed), next: 0 };
      self.projectiles?.fire({ x, z, dx, dz, speed: K.speed, dmg: K.dmg, from: "hero", kind: "ball", y: self.y + 1.2, hit: landShot, pierce: true });
    } else if (K.kind === "pass") {
      if (dir) self.facing = Math.atan2(dir[0], dir[1]); else face(t);
      lungeV = K.dist / K.time; lungeT = K.time;
      iT = Math.max(iT, 0.4); rushT = 0.5;
      skillT = skillDur = K.delay; skillC = 1;
      body = { K, t: 0, met: [] };
      FX.afterimage(self.x, self.z, self.facing);
    } else if (K.kind === "blink") { // the way it runs, else straight back, or forward with a wall close behind
      const { x, z } = self, way = rayToWall(x, z, -S, -C, K.dist, room.solids, self.y + 1) < 3 ? 1 : -1, l = dir ? Math.hypot(dir[0], dir[1]) : 1, dx = dir ? dir[0] / l : S * way, dz = dir ? dir[1] / l : C * way;
      skillT = skillDur = SPIN; skillC = 0;
      iT = Math.max(iT, 0.35); rushT = 0.4;
      moveCollide(self, dx * K.dist, dz * K.dist, R, room.solids, room.doors);
      px = self.x; pz = self.z; // a blink is not a run
      FX.fireStrip(x, z, self.x, self.z); FX.flame(x, z, K.stay); FX.zap(self.x, self.z, 1);
      flame = { K, i, x, z, y: self.y, t: K.stay };
      const mx = self.x - x, mz = self.z - z, l2 = mx * mx + mz * mz || 1;
      later(0.05, () => { // everyone the blink went through
        let landed = 0;
        for (const e of [...list]) {
          const u = Math.max(0, Math.min(1, ((e.x - x) * mx + (e.z - z) * mz) / l2));
          if (e.alive && Math.hypot(e.x - x - mx * u, e.z - z - mz * u) <= K.width + e.radius) landed = Math.max(landed, strike(e, K.dmg, E, FX, true));
        }
        return landed;
      });
    }
  }
  // Up and over, down on e (or 4 m ahead): stepExtra() lands it.
  function leap(K, e) {
    if (e) self.facing = Math.atan2(e.x - self.x, e.z - self.z);
    const d = e ? Math.max(0.5, Math.min(K.range, dist(e) - e.radius - 0.6)) : 4;
    lungeV = d / K.time; lungeT = K.time;
    vy = (JUMP.g * K.time) / 2; onGround = false;
    iT = Math.max(iT, K.time); rushT = K.time + 0.3;
    body = { K, t: 0 };
    self.onSwing?.(2);
    FX.dust(self.x, self.z);
  }
  // Something thrown, `flight` s to (x, z), and something lying there: only what is seen of it, on the host (toss).
  const here = (run) => { const room = RM; return run && ((...a) => (RM === room ? run(...a) : 0)); }; // nothing comes of it once the hero is in another room
  const lob = (kind, x, z, flight, land = null) => {
    const g = 16, y0 = 1.5, d = Math.max(0.5, Math.hypot(x - self.x, z - self.z));
    return toss({ x: self.x, z: self.z, y: self.y + y0, dx: x - self.x, dz: z - self.z, speed: d / flight, dmg: 0, from: "hero", kind, g, slope: (0.5 * g * flight * flight - y0 - self.y) / d, land: here(land) });
  };
  const lie = (kind, x, z, life, hit = () => 0) => toss({ x, z, y: 0.12, dx: Math.sin(self.facing), dz: Math.cos(self.facing), speed: 0, dmg: 0, from: "hero", kind, hit: here(hit), pierce: kind !== "mine", ghost: true, life });
  const loud = (name) => { if (!E.puppet) E.onSound?.(name); }; // for the whole room to hear: a guest gets it from the host
  function unload() { if (satchel?.shot?.kind === "satchel") satchel.shot.t = 99; satchel = null; } // away with it, unless its place in the pool is another shot's by now
  // The Satchel Charge goes off; the Bomber, close to it, is thrown up instead of hurt.
  function blow() {
    const { K, x, z } = satchel, r = K.radius + self.stats.blastR;
    unload();
    FX.boom(x, z, r);
    loud("boom");
    if (dist({ x, z }) <= r) { vy = K.jump; onGround = false; iT = Math.max(iT, 0.5); rushT = 0.6; FX.afterimage(self.x, self.z, self.facing); }
    killed = false;
    const landed = blast(x, z, r, K.dmg);
    if (landed) self.onHitLanded?.(landed, true, killed);
  }
  const burstFlame = (x, z, K) => { FX.boom(x, z, K.radius); self.onSound?.("boom"); return blast(x, z, K.radius, K.burst, false, true); };
  // Flame Step again: back to the flame, and both ends go up.
  function swapBack() {
    const { K, x, z, y } = flame, was = { x: self.x, z: self.z };
    FX.afterimage(was.x, was.z, self.facing);
    self.x = x; self.z = z; self.y = Math.max(y, groundAt(x, z, y, RM.solids));
    collide(self, R, RM.solids, RM.doors);
    px = self.x; pz = self.z; // a blink is not a run
    flame.gone = true; flame.t = 0;
    FX.flame(x, z, 0);
    iT = Math.max(iT, 0.35); rushT = 0.4;
    swingT = 0; hitDone = true; combo = 0;
    skillT = skillDur = SPIN; skillC = 0;
    self.onSound?.("skill", kit.id);
    FX.fireStrip(was.x, was.z, x, z);
    later(0.05, () => Math.max(burstFlame(was.x, was.z, K), burstFlame(x, z, K)));
  }
  // One frame of the other skills that go on for a while.
  function stepExtra(dt, list) {
    let landed = 0, light = !!ball; // light: many small hits, none worth a stop of its own
    killed = false;
    if (star && (star.t -= dt) <= 0) star = null;
    if (satchel && ((satchel.t -= dt) <= 0 || (satchel.go && satchel.t <= satchel.K.stay))) blow();
    for (let i = pools.length - 1; i >= 0; i--) {
      const P = pools[i];
      if ((P.next -= dt) <= 0) { P.next += P.K.every; light = true; landed = Math.max(landed, blast(P.x, P.z, P.r, P.K.tick, true, true)); }
      if ((P.t -= dt) <= 0) pools.splice(i, 1);
    }
    if (tendrils) {
      const { K } = tendrils, more = self.stats.tendrilMore;
      if ((tendrils.next -= dt) <= 0) {
        tendrils.next = K.every; light = true;
        const bx = self.x - Math.sin(self.facing) * 0.25, bz = self.z - Math.cos(self.facing) * 0.25;
        for (const e of nearest(list, K.radius + 1).filter((q) => dist(q) <= K.radius + q.radius).slice(0, K.n + more)) { FX.whip(bx, bz, e.x, e.z, bladeColor(), 1.7); landed = Math.max(landed, strike(e, K.dmg + 2 * more, E, FX)); }
      }
      if ((tendrils.t -= dt) <= 0) { tendrils = null; FX.smoke(self.x, self.z); }
    }
    if (tie) { // the ropes between them, drawn for everyone: only the host knows whom the arrow tied
      const [a, ...rest] = tie.foes = tie.foes.filter((e) => e.alive);
      if ((tie.show -= dt) <= 0) { tie.show = 0.13; for (const o of rest) FX.shared("tracer", a.x, a.z, o.x, o.z, "#ffcf6a", 0.9); }
      if ((tie.t -= dt) <= 0 || !rest.length) tie = null;
    }
    if (flame && (flame.t -= dt) <= 0) { const { x, z, K, gone } = flame; flame = null; if (!gone) landed = burstFlame(x, z, K); }
    if (reel) {
      for (const e of reel.foes) { const d = dist(e), k = Math.min(Math.max(0, d - e.radius - 1), (reel.v ?? 30) * dt) / (d || 1); if (e.alive) { e.x += (self.x - e.x) * k; e.z += (self.z - e.z) * k; } }
      if ((reel.t -= dt) <= 0) reel = null;
    }
    if (whirl) {
      const { K } = whirl;
      whirl.t -= dt;
      if ((whirl.next -= dt) <= 0) {
        whirl.next = K.every;
        FX.slash(self.x, self.z, self.facing + whirl.t * 9, K.radius, 200, bladeColor(), 0.22, self.y + 0.9, 0.12);
        self.onSound?.("swing", kit.id);
        landed = blast(self.x, self.z, K.radius, K.dmg, true);
      }
      if (whirl.t <= 0) { // the last of it throws them up
        for (const e of list) if (e.alive && dist(e) <= K.radius + e.radius) E.launch?.(e, K.lift);
        whirl = null;
      }
    }
    if (ball) {
      const { K } = ball;
      ball.x += ball.dx * K.speed * dt; ball.z += ball.dz * K.speed * dt;
      if ((ball.next -= dt) <= 0) {
        ball.next = K.every;
        FX.punch(ball.x, ball.z);
        for (const e of others(ball, K.range).slice(0, K.n)) { FX.arc(ball, e); pushAt = ball; landed = Math.max(landed, strike(e, K.dmg, E, FX)); pushAt = self; }
      }
      if ((ball.t -= dt) <= 0) ball = null;
    }
    const K = body?.K, kind = K?.kind;
    if (kind === "leap") {
      body.t += dt;
      if (K.all && !body.down && body.t > K.time * 0.45) { body.down = true; for (const e of list) if (e.alive && dist(e) <= K.radius + 1.5) E.slam?.(e); } // they meet the floor with him
      if (onGround && body.t > 0.1) {
        body = null; lungeT = 0;
        FX.spinBurst(self.x, self.z, K.radius); FX.zap(self.x, self.z, K.radius); FX.dust(self.x, self.z);
        self.onSound?.("rumble");
        landed = blast(self.x, self.z, K.radius, K.dmg, !K.all); // all: whatever is in the air too
      }
    } else if (kind === "maul") { // low along the ground to its prey, then tear, then hurl it away
      body.t += dt;
      if (!body.e.alive || body.e.immune) body.e = nearest(list, 4).find((q) => !q.immune && reachY(q, self.y, false)); // it died: the next one, for what is left
      const e = body.e;
      if (!e || body.t > 1.8) body = null;
      else {
        self.facing = Math.atan2(e.x - self.x, e.z - self.z);
        const S = Math.sin(self.facing), C = Math.cos(self.facing), gap = dist(e) - e.radius - 0.7, step = Math.min(gap, K.speed * dt);
        if (step > 0) { moveCollide(self, S * step, C * step, R, RM.solids, RM.doors); px = self.x; pz = self.z; rushT = 0.3; }
        body.near = gap < 0.5;
        body.stuck = body.near || gap - (dist(e) - e.radius - 0.7) > step * 0.3 ? 0 : body.stuck + dt;
        if (body.stuck > 0.12) body = null; // something solid in the way
        else if (!body.near) iT = Math.max(iT, 0.1); // untouchable on the way, not while tearing
        else if ((body.next -= dt) <= 0) {
          if (body.n++ < K.bites) {
            body.next = K.every;
            FX.slash(self.x, self.z, self.facing, 1.7, 100, bladeColor(), 0.14, self.y + 1);
            self.onSwing?.(body.n % 2);
            landed = strike(e, K.dmg, E, FX);
            E.hold?.(e, 0.3);
            gainRage(K.rage);
          } else {
            body = null;
            FX.spinBurst(e.x, e.z, K.radius); FX.dust(e.x, e.z);
            self.onSound?.("boom");
            landed = blast(e.x, e.z, K.radius, K.fling, true);
            E.shove?.(e, S, C, 40); E.launch?.(e, 6); // away from him and up
          }
        }
      }
    } else if (kind === "dragon") {
      body.t += dt;
      if (lungeT <= 0 && body.t > 0.02) {
        const x = self.x + Math.sin(self.facing) * 0.8, z = self.z + Math.cos(self.facing) * 0.8;
        body = null;
        star = { K: K.star, t: K.stay };
        FX.spinBurst(x, z, K.radius); FX.dust(x, z);
        self.onSound?.("clash");
        for (const q of [...list]) {
          if (!q.alive || Math.hypot(q.x - x, q.z - z) > K.radius + q.radius) continue;
          landed = Math.max(landed, strike(q, K.dmg * (launches(q) ? 1 : K.solid), E, FX));
          FX.punch(q.x, q.z);
          E.launch?.(q, K.up);
        }
        if (landed) flow = Math.min(kit.melee.flow.max + self.stats.flowMax, flow + 1);
      }
    } else if (kind === "kickback") { if (body.fired && lungeT <= 0) body = null; // the kick has carried him back
    } else if (kind === "deadeye") {
      body.t += dt;
      if ((body.next -= dt) <= 0) {
        const y = self.y + 1.2, had = body.had, seen = nearest(list, K.range).filter((q) => { const d = dist(q); return inSwing(body, q, 99, K.arcDeg) && rayToWall(self.x, self.z, (q.x - self.x) / (d || 1), (q.z - self.z) / (d || 1), d, RM.solids, y) >= d - q.radius; });
        const e = seen.sort((a, b) => (had.get(a) ?? 0) - (had.get(b) ?? 0))[0]; // whoever has had the fewest, the nearest first
        body.next = K.every; light = body.n > 1;
        if (e) {
          self.facing = Math.atan2(e.x - self.x, e.z - self.z);
          had.set(e, (had.get(e) ?? 0) + 1);
          landed = strike(e, K.dmg, E, FX);
        }
        const S = Math.sin(self.facing), C = Math.cos(self.facing), d = e ? dist(e) : rayToWall(self.x, self.z, S, C, K.range, RM.solids, y);
        FX.tracer(self.x + S * 0.75, self.z + C * 0.75, self.x + S * d, self.z + C * d, bladeColor(), self.y + 1.35);
        self.onSound?.("swing", kit.id);
        if (--body.n <= 0) body = null;
      }
    } else if (kind === "fists") {
      body.t += dt;
      if ((body.next -= dt) <= 0) {
        const held = body.e, e = (body.e = held?.alive && dist(held) <= K.range + held.radius ? held : nearest(list, K.range + 1)[0]), last = body.n-- <= 0; // one enemy at a time: he stands planted
        body.next = K.every;
        if (e) self.facing = Math.atan2(e.x - self.x, e.z - self.z);
        if (last) { FX.cone(self.x, self.z, self.facing, K.range + 0.6, K.arcDeg, bladeColor()); self.onSound?.("clash"); }
        else { light = true; self.onSound?.("swing", kit.id); if (body.n % 2) FX.slash(self.x, self.z, self.facing + (body.n % 4 ? 0.2 : -0.2), K.range, 26, bladeColor(), 0.12, self.y + 0.9 + 0.15 * (body.n % 3), -H); }
        for (const q of [...list]) {
          if (!q.alive || !reachY(q, self.y, true) || !inSwing(self, q, K.range + q.radius, K.arcDeg)) continue;
          landed = Math.max(landed, strike(q, last ? K.last : K.dmg, E, FX));
          FX.punch(q.x, q.z);
          if (last) { E.shove?.(q, q.x - self.x, q.z - self.z, K.push); E.launch?.(q, 5); } else E.hold?.(q, K.hold);
        }
        if (last) body = null;
      }
    } else if (kind === "pass") {
      body.t += dt;
      if (lungeT > 0) for (const e of list) if (e.alive && !e.immune && !body.met.includes(e) && Math.hypot(e.x - self.x, e.z - self.z) <= K.width + e.radius) body.met.push(e);
      if (body.t >= K.delay) { // only now do they feel it
        for (const e of body.met) {
          if (!e.alive) continue;
          FX.slash(e.x, e.z, self.facing + 1.2, 1.6, 120, bladeColor(), 0.25, e.y + 1, 0.6); FX.backstab(e.x, e.z);
          landed = Math.max(landed, strike(e, K.dmg, E, FX));
        }
        body = null;
        self.onSound?.("clash");
      }
    }
    if (landed && (!light || killed || ball)) self.onHitLanded?.(landed, !light, killed);
  }
  // A blink to just behind e, facing it (Shadow Flurry).
  function stepBehind(e, room) {
    const back = e.radius + 0.7;
    FX.afterimage(self.x, self.z, self.facing);
    self.x = e.x - Math.sin(e.facing ?? 0) * back; self.z = e.z - Math.cos(e.facing ?? 0) * back;
    self.y = Math.max(self.y, groundAt(self.x, self.z, self.y, room.solids));
    collide(self, R, room.solids, room.doors);
    self.facing = Math.atan2(e.x - self.x, e.z - self.z);
    px = self.x; pz = self.z; // a blink is not a run
    return back;
  }

  // Strikes every living enemy within r of (x, z); low: only those a ground swing reaches. Returns the most dealt to one.
  function blast(x, z, r, dmg, low = false, burn = false) {
    const list = E.list();
    let landed = 0;
    pushAt = { x, z };
    for (let j = list.length - 1; j >= 0; j--) {
      const e = list[j];
      if (e.alive && !(low && !reachY(e, self.y, false)) && Math.hypot(e.x - x, e.z - z) <= r + e.radius) landed = Math.max(landed, strike(e, dmg, E, FX, burn));
    }
    pushAt = self;
    return landed;
  }
  // Where a thrown skill lands: the target, else the nearest enemy in range, else 6 m ahead.
  function spot(list, range) {
    const t = self.target, e = t?.alive && dist(t) <= range ? t : nearest(list).find((q) => dist(q) <= range);
    return e ? [e.x, e.z] : [self.x + Math.sin(self.facing) * 6, self.z + Math.cos(self.facing) * 6];
  }
  // One frame of the skills that go on for a while.
  function step(dt, room, list) {
    const K = kit.skill;
    let landed = 0;
    killed = false;
    if (flurry) {
      const F = flurry;
      iT = Math.max(iT, K.iframes);
      if ((F.t -= dt) <= 0) {
        F.t = K.every;
        const near = nearest(list).filter((q) => dist(q) <= K.range);
        let e = near.find((q) => !F.seen.includes(q));
        if (!e && near.length) { F.seen.length = 0; e = near.find((q) => q !== F.last) ?? near[0]; } // all cut: round again
        if (!e || F.n-- <= 0) flurry = null;
        else {
          F.seen.push(F.last = e);
          const back = stepBehind(e, room);
          FX.slash(self.x, self.z, self.facing, back + 0.8, 130, bladeColor(), 0.16, self.y + 1, F.n % 2 ? 0.7 : Math.PI - 0.7);
          FX.backstab(e.x, e.z);
          self.onSound?.("swing", kit.id);
          landed = strike(e, K.dmg * kit.melee.backstab, E, FX);
          if (F.n <= 0) flurry = null;
          if (!flurry) FX.smoke(self.x, self.z);
        }
      }
    } else if (stance) {
      stance.t -= dt;
      if (stance.turned || stance.t <= 0) { // answered, or let go
        const hit = stance.turned, r = hit ? K.radius : K.missRadius;
        stance = null;
        skillT = 0; anim.cut = 0.3;
        FX.shared("slash", self.x, self.z, self.facing, r, 360, bladeColor(), 0.3, self.y + 1); // shared: only the host knows of the blow
        if (hit) { FX.shared("spinBurst", self.x, self.z, r); if (self.stats.mirrorSoul) skillCd = 0; }
        if (hit) E.onSound?.("parry"); else self.onSound?.("swing", kit.id); // E: heard by everyone in the room
        landed = blast(self.x, self.z, r, hit ? K.dmg : K.miss);
      }
    }
    if (well) {
      const W = well;
      W.t -= dt;
      for (const e of list) { // bosses and stone golems stand fast
        const dx = W.x - e.x, dz = W.z - e.z, d = Math.hypot(dx, dz);
        if (!e.alive || e.immune || isBoss(e.kind) || heavy(e.kind) || d > K.radius + e.radius || d < 0.3) continue;
        const k = Math.min(d - 0.3, K.pull * dt) / d;
        e.x += dx * k; e.z += dz * k;
      }
      if (W.t <= 0) { well = null; FX.zap(W.x, W.z, K.blast); landed = Math.max(landed, blast(W.x, W.z, K.blast, K.dmg)); }
    }
    if (landed) self.onHitLanded?.(landed, true, killed);
  }

  // A shot along the facing from chest height. The Archer looses an arrow and the Mage an orb (its hit lands later,
  // through asMe); the Marksman's is instant: every enemy on the line to the first wall, harder past 8 m.
  // Returns the most damage dealt to one enemy now.
  function shoot(list, room, base) {
    const S = kit.shot, dx = Math.sin(self.facing), dz = Math.cos(self.facing), y = self.y + 1.2;
    const x0 = self.x + dx * 0.5, z0 = self.z + dz * 0.5;
    if (S.stream) { // whatever stands in the cone, unless a wall is before it
      shots++;
      FX.jet(self.x, self.z, self.facing, S.range, S.arcDeg);
      let landed = 0;
      for (const e of [...list]) {
        const d = dist(e);
        if (!e.alive || e.immune || !inSwing(self, e, S.range + e.radius, S.arcDeg) || rayToWall(self.x, self.z, (e.x - self.x) / (d || 1), (e.z - self.z) / (d || 1), d, room.solids, y) < d - e.radius) continue;
        landed = Math.max(landed, strike(e, base, E, FX, true));
      }
      return landed;
    }
    if (S.lob) { // onto the enemy ahead, or 6 m out
      const t = self.target, e = t?.alive && dist(t) <= S.range ? t : list[magnet(list, S.range)], d = Math.max(0.5, Math.min(e ? dist(e) : 6, rayToWall(self.x, self.z, dx, dz, S.range, [], y)));
      lob("bombs", self.x + dx * d, self.z + dz * d, S.flight, (p) => bombLands(null, p));
      return 0;
    }
    if (!S.hitscan) {
      const spell = S.spells?.[shots % S.spells.length], third = ++shots % S.pierceEvery === 0;
      const loose = (a) => self.projectiles?.fire({ x: x0, z: z0, dx: Math.sin(self.facing + a), dz: Math.cos(self.facing + a), speed: S.speed, dmg: base, from: "hero", kind: spell ?? "bolt", y, hit: spell ? spellHit : arrowHit, pierce: third });
      loose(0);
      if (third) for (let n = 0; n < self.stats.splitShots; n++) loose((n % 2 ? 1 : -1) * 0.16 * (1 + (n >> 1))); // Split Nock
      return 0;
    }
    const len = rayToWall(x0, z0, dx, dz, S.range, room.solids, y);
    let landed = 0;
    FX.aim(self.facing);
    for (const e of rayHits(x0, z0, dx, dz, len, list, 0.3, lineHits)) {
      const far = Math.hypot(e.x - self.x, e.z - self.z) > S.far.dist ? S.far.mul + self.stats.farMul : 1;
      landed = Math.max(landed, strike(e, Math.round(base * far), E, FX));
    }
    if (self.stats.doubleTap && base === S.dmg) later(0.12, () => shoot(E.list(), RM, base / 2));
    const m = Math.min(len, 0.75); // from the muzzle, at the shouldered rifle's height
    FX.tracer(x0 + dx * m, z0 + dz * m, x0 + dx * len, z0 + dz * len, bladeColor(), self.y + 1.35);
    lineHits.length = 0; // no enemy records held past the shot
    return landed;
  }
  // Wraps what one of this hero's shots does when it meets something (e, or null for a wall): credited to this hero in
  // co-op, its sparks thrown on along the shot.
  const asMe = (run, skill = false) => (e, p) => {
    if (!E) return;
    FX.aim(Math.atan2(p.dx, p.dz));
    const by = E.by;
    E.by = self; E.shot = true; // shot: only the host sees it land (main.js relayFx)
    killed = false;
    const d = run(e, p);
    E.by = by; E.shot = false;
    if (d) self.onHitLanded?.(d, skill, killed);
  };
  const others = (e, r) => E.list().filter((o) => o !== e && o.alive && !o.immune && Math.hypot(o.x - e.x, o.z - e.z) <= r).sort((a, b) => Math.hypot(a.x - e.x, a.z - e.z) - Math.hypot(b.x - e.x, b.z - e.z));
  const arrowHit = asMe((e) => {
    const d = strike(e, kit.shot.dmg, E, FX), o = self.stats.ricochet && others(e, 6)[0];
    if (o) { FX.tracer(e.x, e.z, o.x, o.z, bladeColor(), 1.2); strike(o, kit.shot.dmg, E, FX); } // Ricochet
    return d;
  });
  const landShot = asMe((e, p) => strike(e, p.dmg, E, FX));
  // The Mage's orbs: fire burns, frost slows, spark jumps on; with Prism each does all three.
  const spellHit = asMe((e, p) => {
    const S = kit.shot, s = self.stats, is = (k) => s.prism || p.kind === k;
    const d = strike(e, S.dmg, E, FX, is("fire"));
    if (is("frost") && e.alive) { E.slow?.(e, S.slow + s.frostT); FX.frost(e.x, e.z); }
    if (is("spark")) for (const o of others(e, ARC_RANGE).slice(0, 1 + s.sparkJumps)) { FX.arc(e, o); strike(o, S.jump, E, FX); }
    return d;
  });
  // The Bomber's bombs come down; with Bouncing Bombs, once more a little further on.
  const bombLands = asMe((_, p) => {
    const S = kit.shot, r = S.radius + self.stats.blastR, { x, z, dx, dz } = p;
    FX.boom(x, z, r);
    E.onSound?.("boom");
    if (self.stats.bounce) later(0.3, () => { const bx = x + dx * 1.7, bz = z + dz * 1.7; FX.shared("boom", bx, bz, r * 0.85); return blast(bx, bz, r * 0.85, S.dmg / 2); });
    return blast(x, z, r, S.dmg);
  });
  const mineHit = asMe((_, p) => {
    const K = kit.extra.find((k) => k.kind === "mines"), r = K.radius + self.stats.blastR;
    FX.boom(p.x, p.z, r);
    E.onSound?.("boom");
    return blast(p.x, p.z, r, K.dmg);
  }, true);
  // Flashpoint: everyone who burns bursts, and lights who is near.
  const flashpoint = asMe(() => {
    const K = kit.extra.find((k) => k.kind === "ignite"), lit = E.list().filter((e) => e.alive && e.burnT > 0 && dist(e) <= K.range);
    let landed = 0;
    for (const e of lit) {
      FX.boom(e.x, e.z, K.radius);
      landed = Math.max(landed, strike(e, K.dmg + self.stats.flashMore, E, FX, true));
      for (const o of others(e, K.radius)) landed = Math.max(landed, strike(o, K.near, E, FX, true));
    }
    if (lit.length) E.onSound?.("boom"); else FX.smoke(self.x, self.z);
    return landed;
  }, true);
  // The Binding Arrow meets something (e, or null for a wall): it and the nearest round it are tied together and held.
  const bind = asMe((e, p) => {
    const K = kit.extra.find((k) => k.kind === "bind"), at = e ?? p, near = others(at, K.radius).slice(0, K.n), foes = e ? [e, ...near] : near;
    FX.punch(at.x, at.z);
    E.onSound?.("clash");
    let landed = 0;
    for (const q of foes) { E.hold?.(q, K.hold); landed = Math.max(landed, strike(q, K.dmg, E, FX)); }
    tie = foes.length > 1 ? { K, foes, t: K.time, show: 0 } : null;
    return landed;
  }, true);
  // The leap to the thrown spear, one frame: each enemy within width is hit once; then the blow where the spear stood.
  function charge(dt, room, enemies, fx) {
    const K = kit.skill, step = chargeV * Math.min(dt, chargeT);
    moveCollide(self, Math.sin(self.facing) * step, Math.cos(self.facing) * step, R, room.solids, room.doors);
    chargeT -= dt;
    const list = enemies.list();
    let landed = 0;
    killed = false;
    for (let j = list.length - 1; j >= 0; j--) {
      const e = list[j];
      if (!e.alive || chargeHit.includes(e) || !reachY(e, self.y, false) || Math.hypot(e.x - self.x, e.z - self.z) > K.width + e.radius) continue;
      chargeHit.push(e);
      landed = Math.max(landed, strike(e, K.rush, enemies, fx));
    }
    if (chargeT <= 0) {
      chargeHit.length = 0;
      drop();
      const { x, z } = self;
      if (self.stats.aftershock) later(0.35, () => { FX.zap(x, z, K.radius); FX.dust(x, z); return blast(x, z, K.radius, K.land, true); });
      fx.zap(self.x, self.z, K.radius); fx.dust(self.x, self.z);
      fx.slash(self.x, self.z, self.facing, K.radius, 360, bladeColor(), 0.3, self.y + 0.8);
      swingDur = swingT = 0.3; hitAt = 0.2; hitDone = true; combo = 2; sinceSwing = 0; // the spear torn out and swung round
      landed = Math.max(landed, blast(self.x, self.z, K.radius, K.land, true));
    }
    if (landed) self.onHitLanded?.(landed, true, killed);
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
    const up = moon ? (beastT > 0 ? 1 : 0) : kit.id === "parasite" ? (tendrils ? 1 : 0) : kit.id === "spear" ? (lance ? 1 : 0) : kit.melee?.iai ? (sheathed ? 0 : 1) : kit.shot && (swingT > 0 || sinceSwing < 0.6) ? 1 : 0; // a ranged hero keeps the weapon up between shots, the Samurai drawn until sheathed; the Spear: thrown, the hands are empty
    a.ready += (up - a.ready) * Math.min(1, dt * (kit.id === "spear" || kit.id === "parasite" || moon ? 40 : up ? 14 : 6));
    a.air += ((self.airborne ? 1 : 0) - a.air) * Math.min(1, dt * 14);
    a.vy = vy / JUMP.v;
    a.landT += dt;
    const dist = Math.hypot(self.x - px, self.z - pz);
    const v = dt > 0 ? Math.hypot(self.x - px, self.z - pz) / (dt * self.stats.moveSpeed) : 0;
    let df = self.facing - pf;
    df -= Math.round(df / TAU) * TAU;
    a.push += (Math.max(-1, Math.min(1, (Math.min(1, v) - a.speed) * 1.5)) * (self.airborne || dashT > 0 ? 0 : 1) - a.push) * Math.min(1, dt * 14);
    a.speed += (Math.min(1, v) - a.speed) * k;
    a.turn += ((dt > 0 ? df / dt : 0) - a.turn) * k;
    px = self.x; pz = self.z; pf = self.facing;
    if (!self.airborne && dashT <= 0 && lungeT <= 0) a.phase += strideStep(dist, a.speed); // steps follow the ground covered
    a.hurtT += dt;
    hurtT -= dt; // the red hurt tint, here so it also fades on the death screen
    for (let i = 0; i < mats.length; i++) {
      if (hurtT > 0) mats[i].emissive.setRGB(0.9, 0.12, 0.1);
      else if (a.hurtT < MERCY && a.deathP < 0 && (a.hurtT * 7) % 1 < 0.5) mats[i].emissive.setRGB(0.45, 0.42, 0.5); // blinking: nothing can hurt it yet
      else mats[i].emissive.copy(emissive0[i]);
    }
    skillT -= dt;
    if (a.deathP >= 0) a.deathP = Math.min(1, a.deathP + dt / 0.9);
    if (a.victoryP >= 0) a.victoryP = Math.min(1, a.victoryP + dt / 0.8);
    a.dashP = dashT > 0 ? 1 - dashT / HERO.dashTime : -1; // dash progress even while a swing owns the pose
    if (a.cut > 0) a.cut -= dt; // the Samurai's answer out of the stance
    if (body?.K.kind === "maul") { a.action = body.near && body.n ? "swing" : "skill"; a.p = body.near ? 1 - Math.max(0, body.next) / body.K.every : 0.4; a.combo = body.near ? body.n % 2 : 0; a.hitFrac = 0.4; } // stretched out flat, then claw after claw
    else if (body?.K.kind === "leap") { a.action = "swing"; a.p = Math.min(0.7, 0.2 + body.t); a.combo = kit.id === "monk" ? 5 : 2; a.hitFrac = 0.72; } // the blade up over the head, down as it lands
    else if (skillT > 0) { a.action = "skill"; a.p = 1 - skillT / skillDur; a.combo = skillC; }
    else if (a.cut > 0) { a.action = "skill"; a.p = 1 - a.cut / 0.3; a.combo = 1; }
    else if (swingT > 0) { a.action = airSwing ? "airslash" : "swing"; a.p = 1 - swingT / swingDur; a.combo = airSwing ? 0 : iai ? 3 : combo; a.hitFrac = 1 - hitAt / swingDur; } // a swing under a dash keeps its pose and trail
    else if (dashT > 0) { a.action = "dash"; a.p = 1 - dashT / HERO.dashTime; }
    else { a.action = "none"; a.p = 0; }
    if (a.action !== lastAction) { copyPose(pose, from); fadeT = FADE; lastAction = a.action; } // e.g. a dash mid-swing
    heroPose(a, pose);
    if (fadeT > 0) { fadeT -= dt; crossfade(from, pose, Math.max(fadeT, 0) / FADE); }
    applyHeroPose(obj, sway(pose, cloth, dt, a.turn));
    if (a.wingT >= 0) a.wingT += dt;
    poseWings(obj, a.wingT);
    // The Anchor gear pulses; on death it flickers out.
    const life = a.deathP < 0 ? 1 : (1 - a.deathP) * (Math.sin(a.t * 47) > 0.3 ? 1 : 0.3), pulse = 0.8 + 0.2 * Math.sin(a.t * 2.4);
    gear.emissiveIntensity = 1.6 * pulse * life;
    halo.material.opacity = pulse * life;
    halo.scale.setScalar(self.bulwarkReady ? 1.35 : 1); // Bulwark's shimmer: a larger halo while the shield is up
  }

  const COS60 = 0.5;
  const TARGET_RANGE = 20;
  const dist = (e) => Math.hypot(e.x - self.x, e.z - self.z);
  // Living enemies within lock range, nearest first (only on a Target press or a re-pick: allocation is fine).
  const nearest = (list, range = TARGET_RANGE) => list.filter((e) => e.alive && !e.immune && dist(e) <= range).sort((a, b) => dist(a) - dist(b)); // not a burrower underground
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
  function strike(e, base, enemies, fx, burn = false) {
    if (e.immune || e.y < -0.5) return 0; // underground: enemies.damage would ignore it, so no procs
    const J = kit.melee?.juggle;
    if (J && aloft(e)) { base *= J.mul + self.stats.juggleMul; E.launch?.(e, J.v, J.max); } // kept up in the air
    if (beastT > 0) base *= moon.mul;
    if (perfectT) { base *= 1.5; perfectT = 0; } // the hit after a perfect dodge
    const r = hitDamage(base, self.stats, rng, { targetFrac: e.hp / e.maxHp, last: self.hp <= HEART });
    enemies.damage(e, r.dmg, r.burn || burn);
    enemies.shove?.(e, e.x - pushAt.x, e.z - pushAt.z, r.dmg);
    if (tie?.foes.includes(e)) for (const o of tie.foes) if (o !== e && o.alive) { enemies.damage(o, Math.max(1, Math.round(r.dmg * tie.K.share))); if (!o.alive) killed = true; } // the Archer's ropes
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
    moon = kit.extra.find((K) => K.rage) ?? null;
    obj = self.obj = makeHero(kit.id, color);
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
