import * as THREE from "three";
import { toonMaterial } from "./toon.js";
import { STYLES } from "./styles.js";
import { ENEMY_PIVOTS, GLOW_PART } from "../world/models.js";

const DEFINE = { knight: "ACTOR_KNIGHT", gargoyle: "ACTOR_GARGOYLE", archer: "ACTOR_ARCHER", hollow_regent: "ACTOR_REGENT",
  burrower: "ACTOR_BURROWER", shardling: "ACTOR_SHARDLING", bat: "ACTOR_GARGOYLE", deep_maw: "ACTOR_MAW",
  goblin: "ACTOR_GOBLIN", mage: "ACTOR_MAGE", golem: "ACTOR_GOLEM", beetle: "ACTOR_BEETLE", goblin_king: "ACTOR_KING",
  ganger: "ACTOR_GOBLIN", gunner: "ACTOR_GUNNER", drone: "ACTOR_DRONE", riot: "ACTOR_RIOT", zero_day: "ACTOR_ZERO",
  husk: "ACTOR_HUSK", listener: "ACTOR_HUSK", puffer: "ACTOR_MAGE", scavenger: "ACTOR_GUNNER", first_host: "ACTOR_KING" }; // some share a rig: a bat flaps like a gargoyle, a street blade cuts like a goblin

