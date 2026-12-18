import * as THREE from "three";
import { createPool } from "../core/pool.js";

export const CAPS = {
  low: { projectiles: 60, effects: 40, numbers: 20 },
  medium: { projectiles: 120, effects: 80, numbers: 30 },
};

const SPARK = 0, BURN = 1, ARC = 2, RING = 3, STRIP = 4, MOTES = 5;
const MOTE_MAX = 12; // particles in one burst
const PTS_PER = 5, SEGS = 5, SLASHES = 4;
const pointScale = { value: 400 }; // drawing-buffer height / 2, set by resize()

// Additive round points, sized in world units: one draw call for every spark, flame and ember.
const glowMat = () => new THREE.ShaderMaterial({
  uniforms: { halfH: pointScale },
  vertexShader: `
    uniform float halfH;
    attribute vec3 color; attribute float size;
    varying vec3 vColor;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = min(256.0, size * projectionMatrix[1][1] * halfH / max(0.1, -mv.z));
      vColor = color;
    }`,
  fragmentShader: `
    varying vec3 vColor;
    void main() {
      float a = max(0.0, 1.0 - length(gl_PointCoord - 0.5) * 2.0);
      gl_FragColor = vec4(vColor * a * a, 1.0);
    }`,
  blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
});

function digitAtlas() {
  const c = document.createElement("canvas");
  c.width = 640; c.height = 64;
  const g = c.getContext("2d");
  g.font = "bold 54px system-ui, sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = 8; g.strokeStyle = "#1a0f14"; g.fillStyle = "#ffffff";
  for (let i = 0; i < 10; i++) { g.strokeText(i, i * 64 + 32, 34); g.fillText(i, i * 64 + 32, 34); }
  return new THREE.CanvasTexture(c);
}

