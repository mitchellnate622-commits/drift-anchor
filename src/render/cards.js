import * as THREE from "three";

// Drawn effects: flames, smoke, streaks and bursts as small cards that face the camera, cut into flat tones like the
// rest of the picture. One instanced draw per createCards(). They cover what is behind them (premultiplied alpha), so
// they show on a bright wall as well as in a dark cave.
export const FIRE = 0, PUFF = 1, STREAK = 2, BOLT = 3, BURST = 4, EMBER = 5;
export const cardTime = { value: 0 }; // seconds; the renderer sets it, so flames hold still while the game is paused
export const PREMUL = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, transparent: true, depthWrite: false };

const NOISE = `
  float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y); }`;

const material = new THREE.ShaderMaterial({
  ...PREMUL, side: THREE.DoubleSide, uniforms: { time: cardTime },
  vertexShader: `
    uniform float time;
    attribute vec4 a, b, tint; attribute float seed; // a: from (or the middle), half width; b: to, kind; tint: colour, life
    varying vec2 vP; varying vec4 vTint; varying float vSeed, vKind;
    void main() {
      vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), p;
      vec2 q = vec2(position.x, position.y * 2.0 - 1.0);
      vP = position.xy; vTint = tint; vSeed = seed; vKind = b.w;
      if (b.w > 4.5) { // an ember on its way up for ever; b: how far it strays, how high it goes, how fast
        float u = fract(time * b.z + seed), t = seed * 40.0 + u * 5.0;
        p = a.xyz + vec3(sin(t) * b.x * (0.3 + u), u * b.y, cos(t * 1.3) * b.x * (0.3 + u)) + (right * q.x + up * q.y) * a.w * (1.0 - u * u);
        vP = q;
      } else if (b.w > 3.5 || (b.w > 0.5 && b.w < 1.5)) { p = a.xyz + (right * q.x + up * q.y) * a.w; vP = q; }
      else {
        vec3 d = b.xyz - a.xyz;
        if (b.w < 0.5) d = normalize(d + up * length(d) * 0.7) * length(d); // a flame seen from above leans up the picture
        vec3 side = cross(d, cameraPosition - a.xyz);
        p = a.xyz + d * position.y + side / max(1e-4, length(side)) * position.x * a.w;
      }
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }`,
  fragmentShader: `
    uniform float time;
    varying vec2 vP; varying vec4 vTint; varying float vSeed, vKind;
    ${NOISE}
    void main() {
      vec3 c = vTint.rgb, hot = mix(c, vec3(1.0, 0.95, 0.75), 0.85) * 1.5;
      float life = vTint.a, cover = 1.0, s = vSeed * 17.0;
      if (vKind < 0.5) { // a flame: three tones, licked upward by noise
        float y = vP.y, t = time * 1.7 + s, sway = (noise(vec2(s, y * 1.6 - t)) - 0.5) * 1.5 * y;
        float n = noise(vec2(vP.x * 1.7 + s, y * 2.6 - t * 1.6)) * 0.65 + noise(vec2(vP.x * 3.6 - s, y * 5.5 - t * 2.8)) * 0.35;
        float wide = 0.82 * sqrt(max(0.0, 1.0 - y)) * smoothstep(-0.25, 0.25, y), x = abs(vP.x + sway) / max(0.01, wide);
        float heat = (1.0 - x * x) * 0.95 - n * (0.35 + 0.75 * y) + 0.12 - (1.0 - life) * 1.1;
        if (heat < 0.02) discard;
        c = heat > 0.72 ? hot : heat > 0.34 ? mix(c, vec3(1.0, 0.5, 0.05), 0.6) * 1.1 : c * 0.9;
        cover = 0.85;
      } else if (vKind < 1.5) { // smoke: a ragged round in two tones, eaten away as it ages
        float r = length(vP), n = noise(vP * 2.1 + s) * 0.7 + noise(vP * 5.0 - s) * 0.3, edge = r + (n - 0.5) * 0.75;
        if (edge > 0.82 || n < (1.0 - life) * 0.85) discard;
        c *= vP.y + (n - 0.5) * 1.2 - vP.x * 0.4 > -0.05 ? 1.0 : 0.66;
        cover = 0.85;
      } else if (vKind < 3.5) { // a streak (2) thins to its tail; a bolt (3) is as wide all along
        float w = vKind < 2.5 ? sqrt(vP.y) * (1.0 - smoothstep(0.8, 1.0, vP.y)) : 1.0, x = abs(vP.x) / max(0.01, w);
        if (x > 1.0) discard;
        c = x < 0.45 ? hot : c;
        cover = life; c *= life;
      } else if (vKind < 4.5) { // a burst: uneven spikes round a white middle
        float t = atan(vP.y, vP.x) * 1.4324 + s, f = abs(fract(t) - 0.5) * 2.0, L = mix(0.5, 1.0, hash(vec2(mod(floor(t - s + 4.5), 9.0), floor(s * 3.0)))), r = length(vP) / (0.2 + L * 0.8 * f * f);
        if (r > 1.0 || length(vP) < (1.0 - life) * 0.7) discard;
        c = r < 0.55 ? hot : c;
      } else { // an ember
        float r = length(vP);
        if (r > 1.0) discard;
        c = r < 0.5 ? hot : c * 1.4;
      }
      gl_FragColor = vec4(c * (vKind < 1.5 ? cover : 1.0), cover);
    }`,
});

