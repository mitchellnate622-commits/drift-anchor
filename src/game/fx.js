import * as THREE from "three";
import { createPool } from "../core/pool.js";

const RED = [1, 0.25, 0.12], DANGER = [...RED]; // the warning rings' colour; a world whose floor is red sets its own
export function setDanger(rgb = RED) { DANGER.splice(0, 3, ...rgb); }
export const CAPS = {
  low: { projectiles: 60, effects: 40, numbers: 20 },
  medium: { projectiles: 120, effects: 80, numbers: 30 },
};

const SPARK = 0, BURN = 1, ARC = 2, RING = 3, STRIP = 4, MOTES = 5, DUST = 6, SPIN = 7, GLINT = 8, BOW = 9, ZAP = 10;
// The heroes' own: a rifle tracer, a backstab mark, a punch's shock ring, Arrow Rain's volley, a smoke puff.
const TRACER = 11, MARK = 12, PUNCH = 13, RAIN = 14, SMOKE = 15, BOOM = 16, FROST = 17, WELL = 18, FLAME = 19, BEAM = 20;
const MOTE_MAX = 12; // particles in one burst
const PTS_PER = 5, SEGS = 5, SLASHES = 4, SPIN_SPARKS = 16;
// Blade trail: one ribbon of TRAIL_N segments; a sample lives TRAIL_LIFE s, the ribbon fades over TRAIL_FADE s after end().
const TRAIL_N = 24, TRAIL_LIFE = 0.3, TRAIL_FADE = 0.15, GHOSTS = 3, GHOST_LIFE = 0.25;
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
  c.width = 704; c.height = 64; // 0-9, then "+" (heals)
  const g = c.getContext("2d");
  g.font = "bold 54px system-ui, sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = 8; g.strokeStyle = "#1a0f14"; g.fillStyle = "#ffffff";
  for (let i = 0; i < 11; i++) { const t = i < 10 ? i : "+"; g.strokeText(t, i * 64 + 32, 34); g.fillText(t, i * 64 + 32, 34); }
  return new THREE.CanvasTexture(c);
}