// Bends an enemy's limbs in the vertex shader. aPart is the vertex's part id (+16 on glowing pieces), aPose the
// instance's enemyPose out: (walk phase, action id from core/enemyPose ACTIONS, action progress 0..1, flash (+2 broken)).
// Each part turns (Euler r, YZX) about its pivot, then the whole body (b, bo) about uPivots[0].
// The death sink and tilt are here (action die); position, facing and the hit squash are in the instance matrix.
// Shared by the toon material and its outline, so the outline bends with the limbs.
const chunk = (kind) => `
#define ${DEFINE[kind]}
attribute float aPart;
attribute vec4 aPose;
uniform vec3 uPivots[8];
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
mat3 euler(vec3 r) { return rotY(r.y) * rotZ(r.z) * rotX(r.x); }
float actorGlow() { return step(${GLOW_PART - 0.5}, aPart); }
void actorDeform(inout vec3 p, inout vec3 n) {
  int id = int(aPart - ${GLOW_PART}.0 * actorGlow() + 0.5);
  int act = int(aPose.y + 0.5);
  float sw = sin(aPose.x), t = aPose.z, d = act == 9 ? t : 0.0;
  vec3 r = vec3(0.0), off = vec3(0.0), b = vec3(0.0), bo = vec3(0.0);
  float tilt = 1.4, sink = 0.35, twist = 0.0; // death: fall forward about the root and sink
#if defined(ACTOR_KNIGHT)
  // 1, 2 legs; 3 sword arm, 5 its sword (turned at the wrist); 4 shield arm.
  float arm = sw * 0.35, wrist = 0.0, shield = -sw * 0.25;
  if (act == 1) { float e = smoothstep(0.0, 1.0, t); arm = -2.6 * e; shield = -0.6 * e; b.x = -0.2 * e; }
  else if (act == 2) { float e = 1.0 - pow(1.0 - t, 3.0); arm = mix(-2.6, -0.8, e); wrist = 2.0 * e; shield = mix(-0.6, -0.2, e); b.x = mix(-0.2, 0.3, e); }
  else if (act == 3) { float e = 1.0 - smoothstep(0.0, 1.0, t); arm = -0.8 * e; wrist = 2.0 * e; shield = -0.2 * e; b.x = 0.3 * e; }
  else if (act == 0) { bo.y = (1.0 - abs(sw)) * 0.05; b.z = sw * 0.04; }
  arm += 0.5 * d;
  if (id == 5) { vec3 h = uPivots[5]; mat3 W = rotX(wrist); p = h + W * (p - h); n = W * n; id = 3; }
  if (id == 1) r.x = sw * 0.55; else if (id == 2) r.x = -sw * 0.55;
  else if (id == 3) r.x = arm; else if (id == 4) r.x = shield;
#elif defined(ACTOR_GARGOYLE)
  // 1, 2 wings (left, right): flap with the walk phase, tuck back during the swoop.
  float flap = sin(aPose.x * 1.4) * 0.5 - 0.15, tuck = 0.0;
  if (act == 4) tuck = smoothstep(0.0, 0.2, t) * (1.0 - smoothstep(0.85, 1.0, t));
  else if (act == 3) flap = sin(t * 18.85) * 0.7; // three hard beats to climb back up
  float side = id == 2 ? 1.0 : -1.0;
  if (id > 0) { r.z = side * (flap * (1.0 - tuck) - 0.5 * tuck - 0.9 * d); r.y = side * 1.1 * tuck; }
  bo.y = -flap * 0.08 * (1.0 - tuck);
  b.x = 0.55 * tuck;
  tilt = 1.2; sink = 0.9;
#elif defined(ACTOR_ARCHER)
  // 1 bow arm, 2 draw arm, 3 bow, 4 string, 5, 6 feet. Draw pulls the string back; the shot snaps it.
  float e = 0.0, snap = 0.0;
  if (act == 5) e = smoothstep(0.0, 0.7, t);
  else if (act == 3) { e = (1.0 - t) * (1.0 - t); snap = 1.0 - t; }
  float rest = 1.0 - e;
  if (id == 1) r = vec3(-1.05 * e - sw * 0.15 * rest, 0.15 * e, 0.0);
  else if (id == 2) r = vec3(sw * 0.25 * rest, -0.6 * e, -1.25 * e);
  else if (id == 3 || id == 4) {
    off = mix(vec3(0.06, -0.28, -0.23), vec3(0.15, 0.15 + 0.08 * snap, 0.12), e); // held low in the fist, raised for the shot
    float v = 1.0 - 2.0 * abs(p.y - uPivots[4].y); // 1 at the string's middle, 0 at the tips
    if (id == 4) off.z -= (act == 5 ? 0.3 * e : -0.06 * sin(t * 40.0) * snap) * v;
  }
  else if (id == 5) r.x = sw * 0.3; else if (id == 6) r.x = -sw * 0.3;
  b = vec3(-0.06 * e, 0.0, sw * 0.05 * rest);
#elif defined(ACTOR_BURROWER)
  // 1, 2 mandibles: a chew while tunnelling, wide open over the warning, a snap and a rear-up on the eruption.
  float open = 0.15 + 0.1 * sw;
  if (act == 1) open = 0.15 + 0.6 * smoothstep(0.0, 1.0, t);
  else if (act == 2) { open = 0.75 * (1.0 - t); b.x = -0.55 * (1.0 - t); }
  else if (act == 3) { open = 0.2; b.x = -0.25 * (1.0 - smoothstep(0.0, 1.0, t)); }
  if (id == 1) r.y = -open; else if (id == 2) r.y = open;
  tilt = 0.3; sink = 0.3;
#elif defined(ACTOR_SHARDLING)
  // 1 throwing arm: swings back over the draw, whips forward on the throw.
  float e = 0.0;
  if (act == 5) e = smoothstep(0.0, 0.8, t);
  else if (act == 3) e = -1.2 * (1.0 - t);
  if (id == 1) r.x = 1.9 * e + sw * 0.2;
  bo.y = abs(sw) * 0.04;
  b.z = sw * 0.06;
#elif defined(ACTOR_MAW)
  // The head rears back over the warning and lunges on the eruption; its body is drawn apart (game/worm.js).
  if (act == 1) b.x = -0.4 * smoothstep(0.0, 1.0, t);
  else if (act == 2) b.x = mix(-0.4, 0.3, t);
  else if (act == 3) b.x = 0.1 * sin(t * 12.0);
  else if (act == 5) b.x = -0.7 * smoothstep(0.0, 1.0, t) + 0.06 * sin(t * 50.0); // rears back, shaking, before it spits
  tilt = 0.2; sink = 0.8;
#elif defined(ACTOR_GOBLIN)
  // 1, 2 legs; 3 knife arm: pulled back over the tell, a quick forward stab; 4 the free arm swings against it.
  float arm = -sw * 0.5, free = sw * 0.5;
  if (act == 1) { float e = smoothstep(0.0, 1.0, t); arm = 0.7 * e; free = -0.5 * e; b.x = -0.1 * e; twist = 0.4 * e; }
  else if (act == 2) { float e = 1.0 - pow(1.0 - t, 3.0); arm = mix(0.7, -1.45, e); free = mix(-0.5, 0.4, e); b.x = mix(-0.1, 0.3, e); twist = mix(0.4, -0.3, e); }
  else if (act == 0) bo.y = abs(sw) * 0.05;
  if (id == 1) r.x = sw * 0.7; else if (id == 2) r.x = -sw * 0.7;
  else if (id == 3) r.x = arm + 0.6 * d; else if (id == 4) r.x = free + 0.6 * d;
  if (id == 1 || id == 2) twist = 0.0;
#elif defined(ACTOR_HUSK)
  // 1, 2 legs; 3, 4 arms, held out before it as it comes; both drawn back, then thrown round you.
  float limp = sw * 0.6 + 0.12, left = -0.75 - sw * 0.3, right = -0.6 + sw * 0.35, hug = 0.0;
  b.x = 0.12; b.z = sw * 0.07;
  if (act == 1) { float e = smoothstep(0.0, 1.0, t); left = right = mix(-0.7, 0.7, e); hug = -0.7 * e; b.x = 0.12 - 0.35 * e; }
  else if (act == 2) { float e = 1.0 - pow(1.0 - t, 3.0); left = right = mix(0.7, -1.7, e); hug = mix(-0.7, 0.5, e); b.x = mix(-0.23, 0.55, e); }
  else if (act == 3) { float e = 1.0 - smoothstep(0.0, 1.0, t); left = right = -0.7 - 1.0 * e; hug = 0.5 * e; b.x = 0.12 + 0.43 * e; }
  else bo.y = abs(sw) * 0.05;
  if (id == 1) r.x = limp; else if (id == 2) r.x = -limp;
  else if (id == 3) r = vec3(left + 0.8 * d, 0.0, -hug); else if (id == 4) r = vec3(right + 0.8 * d, 0.0, hug);
#elif defined(ACTOR_MAGE)
  // 1 staff arm: raised over the cast, lowered after; 2 the free hand reaches out with it. The robe sways.
  float e = 0.0;
  if (act == 5) e = smoothstep(0.0, 0.8, t);
  else if (act == 3) e = 1.0 - smoothstep(0.0, 1.0, t);
  if (id == 1) r.x = -1.1 * e + sw * 0.1; else if (id == 2) r = vec3(-1.2 * e - sw * 0.1, 0.0, 0.3 * e);
  b = vec3(-0.08 * e, 0.0, sw * 0.04);
  bo.y = 0.03 * sin(aPose.x * 0.5);
#elif defined(ACTOR_GOLEM)
  // 1, 2 legs; 3, 4 arms: both fists rise over the slam's ring, crash down, then settle.
  float arms = 0.0;
  if (act == 6) { arms = -2.8 * smoothstep(0.0, 0.75, t); b.x = -0.15 * smoothstep(0.0, 0.75, t); }
  else if (act == 3) { float down = smoothstep(0.0, 0.12, t), back = 1.0 - smoothstep(0.4, 1.0, t); arms = mix(-2.8, 0.2, down) * back; b.x = 0.3 * down * back; }
  else if (act == 0) { bo.y = -abs(sw) * 0.06; b.z = sw * 0.05; }
  float fist = act == 1 ? 1.1 * smoothstep(0.0, 0.7, t) : act == 2 ? mix(1.1, -1.5, smoothstep(0.0, 0.1, t)) * (1.0 - smoothstep(0.4, 1.0, t)) : 0.0; // a punch: one arm drawn back, then out
  twist = -0.35 * fist;
  if (id == 1 || id == 2) twist = 0.0;
  if (id == 1) r.x = sw * 0.35 + 1.2 * d; else if (id == 2) r.x = -sw * 0.35 + 1.2 * d;
  else if (id == 3) r.x = arms - sw * 0.3 * float(act == 0); else if (id == 4) r.x = arms + fist + sw * 0.3 * float(act == 0);
  tilt = 0.5; sink = 0.5;
#elif defined(ACTOR_BEETLE)
  // 1, 2 legs (three a side) hang and sway; 3, 4 wings, a blur; it tips its horn down to dive and hangs back after.
  float side = id == 2 || id == 4 ? 1.0 : -1.0, w = sin(aPose.x * 9.0 + side * 0.4);
  if (id >= 3) r.z = side * (0.25 + 0.75 * w) * (1.0 - d); else if (id > 0) r = vec3(0.12 * sw, 0.0, side * 0.12 * sw);
  if (act == 1) b.x = -0.75 * smoothstep(0.0, 0.7, t);
  else if (act == 4) b.x = 0.5 * smoothstep(0.0, 0.15, t) * (1.0 - smoothstep(0.85, 1.0, t));
  else if (act == 3) b.x = -0.5 * (1.0 - t);
  bo.y = 0.02 * w; b.z = 0.12 * sw;
  tilt = -1.6; sink = 0.1; // dies on its back
#elif defined(ACTOR_GUNNER)
  // 1, 2 legs; 3 the gun arm, 4 the other hand: both come up to aim and shake through the burst.
  float e = act == 5 ? smoothstep(0.0, 0.4, t) : act == 2 ? 1.0 : 0.0, jolt = act == 2 ? sin(aPose.x + p.y) * 0.04 : 0.0;
  if (id == 1) r.x = sw * 0.6; else if (id == 2) r.x = -sw * 0.6;
  else if (id == 3) r.x = mix(-0.35 - sw * 0.15, -1.5, e) + jolt + 0.6 * d; else if (id == 4) r = vec3(mix(-0.35 + sw * 0.15, -1.35, e) + 0.6 * d, 0.0, -0.45 * e);
  b.x = 0.08 * e; bo.y = abs(sw) * 0.05 * (1.0 - e) - 0.06 * e;
#elif defined(ACTOR_DRONE)
  // 1, 2 rotors, always turning; it tips forward to fire and hangs crooked while it cools.
  if (id > 0) r.y = (id == 1 ? 1.0 : -1.0) * (aPose.x * 3.0 + t * 25.0);
  if (act == 1) { b.x = 0.35 * smoothstep(0.0, 0.5, t); bo += vec3(0.02 * sin(t * 90.0), 0.0, 0.0) * t; }
  else if (act == 3) { b.z = 0.35 * (1.0 - smoothstep(0.6, 1.0, t)); b.x = 0.2 * (1.0 - t); }
  else b.z = sw * 0.08;
  tilt = 1.6; sink = 0.5;
#elif defined(ACTOR_RIOT)
  // 1, 2 legs; 3 the free arm; 4 the shield arm and 5 its shield, folded away to nothing once broken.
  float push = act == 1 ? 0.35 * smoothstep(0.0, 0.7, t) : act == 2 ? -0.35 : act == 3 ? -0.35 * (1.0 - smoothstep(0.0, 0.5, t)) : 0.0;
  if (aPose.w > 1.5) { push = 0.9; b.z = 0.08 * sin(aPose.x + 1.0); if (id == 5) { p = uPivots[5]; } }
  if (id == 1) r.x = sw * 0.4 + 0.9 * d; else if (id == 2) r.x = -sw * 0.4 + 0.9 * d;
  else if (id == 3) r.x = -0.2 + sw * 0.3 + 0.5 * push; else if (id >= 4) { r.x = push + 0.5 * d; off.z = -0.5 * push; }
  b.x = act == 1 ? -0.12 * smoothstep(0.0, 0.7, t) : act == 2 ? 0.25 : 0.04;
  bo.y = -abs(sw) * 0.05;
  tilt = 0.9; sink = 0.45;
#elif defined(ACTOR_KING) || defined(ACTOR_ZERO)
  // 1, 2 legs; 3, 4 arms, a cleaver each. windup: both up and crossed, then down; sweep: wound to the side and lashed
  // across; swoop: arms out, the whole of him spinning; draw: the left arm back, then thrown forward; slam: up and over.
  vec3 right = vec3(sw * 0.6, 0.0, 0.0), left = vec3(-sw * 0.6, 0.0, 0.0);
  float leg = sw * 0.85, tuck = 0.0;
  b.x = 0.12;
  if (act == 1 || act == 6) {
    float up = smoothstep(0.0, 0.6, t), down = smoothstep(0.82, 1.0, t), a = mix(-2.7 * up, -0.5, down);
    right = vec3(a, 0.0, -0.35 * up * (1.0 - down)); left = vec3(a, 0.0, 0.35 * up * (1.0 - down)); b.x = mix(-0.12 * up, 0.4, down);
    if (act == 6) tuck = up * (1.0 - down);
    leg *= 0.4;
  } else if (act == 7) {
    float wind = smoothstep(0.0, 0.6, t), lash = smoothstep(0.7, 1.0, t);
    right = vec3(-1.35 * wind, 0.0, 0.5 * lash); left = vec3(-1.1 * wind, 0.0, -0.5 * lash); twist = mix(1.1 * wind, -0.8, lash); b.x = 0.1 + 0.2 * lash;
#ifdef ACTOR_ZERO
  } else if (act == 4) { // the cannon arm (3) locked straight out, braced by a wide stance
    float up = smoothstep(0.0, 0.25, t); right = vec3(-1.55 * up, 0.0, 0.0); left = vec3(0.5 * up, 0.0, -0.4 * up); leg = 0.35 * up; b.x = -0.05 + 0.02 * sin(t * 160.0); bo.y = -0.05 * up;
#endif
  } else if (act == 4) {
    float out1 = smoothstep(0.0, 0.08, t); right = vec3(-0.2, 0.0, 1.35 * out1); left = vec3(-0.2, 0.0, -1.35 * out1); b.y = t * 37.7; b.x = 0.1; b.z = 0.12 * sin(t * 30.0); leg = sin(t * 50.0) * 0.5;
  } else if (act == 5) {
    float back = smoothstep(0.0, 0.7, t), go = smoothstep(0.86, 1.0, t); left = vec3(mix(-2.9 * back, -0.9, go), 0.0, 0.0); right = vec3(-0.6 * back, 0.0, 0.3 * back); twist = mix(-0.6 * back, 0.4, go); b.x = mix(-0.15 * back, 0.3, go);
  } else if (act == 3) {
    float e = 1.0 - smoothstep(0.0, 1.0, t); right += vec3(-0.5 * e, 0.0, 0.5 * e); left += vec3(-0.5 * e, 0.0, -0.5 * e); b.x = 0.12 + 0.28 * e;
  } else if (act == 8) {
    float s = sin(t * 3.1416); b.x = 0.12 + 0.4 * s; bo.y = -0.1 * s; right = vec3(0.4 * s, 0.0, 0.25 * s); left = vec3(0.4 * s, 0.0, -0.25 * s); b.z = 0.12 * sin(aPose.x + 1.0) * s;
  } else bo.y = abs(sw) * 0.06;
  if (id == 1) r.x = leg - 1.1 * tuck + 1.1 * d; else if (id == 2) r.x = -leg - 1.1 * tuck + 1.1 * d;
  else if (id == 3) r = right + vec3(0.6 * d, 0.0, 0.0); else if (id == 4) r = left + vec3(0.6 * d, 0.0, 0.0);
  if (id == 1 || id == 2) twist = 0.0;
  tilt = 0.9; sink = 0.4;
#elif defined(ACTOR_REGENT)
  // 1, 2 legs; 3, 4 arms and 5 the greatsword, all three turning about the shoulder line.
  float arms = 0.0;
  if (act == 6) { // slam: raise the greatsword overhead, bring it down as the timer ends
    float up = smoothstep(0.0, 0.7, t), down = smoothstep(0.84, 1.0, t);
    arms = mix(-2.7 * up, -0.55, down); b.x = mix(-0.15 * up, 0.3, down);
  } else if (act == 7) { // sweep: wind the torso and blade to the side, lash across to the front
    float wind = smoothstep(0.0, 0.7, t), lash = smoothstep(0.78, 1.0, t);
    arms = mix(-1.4 * wind, -0.55, lash); twist = mix(1.1 * wind, 0.0, lash); b.x = 0.3 * lash;
  } else if (act == 3) { float e = 1.0 - smoothstep(0.0, 1.0, t); arms = -0.55 * e; b.x = 0.3 * e; }
  else if (act == 8) { float s = sin(t * 3.1416); b.x = 0.45 * s; bo.y = -0.15 * s; arms = 0.3 * s; } // stagger: a forward slump
  else if (act == 0) { bo.y = -abs(sw) * 0.07; b.z = sw * 0.05; }
  if (id == 1) r.x = sw * 0.4 + 1.3 * d; else if (id == 2) r.x = -sw * 0.4 + 1.3 * d; // dying: down on its knees
  else if (id >= 3) r.x = arms + 0.6 * d;
  if (id == 5) p += vec3(0.0, -0.55, -0.18) * clamp(-arms, 0.0, 1.0); // lifted, the sword slides down into the gauntlets
  if (id == 1 || id == 2) twist = 0.0;
  tilt = 0.35; sink = 0.62;
  bo.y -= 0.9 * d * d * d * d; // then crumbles into the floor
#endif
  if (act >= 10) { // co-op's two ways to lie: sprawled face down, an arm behind the back and a leg out (10), or curled on one side (11)
    float k = smoothstep(0.0, 1.0, t), side = sign(uPivots[id].x), hop = sin(t * 3.1416) * 0.25;
    bool flop = act == 10;
    r = vec3(0.0); off = vec3(0.0); twist = 0.0;
    b = flop ? vec3(1.45, 0.0, 0.3) : vec3(0.15, 0.0, 1.5);
    bo = vec3(0.0, max(0.0, 0.26 - uPivots[0].y) - max(0.0, uPivots[0].y - 0.3) + hop, 0.0);
#if defined(ACTOR_KNIGHT) || defined(ACTOR_HUSK) || defined(ACTOR_GOBLIN) || defined(ACTOR_GUNNER) || defined(ACTOR_GOLEM) || defined(ACTOR_RIOT) || defined(ACTOR_KING) || defined(ACTOR_ZERO) || defined(ACTOR_REGENT)
    if (id == 1) r = flop ? vec3(0.1, 0.0, -0.1) : vec3(-1.35, 0.0, 0.0);
    else if (id == 2) r = flop ? vec3(0.15, 0.0, 0.85) : vec3(-0.7, 0.0, 0.0);
    else if (id == 3) r = flop ? vec3(0.1, 0.0, side * 2.3) : vec3(-1.5, 0.0, 0.0);
    else if (id == 4) r = flop ? vec3(0.75, 0.0, -side * 0.6) : vec3(0.55, 0.0, side * 0.2);
#elif defined(ACTOR_ARCHER) || defined(ACTOR_MAGE)
    if (id == 1) r = flop ? vec3(0.0, 0.0, side * 2.3) : vec3(-1.4, 0.0, 0.0);
    else if (id == 2) r = flop ? vec3(0.7, 0.0, -side * 0.5) : vec3(0.5, 0.0, 0.0);
#else
    b = vec3(0.0, 0.0, flop ? 1.4 : -1.4); // the small and the winged: over on one side or the other
#endif
    r *= k; b *= k; bo.y *= k;
  }
  b.x += tilt * d * d;
  bo.y -= sink * min(1.0, d * 2.0);
  if (id > 0) {
    vec3 piv = uPivots[id];
    off += vec3(sign(piv.x) * 0.25, -0.3, 0.0) * d * d; // crumble: the limbs come loose
    mat3 R = euler(r);
    p = piv + R * (p - piv) + off;
    n = R * n;
  }
  if (twist != 0.0) { mat3 T = rotY(twist); p = T * p; n = T * n; }
  mat3 B = euler(b);
  p = uPivots[0] + B * (p - uPivots[0]) + bo;
  n = B * n;
}
`;