// add(...) up to cap cards, then end(): draws them until the next end(). A set that never changes needs only one.
export function createCards(cap) {
  const geom = new THREE.InstancedBufferGeometry(), attr = (name, size) => {
    const at = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size).setUsage(THREE.DynamicDrawUsage);
    geom.setAttribute(name, at);
    return at;
  };
  geom.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  geom.setIndex([0, 1, 2, 0, 2, 3]);
  const A = attr("a", 4), B = attr("b", 4), C = attr("tint", 4), S = attr("seed", 1), mesh = new THREE.Mesh(geom, material);
  geom.instanceCount = 0;
  mesh.frustumCulled = mesh.visible = false;
  mesh.renderOrder = 1; // over the walls and the glows
  let n = 0;
  return {
    mesh,
    // From (x, y, z) to (x1, y1, z1), w: half its width; puffs and bursts are round, about the first point.
    add(kind, x, y, z, x1, y1, z1, w, r, g, b, life = 1, seed = 0) {
      if (n >= cap) return;
      const i = n * 4;
      A.array[i] = x; A.array[i + 1] = y; A.array[i + 2] = z; A.array[i + 3] = w;
      B.array[i] = x1; B.array[i + 1] = y1; B.array[i + 2] = z1; B.array[i + 3] = kind;
      C.array[i] = r; C.array[i + 1] = g; C.array[i + 2] = b; C.array[i + 3] = life;
      S.array[n++] = seed;
    },
    get count() { return geom.instanceCount; },
    end() {
      geom.instanceCount = n;
      mesh.visible = n > 0;
      for (const at of n ? [A, B, C, S] : []) { at.clearUpdateRanges(); at.addUpdateRange(0, n * at.itemSize); at.needsUpdate = true; }
      n = 0;
    },
  };
}

// A fire that burns on by itself: tongues s metres high at (x, y, z), and embers off a big one.
export function addFire(cards, x, y, z, s, color) {
  const { r, g, b } = color, k = x * 1.7 + z * 2.3;
  if (s > 0.3) for (let i = 0; i < 3; i++) {
    const t = k + i * 2.1, dx = Math.sin(t) * 0.17 * s, dz = Math.cos(t) * 0.17 * s;
    cards.add(FIRE, x + dx, y - 0.05 * s, z + dz, x + dx * 1.3, y + (0.62 + 0.1 * i) * s, z + dz * 1.3, 0.2 * s, r, g * 0.72, b * 0.6, 1, Math.abs(t) % 7);
  }
  cards.add(FIRE, x, y - 0.06 * s, z, x, y + 1.1 * s, z, 0.33 * s, r, g, b, 1, Math.abs(k) % 5);
  if (s > 0.3) for (let i = 0; i < 7; i++) cards.add(EMBER, x, y + 0.4 * s, z, 0.24 * s, (1.3 + 0.12 * i) * s, 0.28 + 0.05 * (i % 3), 0.018, 1, 0.5, 0.12, 1, (i * 0.37 + Math.abs(k)) % 1);
}

// The whirl inside a portal: light spiralling into the dark.
export const swirlMaterial = (color) => new THREE.ShaderMaterial({
  uniforms: { time: cardTime, color: { value: new THREE.Color(color) } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: "varying vec2 vP; void main() { vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `uniform float time; uniform vec3 color; varying vec2 vP;
    ${NOISE}
    void main() {
      float r = length(vP), a = atan(vP.y, vP.x), n = noise(vec2(r * 5.0 + time * 0.9, sin(a) * 1.5 + 4.0)), arm = sin(a * 3.0 + 5.0 * log(r + 0.08) + time * 2.2 + n * 2.0) * 0.5 + 0.5;
      float i = arm * smoothstep(0.08, 0.75, r) + smoothstep(0.75, 1.0, r) * 0.5;
      vec3 c = i > 0.85 ? mix(color, vec3(1.0), 0.55) * 1.3 : i > 0.55 ? color * 0.8 : i > 0.3 ? color * 0.3 : color * 0.05;
      gl_FragColor = vec4(c, 0.96);
    }`,
});
