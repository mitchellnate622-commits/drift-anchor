import { ENEMIES, BOSS, BOSSES } from "./combat.js";

export const ACTIONS = { none: 0, windup: 1, strike: 2, recover: 3, swoop: 4, draw: 5, slam: 6, sweep: 7, stagger: 8, die: 9, flop: 10, curl: 11 };
export const DIE = 0.5; // s from the last hit to the burst of Motes
const A = ACTIONS, STAGGER = 0.6, SHOT_REC = 0.25, STRIKE = 0.15, KREC = 0.7;
// Fliers flap at a set pace while they move (hovering too); walkers' legs follow the ground they actually cover.
const FLAP = { gargoyle: ENEMIES.gargoyle.speed * 0.6, bat: ENEMIES.bat.speed * 0.6, beetle: ENEMIES.beetle.speed * 0.6, drone: 6 };
const STRIDE = 2.5, STEP_MAX = 0.5; // walk radians per world unit travelled; a jump past STEP_MAX (spawn, blink) is no step
export const DRAW = 0.6;
export const GOBLIN_STAB = 0.25, GOLEM_REC = 1.0;
export const LIE = 1.5, FALL = 0.35; // co-op: a fallen enemy lies sprawled (flop) or curled on its side (curl) this long, down after FALL s
const BRUTES = new Set(["goblin_king", "zero_day", "first_host"]); // bosses that fight in moves on two legs
const LANED = new Set(["ganger", "drone", "riot"]); // they light a lane on the floor over the wind-up
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

