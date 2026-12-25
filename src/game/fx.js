import * as THREE from "three";
import { createPool } from "../core/pool.js";
import { createCards, PREMUL, FIRE, PUFF, STREAK, BOLT, BURST as STAR } from "../render/cards.js";

const RED = [1, 0.25, 0.12], DANGER = [...RED]; // the warning rings' colour; a world whose floor is red sets its own
export function setDanger(rgb = RED) { DANGER.splice(0, 3, ...rgb); }
const DUST_TINT = new THREE.Color(); // the floor's dust, set per world
export const setDust = (color) => DUST_TINT.set(color);
export const CAPS = {
  low: { projectiles: 60, effects: 40, numbers: 20 },
  medium: { projectiles: 120, effects: 80, numbers: 30 },
};

const SPARK = 0, BURN = 1, ARC = 2, RING = 3, STRIP = 4, MOTES = 5, DUST = 6, SPIN = 7, GLINT = 8, BOW = 9, ZAP = 10;
// The heroes' own: a rifle tracer, a backstab mark, a punch's shock ring, Arrow Rain's volley, a smoke puff.
const TRACER = 11, MARK = 12, PUNCH = 13, RAIN = 14, SMOKE = 15, BOOM = 16, FROST = 17, WELL = 18, FLAME = 19, BEAM = 20, STEP = 21, ARRIVE = 22, WHIP = 23, JET = 24, BLAZE = 25, JAWS = 26;
const VITAL = new Set([RING, STRIP, RAIN, WELL, FLAME, BLAZE]); // they warn or hurt: with the pool full, one takes the place of a mere sparkle
const MOTE_MAX = 12; // particles in one burst
const PTS_PER = 5, SEGS = 5, SLASHES = 4, SPIN_SPARKS = 16, CARDS_PER = 20; // 20: an explosion's
// Blade trail: one ribbon of TRAIL_N segments; a sample lives TRAIL_LIFE s, the ribbon fades over TRAIL_FADE s after end().
const TRAIL_N = 72, TRAIL_LIFE = 0.19, TRAIL_FADE = 0.15, GHOSTS = 3, GHOST_LIFE = 0.25;
// Per trail style (the 3 combo hits, then the Spin slash): color, and how far down the blade the ribbon reaches.
const TRAIL_COLOR = ["#5ff4ff", "#e9f6f8", "#ffd37a", "#5ff4ff"], TRAIL_WIDTH = [0.5, 0.5, 0.9, 0.7];
const pointScale = { value: 400 }; // drawing-buffer height / 2, set by resize()

// Additive round points, sized in world units: one draw call for every spark, flame and ember.
const glowMat = () => new THREE.ShaderMaterial({
  uniforms: { halfH: pointScale },
  vertexShader: `
    uniform float halfH;
    attribute vec3 color; attribute float size; attribute float shape;
    varying vec3 vColor; varying float vShape;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = min(256.0, size * projectionMatrix[1][1] * halfH / max(0.1, -mv.z));
      vColor = color; vShape = shape;
    }`,
  fragmentShader: `
    varying vec3 vColor; varying float vShape;
    void main() {
      float a = max(0.0, 1.0 - length(gl_PointCoord - 0.5) * 2.0);
      a *= a;
      if (vShape > 0.5) { // a four-pointed star: thin bright arms over a small core
        vec2 d = abs(gl_PointCoord - 0.5) * 2.0;
        float arms = max((1.0 - d.x) * max(0.0, 1.0 - d.y * 7.0), (1.0 - d.y) * max(0.0, 1.0 - d.x * 7.0));
        a = max(a * a * 1.5, arms * arms);
      }
      gl_FragColor = vec4(vColor * a, 1.0);
    }`,
  blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
});

function digitAtlas() {
  const c = document.createElement("canvas");
  c.width = 768; c.height = 64; // 0-9, then "+" and a heart (heals)
  const g = c.getContext("2d");
  g.font = "bold 54px system-ui, sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = 8; g.strokeStyle = "#1a0f14"; g.fillStyle = "#ffffff";
  for (let i = 0; i < 12; i++) { const t = i < 10 ? i : "+\u2665"[i - 10]; g.strokeText(t, i * 64 + 32, 34); g.fillText(t, i * 64 + 32, 34); }
  return new THREE.CanvasTexture(c);
}

// Damage digits as points into the atlas, always drawn on top.
const digitMat = () => new THREE.ShaderMaterial({
  uniforms: { halfH: pointScale, atlas: { value: digitAtlas() } },
  vertexShader: `
    uniform float halfH;
    attribute vec3 color; attribute float size; attribute float digit; attribute float offset; attribute float alpha;
    varying vec3 vColor; varying float vDigit, vAlpha;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      mv.x += offset * size * 0.55;
      gl_Position = projectionMatrix * mv;
      gl_PointSize = min(128.0, size * projectionMatrix[1][1] * halfH / max(0.1, -mv.z));
      vColor = color; vDigit = digit; vAlpha = alpha;
    }`,
  fragmentShader: `
    uniform sampler2D atlas;
    varying vec3 vColor; varying float vDigit, vAlpha;
    void main() {
      vec4 t = texture2D(atlas, vec2((vDigit + gl_PointCoord.x) / 12.0, 1.0 - gl_PointCoord.y));
      if (t.a < 0.05) discard;
      gl_FragColor = vec4(t.rgb * vColor, t.a * vAlpha);
    }`,
  transparent: true, depthWrite: false, depthTest: false,
});

function attrs(geom, n, spec) {
  const out = {};
  geom.userData.dyn = [];
  for (const [name, size] of spec) {
    const a = new THREE.BufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage);
    geom.setAttribute(name, a);
    geom.userData.dyn.push(a);
    out[name] = a.array;
  }
  geom.setDrawRange(0, 0);
  return out;
}