// Damage digits as points into a 0-9 atlas, always drawn on top.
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
      vec4 t = texture2D(atlas, vec2((vDigit + gl_PointCoord.x) / 10.0, 1.0 - gl_PointCoord.y));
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
export function createFx(scene, caps) {
  const live = [], nums = [];
  const pool = createPool(caps.effects, () => ({ kind: 0, t: 0, dur: 0, x: 0, z: 0, x1: 0, z1: 0, r: 0, e: null, seed: 0 }));
  const numPool = createPool(caps.numbers, () => ({ x: 0, z: 0, n: 0, t: 0 }));

  const pGeom = new THREE.BufferGeometry(), P = attrs(pGeom, caps.effects * PTS_PER, [["position", 3], ["color", 3], ["size", 1]]);
  const points = new THREE.Points(pGeom, glowMat());
  const lGeom = new THREE.BufferGeometry(), L = attrs(lGeom, caps.effects * SEGS * 2, [["position", 3], ["color", 3]]);
  const lines = new THREE.LineSegments(lGeom, new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  const dGeom = new THREE.BufferGeometry(), N = attrs(dGeom, caps.numbers * 3, [["position", 3], ["color", 3], ["size", 1], ["digit", 1], ["offset", 1], ["alpha", 1]]);
  const digits = new THREE.Points(dGeom, digitMat());
  digits.renderOrder = 10;
  const rings = new THREE.InstancedMesh(
    new THREE.RingGeometry(0.9, 1, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }),
    caps.effects * 2,
  );
  rings.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(caps.effects * 6), 3);
  rings.count = 0;
  for (const o of [points, lines, digits, rings]) { o.frustumCulled = false; scene.add(o); }

  // Swing arcs: a few meshes reused round-robin, one geometry per arc width.
  const arcGeoms = new Map();
  const arcGeom = (deg) => {
    if (!arcGeoms.has(deg)) {
      const len = (Math.min(deg, 360) * Math.PI) / 180;
      arcGeoms.set(deg, new THREE.RingGeometry(0.3, 1, 24, 1, -Math.PI / 2 - len / 2, len).rotateX(-Math.PI / 2));
    }
    return arcGeoms.get(deg);
  };
  const slashes = [];
  for (let i = 0; i < SLASHES; i++) {
    const m = new THREE.Mesh(arcGeom(100), new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    m.visible = false;
    m.userData = { t: 0, dur: 0, r: 1, base: new THREE.Color() };
    scene.add(m);
    slashes.push(m);
  }
  let nextSlash = 0;

  const add = (kind, dur, x, z) => {
    const f = pool.acquire();
    if (!f) return null;
    f.kind = kind; f.t = 0; f.dur = dur; f.x = x; f.z = z; f.e = null; f.seed = Math.random() * 6.28;
    live.push(f);
    return f;
  };
  const tmp = new THREE.Color(), m4 = new THREE.Matrix4();
  let np = 0, nl = 0, nr = 0;
  const put = (x, y, z, r, g, b, s) => {
    if (np >= caps.effects * PTS_PER) return;
    P.position[np * 3] = x; P.position[np * 3 + 1] = y; P.position[np * 3 + 2] = z;
    P.color[np * 3] = r; P.color[np * 3 + 1] = g; P.color[np * 3 + 2] = b;
    P.size[np++] = s;
  };
  const ring = (x, z, s, k) => {
    rings.setMatrixAt(nr, m4.makeScale(s, 1, s).setPosition(x, 0.04, z));
    rings.setColorAt(nr++, tmp.setRGB(1 * k, 0.25 * k, 0.12 * k));
  };
  const vtx = (x, y, z, k) => {
    L.position[nl * 3] = x; L.position[nl * 3 + 1] = y; L.position[nl * 3 + 2] = z;
    L.color[nl * 3] = 0.55 * k; L.color[nl * 3 + 1] = 0.95 * k; L.color[nl * 3 + 2] = 1 * k;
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
    hitSpark(x, z) { add(SPARK, 0.3, x, z); },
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
      rings.count = 0;
      flush(pGeom, 0); flush(lGeom, 0); flush(dGeom, 0);
    },
    damageNumber(x, z, n) {
      const d = numPool.acquire();
      if (!d) return;
      d.x = x + (Math.random() - 0.5) * 0.6; d.z = z + (Math.random() - 0.5) * 0.6; d.n = Math.min(999, Math.max(0, Math.round(n))); d.t = 0;
      nums.push(d);
    },
    burn(enemy) {
      if (enemy.burnFx && enemy.burnFx.e === enemy) { enemy.burnFx.t = 0; return; } // refresh, don't stack
      const f = add(BURN, 3, enemy.x, enemy.z);
      if (f) { f.e = enemy; enemy.burnFx = f; }
    },
    arc(from, to) {
      const f = add(ARC, 0.22, from.x, from.z);
      if (f) { f.x1 = to.x; f.z1 = to.z; }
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
    slash(x, z, facing, range, arcDeg, color, dur = 0.2) {
      const m = slashes[nextSlash];
      nextSlash = (nextSlash + 1) % SLASHES;
      m.geometry = arcGeom(arcDeg);
      m.position.set(x, 1.0, z);
      m.rotation.y = facing;
      Object.assign(m.userData, { t: 0, dur, r: range });
      m.userData.base.set(color);
      m.visible = true;
    },
    // enemies: the enemies system (fire strips hurt through enemies.damage).
    update(dt, enemies) {
      np = nl = nr = 0;
      for (let i = live.length - 1; i >= 0; i--) {
        const f = live[i];
        f.t += dt;
        const p = f.t / f.dur, k = 1 - p;
        if (p >= 1 || (f.kind === BURN && !f.e.alive)) {
          if (f.kind === BURN) f.e.burnFx = null;
          live[i] = live[live.length - 1];
          live.pop();
          pool.release(f);
          continue;
        }
        if (f.kind === SPARK) {
          put(f.x, 1.1, f.z, 1 * k, 0.9 * k, 0.6 * k, 1.4 * k + 0.2);
          for (let j = 0; j < 4; j++) {
            const a = f.seed + j * 1.57, d = 0.2 + p * 0.9;
            put(f.x + Math.sin(a) * d, 1.1 + p * (0.6 - j * 0.3), f.z + Math.cos(a) * d, 1 * k, 0.55 * k, 0.15 * k, 0.35);
          }
        } else if (f.kind === BURN) {
          const e = f.e;
          for (let j = 0; j < 2; j++) {
            const fl = 0.6 + 0.4 * Math.sin(f.t * 14 + j * 2 + f.seed);
            put(e.x + (j ? 0.18 : -0.18), 0.5 + j * 0.6 + fl * 0.2, e.z, 1 * fl, 0.45 * fl, 0.1 * fl, 0.7);
          }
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
            e.stripAcc += 8 * dt;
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
          ring(f.x, f.z, f.r, 0.9);
          ring(f.x, f.z, Math.max(0.05, f.r * p), 0.45 + 0.4 * p);
        } else if (f.kind === ARC) {
          let px = f.x, pz = f.z, py = 1.2;
          for (let j = 1; j <= SEGS; j++) {
            const u = j / SEGS, jit = j < SEGS ? 0.35 : 0;
            const x = f.x + (f.x1 - f.x) * u + (Math.random() - 0.5) * jit, z = f.z + (f.z1 - f.z) * u + (Math.random() - 0.5) * jit;
            const y = 1.2 + (Math.random() - 0.5) * jit;
            vtx(px, py, pz, k); vtx(x, y, z, k);
            px = x; py = y; pz = z;
          }
          put(f.x1, 1.2, f.z1, 0.5 * k, 0.9 * k, 1 * k, 0.8);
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
        const count = d.n >= 100 ? 3 : d.n >= 10 ? 2 : 1, a = Math.min(1, (0.8 - d.t) * 4);
        for (let j = 0, v = d.n; j < count; j++, v = Math.floor(v / 10)) {
          N.position[nd * 3] = d.x; N.position[nd * 3 + 1] = 1.9 + d.t * 1.2; N.position[nd * 3 + 2] = d.z;
          N.color[nd * 3] = 1; N.color[nd * 3 + 1] = 0.92; N.color[nd * 3 + 2] = 0.6;
          N.size[nd] = 0.55; N.digit[nd] = v % 10; N.offset[nd] = (count - 1) / 2 - j; N.alpha[nd++] = a;
        }
      }

      for (const m of slashes) {
        if (!m.visible) continue;
        const u = m.userData;
        u.t += dt;
        if (u.t >= u.dur) { m.visible = false; continue; }
        const p = u.t / u.dur, s = u.r * (0.75 + 0.25 * p);
        m.scale.set(s, 1, s);
        m.material.color.copy(u.base).multiplyScalar(1 - p * p);
      }

      flush(pGeom, np); flush(lGeom, nl); flush(dGeom, nd);
      rings.count = nr;
      rings.instanceMatrix.needsUpdate = true;
      rings.instanceColor.needsUpdate = true;
    },
  };
  return self;
}
