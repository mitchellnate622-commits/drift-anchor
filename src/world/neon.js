import * as THREE from "three";
import { place, mergeGeometries } from "./merge.js";
import { Box, Cyl } from "./room.js";
import { glowSprite } from "./models.js";

const PINK = "#ff2f8e", CYAN = "#2fe0ff", YELLOW = "#ffd83a", VIOLET = "#a04bff";
const NEONS = [PINK, CYAN, YELLOW, VIOLET];
const AT = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }; // each doorway's way out
const hex = (c) => new THREE.Color(c);

// Coloured pieces merged into one mesh (one draw each): lights is everything that glows, towers the buildings.
const pieces = () => ({ gs: [], cs: [], add(c, g) { this.gs.push(g); this.cs.push(c && hex(c)); } });
let mats = null;
function materials() {
  if (mats) return mats;
  const lit = new THREE.MeshBasicMaterial({ vertexColors: true });
  // Tower walls: rows of windows worked out from where on the wall a pixel is, a few of them lit. Their feet fade into haze.
  const tower = new THREE.MeshBasicMaterial({ vertexColors: true });
  tower.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt, vSide;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position; vSide = normal;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
      varying vec3 vAt, vSide;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
      if (abs(vSide.y) < 0.5) {
        vec2 q = vec2(abs(vSide.x) > 0.5 ? vAt.z : vAt.x, vAt.y) / vec2(0.62, 0.95), c = floor(q), f = fract(q);
        float side = floor(vAt.x * 0.21 + 7.0) + floor(vAt.z * 0.17) * 3.0, h = hash(c + side), soft = clamp(1.2 - max(fwidth(q.x), fwidth(q.y)), 0.0, 1.0);
        float on = step(0.7, h) * step(0.18, f.x) * step(f.x, 0.82) * step(0.25, f.y) * step(f.y, 0.75);
        vec3 w = h > 0.96 ? vec3(1.0, 0.12, 0.5) : h > 0.9 ? vec3(0.1, 0.7, 1.0) : vec3(1.0, 0.62, 0.28) * (0.35 + 0.5 * hash(c.yx + side));
        diffuseColor.rgb += w * mix(0.12, on, soft);
        diffuseColor.rgb += vec3(0.20, 0.05, 0.24) * exp(-max(0.0, vAt.y) * 0.35);
      }`);
  };
  const haze = new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false });
  const holo = haze.clone(); // see-through, from both sides
  holo.side = THREE.DoubleSide;
  return (mats = { lit, tower, haze, holo, sign: null, fall: null });
}
function plant(parent, p, mat) {
  if (!p.gs.length) return;
  const m = new THREE.Mesh(mergeGeometries(p.gs, p.cs), mat);
  for (const g of p.gs) g.dispose();
  parent.add(m);
}
// A pool of light on the wet street: bright in the middle, gone at the rim.
function pool(p, x, z, r, color, k = 0.35, stretch = 1, turn = 0) {
  const g = new THREE.CircleGeometry(r, 18), c = hex(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  a.set([c.r * k, c.g * k, c.b * k]); // vertex 0 is the middle; the rim stays black (it only adds light)
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  p.add(null, place(g, x, 0.03, z, -Math.PI / 2, 0, turn, 1, stretch, 1));
}

// Shop signs: one texture of made-up shop names, a quad each.
const WORDS = ["NOODLES", "CHROME", "HOTEL 0", "ARCADE", "RIFT BAR", "REPAIRS", "24 H", "SYNTH"];
function signMaterial() {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 1024;
  const g = c.getContext("2d");
  g.textAlign = "center"; g.textBaseline = "middle";
  WORDS.forEach((w, i) => {
    const y = i * 128, col = NEONS[i % 4];
    g.fillStyle = "#0b0a16"; g.fillRect(0, y, 512, 128);
    g.strokeStyle = g.fillStyle = g.shadowColor = col; g.lineWidth = 7; g.shadowBlur = 16;
    g.strokeRect(12, y + 12, 488, 104);
    g.font = `800 ${w.length > 7 ? 74 : 84}px system-ui, sans-serif`;
    g.fillText(w, 256, y + 68, 450);
    g.shadowBlur = 0;
  });
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide });
}
// list: [x, y, z, width, turn about y, roll, word]
function signs(parent, list) {
  const pos = [], uv = [], idx = [], v = new THREE.Vector3(), e = new THREE.Euler();
  list.forEach(([x, y, z, w, ry, rz, word], i) => {
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      v.set((a * w) / 2, (b * w) / 8, 0).applyEuler(e.set(0, ry, rz, "YXZ"));
      pos.push(x + v.x, y + v.y, z + v.z);
      uv.push((a + 1) / 2, 1 - (word + (1 - b) / 2) / WORDS.length);
    }
    idx.push(...[0, 1, 2, 0, 2, 3].map((k) => k + i * 4));
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)).setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)).setIndex(idx);
  const M = materials();
  parent.add(new THREE.Mesh(g, (M.sign ??= signMaterial())));
}
// Rain in short streaks, and lights of traffic passing high up between the towers: one cloud of lines, moved in its shader.
function rain(rng) {
  const N = 170, CARS = 26, pos = [], end = [], kind = [], col = [], c = new THREE.Color();
  for (let i = 0; i < N + CARS; i++) {
    const car = i >= N, x = (rng.next() * 2 - 1) * (car ? 40 : 12), y = car ? 9 + rng.next() * 7 : rng.next() * 8, z = car ? (rng.next() < 0.5 ? -1 : 1) * (13 + rng.next() * 9) : (rng.next() * 2 - 1) * 10;
    c.set(car ? (i % 2 ? "#ffdfb0" : "#ff3048") : "#8fa8e0").multiplyScalar(car ? 1 : 0.32);
    for (const e of [0, 1]) { pos.push(x, y, z); end.push(e); kind.push(car ? (i % 2 ? 1 : -1) * (5 + rng.next() * 0.001) : 0); col.push(c.r, c.g, c.b); }
  }
  const M = materials();
  M.fall ??= new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float t; attribute float tip, car; attribute vec3 color; varying vec3 c;
      void main() { vec3 p = position; c = color * (1.0 - tip * 0.8);
        if (car != 0.0) p.x = mod(p.x + t * car + 40.0, 80.0) - 40.0 - sign(car) * tip * 0.9;
        else { p.y = mod(p.y - t * 11.0, 8.0) + tip * 0.45; p.x += tip * 0.04; }
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: "varying vec3 c; void main() { gl_FragColor = vec4(c, 1.0); }",
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)).setAttribute("tip", new THREE.Float32BufferAttribute(end, 1)).setAttribute("car", new THREE.Float32BufferAttribute(kind, 1)).setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.LineSegments(g, M.fall);
  m.frustumCulled = false;
  m.onBeforeRender = () => { M.fall.uniforms.t.value = (performance.now() / 1000) % 1000; };
  return m;
}

export const NEON = {
  id: "neon",
  name: "The Neon Sprawl",
  style: "scifi",
  open: true, // a street corner under the towers: low barriers, no roof
  palette: {
    sky: "#1c1033", // the haze between the towers: the fog's colour
    floor: "#2c2b40",
    mortar: "#232236",
    wall: "#4a4a62",
    stone: "#6a6a86",
    wood: "#4d3f5c",
    metal: "#ff3d7a", // the doorways' bars: laser gates
    gold: "#ffd83a",
    fire: "#ff2f8e",
    banners: ["#ff2f8e"],
  },
  ambient: { sky: "#9a8cff", ground: "#5a2a66", intensity: 2.5 }, // the city's own glow
  sun: { color: "#9fc4ff", dir: [-0.35, 1, 0.4], intensity: 2 }, // a cold floodlight from the rooftops
  fog: [14, 52],
  danger: [1, 0.62, 0.05], // amber: red and pink are the shop signs' here
  enemies: ["ganger", "gunner", "drone", "riot"],
  boss: "zero_day",
  win: "The sirens stop. The Anchor holds.",
  intro: [
    "A city that sold its sky for more signs.",
    "The rain tastes of batteries. Every window is lit and no one is home.",
    "Up on the roof pad something waits that used to have a name.",
  ],

  // Concrete road barriers with a painted stripe and a steel rail; a short segment (a corner's) is a pylon.
  wall({ P }, x0, x1, z0, z1) {
    const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, alongX = w >= d, len = alongX ? w : d;
    const wall = hex(P.wall), stone = hex(P.stone), dark = hex("#1b1a2a"), stripe = hex("#c9a227");
    if (len < 3) return { gs: [place(Box(w * 0.8, 2.6, d * 0.8), cx, 1.3, cz), place(Box(w * 0.9, 0.2, d * 0.9), cx, 2.7, cz), place(Box(w, 0.4, d), cx, 0.2, cz)], cs: [wall, dark, stone] };
    const gs = [], cs = [], put = (c, l, h, t, o, y) => { gs.push(alongX ? place(Box(l, h, t), o, y, cz) : place(Box(t, h, l), cx, y, o)); cs.push(c); };
    for (let n = Math.max(1, Math.round(len / 2.2)), i = 0; i < n; i++) {
      const o = (alongX ? x0 : z0) + ((i + 0.5) * len) / n, l = len / n - 0.1;
      put(stone, l, 0.3, 0.6, o, 0.15); put(wall, l, 0.6, 0.34, o, 0.55); put(i % 2 ? stripe : dark, l * 0.92, 0.12, 0.37, o, 0.6);
      put(dark, 0.07, 0.5, 0.07, o, 1.05);
    }
    put(dark, len, 0.06, 0.06, (alongX ? cx : cz), 1.28);
    return { gs, cs };
  },
  // Wet asphalt: slabs a shade apart, lane markings leading to each doorway, and the signs' light lying in the puddles.
  floor({ P, W, D, rng, mat, floor, room, group }) {
    floor.add(mat(P.floor), place(new THREE.PlaneGeometry(2 * W, 2 * D), 0, 0.005, 0, -Math.PI / 2));
    const slab = mat("#34334b"), paint = mat("#8f8aa8");
    for (let x = -W + 1.5; x < W; x += 3) for (let z = -D + 1.5; z < D; z += 3) if (rng.next() < 0.45) floor.add(slab, place(new THREE.PlaneGeometry(2.92, 2.92), x, 0.01, z, -Math.PI / 2));
    for (const dir of Object.keys(room.doors)) {
      const [ox, oz] = AT[dir], L = ox ? W : D;
      for (let q = 2.6; q < L; q += 1.3) floor.add(paint, place(new THREE.PlaneGeometry(ox ? 0.7 : 0.12, ox ? 0.12 : 0.7), ox * q, 0.018, oz * q, -Math.PI / 2));
    }
    const wet = pieces();
    for (let i = 0; i < 15; i++) pool(wet, (rng.next() * 2 - 1) * W, (rng.next() * 2 - 1) * D, 0.7 + rng.next() * 1.2, rng.pick([PINK, CYAN, VIOLET]), 0.08 + rng.next() * 0.12, 0.4 + rng.next() * 0.4, rng.next() * 3);
    plant(group, wet, materials().haze);
    group.add(rain(rng));
  },
  // A gate over each doorway: two pylons and a header (its lights are in surround).
  mounts({ P, room, W, D, T, mount }) {
    for (const dir of Object.keys(room.doors)) {
      const [ox, oz] = AT[dir], x = ox * (W + T / 2), z = oz * (D + T / 2);
      for (const s of [-1, 1]) mount(ox ? x : s * 1.55, ox ? s * 1.55 : z, P.wall, place(Box(0.5, 3.3, 0.5), ox ? x : s * 1.55, 1.65, ox ? s * 1.55 : z));
      mount(ox ? x : 1.55, ox ? 1.55 : z, "#1b1a2a", place(ox ? Box(0.45, 0.5, 3.6) : Box(3.6, 0.5, 0.45), x, 3.4, z));
    }
  },
  // The room's 2 point lights (a holo sign and a street lamp), vending machines (tall), cars and crates (low, jump onto
  // them), and the room type's props.
  props({ P, rng, room, mat, group, props, lights, solids, solid, gapTo, block }) {
    const M = materials(), neon = pieces(), holo = pieces(), wet = pieces(), dark = mat("#1f1e2e"), steel = mat("#7c8098");
    const free = (x, z, r) => Math.hypot(x, z) > 2.6 && !solids.some((b) => gapTo(b, x, z) < r);
    const lamp = (x, y, z, color, power, reach, size) => {
      const glow = glowSprite(color, size), light = new THREE.PointLight(color, power, reach, 2);
      glow.position.set(x, y, z); light.position.set(x, y + 0.4, z);
      group.add(glow, light); lights.push(light);
    };
    const spots = rng.pick([[[-6.4, -4.2], [6.4, 4.2]], [[6.4, -4.2], [-6.4, 4.2]], [[-6.6, 0], [6.6, 0]]]);
    spots.forEach(([x, z], i) => {
      if (i === 0) { // a hologram turning over its projector
        props.add(dark, place(Cyl(0.5, 0.6, 0.4, 10), x, 0.2, z));
        neon.add(PINK, place(new THREE.TorusGeometry(0.42, 0.03, 5, 20), x, 0.42, z, Math.PI / 2));
        for (let k = 0; k < 5; k++) holo.add(k % 2 ? "#59103a" : "#7a1650", place(new THREE.TorusGeometry(0.5 - Math.abs(k - 2) * 0.13, 0.035, 5, 18), x, 1.1 + k * 0.28, z, Math.PI / 2 + 0.25));
        holo.add("#3a0a26", place(new THREE.CylinderGeometry(0.62, 0.36, 1.7, 14, 1, true), x, 1.3, z));
        lamp(x, 1.6, z, PINK, 9, 11, 3.4);
      } else { // a street lamp: a pole, an arm, a cold tube
        props.add(dark, place(Box(0.5, 0.5, 0.5), x, 0.25, z));
        props.add(steel, place(Cyl(0.06, 0.09, 3, 8), x, 1.7, z));
        props.add(dark, place(Box(1.1, 0.1, 0.2), x - Math.sign(x) * 0.45, 3.2, z));
        neon.add(CYAN, place(Box(0.9, 0.05, 0.12), x - Math.sign(x) * 0.45, 3.13, z));
        lamp(x - Math.sign(x) * 0.5, 2.9, z, CYAN, 8, 11, 2.6);
      }
      pool(wet, x, z, 2.6, i ? CYAN : PINK, 0.3);
      solid(x, z, 0.5, 0.5, false, 0.5);
    });
    // Vending machines and terminals against the barriers.
    for (let n = room.type === "boss" ? 0 : rng.int(1, 2), t = 0; n > 0 && t < 60; t++) {
      const x = (rng.next() * 2 - 1) * 7.4, s = rng.next() < 0.5 ? -1 : 1, z = s * 5.1, c = rng.pick(NEONS);
      if (Math.abs(x) < 2.4 || !free(x, z, 0.9)) continue;
      props.add(mat("#343a5c"), place(Box(1, 1.9, 0.7), x, 0.95, z));
      neon.add(c, place(Box(0.78, 0.9, 0.03), x, 1.25, z - s * 0.36)); neon.add("#120c20", place(Box(0.62, 0.72, 0.03), x, 1.25, z - s * 0.37));
      for (let k = 0; k < 6; k++) neon.add(NEONS[(k + n) % 4], place(Box(0.12, 0.16, 0.03), x - 0.18 + (k % 3) * 0.18, 1.1 + Math.floor(k / 3) * 0.3, z - s * 0.385));
      pool(wet, x, z - s * 0.9, 1.3, c, 0.3);
      solid(x, z, 0.5, 0.35);
      n--;
    }
    // Low cover: a parked car or a stack of crates.
    for (let n = rng.int(2, 3), t = 0; n > 0 && t < 40; t++) {
      const x = (rng.next() * 2 - 1) * 6, z = (rng.next() * 2 - 1) * 3.4;
      if (!free(x, z, 1.6)) continue;
      if (rng.next() < 0.5) {
        const alongX = rng.next() < 0.5, body = mat(rng.pick(["#8a2350", "#2a5c86", "#77702c"])), put = (m, l, h, w, o, y) => m.add(place(alongX ? Box(l, h, w) : Box(w, h, l), alongX ? x + o : x, y, alongX ? z : z + o));
        const P1 = { add: (g) => props.add(body, g) }, P2 = { add: (g) => props.add(dark, g) }, P3 = (c) => ({ add: (g) => neon.add(c, g) });
        put(P1, 2.5, 0.38, 1.15, 0, 0.42); put(P2, 1.3, 0.24, 1, -0.1, 0.72); put(P2, 2.3, 0.16, 1.05, 0, 0.18); // low and flat, hovering on two lit skids
        put(P3("#ffe9c0"), 0.04, 0.07, 0.95, 1.26, 0.46); put(P3("#ff2040"), 0.04, 0.07, 0.95, -1.26, 0.46); put(P3(VIOLET), 2, 0.04, 1.1, 0, 0.09);
        pool(wet, x, z, 1.7, VIOLET, 0.35, 0.7, alongX ? 0 : Math.PI / 2);
        solid(x, z, alongX ? 1.25 : 0.58, alongX ? 0.58 : 1.25, false, 0.84);
      } else {
        block(mat("#4b4a66"), x, z, 1.1, 0.8, 1);
        neon.add(rng.pick([CYAN, YELLOW]), place(Box(1.13, 0.05, 1.03), x, 0.62, z));
        props.add(dark, place(Box(0.7, 0.06, 0.6), x, 0.8, z));
      }
      n--;
    }
    if (room.type === "boss") { // the roof pad: a landing mark and four warning lamps
      for (const [r, c] of [[4.4, YELLOW], [4.1, "#6a5a18"]]) neon.add(c, place(new THREE.RingGeometry(r - 0.07, r + 0.03, 48), 0, 0.024, 0, -Math.PI / 2));
      for (const [w, d, x] of [[0.22, 2.6, -0.9], [0.22, 2.6, 0.9], [1.8, 0.22, 0]]) neon.add("#5a4c14", place(new THREE.PlaneGeometry(w, d), x, 0.022, 0, -Math.PI / 2));
      for (const [x, z] of [[-6.5, -3.8], [6.5, -3.8], [-6.5, 3.8], [6.5, 3.8]]) {
        if (!free(x, z, 0.7)) continue;
        props.add(dark, place(Cyl(0.35, 0.45, 1.5, 8), x, 0.75, z));
        neon.add("#ff3048", place(Cyl(0.2, 0.2, 0.18, 8), x, 1.6, z));
        solid(x, z, 0.4, 0.4);
      }
    } else if (room.type === "treasure") { // a data vault in a ring of light
      block(mat("#3b4068"), 0, 0, 1.1, 0.7, 0.8);
      neon.add(YELLOW, place(Box(1.14, 0.06, 0.84), 0, 0.5, 0));
      neon.add(YELLOW, place(new THREE.RingGeometry(1.9, 1.98, 40), 0, 0.024, 0, -Math.PI / 2));
      for (let k = 0; k < 4; k++) {
        const a = k * 1.571 + 0.785, x = Math.cos(a) * 2.2, z = Math.sin(a) * 2.2;
        props.add(dark, place(Box(0.3, 1.4, 0.3), x, 0.7, z, 0, -a, 0));
        neon.add(CYAN, place(Box(0.32, 0.08, 0.32), x, 1.2, z, 0, -a, 0));
        solid(x, z, 0.22, 0.22);
      }
      const glow = glowSprite(P.gold, 1.8);
      glow.position.set(0, 1.2, 0);
      group.add(glow);
    } else if (room.type === "shrine") { // a street shrine: a small roof, a screen for a face, offerings of light
      block(mat("#4b4a66"), 0, -4.2, 1.8, 0.6, 1);
      props.add(dark, place(Box(1.1, 1.1, 0.7), 0, 1.15, -4.2));
      props.add(mat("#8a2350"), place(Cyl(0.2, 1.1, 0.4, 4), 0, 1.9, -4.2, 0, Math.PI / 4));
      neon.add(CYAN, place(new THREE.TorusGeometry(0.26, 0.035, 5, 20), 0, 1.2, -3.83));
      neon.add(PINK, place(Box(0.28, 0.05, 0.03), 0, 1.2, -3.83));
      for (const x of [-0.65, 0.65]) neon.add(YELLOW, place(Cyl(0.06, 0.08, 0.2, 7), x, 0.72, -3.85));
      pool(wet, 0, -3.2, 1.6, CYAN, 0.35);
    } else if (room.type === "start") { // a painted landing ring
      neon.add(CYAN, place(new THREE.RingGeometry(1.45, 1.52, 40), 0, 0.024, 0, -Math.PI / 2));
      for (let k = 0; k < 8; k++) neon.add(PINK, place(Box(0.05, 0.02, 0.3), Math.sin(k * 0.785) * 1.8, 0.02, Math.cos(k * 0.785) * 1.8, 0, k * 0.785));
    }
    plant(group, neon, M.lit); plant(group, holo, M.holo); plant(group, wet, M.haze);
  },
  ceiling() {},
  // The city round the corner: streets out of every doorway, pavements with stalls and lamps, towers with lit windows
  // rising into the haze, shop signs hung off them, cables overhead and big holograms far off.
  surround({ P, W, D, T, rng, mat, floor, group, ceiling, room, props }) {
    const M = materials(), dirs = Object.keys(room.doors), neon = pieces(), far = pieces(), towers = pieces(), holo = pieces(), wet = pieces(), boards = [];
    floor.add(mat("#1d1c2e"), place(new THREE.PlaneGeometry(140, 140), 0, -0.02, 0, -Math.PI / 2));
    const road = mat("#2b2a40"), kerb = mat("#3d3c56"), dark = mat("#1f1e2e"), paint = mat("#8f8aa8");
    for (const dir of dirs) {
      const [ox, oz] = AT[dir], edge = (ox ? W : D) + T, x = ox * (edge + 14), z = oz * (edge + 14);
      floor.add(road, place(new THREE.PlaneGeometry(ox ? 28 : 4, ox ? 4 : 28), x, 0.004, z, -Math.PI / 2));
      for (let q = 1; q < 27; q += 1.8) floor.add(paint, place(new THREE.PlaneGeometry(ox ? 0.9 : 0.13, ox ? 0.13 : 0.9), ox * (edge + q), 0.012, oz * (edge + q), -Math.PI / 2));
      for (const s of [-1, 1]) { // the gate's lit edges, and a strip of light along each side of the street
        const gx = ox ? ox * (W + T / 2) : s * 1.28, gz = ox ? s * 1.28 : oz * (D + T / 2);
        neon.add(CYAN, place(Box(0.05, 3.1, 0.05), gx - ox * 0.27, 1.6, gz - oz * 0.27));
        neon.add(PINK, place(ox ? Box(27, 0.04, 0.06) : Box(0.06, 0.04, 27), ox ? x : s * 2.05, 0.03, ox ? s * 2.05 : z));
      }
      neon.add(YELLOW, place(ox ? Box(0.05, 0.08, 3) : Box(3, 0.08, 0.05), ox * (W + T / 2 - 0.25), 3.4, oz * (D + T / 2 - 0.25)));
    }
    const onRoad = (x, z, r) => dirs.some((dir) => { const [ox, oz] = AT[dir]; return (ox ? Math.abs(z) : Math.abs(x)) < r && (ox ? x * ox : z * oz) > 0; });
    // A lit kerb line round the whole corner, just past the barriers.
    for (const s of [-1, 1]) {
      floor.add(kerb, place(Box(2 * W + 5, 0.12, 0.3), 0, 0.03, s * (D + 2)));
      floor.add(kerb, place(Box(0.3, 0.12, 2 * D + 4), s * (W + 2.4), 0.03, 0));
    }
    // Towers: a close row along each side (at least 4 m off), taller ones filling the haze behind.
    const tower = (x, z, w, h, d, near) => {
      const c = new THREE.Color(rng.pick(["#1a1730", "#211a38", "#15203a", "#2a1836"]));
      towers.gs.push(place(Box(w, h, d), x, h / 2, z)); towers.cs.push(c);
      if (rng.next() < 0.6) { towers.gs.push(place(Box(w * 0.6, h * 0.25, d * 0.6), x, h * 1.12, z)); towers.cs.push(c); }
      const face = Math.abs(x) / (W + 3) > Math.abs(z) / (D + 3) ? [-Math.sign(x), 0] : [0, -Math.sign(z)], [fx, fz] = face; // the side that looks at the room
      const px = x + (fx * w) / 2, pz = z + (fz * d) / 2, wide = fx ? d : w;
      for (const s of [-1, 1]) if (rng.next() < (near ? 0.7 : 0.35)) (near ? neon : far).add(rng.pick(NEONS), place(Box(0.09, h * 0.92, 0.09), fx ? px + fx * 0.04 : px + (s * w) / 2, h / 2, fx ? pz + (s * d) / 2 : pz + fz * 0.04)); // lit corners
      if (near) {
        const c2 = rng.pick(NEONS), y0 = 2.1 + rng.next() * 0.3, ry = fx ? fx * Math.PI / 2 : fz > 0 ? 0 : Math.PI;
        neon.add(c2, place(fx ? Box(0.9, 0.07, wide * 0.8) : Box(wide * 0.8, 0.07, 0.9), px + fx * 0.45, y0, pz + fz * 0.45)); // a shop's awning and lit front
        neon.add("#4a2f52", place(fx ? Box(0.06, 1.7, wide * 0.7) : Box(wide * 0.7, 1.7, 0.06), px + fx * 0.02, 1, pz + fz * 0.02));
        pool(wet, px + fx * 1.4, pz + fz * 1.4, 2.2, c2, 0.4);
        boards.push([px + fx * 0.12, y0 + 0.85, pz + fz * 0.12, Math.min(3.4, wide * 0.8), ry, 0, rng.int(0, 7)]);
        if (h > 7) boards.push([px + fx * 0.6 + (fx ? 0 : wide * 0.38), 5.4, pz + fz * 0.6 + (fx ? wide * 0.38 : 0), 3, fx ? 0 : Math.PI / 2, Math.PI / 2, rng.int(0, 7)]); // hung upright, out over the street
      }
    };
    for (const s of [-1, 1]) {
      for (let x = -W - 6; x < W + 6; x += 4.4) { const w = 3.4 + rng.next() * 0.8, d = 3.5; if (!onRoad(x, s * 20, 1.9 + w / 2) || !dirs.includes(s < 0 ? "n" : "s")) tower(x, s * (D + 5.6 + d / 2 + rng.next()), w, 5 + rng.next() * 9, d, true); }
      for (let z = -D - 2; z < D + 3; z += 4.4) { const d = 3.4 + rng.next() * 0.8, w = 3.5; if (!onRoad(s * 20, z, 1.9 + d / 2) || !dirs.includes(s < 0 ? "w" : "e")) tower(s * (W + 5.6 + w / 2 + rng.next()), z, w, 5 + rng.next() * 9, d, true); }
    }
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2 + rng.next() * 0.1, r = 25 + rng.next() * 17, x = Math.cos(a) * r * 1.15, z = Math.sin(a) * r;
      if (!onRoad(x, z, 4.5)) tower(x, z, 4 + rng.next() * 4, 14 + rng.next() * 22, 4 + rng.next() * 4, false);
    }
    // Pavement clutter: steaming food stalls, bins, bollards.
    for (let i = 0; i < 26; i++) {
      const along = rng.next() < 0.6, s = rng.next() < 0.5 ? -1 : 1, x = along ? (rng.next() * 2 - 1) * (W + 2) : s * (W + 2.7 + rng.next() * 1.4), z = along ? s * (D + 2.3 + rng.next() * 1.4) : (rng.next() * 2 - 1) * (D + 1);
      if (onRoad(x, z, 2.6)) continue;
      const k = i % 3, ry = rng.next() * 0.3;
      if (k === 0) { props.add(dark, place(Box(1, 0.9, 0.7), x, 0.45, z, 0, ry)); neon.add(rng.pick(NEONS), place(Box(1.04, 0.05, 0.74), x, 0.78, z, 0, ry)); }
      else if (k === 1) props.add(kerb, place(Cyl(0.28, 0.24, 0.8, 9), x, 0.4, z));
      else { props.add(dark, place(Cyl(0.08, 0.1, 0.8, 7), x, 0.4, z)); neon.add(YELLOW, place(Cyl(0.085, 0.085, 0.1, 7), x, 0.72, z)); }
    }
    // Far holograms: tall see-through screens of drifting bars.
    for (const [x, z, ry] of [[-15, -21, 0.45], [17, -19, -0.5], [-24, 9, 1.35], [23, 13, -1.8], [3, 24, 3.1]]) {
      const c = rng.pick(["#2a0a22", "#08243a", "#1c0c3a"]), bar = c === "#08243a" ? "#1a6a8a" : c === "#1c0c3a" ? "#4a2a9a" : "#8a2058";
      holo.add(c, place(new THREE.PlaneGeometry(5, 9), x, 10, z, 0, ry));
      for (let k = 0; k < 7; k++) { const w = 1 + rng.next() * 3; holo.add(bar, place(new THREE.PlaneGeometry(w, 0.35), x, 6.4 + k * 1.15, z, 0, ry)); }
    }
    plant(group, neon, M.lit); plant(group, wet, M.haze);
    // From straight above only the street shows: whatever is tall goes with the ceiling.
    plant(ceiling, towers, M.tower); plant(ceiling, far, M.lit); plant(ceiling, holo, M.holo); signs(ceiling, boards);
  },
};