// Effects: sparks, burns, arcs, telegraph rings and fire strips share one pool capped at caps.effects;
// damage numbers have their own pool. Records are reused, buffers are rewritten in place each frame.
// ghost: the hero's afterimage geometry (models.js userData.ghost); without it afterimage() does nothing.
export function createFx(scene, caps, ghost = null) {
  const live = [], nums = [];
  const pool = createPool(caps.effects, () => ({ kind: 0, t: 0, dur: 0, x: 0, z: 0, x1: 0, z1: 0, r: 0, e: null, seed: 0, roll: 0, aim: false, by: null, c: new THREE.Color() }));
  const numPool = createPool(caps.numbers, () => ({ x: 0, z: 0, n: 0, t: 0, heal: false }));
  const num = (x, z, n, heal) => {
    const d = numPool.acquire();
    if (!d) return;
    d.x = x + (Math.random() - 0.5) * 0.6; d.z = z + (Math.random() - 0.5) * 0.6; d.n = Math.min(999, Math.max(0, Math.round(n))); d.t = 0; d.heal = heal;
    nums.push(d);
  };

  const pGeom = new THREE.BufferGeometry(), P = attrs(pGeom, caps.effects * PTS_PER, [["position", 3], ["color", 3], ["size", 1], ["shape", 1]]);
  const points = new THREE.Points(pGeom, glowMat());
  const cards = createCards(caps.effects * CARDS_PER), card = cards.add;
  const dGeom = new THREE.BufferGeometry(), N = attrs(dGeom, caps.numbers * 4, [["position", 3], ["color", 3], ["size", 1], ["digit", 1], ["offset", 1], ["alpha", 1]]);
  const digits = new THREE.Points(dGeom, digitMat());
  digits.renderOrder = 10;
  const ringCap = caps.effects * 2 + 12; // also fit six cave-in warnings when the pool is full
  const rings = new THREE.InstancedMesh(
    new THREE.RingGeometry(0.9, 1, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }),
    ringCap,
  );
  rings.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(ringCap * 3), 3);
  rings.count = 0;
  // Lanes: a lit strip on the floor along an enemy's coming dash or beam, filling as it nears; laser: the beam itself, two
  // crossed quads. Drawn for one frame, from the enemy's pose (so a co-op guest draws the same).
  const lanes = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5),
    new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide }), 32);
  lanes.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(96), 3);
  lanes.count = 0;
  let nLane = 0;
  const lm = new THREE.Matrix4(), lq = new THREE.Quaternion(), le = new THREE.Euler(), lp = new THREE.Vector3(), ls = new THREE.Vector3(), lc = new THREE.Color();
  const strip = (x, y, z, f, len, w, roll, r, g, b) => {
    if (nLane >= 32) return;
    lanes.setMatrixAt(nLane, lm.compose(lp.set(x, y, z), lq.setFromEuler(le.set(0, f, roll, "YXZ")), ls.set(w, 1, len)));
    lanes.setColorAt(nLane++, lc.setRGB(r, g, b));
  };
  rings.renderOrder = lanes.renderOrder = points.renderOrder = 2; // smoke never hides a warning, nor the glint of a blade
  for (const o of [points, cards.mesh, digits, rings, lanes]) { o.frustumCulled = false; scene.add(o); }

  // Swing arcs: crescents a few meshes reused round-robin, one geometry per arc width. Each vertex knows how far
  // along the swing it is (a: 0 where the swing starts, on the hero's right, 1 where it ends) and across the crescent (w: 0 inside, 1 at
  // the edge); the shader reveals it behind a moving head, brightest at the head and the outer edge.
  const arcGeoms = new Map();
  const arcGeom = (deg) => {
    if (!arcGeoms.has(deg)) {
      const len = (Math.min(deg, 360) * Math.PI) / 180, N = 28, pos = [], aw = [], idx = [];
      for (let i = 0; i <= N; i++) {
        const a = i / N, ang = -len / 2 + len * a, inner = 1 - (0.12 + 0.3 * Math.sin(Math.PI * Math.min(1, a * 1.15))); // thickest just past the middle
        for (const w of [0, 1]) { const r = w ? 1 : inner; pos.push(Math.sin(ang) * r, 0, Math.cos(ang) * r); aw.push(a, w); }
        if (i < N) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("aw", new THREE.Float32BufferAttribute(aw, 2));
      g.setIndex(idx);
      arcGeoms.set(deg, g);
    }
    return arcGeoms.get(deg);
  };
  const crescentMat = () => new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color() }, head: { value: 0 }, fade: { value: 1 } },
    vertexShader: `attribute vec2 aw; varying vec2 vAw;
      void main() { vAw = aw; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 color; uniform float head, fade; varying vec2 vAw;
      float lane(float x) { return fract(sin(floor(x) * 78.233) * 43758.5453); }
      void main() {
        float behind = head - vAw.x;
        if (behind < 0.0) discard;
        // Drawn in strokes along the arc, each running out at its own length; three tones, white at the cutting edge.
        float stroke = 0.45 + 0.55 * lane(vAw.y * 9.0 + 3.0), tail = clamp(1.0 - behind / (0.95 * mix(stroke, 1.0, pow(vAw.y, 4.0))), 0.0, 1.0);
        float i = tail * (0.35 + 0.65 * vAw.y * vAw.y) * fade;
        if (i < 0.07) discard;
        vec3 c = i > 0.6 || (vAw.y > 0.86 && i > 0.3) ? mix(color, vec3(1.0), 0.8) * 1.3 : i > 0.28 ? color : color * 0.55;
        float cover = i > 0.28 ? 0.9 : 0.45;
        gl_FragColor = vec4(c * cover, cover);
      }`,
    ...PREMUL, side: THREE.DoubleSide,
  });
  const slashes = [];
  for (let i = 0; i < SLASHES; i++) {
    const m = new THREE.Mesh(arcGeom(100), crescentMat());
    m.rotation.order = "YXZ"; // turn to the facing, then roll about it (tilt)
    m.visible = false;
    m.userData = { t: 0, dur: 0, r: 1 };
    scene.add(m);
    slashes.push(m);
  }
  // The latest attack's direction, for the hit sparks it throws (aim()); old after AIM_LIFE s.
  let aimF = 0, aimT = -1, clock = 0, foes = null; // foes: the enemies system, as of the last update
  const AIM_LIFE = 0.6;
  let nextSlash = 0;

  // Blade trail ribbon. Sample i (0 newest) is vertices 2i (tip) and 2i+1 (toward the hilt). In the world scene,
  // like the swing arcs: depth-tested against walls, styled with the world, and drawn under the hero.
  const tGeom = new THREE.BufferGeometry(), T = attrs(tGeom, (TRAIL_N + 1) * 2, [["position", 3], ["color", 3]]);
  const tIdx = new Uint16Array(TRAIL_N * 6);
  for (let i = 0; i < TRAIL_N; i++) tIdx.set([2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2], i * 6);
  tGeom.setIndex(new THREE.BufferAttribute(tIdx, 1));
  const tMat = new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const ribbon = new THREE.Mesh(tGeom, tMat);
  ribbon.frustumCulled = false;
  ribbon.visible = false;
  scene.add(ribbon);
  const ages = new Float32Array(TRAIL_N + 1), tBase = new THREE.Color();
  const now = new Float32Array(6), was = new Float32Array(12);
  let prev = 1; // how many samples back the last frame's is
  let tCount = 0, tFade = 0, tEnding = false, tWidth = 0.5;
  const trailDraw = () => {
    for (let i = 0; i < tCount; i++) {
      const a = Math.max(0, 1 - ages[i] / TRAIL_LIFE), tipK = 1.5 * a * a, baseK = 0.3 * a * a; // over 1: the tip burns toward white
      T.color.fill(tipK, i * 6, i * 6 + 3); T.color.fill(baseK, i * 6 + 3, i * 6 + 6);
    }
    ribbon.visible = tCount >= 2 && tFade > 0;
    tMat.color.copy(tBase).multiplyScalar(tFade);
    flush(tGeom, Math.max(0, tCount - 1) * 6);
  };
  const trail = {
    begin(style, color) { // color: another hero's own glow in place of the Rift Blade's colours
      tBase.set(color ?? TRAIL_COLOR[style] ?? TRAIL_COLOR[0]);
      tWidth = TRAIL_WIDTH[style] ?? TRAIL_WIDTH[0];
      tCount = 0; tFade = 1; tEnding = false;
      trailDraw();
    },
    // tip, hilt: world positions of the blade tip and the blade's root; the ribbon spans tWidth of that from the tip.
    push(tip, hilt) {
      if (tEnding || tFade <= 0) return;
      const P0 = T.position;
      if (tCount && Math.abs(P0[0] - tip.x) + Math.abs(P0[1] - tip.y) + Math.abs(P0[2] - tip.z) < 0.005) return; // held still (freeze-frame)
      now.set([tip.x, tip.y, tip.z, tip.x + (hilt.x - tip.x) * tWidth, tip.y + (hilt.y - tip.y) * tWidth, tip.z + (hilt.z - tip.z) * tWidth]);
      // A fast swing covers a quarter turn between two frames: round it off along the curve through the last three samples.
      const steps = tCount > 1 && Math.hypot(P0[0] - tip.x, P0[1] - tip.y, P0[2] - tip.z) > 0.12 ? 4 : 1;
      for (let c = 0; c < 6; c++) { was[c] = P0[c]; was[c + 6] = P0[prev * 6 + c]; }
      const age = tCount ? ages[0] : 0;
      for (let j = 1; j <= steps; j++) {
        const u = j / steps;
        P0.copyWithin(6, 0, TRAIL_N * 6); ages.copyWithin(1, 0, TRAIL_N);
        for (let c = 0; c < 6; c++) P0[c] = (was[c + 6] * u * (u - 1)) / 2 + was[c] * (1 - u * u) + (now[c] * u * (u + 1)) / 2;
        ages[0] = age * (1 - u);
        tCount = Math.min(TRAIL_N + 1, tCount + 1);
      }
      prev = steps;
      trailDraw();
    },
    end() { tEnding = true; },
    get visible() { return ribbon.visible; },
  };
  // Ages the trail on sim time, so it holds still with the blade in a freeze-frame.
  const trailUpdate = (dt) => {
    if (tFade <= 0) return;
    for (let i = 0; i < tCount; i++) ages[i] += dt;
    while (tCount && ages[tCount - 1] >= TRAIL_LIFE) tCount--;
    if (tEnding) tFade = Math.max(0, tFade - dt / TRAIL_FADE);
    trailDraw();
  };

  // Dash afterimages: GHOSTS meshes reused round-robin, one material each (made once) for its own opacity.
  const ghosts = [];
  if (ghost) for (let i = 0; i < GHOSTS; i++) {
    const m = new THREE.Mesh(ghost, new THREE.MeshBasicMaterial({ color: "#5ff4ff", blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
    m.visible = false;
    m.userData.t = 0;
    scene.add(m);
    ghosts.push(m);
  }
  let nextGhost = 0;

  const add = (kind, dur, x, z) => {
    let f = pool.acquire();
    if (f) live.push(f);
    else {
      f = VITAL.has(kind) ? live.find((o) => !VITAL.has(o.kind)) : null;
      if (!f) return null;
      if (f.kind === BURN && f.e) f.e.burnFx = null;
    }
    f.kind = kind; f.t = 0; f.dur = dur; f.x = x; f.z = z; f.e = null; f.seed = Math.random() * 6.28; f.roll = Math.random(); f.aim = false;
    return f;
  };
  const tmp = new THREE.Color(), m4 = new THREE.Matrix4();
  let np = 0, nr = 0;
  const put = (x, y, z, r, g, b, s, shape = 0) => {
    if (np >= caps.effects * PTS_PER) return;
    P.position[np * 3] = x; P.position[np * 3 + 1] = y; P.position[np * 3 + 2] = z;
    P.color[np * 3] = r; P.color[np * 3 + 1] = g; P.color[np * 3 + 2] = b;
    P.shape[np] = shape;
    P.size[np++] = s;
  };
  const ring = (x, z, s, k, r = DANGER[0], g = DANGER[1], b = DANGER[2]) => {
    if (nr >= ringCap) return;
    rings.setMatrixAt(nr, m4.makeScale(s, 1, s).setPosition(x, 0.04, z));
    rings.setColorAt(nr++, tmp.setRGB(r * k, g * k, b * k));
  };
  // A glowing line w metres to either side; streak: thin at its start.
  const line = (x, y, z, x1, y1, z1, w, k, r, g, b, kind = BOLT) => card(kind, x, y, z, x1, y1, z1, w, r, g, b, k);
  const puff = (x, y, z, w, life, c, k, seed) => card(PUFF, x, y, z, 0, 0, 0, w, c.r * k, c.g * k, c.b * k, life, seed);
  // Sparks thrown out from (x, y, z), each a streak that slows and falls; f: their direction, or null for all round.
  const sparks = (n, x, y, z, reach, p, seed, f, r, g, b, w = 0.04) => {
    const u = 1 - (1 - p) * (1 - p) * (1 - p), k = 1 - p;
    for (let j = 0; j < n; j++) {
      const h = (j * 0.618 + seed) % 1, a = f === null ? seed + (j * 6.283) / n + h : f + (j / (n - 1) - 0.5) * 1.7, d = reach * (0.55 + 0.45 * h) * u, d0 = d * (0.35 + 0.6 * p);
      const up = (h * 2 - 0.5) * reach * 0.55, y1 = y + up * u - 1.1 * p * p, y0 = y + up * u * (0.35 + 0.6 * p) - 1.1 * p * p;
      line(x + Math.sin(a) * d0, Math.max(0.05, y0), z + Math.cos(a) * d0, x + Math.sin(a) * d, Math.max(0.05, y1), z + Math.cos(a) * d, w * (0.4 + 0.6 * k), Math.min(1, k * 1.6), r, g, b, STREAK);
    }
  };
  const flush = (g, n) => {
    g.setDrawRange(0, n);
    for (let i = 0; i < g.userData.dyn.length; i++) g.userData.dyn[i].needsUpdate = true;
  };

  const self = {
    get active() { return pool.active; },
    get numbersActive() { return numPool.active; },
    resize(bufferHeight) { pointScale.value = bufferHeight / 2; },
    trail,
    // A spark sized to the damage dealt, thrown along the latest attack's direction (aim) while it's fresh.
    hitSpark(x, z, dmg = 10) {
      const f = add(SPARK, 0.3, x, z);
      if (!f) return;
      f.r = Math.min(2, Math.max(0.6, 0.6 + dmg / 25));
      if (clock - aimT < AIM_LIFE) { f.aim = true; f.seed = aimF; }
    },
    aim(facing) { aimF = facing; aimT = clock; }, // the hero's attacks call it before their hits land
    setGhost(g) { for (const m of ghosts) m.geometry = g; }, // a new hero's afterimage silhouette
    // A rifle shot: a bright line from the muzzle to where it stopped, a muzzle flash; color: a CSS colour.
    tracer(x0, z0, x1, z1, color = "#ffd0bf", y = 1.35) {
      const f = add(TRACER, 0.16, x0, z0);
      if (f) { f.x1 = x1; f.z1 = z1; f.r = y; f.c.set(color); } // r: its height
      self.aim(Math.atan2(x1 - x0, z1 - z0));
    },
    // Arm Cannon: a thick beam from the muzzle to where it stopped.
    beam(x0, z0, x1, z1, color) {
      const f = add(BEAM, 0.35, x0, z0);
      if (f) { f.x1 = x1; f.z1 = z1; f.c.set(color); }
      self.aim(Math.atan2(x1 - x0, z1 - z0));
    },
    backstab(x, z) { add(MARK, 0.4, x, z); }, // a red cross on a hit from behind
    punch(x, z) { add(PUNCH, 0.22, x, z); }, // a small shock ring where a fist or foot lands
    // Arrow Rain: a ring where it will land and arrows falling into it for t s.
    volley(x, z, r, t) {
      const f = add(RAIN, t + 0.15, x, z);
      if (f) { f.r = r; f.x1 = t; }
    },
    smoke(x, z) { add(SMOKE, 0.5, x, z); }, // a puff of violet smoke (Shadow Flurry, Point Blank)
    // An explosion r metres wide: a white flash, a ball of fire, sparks flung out and a scorched ring.
    boom(x, z, r) { const f = add(BOOM, 0.6, x, z); if (f) f.r = r; self.dust(x, z); },
    frost(x, z) { add(FROST, 0.5, x, z); }, // ice motes sinking round a slowed enemy
    // Gravity Well: a ring and motes spiralling into its middle for t s.
    well(x, z, r, t) { const f = add(WELL, t, x, z); if (f) f.r = r; },
    // The Parasite's living arm or a tendril, lashing from one point to the other at height y.
    whip(x0, z0, x1, z1, color, y = 1.25) {
      const f = add(WHIP, 0.24, x0, z0);
      if (f) { f.x1 = x1; f.z1 = z1; f.r = y; f.c.set(color); }
    },
    jaws(x, z, color) { const f = add(JAWS, 0.34, x, z); if (f) f.c.set(color); }, // Devour: rows of teeth that snap shut on it
    jet(x, z, facing, range, arcDeg) { const f = add(JET, 0.5, x, z); if (f) { f.x1 = facing; f.z1 = arcDeg; f.r = range; } }, // one breath of the Arsonist's flamethrower
    blaze(x, z, r, t) { const f = add(BLAZE, t, x, z); if (f) f.r = r; }, // Molotov: a pool of fire r wide, for t s
    // Flame Step: the flame it leaves, for t s; t 0 puts it out.
    flame(x, z, t) {
      if (t > 0) return void add(FLAME, t, x, z);
      for (const f of live) if (f.kind === FLAME && Math.hypot(f.x - x, f.z - z) < 0.5) f.t = f.dur;
    },
    // Palm Burst: a wide crescent low along the floor, and dust.
    cone(x, z, facing, range, arcDeg, color) { self.slash(x, z, facing, range, arcDeg, color, 0.35, 0.6, 0); self.dust(x, z); },
    // One fading cyan silhouette of the hero, in the rest pose, at (x, z) facing `facing`.
    afterimage(x, z, facing) {
      if (!ghosts.length) return;
      const m = ghosts[nextGhost];
      nextGhost = (nextGhost + 1) % ghosts.length;
      m.position.set(x, 0, z);
      m.rotation.y = facing;
      m.userData.t = 0;
      m.material.opacity = 0.5;
      m.visible = true;
    },
    ghostSpread() { // test hook: the largest distance between two visible afterimages
      let d = 0;
      for (const a of ghosts) for (const b of ghosts) if (a.visible && b.visible) d = Math.max(d, Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z));
      return d;
    },
    get ghostsVisible() {
      let n = 0;
      for (const m of ghosts) if (m.visible) n++;
      return n;
    },
    dust(x, z) { add(DUST, 0.5, x, z); },
    step(x, z) { add(STEP, 0.32, x, z); }, // a foot coming down at a run
    arrive(x, z, r) { const f = add(ARRIVE, 0.45, x, z); if (f) f.r = r; }, // an enemy steps out of the rift
    // The Spin slash: a ground ring growing to radius r and SPIN_SPARKS sparks flung out to it.
    spinBurst(x, z, r) {
      const f = add(SPIN, 0.45, x, z);
      if (f) f.r = r;
    },
    // Thunder Strike: a white-blue ring flashing out to radius r around the hero.
    zap(x, z, r) {
      const f = add(ZAP, 0.35, x, z);
      if (f) f.r = r;
    },
    // A knight's wind-up: a star on its blade at height y.
    glint(x, y, z) {
      const f = add(GLINT, 0.25, x, z);
      if (f) { f.x1 = y; f.r = 1; }
    },
    // Steel on steel: a parry, a block or a clash; r (0.5..1) its size.
    clash(x, y, z, r) {
      const f = add(GLINT, 0.18 + 0.12 * r, x, z);
      if (f) { f.x1 = y; f.r = 1 + 1.6 * r; }
      self.hitSpark(x, z, 30 * r);
    },
    // An archer's draw: a line from the bow to its aim point, alpha p. Drawn for one frame: call it every frame.
    bowLine(fromX, fromZ, toX, toZ, p) {
      const f = add(BOW, 1, fromX, fromZ);
      if (f) { f.x1 = toX; f.z1 = toZ; f.r = p; }
    },
    // Shows the trail and a ghost for one warm-up frame, so their programs compile before a fight (clear() hides them).
    warm() {
      ribbon.visible = true;
      card(FIRE, 0, -50, 0, 0, -49, 0, 0.1, 1, 1, 1);
      cards.end();
      if (ghosts.length) ghosts[0].visible = true;
    },
    // A dead enemy's burst of n Motes (one effect, at most MOTE_MAX particles).
    moteBurst(x, z, n) {
      const f = add(MOTES, 0.8, x, z);
      if (f) f.r = Math.min(MOTE_MAX, Math.max(1, n));
    },
    // Drops every live effect and number (call on room change, with enemies.clear()).
    clear() {
      for (const f of live) {
        if (f.kind === BURN && f.e) f.e.burnFx = null;
        f.e = null;
        pool.release(f);
      }
      for (const d of nums) numPool.release(d);
      live.length = nums.length = 0;
      for (const m of slashes) m.visible = false;
      for (const m of ghosts) m.visible = false;
      tCount = 0; tFade = 0;
      trailDraw();
      rings.count = lanes.count = nr = nLane = np = 0;
      flush(pGeom, 0); cards.end(); flush(dGeom, 0);
    },
    damageNumber(x, z, n, grey = false) { num(x, z, n, grey ? "grey" : false); }, // grey: a hit the target's armour mostly turned
    healNumber(x, z) { num(x, z, 0, true); }, // a plus and a heart over the hero (Leech Thread)
    shared(k, ...a) { return this[k](...a); }, // co-op: the relay sends these to every player, the owner too
    burn(enemy) {
      if (enemy.burnFx && enemy.burnFx.e === enemy) { enemy.burnFx.t = 0; return; } // refresh, don't stack
      const f = add(BURN, 3, enemy.x, enemy.z);
      if (f) { f.e = enemy; enemy.burnFx = f; }
    },
    arc(from, to) {
      const f = add(ARC, 0.22, from.x, from.z);
      if (f) { f.x1 = to.x; f.z1 = to.z; }
    },
    // Spores hanging in the air, k: how thick (0..1). Drawn for one frame, like lanes.
    cloud(x, z, r, k, age) {
      ring(x, z, r, 0.45 * k);
      for (let j = 0; j < 11; j++) {
        const a = j * 2.4 + age * 0.35 * (j % 2 ? 1 : -1), d = r * (0.15 + 0.075 * j), w = 0.75 + 0.12 * (j % 3);
        card(PUFF, x + Math.sin(a) * d, 0.35 + 0.3 * (j % 3) + 0.08 * Math.sin(age * 2 + j), z + Math.cos(a) * d, 0, 0, 0, r * 0.38 * (0.4 + 0.6 * k), 0.5 * w, 0.36 * w, 0.09 * w, 0.62 * k, j * 0.53);
      }
    },
    // Like lanes, these last one frame. Write them first so even a full spark pool can't hide a warning.
    elite(x, z, r, color) {
      tmp.set(color);
      ring(x, z, r, 1, tmp.r, tmp.g, tmp.b);
    },
    boundary(r) {
      // A wall of flames along the safe radius, the floor behind it glowing out to the corners.
      for (let s = r; s < 11; s /= 0.9) ring(0, 0, s / 0.9, s === r ? 0.4 : 0.16);
      const n = Math.round(r * 14);
      for (let j = 0; j < n; j++) {
        const a = (j / n) * Math.PI * 2, d = r + 0.12 + 0.3 * (j % 3), x = Math.sin(a) * d, z = Math.cos(a) * d;
        if (Math.abs(x) < 8.8 && Math.abs(z) < 5.8) card(FIRE, x, 0, z, x, 0.75 + 0.3 * ((j * 7) % 5) / 4, z, 0.3, 1, 0.09, 0.005, 1, (j * 0.37) % 7);
      }
    },
    warning(x, z, r, p, falling = false) {
      ring(x, z, r, 0.9);
      ring(x, z, Math.max(0.05, r * p), 0.45 + 0.4 * p);
      if (falling) put(x, 0.2 + 5 * (1 - p * p), z, 1, 0.65, 0.35, 1.3);
    },
    lane(x, z, f, len, w, p) {
      const [r, g, b] = DANGER;
      strip(x, 0.035, z, f, len, w, 0, 0.14 * r, 0.14 * g, 0.14 * b);
      strip(x, 0.045, z, f, Math.max(0.01, len * p), w, 0, 0.26 * r, 0.26 * g, 0.26 * b);
    },
    laser(x, z, f, len, w) {
      for (const roll of [0, Math.PI / 2]) { strip(x, 0.9, z, f, len, w, roll, 1, 0.12, 0.3); strip(x, 0.9, z, f, len, w * 0.35, roll, 1, 0.9, 0.95); }
      strip(x, 0.04, z, f, len, w * 2.2, 0, 0.5, 0.06, 0.16); // its light on the floor
    },
    ring(x, z, r, t) {
      const f = add(RING, t, x, z);
      if (f) f.r = r;
    },
    // A fire strip on the ground from (x0, z0) to (x1, z1): 8 dps for 2 s to enemies on it.
    fireStrip(x0, z0, x1, z1) {
      const f = add(STRIP, 2, x0, z0);
      if (f) { f.x1 = x1; f.z1 = z1; f.by = foes?.by ?? null; } // whose it is: its kills count for that hero
    },
    // A swing's crescent at height y, rolled by tilt about the facing (0 flat, pi/2 on edge for an overhead or a
    // thrust); a roll past pi/2 mirrors it, so the swing runs the other way.
    slash(x, z, facing, range, arcDeg, color, dur = 0.2, y = 1.0, tilt = 0) {
      const m = slashes[nextSlash];
      nextSlash = (nextSlash + 1) % SLASHES;
      m.geometry = arcGeom(arcDeg);
      m.position.set(x, y, z);
      m.rotation.set(0, facing, tilt);
      Object.assign(m.userData, { t: 0, dur, r: range });
      m.material.uniforms.color.value.set(color);
      m.visible = true;
      if (arcDeg < 360) self.aim(facing);
    },
    // dt: real time, for the visuals. enemies: the enemies system (fire strips hurt through enemies.damage).
    // simDt: simulation time (0 in a freeze-frame), for fire-strip damage and the blade trail.
    update(dt, enemies, simDt = dt) {
      clock += dt; foes = enemies;
      trailUpdate(simDt);
      for (let i = live.length - 1; i >= 0; i--) {
        const f = live[i];
        if (f.kind === BOW) { // one frame only
          const k = f.r, dx = f.x1 - f.x, dz = f.z1 - f.z;
          for (const roll of [0, Math.PI / 2]) strip(f.x, 1.12, f.z, Math.atan2(dx, dz), Math.hypot(dx, dz), 0.025 + 0.025 * k, roll, k, 0.3 * k, 0.2 * k);
          for (let j = 1; j <= 5; j++) { const u = j / 6; put(f.x + dx * u, 1.25 - 0.25 * u, f.z + dz * u, 1.2 * k, 0.35 * k, 0.15 * k, 0.15 + 0.15 * k); }
          put(f.x1, 1.0, f.z1, 1.2 * k, 0.3 * k, 0.15 * k, 0.5 * k); // the aim point
          live[i] = live[live.length - 1];
          live.pop();
          pool.release(f);
          continue;
        }
        f.t += (f.kind === STRIP || f.kind === RING || f.kind === BURN || f.kind === WELL || f.kind === FLAME) ? simDt : dt; // these age with the simulation they telegraph: a freeze-frame never shortens them
        const p = f.t / f.dur, k = 1 - p;
        if (p >= 1 || (f.kind === BURN && !f.e.alive)) {
          if (f.kind === BURN) f.e.burnFx = null;
          live[i] = live[live.length - 1];
          live.pop();
          pool.release(f);
          continue;
        }
        if (f.kind === SPARK) { // a star where it landed, sparks thrown on through the enemy, or all round
          const s = f.r;
          if (p < 0.55) card(STAR, f.x, 1.1, f.z, 0, 0, 0, s * (0.4 + 0.9 * p), 1, 0.36, 0.03, 1 - p / 0.55, f.roll);
          if (p < 0.3) put(f.x, 1.1, f.z, 0.8 - p * 2.6, 0.6 - p * 2, 0.35 - p, 1.7 * s);
          sparks(6, f.x, 1.1, f.z, 1.5 * s, p, f.roll, f.aim ? f.seed : null, 1, 0.28, 0.02, 0.05 * s);
        } else if (f.kind === TRACER) { // a line that runs out toward its target, a star at the muzzle
          const c = f.c, u = p * p, dx = f.x1 - f.x, dz = f.z1 - f.z;
          line(f.x + dx * u, f.r, f.z + dz * u, f.x1, f.r, f.z1, 0.05 * k, Math.min(1, k * 1.5), c.r, c.g, c.b);
          if (p < 0.6) card(STAR, f.x, f.r, f.z, 0, 0, 0, 0.42 + 0.3 * p, c.r, c.g * 0.8, c.b * 0.6, 1 - p, f.roll);
          card(STAR, f.x1, f.r, f.z1, 0, 0, 0, 0.3 + 0.3 * p, c.r, c.g, c.b, k, f.roll + 0.3);
        } else if (f.kind === BEAM) { // a white core in the hero's light, thinning as it dies, and rings of light flung off it
          const c = f.c, w = k * k, dx = f.x1 - f.x, dz = f.z1 - f.z;
          line(f.x, 1.3, f.z, f.x1, 1.3, f.z1, 0.26 * w + 0.02, Math.min(1, k * 1.6), c.r, c.g, c.b);
          for (let j = 1; j < 6; j++) { const u = j / 6; put(f.x + dx * u, 1.3, f.z + dz * u, c.r * w * 0.6, c.g * w * 0.6, c.b * w * 0.6, 1.6); }
          card(STAR, f.x, 1.3, f.z, 0, 0, 0, 0.7 * k + 0.2, c.r, c.g, c.b, k, f.roll); card(STAR, f.x1, 1.3, f.z1, 0, 0, 0, 0.9 * k + 0.2, c.r, c.g, c.b, k, f.roll + 0.4);
          sparks(6, f.x1, 1.3, f.z1, 1.6, p, f.roll, null, c.r, c.g, c.b);
        } else if (f.kind === MARK) { // a red cross, growing a little as it fades
          const s = 0.3 + 0.12 * p, a = Math.min(1, k * 1.6);
          line(f.x - s, 1.5 + s, f.z, f.x + s, 1.5 - s, f.z, 0.05 * k + 0.01, a, 1, 0.1, 0.16); line(f.x + s, 1.5 + s, f.z, f.x - s, 1.5 - s, f.z, 0.05 * k + 0.01, a, 1, 0.1, 0.16);
        } else if (f.kind === PUNCH) { // a green star, and a ring of short strokes facing the hero
          const a0 = aimF + Math.PI / 2, d = 0.2 + 0.55 * Math.sqrt(p), e = d * (0.55 + 0.35 * p);
          card(STAR, f.x, 1.15, f.z, 0, 0, 0, 0.35 + 0.35 * p, 0.35, 1, 0.55, k, f.roll);
          for (let j = 0; j < 6; j++) {
            const a = (j / 6) * Math.PI * 2 + f.seed, c = Math.cos(a), h = Math.sin(a);
            line(f.x + Math.sin(a0) * c * e, 1.15 + h * e, f.z + Math.cos(a0) * c * e, f.x + Math.sin(a0) * c * d, 1.15 + h * d, f.z + Math.cos(a0) * c * d, 0.04 * k + 0.01, k, 0.35, 1, 0.55, STREAK);
          }
        } else if (f.kind === RAIN) { // the landing ring, arrows falling into it until they land, then the dust they raise
          const land = Math.min(1, f.t / f.x1), late = Math.max(0, (f.t - f.x1) / (f.dur - f.x1));
          ring(f.x, f.z, f.r, 0.8 * (1 - p * p), 1, 0.7, 0.3);
          for (let j = 0; j < 7; j++) {
            const a = f.seed + j * 2.4, rr = f.r * (0.15 + 0.12 * j), x = f.x + Math.sin(a) * rr, z = f.z + Math.cos(a) * rr;
            const y = 5 * (1 - land) + 0.1 + (j % 2) * 0.6 * (1 - land);
            line(x, y + 1.3, z, x, y, z, 0.045, 1 - late, 1, 0.42, 0.05, STREAK);
            if (land >= 1) puff(x, 0.15, z, 0.2 + 0.2 * late, 1 - late, DUST_TINT, 1, j * 0.7);
          }
        } else if (f.kind === SMOKE) {
          for (let j = 0; j < 7; j++) {
            const a = f.seed + j * 0.9, u = 1 - k * k, d = (0.15 + 0.6 * u) * (j % 2 ? 1 : 0.55), w = 0.62 + 0.1 * (j % 3);
            card(PUFF, f.x + Math.sin(a) * d, 0.3 + j * 0.22 + u * 0.35, f.z + Math.cos(a) * d, 0, 0, 0, 0.3 + 0.3 * u, 0.3 * w, 0.2 * w, 0.42 * w, k, j * 0.61 + f.roll);
          }
        } else if (f.kind === BOOM) { // a flash, a ball of fire that turns to smoke, and what it flings out
          const u = 1 - k * k * k, R = f.r, hot = Math.max(0, 1 - p * 2.2);
          ring(f.x, f.z, Math.max(0.05, R * u), 1.6 * k, 1, 0.55, 0.2);
          if (p < 0.35) { card(STAR, f.x, 0.9, f.z, 0, 0, 0, R * (0.5 + 1.6 * p), 1, 0.3, 0.02, 1 - p / 0.35, f.roll); put(f.x, 0.9, f.z, 0.9 - p * 2.5, 0.6 - p * 1.7, 0.3 - p * 0.8, R * 1.6); }
          for (let j = 0; j < 9; j++) {
            const a = f.seed + j * 2.4, d = R * u * (0.12 + 0.06 * j), c = 0.07 + 0.05 * (j % 3);
            card(PUFF, f.x + Math.sin(a) * d, 0.35 + (j % 3) * 0.45 + p * 0.9, f.z + Math.cos(a) * d, 0, 0, 0, R * (0.2 + 0.16 * u), c + 1.25 * hot, c + (0.16 + 0.12 * (j % 3)) * hot, c + 0.06 * hot, Math.min(1, k * 1.15), j * 0.47 + f.roll);
          }
          sparks(10, f.x, 0.7, f.z, R * 1.5, p, f.roll, null, 1, 0.2, 0.01, 0.06);
        } else if (f.kind === FROST) {
          for (let j = 0; j < PTS_PER; j++) {
            const a = f.seed + j * 1.26 + p, d = 0.42;
            put(f.x + Math.sin(a) * d, 1.5 - j * 0.12 - p * 0.9, f.z + Math.cos(a) * d, 0.35 * k, 0.75 * k, 1.1 * k, 0.32, 1);
          }
        } else if (f.kind === WELL) {
          const on = Math.min(1, p * 8, k * 8), R = f.r;
          ring(f.x, f.z, R, 0.5 * on, 0.65, 0.4, 1);
          ring(f.x, f.z, Math.max(0.05, R * (1 - ((f.t * 1.6) % 1))), 0.9 * on, 0.65, 0.4, 1);
          put(f.x, 0.9, f.z, 0.55 * on, 0.3 * on, 1 * on, 1.4 + 0.3 * Math.sin(f.t * 20));
          for (let j = 0; j < SPIN_SPARKS - 1; j++) { // strokes drawn in along a spiral
            const at = (v) => { const d = R * (1 - v) * (1 - v), a = f.seed + j * 2.4 + v * 5; return [f.x + Math.sin(a) * d, 0.2 + 0.8 * v, f.z + Math.cos(a) * d]; };
            const u = (f.t * 1.1 + j / 15) % 1;
            line(...at(Math.max(0, u - 0.09)), ...at(u), 0.05, Math.min(1, u * 2) * on, 0.5, 0.28, 1, STREAK);
          }
        } else if (f.kind === WHIP) { // a bent limb, thick at the root, that whips out and is gone; a hook at its end
          const c = f.c, dx = f.x1 - f.x, dz = f.z1 - f.z, out = Math.min(1, p * 3.2), side = (f.seed > 3.14 ? 1 : -1) * (0.75 - 1.1 * p) * Math.min(1, Math.hypot(dx, dz) / 3), l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l, fade = Math.min(1, k * 2.2);
          const at = (u) => { const b = Math.sin(u * Math.PI) * side; return [f.x + dx * u + nx * b, f.r + (1.0 - f.r) * u + 0.35 * Math.sin(u * Math.PI), f.z + dz * u + nz * b]; };
          for (let j = 0; j < 8; j++) {
            const w = (0.1 - 0.009 * j) * fade, a = at((j / 8) * out), b = at(((j + 1.15) / 8) * out);
            line(...a, ...b, w * 1.5, fade, c.r * 0.35, c.g * 0.35, c.b * 0.35); // the flesh
            line(...a, ...b, w * 0.5, fade, c.r, c.g, c.b); // a lit seam down it
          }
          if (out >= 1 && p < 0.7) card(STAR, ...at(1), 0, 0, 0, 0.35 + 0.4 * p, c.r, c.g, c.b, k, f.roll);
        } else if (f.kind === JAWS) { // two rows of teeth across the view, from above and below, shut at p 0.35 and held
          const c = f.c, shut = Math.min(1, p / 0.35), gap = 0.95 * (1 - shut * shut), fade = Math.min(1, k * 2.4), a0 = aimF + Math.PI / 2, S = Math.sin(a0), C = Math.cos(a0);
          for (let j = 0; j < 7; j++) {
            const u = (j - 3) / 3, d = u * 0.85, x = f.x + S * d, z = f.z + C * d, arch = 0.34 * (1 - u * u), l = 0.4 - 0.1 * Math.abs(u);
            for (const s of [1, -1]) { const y = 1.05 + s * (gap + 0.06 * arch); line(x, y, z, x, y + s * (l + arch), z, 0.13 * fade, fade, c.r, c.g, c.b, STREAK); }
          }
          for (const s of [1, -1]) line(f.x - S * 0.95, 1.05 + s * (gap + 0.42), f.z - C * 0.95, f.x + S * 0.95, 1.05 + s * (gap + 0.42), f.z + C * 0.95, 0.07 * fade, fade, c.r * 0.5, c.g * 0.4, c.b * 0.4);
          if (shut >= 1 && p < 0.7) card(STAR, f.x, 1.05, f.z, 0, 0, 0, 0.9, c.r, c.g, c.b, 1 - (p - 0.35) / 0.35, f.roll);
        } else if (f.kind === JET) { // tongues of fire thrown out along the facing, widening, white hot at the nozzle and smoke at the end
          const S = Math.sin(f.x1), C = Math.cos(f.x1), wide = Math.tan((f.z1 * Math.PI) / 360);
          for (let j = 0; j < 11; j++) {
            const u = Math.min(1, p * 0.95 - 0.38 + ((j * 0.618 + f.roll) % 1) * 0.55); // some leave the nozzle later: no gap before the next breath
            if (u < 0.02) continue;
            const d = 0.75 + (f.r - 0.75) * u, a = (((j * 0.382 + f.roll) % 1) * 2 - 1) * wide * d * 0.75, hot = 1 - u;
            const x = f.x + S * d + C * a, z = f.z + C * d - S * a, y = 1.1 - 0.35 * u + 0.3 * u * (((j * 0.27 + f.roll) % 1) * 2 - 0.6);
            if (j % 4 === 3) card(FIRE, x - S * 0.45, y - 0.12, z - C * 0.45, x + S * 0.55, y + 0.25 * u, z + C * 0.55, 0.12 + 0.34 * u, 1, 0.13 + 0.16 * hot, 0.01 + 0.1 * hot, Math.min(1, k * 1.8), j * 0.9 + f.roll);
            else card(PUFF, x, y, z, 0, 0, 0, 0.13 + 0.44 * u, 0.3 + 1.15 * hot, 0.07 + 0.5 * hot * hot, 0.03 + 0.1 * hot * hot, Math.min(1, k * 1.4), j * 0.47 + f.roll);
          }
          if (p < 0.55) for (let j = 0; j < 3; j++) { // the white-hot core, one unbroken spear of fire
            const a = f.x1 + (((f.t * 7 + j * 0.37 + f.roll) % 1) - 0.5) * 0.16, l = f.r * (0.72 - 0.16 * j), S1 = Math.sin(a), C1 = Math.cos(a);
            line(f.x + S * 0.7, 1.1, f.z + C * 0.7, f.x + S1 * l, 1.0 + 0.12 * j, f.z + C1 * l, 0.17 + 0.05 * j, 1, 1, 0.3 - 0.06 * j, 0.03, STREAK);
          }
          if (p < 0.5) put(f.x + S * 0.8, 1.1, f.z + C * 0.8, 0.8, 0.5, 0.2, 0.9);
        } else if (f.kind === BLAZE) { // a pool of fire: tongues all over it, dying down at the end
          const on = Math.min(1, f.t * 6, (f.dur - f.t) * 1.6), n = CARDS_PER - 2;
          ring(f.x, f.z, f.r, 0.8 * on, 1, 0.4, 0.08);
          for (let j = 0; j < n; j++) {
            const a = j * 2.4 + f.seed, d = f.r * 0.95 * Math.sqrt((j + 0.5) / n), x = f.x + Math.sin(a) * d, z = f.z + Math.cos(a) * d, h = (0.55 + 0.55 * ((j * 0.618 + f.roll) % 1)) * (1.25 - (0.55 * d) / f.r) * (0.25 + 0.75 * on);
            card(FIRE, x, -0.03, z, x, h, z, 0.2 + 0.16 * h, 1, 0.09, 0.005, on, j * 1.1 + f.roll);
          }
          if (np < 9) put(f.x, 0.4, f.z, 0.5 * on, 0.2 * on, 0.04 * on, f.r * 1.6);
        } else if (f.kind === FLAME) { // a burning double of the hero, brighter as it is about to burst
          const on = Math.min(1, p * 12) * (0.75 + 0.35 * p);
          ring(f.x, f.z, 0.6 + 0.08 * Math.sin(f.t * 9), 0.9 * on, 1, 0.5, 0.15);
          for (let j = 0; j < 5; j++) {
            const a = f.seed + j * 1.26, d = j ? 0.24 : 0, h = (j ? 1.1 + 0.15 * (j % 3) : 1.9) * on;
            card(FIRE, f.x + Math.sin(a) * d, 0, f.z + Math.cos(a) * d, f.x + Math.sin(a) * d, h, f.z + Math.cos(a) * d, j ? 0.26 : 0.42, 1, 0.09, 0.005, 1, j * 1.3 + f.roll);
          }
          sparks(5, f.x, 0.5, f.z, 0.9, (f.t * 1.4) % 1, f.roll, null, 1, 0.25, 0.02, 0.025);
        } else if (f.kind === BURN) { // flames licking up the body, on every side of it
          const e = f.e, lit = Math.min(1, p * 15, k * 6);
          for (let j = 0; j < 4; j++) {
            const a = f.seed + j * 1.57, x = e.x + Math.sin(a) * 0.26, z = e.z + Math.cos(a) * 0.26, y = (e.y > 0 ? e.y : 0) + 0.35 + (j % 2) * 0.35;
            card(FIRE, x, y, z, x, y + 0.75, z, 0.24, 1, 0.09, 0.005, lit, j * 1.7 + f.roll);
          }
        } else if (f.kind === DUST) {
          for (let j = 0; j < PTS_PER; j++) {
            const a = f.seed + j * 1.26, u = 1 - k * k, d = 0.2 + u * 0.65;
            puff(f.x + Math.sin(a) * d, 0.12 + u * 0.22, f.z + Math.cos(a) * d, 0.13 + u * 0.2, k, DUST_TINT, 0.85 + 0.1 * (j % 3), j + f.roll);
          }
        } else if (f.kind === STEP) {
          for (let j = 0; j < 2; j++) puff(f.x + Math.sin(f.seed + j * 2.5) * (0.05 + 0.16 * p), 0.06 + 0.12 * p, f.z + Math.cos(f.seed + j * 2.5) * (0.05 + 0.16 * p), 0.06 + 0.1 * p, k * 0.9, DUST_TINT, 0.9, j + f.roll);
        } else if (f.kind === ARRIVE) { // light shooting up out of a closing ring
          const u = 1 - k * k;
          ring(f.x, f.z, Math.max(0.05, f.r * 1.9 * (1 - u)), 1.1 * k, 0.6, 0.45, 1);
          for (let j = 0; j < 6; j++) {
            const a = f.seed + j * 1.05, d = f.r * (1.1 - 0.5 * u), x = f.x + Math.sin(a) * d, z = f.z + Math.cos(a) * d, y = (0.6 + 0.25 * (j % 3)) * 2.4 * u;
            line(x, y * 0.35, z, x, y + 0.2, z, 0.05 * k + 0.01, k, 0.42, 0.26, 1, STREAK);
          }
        } else if (f.kind === SPIN) {
          const u = 1 - k * k; // fast out, slowing
          ring(f.x, f.z, Math.max(0.05, f.r * (0.35 + 0.65 * u)), 0.7 * k, 0.37, 0.96, 1);
          for (let j = 0; j < 7; j++) { // strokes chasing round the ring
            const a = f.seed + j * 0.9 + 2.2 * u, d = 0.4 + f.r * u * (0.75 + 0.2 * (j & 1)), y = 0.25 + 0.3 * (j % 4), b = a - 0.42;
            line(f.x + Math.sin(b) * d * 0.95, y, f.z + Math.cos(b) * d * 0.95, f.x + Math.sin(a) * d, y, f.z + Math.cos(a) * d, 0.05 * k + 0.01, Math.min(1, k * 1.5), 0.2, 0.85, 1, STREAK);
          }
        } else if (f.kind === ZAP) { // a ring, and forks of lightning running out to it
          const u = 1 - k * k;
          ring(f.x, f.z, Math.max(0.05, f.r * (0.3 + 0.7 * u)), 1.4 * k, 0.75, 0.9, 1);
          for (let j = 0; j < 6; j++) {
            const a = f.seed + j * 1.047, d = f.r * (0.3 + 0.7 * u), b = a + Math.random() * 0.5 - 0.25, x = f.x + Math.sin(b) * d * 0.55, z = f.z + Math.cos(b) * d * 0.55, y = 0.3 + Math.random() * 0.4;
            line(f.x, 0.7, f.z, x, y, z, 0.05 * k, k, 0.35, 0.7, 1); line(x, y, z, f.x + Math.sin(a) * d, 0.1, f.z + Math.cos(a) * d, 0.035 * k, k, 0.35, 0.7, 1);
          }
        } else if (f.kind === GLINT) {
          const s = Math.sin(Math.PI * Math.min(1, p * 1.6)); // flares quickly, then dims
          put(f.x, f.x1, f.z, 1.6 * s, 1.5 * s, 1.2 * s, (1.5 * s + 0.1) * f.r, 1);
        } else if (f.kind === STRIP) {
          const sx = f.x1 - f.x, sz = f.z1 - f.z, l2 = sx * sx + sz * sz || 1, n = Math.max(3, Math.min(12, Math.ceil(Math.sqrt(l2) / 0.38))), up = Math.min(1, p * 14, k * 4);
          for (let j = 0; j <= n; j++) {
            const u = j / n, side = (j % 2 ? 0.13 : -0.13) / Math.sqrt(l2), x = f.x + sx * u + sz * side, z = f.z + sz * u - sx * side;
            card(FIRE, x, 0, z, x, (0.65 + 0.3 * ((j * 7) % 4) / 3) * (0.3 + 0.7 * up), z, 0.27, 1, 0.09, 0.005, up, j * 0.9 + f.roll);
          }
          if (np < 9) put(f.x + sx * 0.5, 0.4, f.z + sz * 0.5, 0.35 * up, 0.12 * up, 0.02 * up, 2.4);
          const list = enemies.list();
          for (let j = 0; j < list.length; j++) {
            const e = list[j];
            if (!e.alive || e.flying) continue;
            const u = Math.max(0, Math.min(1, ((e.x - f.x) * sx + (e.z - f.z) * sz) / l2));
            if (Math.hypot(e.x - f.x - sx * u, e.z - f.z - sz * u) > 0.7 + e.radius) continue;
            e.stripAcc += 8 * simDt;
            if (e.stripAcc >= 4) { e.stripAcc -= 4; const by = enemies.by; enemies.by = f.by; enemies.damage(e, 4); enemies.by = by; }
          }
        } else if (f.kind === MOTES) {
          // Out and up from the chest, falling back as they fade; a flash at the core for the first moment.
          if (p < 0.25) put(f.x, 1.0, f.z, 0.6 * (1 - p * 4), 0.95 * (1 - p * 4), 1 * (1 - p * 4), 1.6);
          if (p < 0.6) for (let j = 0; j < 5; j++) { // the last of the body, as smoke
            const a = f.seed + j * 1.26, v = p / 0.6, u = 1 - (1 - v) * (1 - v);
            card(PUFF, f.x + Math.sin(a) * 0.5 * u, 0.2 + 0.18 * j + 0.5 * u, f.z + Math.cos(a) * 0.5 * u, 0, 0, 0, 0.2 + 0.2 * u, 0.13, 0.1, 0.2, 1 - v, j * 0.8 + f.roll);
          }
          for (let j = 0; j < f.r; j++) {
            const a = f.seed + j * 2.4, sp = 1.2 + ((j * 7) % 5) * 0.25, u = 1 - (1 - p) * (1 - p);
            put(f.x + Math.sin(a) * sp * u, 1.0 + 2.2 * p - 2.6 * p * p, f.z + Math.cos(a) * sp * u, 0.62 * k, 0.91 * k, 1 * k, 0.3);
          }
        } else if (f.kind === RING) {
          self.warning(f.x, f.z, f.r, p);
        } else if (f.kind === ARC) {
          // A jagged bolt at chest height; glow points on its joints, since lines are one pixel wide.
          let px = f.x, pz = f.z, py = 1.0;
          put(px, py, pz, 0.5 * k, 0.9 * k, 1 * k, 0.6);
          for (let j = 1; j <= SEGS; j++) {
            const u = j / SEGS, jit = j < SEGS ? 0.45 : 0;
            const x = f.x + (f.x1 - f.x) * u + (Math.random() - 0.5) * jit, z = f.z + (f.z1 - f.z) * u + (Math.random() - 0.5) * jit;
            const y = 1.0 + (Math.random() - 0.5) * jit;
            line(px, py, pz, x, y, z, 0.05 * k + 0.012, Math.min(1, 1.5 * k), 0.3, 0.75, 1);
            if (j === 2 || j === 4) line(x, y, z, x + Math.random() * 0.7 - 0.35, y + Math.random() * 0.6 - 0.2, z + Math.random() * 0.7 - 0.35, 0.03 * k, k, 0.3, 0.75, 1);
            if (j < SEGS) put(x, y, z, 0.4 * k, 0.8 * k, 1 * k, 0.3);
            px = x; py = y; pz = z;
          }
          put(f.x1, 1.0, f.z1, 0.6 * k, 1 * k, 1 * k, 1.1);
        }
      }

      let nd = 0;
      for (let i = nums.length - 1; i >= 0; i--) {
        const d = nums[i];
        d.t += dt;
        if (d.t >= 0.8) {
          nums[i] = nums[nums.length - 1];
          nums.pop();
          numPool.release(d);
          continue;
        }
        const digitsN = d.n >= 100 ? 3 : d.n >= 10 ? 2 : 1, count = digitsN + (d.heal === true ? 1 : 0), a = Math.min(1, (0.8 - d.t) * 4);
        for (let j = 0, v = d.n; j < count; j++, v = Math.floor(v / 10)) { // right to left; a heal is a plus and a heart
          N.position[nd * 3] = d.x; N.position[nd * 3 + 1] = 1.9 + d.t * 1.2; N.position[nd * 3 + 2] = d.z;
          if (d.heal === true) { N.color[nd * 3] = 1; N.color[nd * 3 + 1] = 0.22; N.color[nd * 3 + 2] = 0.28; }
          else if (d.heal) { N.color[nd * 3] = N.color[nd * 3 + 1] = N.color[nd * 3 + 2] = 0.6; }
          else { N.color[nd * 3] = 1; N.color[nd * 3 + 1] = 0.92; N.color[nd * 3 + 2] = 0.6; }
          N.size[nd] = 0.55; N.digit[nd] = d.heal === true ? 11 - j : v % 10; N.offset[nd] = (count - 1) / 2 - j; N.alpha[nd++] = a;
        }
      }

      for (const m of slashes) {
        if (!m.visible) continue;
        const u = m.userData;
        u.t += dt;
        if (u.t >= u.dur) { m.visible = false; continue; }
        const p = u.t / u.dur, s = u.r * (0.8 + 0.2 * p);
        m.scale.set(s, 1, s);
        m.material.uniforms.head.value = Math.min(1.75, p * 2.6); // the head sweeps through in the first ~40%, the tail follows it out
        m.material.uniforms.fade.value = 1 - p * p;
      }

      for (const m of ghosts) {
        if (!m.visible) continue;
        m.userData.t += dt;
        if (m.userData.t >= GHOST_LIFE) { m.visible = false; continue; }
        m.material.opacity = 0.5 * (1 - m.userData.t / GHOST_LIFE);
      }

      flush(pGeom, np); cards.end(); flush(dGeom, nd);
      lanes.count = nLane; nLane = 0;
      lanes.instanceMatrix.needsUpdate = lanes.instanceColor.needsUpdate = true;
      rings.count = nr; nr = np = 0;
      rings.instanceMatrix.needsUpdate = true;
      rings.instanceColor.needsUpdate = true;
    },
  };
  return self;
}