// Writes [walk, action, p, flash (+2 broken)] into out. Mutates the enemy record (owned by the game) only for
// bookkeeping: e.walkPh / e.lastT / e.lastX / e.lastZ (a walker's phase advances with the distance it moved, a flier's
// by (t - lastT) * its flap pace while state is "move")
// and e.actState / e.actT0 (timer at entry to the current state, for gargoyle swoop progress).
export function enemyPose(e, t, out) {
  const dt = e.lastT === undefined ? 0 : Math.max(0, t - e.lastT);
  e.lastT = t;
  if (e.state !== e.actState) { e.actState = e.state; e.actT0 = e.t; }
  const moved = e.lastX === undefined ? 0 : Math.hypot(e.x - e.lastX, e.z - e.lastZ);
  e.lastX = e.x; e.lastZ = e.z;
  if (e.alive !== false && FLAP[e.kind] !== undefined) { if (e.state === "move") e.walkPh = (e.walkPh || 0) + dt * FLAP[e.kind] * STRIDE; }
  else if (e.alive !== false && moved < STEP_MAX) e.walkPh = (e.walkPh || 0) + moved * STRIDE;
  let a = A.none, p = 0;
  const s = e.state;
  if (e.dieT > 0 && e.lie) { a = e.lie; p = (LIE - e.dieT) / FALL; }
  else if (e.dieT > 0) { a = A.die; p = 1 - e.dieT / DIE; }
  else if (e.kind === "knight") {
    if (s === "windup") { a = A.windup; p = 1 - e.t / (e.dur ?? ENEMIES.knight.windup); }
    else if (s === "recover") {
      const r = KREC - STRIKE;
      if (e.t > r) { a = A.strike; p = 1 - (e.t - r) / STRIKE; } else { a = A.recover; p = 1 - e.t / r; }
    }
  } else if (s === "step") { a = A[e.seq[e.i].a]; p = 1 - e.t / e.dur; } // a boss's move (BOSSES moves)
  else if (e.falterT > 0 && (BRUTES.has(e.kind) || e.kind === BOSS.id)) { a = A.stagger; p = 0.5; } // broken open: slumped
  else if (e.kind === "burrower") {
    const B = ENEMIES.burrower;
    if (s === "warn") { a = A.windup; p = 1 - e.t / B.warn; }
    else if (s === "erupt") { a = A.strike; p = 1 - e.t / 0.2; }
    else if (s === "recover") { a = A.recover; p = 1 - e.t / B.up; }
  } else if (e.kind === "gargoyle" || e.kind === "bat" || e.kind === "beetle") {
    if (s === "windup") { a = A.windup; p = 1 - e.t / ENEMIES[e.kind].windup; }
    else if (s === "swoop") { a = A.swoop; p = 1 - e.t / (e.actT0 || 1); }
    else if (s === "recover") { a = A.recover; p = 1 - e.t / 0.8; }
  } else if (e.kind === "archer" || e.kind === "shardling") {
    const rec = ENEMIES[e.kind].fireCd - SHOT_REC;
    if (e.cd <= DRAW) { a = A.draw; p = 1 - e.cd / DRAW; } // below 0 (re-entered range): a full draw until it shoots
    else if (e.cd > rec) { a = A.recover; p = 1 - (e.cd - rec) / SHOT_REC; }
  } else if (e.kind === "deep_maw") {
    const W = BOSSES.deep_maw;
    let spitAt;
    if (s === "warn") { a = A.windup; p = 1 - e.t / W.erupt.warn; }
    else if (s === "bite") { a = A.draw; p = 1 - e.t / W.bite.windup; }
    else if (s === "erupt") { a = A.strike; p = 1 - e.t / 0.3; }
    else if (s === "up" && (spitAt = W.spit.at.find((t) => W.up - e.t < t && W.up - e.t >= t - W.spit.tell)) !== undefined) { a = A.draw; p = (W.up - e.t - spitAt + W.spit.tell) / W.spit.tell; } // rearing back to spit
    else if (s === "up") { a = A.recover; p = 1 - e.t / W.up; }
    else if (s === "stuck") { a = A.recover; p = 1 - e.t / W.stuck; }
    else if (s === "dive") { a = A.swoop; p = 1 - e.t / W.dive.time; }
    else if (s === "shock") { a = A.sweep; p = e.ringR / W.dive.ring; }
  } else if (e.kind === "goblin") {
    if (s === "windup") { a = A.windup; p = 1 - e.t / ENEMIES.goblin.windup; }
    else if (s === "recover") { a = A.strike; p = 1 - e.t / GOBLIN_STAB; }
  } else if (e.kind === "husk" || e.kind === "listener") {
    if (s === "windup") { a = A.windup; p = 1 - e.t / ENEMIES[e.kind].windup; }
    else if (s === "strike") { a = A.strike; p = 1 - e.t / GOBLIN_STAB; }
    else if (s === "recover") { a = A.recover; p = 1 - e.t / ENEMIES[e.kind].rest; }
  } else if (e.kind === "mage" || e.kind === "puffer") {
    const M = ENEMIES[e.kind], rec = M.fireCd - SHOT_REC;
    if (e.cd <= DRAW) { a = A.draw; p = 1 - e.cd / DRAW; }
    else if (e.cd > rec) { a = A.recover; p = 1 - (e.cd - rec) / SHOT_REC; }
  } else if (e.kind === "golem") {
    if (s === "windup") { a = A.slam; p = 1 - e.t / ENEMIES.golem.windup; }
    else if (s === "punch") { a = A.windup; p = 1 - e.t / ENEMIES.golem.punch.windup; }
    else if (s === "punched") { a = A.strike; p = 1 - e.t / GOLEM_REC; }
    else if (s === "recover") { a = A.recover; p = 1 - e.t / GOLEM_REC; }
  } else if (LANED.has(e.kind)) {
    const K = ENEMIES[e.kind];
    if (s === "windup") { a = A.windup; p = 1 - e.t / (e.dur ?? K.windup); }
    else if (s === "lunge") { a = A.strike; p = 1 - e.t / K.dash; }
    else if (s === "recover") { a = A.recover; p = 1 - e.t / (K.rest ?? K.hot); }
  } else if (e.kind === "gunner" || e.kind === "scavenger") {
    if (s === "aim") { a = A.draw; p = 1 - e.t / ENEMIES[e.kind].aim; }
    else if (s === "burst") { a = A.strike; p = 0.5; }
  } else if (BRUTES.has(e.kind)) {
    if (e.staggerT > 0) { a = A.stagger; p = 1 - e.staggerT / STAGGER; }
    else if (s === "recover") { a = A.recover; p = 1 - e.t / (e.dur || 0.7); }
  } else if (e.kind === BOSS.id) {
    if (s === "slam") { a = A.slam; p = 1 - e.t / 0.8; }
    else if (s === "sweep") { a = A.sweep; p = 1 - e.t / 0.6; }
    else if (e.staggerT > 0) { a = A.stagger; p = 1 - e.staggerT / STAGGER; }
    else if (s === "recover") { a = A.recover; p = 1 - e.t / (e.dur ?? (e.next === "sweep" ? 0.6 : 0.7)); } // next=sweep means a slam just ended
  }
  out[0] = e.walkPh || 0; out[1] = a; out[2] = clamp01(p); out[3] = (e.flashT > 0 ? 1 : 0) + (e.broken ? 2 : 0); // 2: a riot unit's shield is gone
  return out;
}