// Damage digits as points into a 0-9 (and "+") atlas, always drawn on top.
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
      vec4 t = texture2D(atlas, vec2((vDigit + gl_PointCoord.x) / 11.0, 1.0 - gl_PointCoord.y));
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
  const pool = createPool(caps.effects, () => ({ kind: 0, t: 0, dur: 0, x: 0, z: 0, x1: 0, z1: 0, r: 0, e: null, seed: 0, aim: false, c: new THREE.Color() }));
  const numPool = createPool(caps.numbers, () => ({ x: 0, z: 0, n: 0, t: 0, heal: false }));
  const num = (x, z, n, heal) => {
    const d = numPool.acquire();
    if (!d) return;
    d.x = x + (Math.random() - 0.5) * 0.6; d.z = z + (Math.random() - 0.5) * 0.6; d.n = Math.min(999, Math.max(0, Math.round(n))); d.t = 0; d.heal = heal;
    nums.push(d);
  };

  const pGeom = new THREE.BufferGeometry(), P = attrs(pGeom, caps.effects * PTS_PER, [["position", 3], ["color", 3], ["size", 1], ["shape", 1]]);
  const points = new THREE.Points(pGeom, glowMat());
  const lGeom = new THREE.BufferGeometry(), L = attrs(lGeom, caps.effects * SEGS * 2, [["position", 3], ["color", 3]]);
  const lines = new THREE.LineSegments(lGeom, new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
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
  for (const o of [points, lines, digits, rings, lanes]) { o.frustumCulled = false; scene.add(o); }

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
      void main() {
        float behind = head - vAw.x;
        if (behind < 0.0) discard;
        float tail = clamp(1.0 - behind / 0.75, 0.0, 1.0), edge = pow(vAw.y, 3.0);
        float i = tail * tail * (0.3 + 0.7 * edge) * fade;
        gl_FragColor = vec4(mix(color, vec3(1.0), 0.6 * pow(tail, 6.0) * edge) * i, 1.0);
      }`,
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide,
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
  let aimF = 0, aimT = -1, clock = 0;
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
      P0.copyWithin(6, 0, TRAIL_N * 6); ages.copyWithin(1, 0, TRAIL_N);
      P0[0] = tip.x; P0[1] = tip.y; P0[2] = tip.z;
      P0[3] = tip.x + (hilt.x - tip.x) * tWidth; P0[4] = tip.y + (hilt.y - tip.y) * tWidth; P0[5] = tip.z + (hilt.z - tip.z) * tWidth;
      ages[0] = 0;
      tCount = Math.min(TRAIL_N + 1, tCount + 1);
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
    const f = pool.acquire();
    if (!f) return null;
    f.kind = kind; f.t = 0; f.dur = dur; f.x = x; f.z = z; f.e = null; f.seed = Math.random() * 6.28; f.aim = false;
    live.push(f);
    return f;
  };
  const tmp = new THREE.Color(), m4 = new THREE.Matrix4();
  let np = 0, nl = 0, nr = 0;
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
  const vtx = (x, y, z, k, r = 0.55, g = 0.95, b = 1) => {
    L.position[nl * 3] = x; L.position[nl * 3 + 1] = y; L.position[nl * 3 + 2] = z;
    L.color[nl * 3] = r * k; L.color[nl * 3 + 1] = g * k; L.color[nl * 3 + 2] = b * k;
    nl++;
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
    smoke(x, z) { add(SMOKE, 0.5, x, z); }, // a puff of violet smoke (Shadow Flurry, the rocket's launch)
    // An explosion r metres wide: a white flash, a ball of fire, sparks flung out and a scorched ring.
    boom(x, z, r) { const f = add(BOOM, 0.6, x, z); if (f) f.r = r; self.dust(x, z); },
    frost(x, z) { add(FROST, 0.5, x, z); }, // ice motes sinking round a slowed enemy
    // Gravity Well: a ring and motes spiralling into its middle for t s.
    well(x, z, r, t) { const f = add(WELL, t, x, z); if (f) f.r = r; },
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
    dust(x, z) { add(DUST, 0.45, x, z); },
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
      flush(pGeom, 0); flush(lGeom, 0); flush(dGeom, 0);
    },
    damageNumber(x, z, n, grey = false) { num(x, z, n, grey ? "grey" : false); }, // grey: a hit the target's armour mostly turned
    healNumber(x, z, n) { num(x, z, n, true); }, // a green "+N" over the hero (Leech Thread)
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
    // Like lanes, these last one frame. Write them first so even a full spark pool can't hide a warning.
    elite(x, z, r, color) {
      tmp.set(color);
      ring(x, z, r, 1, tmp.r, tmp.g, tmp.b);
    },
    boundary(r) {
      // The ring's inner edge is the safe radius. Shade the dangerous side out to the corners.
      for (let s = r; s < 11; s /= 0.9) ring(0, 0, s / 0.9, s === r ? 0.85 : 0.13);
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
      if (f) { f.x1 = x1; f.z1 = z1; }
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
      nl = 0;
      clock += dt;
      trailUpdate(simDt);
      for (let i = live.length - 1; i >= 0; i--) {
        const f = live[i];
        if (f.kind === BOW) { // one frame only
          const k = f.r, dx = f.x1 - f.x, dz = f.z1 - f.z;
          vtx(f.x, 1.25, f.z, k, 1, 0.3, 0.2); vtx(f.x1, 1.0, f.z1, k, 1, 0.3, 0.2);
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
        if (f.kind === SPARK) {
          const s = f.r;
          put(f.x, 1.1, f.z, 1 * k, 0.9 * k, 0.6 * k, (1.4 * k + 0.2) * s);
          for (let j = 0; j < 4; j++) { // thrown on through the enemy in a fan along the attack, else all round
            const a = f.aim ? f.seed + (j - 1.5) * 0.35 : f.seed + j * 1.57, d = (0.2 + p * (f.aim ? 1.4 : 0.9)) * s;
            put(f.x + Math.sin(a) * d, 1.1 + p * (0.6 - j * 0.3) * s, f.z + Math.cos(a) * d, 1 * k, 0.55 * k, 0.15 * k, 0.35 * s);
          }
        } else if (f.kind === TRACER) { // a line that fades from the muzzle end, a star at the muzzle
          const c = f.c, dx = f.x1 - f.x, dz = f.z1 - f.z;
          vtx(f.x, f.r, f.z, 1.6 * k, c.r, c.g, c.b); vtx(f.x1, f.r, f.z1, 0.6 * k, c.r, c.g, c.b);
          for (let j = 1; j <= 3; j++) { const u = (j / 4) * (0.4 + 0.6 * p); put(f.x + dx * u, f.r, f.z + dz * u, c.r * k, c.g * k, c.b * k, 0.18); }
          if (p < 0.5) put(f.x, f.r, f.z, 1.6 * (1 - p * 2), 1.3 * (1 - p * 2), 0.9 * (1 - p * 2), 0.9, 1);
        } else if (f.kind === BEAM) { // a white core in the hero's light, thinning as it dies
          const c = f.c, dx = f.x1 - f.x, dz = f.z1 - f.z, n = Math.min(28, Math.ceil(Math.hypot(dx, dz) / 0.45)), w = k * k;
          for (let j = 0; j <= n; j++) { const u = j / n, x = f.x + dx * u, z = f.z + dz * u; put(x, 1.3, z, c.r * w, c.g * w, c.b * w, 1.1 * w + 0.15); if (j % 2) put(x, 1.3, z, w, w, w, 0.45 * w); }
          for (const o of [-0.05, 0.05]) { vtx(f.x, 1.3 + o, f.z, 1.6 * w, c.r, c.g, c.b); vtx(f.x1, 1.3 + o, f.z1, 1.6 * w, c.r, c.g, c.b); }
        } else if (f.kind === MARK) { // a red cross, growing a little as it fades
          const s = 0.25 + 0.1 * p;
          vtx(f.x - s, 1.5 + s, f.z, 1.6 * k, 1, 0.15, 0.2); vtx(f.x + s, 1.5 - s, f.z, 1.6 * k, 1, 0.15, 0.2);
          vtx(f.x + s, 1.5 + s, f.z, 1.6 * k, 1, 0.15, 0.2); vtx(f.x - s, 1.5 - s, f.z, 1.6 * k, 1, 0.15, 0.2);
          put(f.x, 1.5, f.z, 1.4 * k, 0.2 * k, 0.25 * k, 0.6, 1);
        } else if (f.kind === PUNCH) { // five points flung out in a ring at fist height, facing the hero
          const a0 = aimF + Math.PI / 2, d = 0.15 + 0.45 * Math.sqrt(p);
          for (let j = 0; j < PTS_PER; j++) {
            const a = (j / PTS_PER) * Math.PI * 2 + f.seed;
            put(f.x + Math.sin(a0) * Math.cos(a) * d, 1.15 + Math.sin(a) * d, f.z + Math.cos(a0) * Math.cos(a) * d, 0.6 * k, 1 * k, 0.75 * k, 0.28);
          }
        } else if (f.kind === RAIN) { // the landing ring, and arrows falling into it until they land
          const land = Math.min(1, f.t / f.x1);
          ring(f.x, f.z, f.r, 0.8 * (1 - p * p), 1, 0.7, 0.3);
          for (let j = 0; j < PTS_PER; j++) {
            const a = f.seed + j * 2.4, rr = f.r * (0.2 + 0.16 * j), x = f.x + Math.sin(a) * rr, z = f.z + Math.cos(a) * rr;
            const y = 5 * (1 - land) + 0.1 + (j % 2) * 0.6 * (1 - land);
            vtx(x, y + 0.7, z, 0.5 * k, 1, 0.75, 0.35); vtx(x, y, z, 1.5 * k, 1, 0.8, 0.45);
            put(x, y, z, 1.2 * k, 0.8 * k, 0.4 * k, land < 1 ? 0.25 : 0.6 * k);
          }
        } else if (f.kind === SMOKE) {
          for (let j = 0; j < PTS_PER; j++) {
            const a = f.seed + j * 1.26, d = 0.2 + p * 0.7;
            put(f.x + Math.sin(a) * d, 0.5 + j * 0.25 + p * 0.5, f.z + Math.cos(a) * d, 0.45 * k, 0.3 * k, 0.6 * k, 0.9 + p * 0.8);
          }
        } else if (f.kind === BOOM) {
          const u = 1 - k * k * k, R = f.r;
          ring(f.x, f.z, Math.max(0.05, R * u), 1.6 * k, 1, 0.55, 0.2);
          if (p < 0.3) put(f.x, 0.9, f.z, 1.6 * (1 - p / 0.3), 1.4 * (1 - p / 0.3), 1.1 * (1 - p / 0.3), R * 1.5);
          for (let j = 0; j < SPIN_SPARKS - 1; j++) {
            const a = f.seed + j * 2.4, core = j < 7, d = R * u * (core ? 0.15 + 0.07 * j : 0.5 + 0.06 * (j - 7)), y = 0.5 + (core ? (j % 3) * 0.5 + p * 1.4 : 1.6 * p + (j % 4) * 0.35 - 2.4 * p * p);
            const h = core ? k * k : k;
            put(f.x + Math.sin(a) * d, Math.max(0.05, y), f.z + Math.cos(a) * d, 1.3 * h, (core ? 0.5 : 0.75) * h, (core ? 0.12 : 0.3) * h, core ? R * 0.55 * (0.7 + 0.5 * p) : 0.32);
          }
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
          for (let j = 0; j < SPIN_SPARKS - 1; j++) {
            const u = (f.t * 1.1 + j / 15) % 1, d = R * (1 - u) * (1 - u), a = f.seed + j * 2.4 + u * 5;
            put(f.x + Math.sin(a) * d, 0.2 + 0.8 * u, f.z + Math.cos(a) * d, 0.7 * u * on, 0.45 * u * on, 1.1 * u * on, 0.4);
          }
        } else if (f.kind === FLAME) { // a burning double of the hero, brighter as it is about to burst
          const on = Math.min(1, p * 12) * (0.75 + 0.35 * p);
          ring(f.x, f.z, 0.6 + 0.08 * Math.sin(f.t * 9), 0.9 * on, 1, 0.5, 0.15);
          for (let j = 0; j < 12; j++) {
            const u = (f.t * 0.9 + j / 12) % 1, a = f.seed + j * 2.4 + f.t * 2, d = 0.32 * (1 - u);
            put(f.x + Math.sin(a) * d, 0.15 + 1.7 * u, f.z + Math.cos(a) * d, 1.3 * on * (1 - u * 0.5), 0.6 * on * (1 - u), 0.12 * on, 0.75 * (1 - u) + 0.2);
          }
        } else if (f.kind === BURN) {
          // Three flames licking up the body, circling it so they show from any side.
          const e = f.e;
          for (let j = 0; j < 3; j++) {
            const fl = 0.65 + 0.35 * Math.sin(f.t * 14 + j * 2.1 + f.seed), a = f.seed + j * 2.1 + f.t * 3;
            put(e.x + Math.sin(a) * 0.28, 0.75 + j * 0.3 + fl * 0.15, e.z + Math.cos(a) * 0.28, 1.3 * fl, 0.6 * fl, 0.12 * fl, 0.95 - j * 0.15);
          }
        } else if (f.kind === DUST) {
          for (let j = 0; j < PTS_PER; j++) {
            const a = f.seed + j * 1.26, d = 0.25 + p * 0.6;
            put(f.x + Math.sin(a) * d, 0.12 + p * 0.35, f.z + Math.cos(a) * d, 0.35 * k, 0.5 * k, 0.55 * k, 0.4 + p * 0.6);
          }
        } else if (f.kind === SPIN) {
          const u = 1 - k * k; // fast out, slowing
          ring(f.x, f.z, Math.max(0.05, f.r * (0.35 + 0.65 * u)), 1.2 * k, 0.37, 0.96, 1);
          ring(f.x, f.z, f.r, 0.5 * k, 0.37, 0.96, 1);
          for (let j = 0; j < SPIN_SPARKS; j++) {
            const a = f.seed + (j * Math.PI * 2) / SPIN_SPARKS, d = 0.4 + f.r * u * (0.8 + 0.2 * (j & 1));
            put(f.x + Math.sin(a) * d, 1.0 + 0.5 * p - 1.2 * p * p, f.z + Math.cos(a) * d, 0.7 * k, 1 * k, 1 * k, 0.35);
          }
        } else if (f.kind === ZAP) {
          ring(f.x, f.z, Math.max(0.05, f.r * (0.3 + 0.7 * (1 - k * k))), 1.4 * k, 0.75, 0.9, 1);
        } else if (f.kind === GLINT) {
          const s = Math.sin(Math.PI * Math.min(1, p * 1.6)); // flares quickly, then dims
          put(f.x, f.x1, f.z, 1.6 * s, 1.5 * s, 1.2 * s, (1.5 * s + 0.1) * f.r, 1);
        } else if (f.kind === STRIP) {
          for (let j = 0; j < PTS_PER; j++) {
            const u = j / (PTS_PER - 1), fl = (0.6 + 0.4 * Math.sin(f.t * 12 + j * 1.7)) * Math.min(1, k * 3);
            put(f.x + (f.x1 - f.x) * u, 0.3, f.z + (f.z1 - f.z) * u, 1 * fl, 0.4 * fl, 0.08 * fl, 1.1);
          }
          const sx = f.x1 - f.x, sz = f.z1 - f.z, l2 = sx * sx + sz * sz || 1;
          const list = enemies.list();
          for (let j = 0; j < list.length; j++) {
            const e = list[j];
            if (!e.alive || e.flying) continue;
            const u = Math.max(0, Math.min(1, ((e.x - f.x) * sx + (e.z - f.z) * sz) / l2));
            if (Math.hypot(e.x - f.x - sx * u, e.z - f.z - sz * u) > 0.7 + e.radius) continue;
            e.stripAcc += 8 * simDt;
            if (e.stripAcc >= 4) { e.stripAcc -= 4; enemies.damage(e, 4); }
          }
        } else if (f.kind === MOTES) {
          // Out and up from the chest, falling back as they fade; a flash at the core for the first moment.
          if (p < 0.25) put(f.x, 1.0, f.z, 0.6 * (1 - p * 4), 0.95 * (1 - p * 4), 1 * (1 - p * 4), 1.6);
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
            vtx(px, py, pz, 1.4 * k); vtx(x, y, z, 1.4 * k);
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
        for (let j = 0, v = d.n; j < count; j++, v = Math.floor(v / 10)) { // right to left; a heal ends with its "+"
          N.position[nd * 3] = d.x; N.position[nd * 3 + 1] = 1.9 + d.t * 1.2; N.position[nd * 3 + 2] = d.z;
          if (d.heal === true) { N.color[nd * 3] = 0.45; N.color[nd * 3 + 1] = 1; N.color[nd * 3 + 2] = 0.55; }
          else if (d.heal) { N.color[nd * 3] = N.color[nd * 3 + 1] = N.color[nd * 3 + 2] = 0.6; }
          else { N.color[nd * 3] = 1; N.color[nd * 3 + 1] = 0.92; N.color[nd * 3 + 2] = 0.6; }
          N.size[nd] = 0.55; N.digit[nd] = j < digitsN ? v % 10 : 10; N.offset[nd] = (count - 1) / 2 - j; N.alpha[nd++] = a;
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

      flush(pGeom, np); flush(lGeom, nl); flush(dGeom, nd);
      lanes.count = nLane; nLane = 0;
      lanes.instanceMatrix.needsUpdate = lanes.instanceColor.needsUpdate = true;
      rings.count = nr; nr = np = 0;
      rings.instanceMatrix.needsUpdate = true;
      rings.instanceColor.needsUpdate = true;
    },
  };
  return self;
}