// Dying, a body burns away in blocks, each edged in the rift's light. vDie: progress (0 alive); vAt: where on the body.
const DISSOLVE = `
varying float vDie; varying vec3 vAt;
float dissolve() { // under 0: gone; up to 0.2: alight
  float gone = (vDie - 0.2) * 1.5;
  if (gone <= 0.0) return 1.0;
  vec3 q = floor(vAt * 10.0);
  return fract(sin(dot(q, vec3(12.99, 78.23, 37.72))) * 4375.85) + 0.12 - gone;
}`;
const DIE_VARYINGS = "vDie = int(aPose.y + 0.5) == 9 ? aPose.z : 0.0; vAt = position;";

const pivots = (kind) => ENEMY_PIVOTS[kind].map((v) => new THREE.Vector3(...v)).concat(
  Array.from({ length: 8 - ENEMY_PIVOTS[kind].length }, () => new THREE.Vector3()));

// The enemy toon material: vertex colors, limbs bent by chunk(), glowing pieces emissive, the hit flash white.
export function createActorMaterial(kind) {
  const m = toonMaterial({ color: "#ffffff" }).clone();
  m.vertexColors = true;
  const uPivots = { value: pivots(kind) };
  m.onBeforeCompile = (s) => {
    s.uniforms.uPivots = uPivots;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\n${chunk(kind)}\nvarying float vFlash, vGlow, vDie; varying vec3 vAt;`)
      .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>
        vec3 actorPos = position;
        actorDeform(actorPos, objectNormal);
        vFlash = mod(aPose.w, 2.0);
        vGlow = actorGlow();
        ${DIE_VARYINGS}`)
      .replace("#include <begin_vertex>", "vec3 transformed = actorPos;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying float vFlash, vGlow;${DISSOLVE}`)
      .replace("#include <map_fragment>", "#include <map_fragment>\nfloat left = dissolve();\nif (left < 0.0) discard;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vGlow;")
      .replace("#include <opaque_fragment>", "outgoingLight = left < 0.2 ? vec3(1.1, 0.75, 2.2) : mix(outgoingLight, vec3(1.0), 0.8 * vFlash);\n#include <opaque_fragment>");
  };
  m.customProgramCacheKey = () => "actor-" + kind;
  return m;
}

const OUTLINE = { color: STYLES.medieval.outline, thickness: 0.025 };
// The matching back-face shell (as toon.js outlineFor), bent by the same chunk.
export function createActorOutline(kind) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      color: { value: new THREE.Color(OUTLINE.color) }, thickness: { value: OUTLINE.thickness }, uPivots: { value: pivots(kind) },
    }]),
    vertexShader: `
      #include <fog_pars_vertex>
      ${chunk(kind)}
      varying float vDie; varying vec3 vAt;
      uniform float thickness;
      void main() {
        vec3 p = position, n = normal;
        actorDeform(p, n);
        ${DIE_VARYINGS}
        vec4 mvPosition = vec4(p + n * thickness, 1.0);
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <fog_pars_fragment>
      uniform vec3 color;
      ${DISSOLVE}
      void main() {
        if (dissolve() < 0.0) discard;
        gl_FragColor = vec4(color, 1.0);
        #include <fog_fragment>
      }`,
  });
}

// The crowd's shadow caster (customDepthMaterial): the same bend, so a raised blade casts a raised shadow.
// Default depth packing, like three's own shadow depth material: 0.187 reads the shadow map's depth texture.
export function createActorDepthMaterial(kind) {
  const m = new THREE.MeshDepthMaterial();
  const uPivots = { value: pivots(kind) };
  m.onBeforeCompile = (s) => {
    s.uniforms.uPivots = uPivots;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\n${chunk(kind)}`)
      .replace("#include <begin_vertex>", "vec3 transformed = position, actorN = normal;\nactorDeform(transformed, actorN);");
  };
  m.customProgramCacheKey = () => "actor-depth-" + kind;
  return m;
}
