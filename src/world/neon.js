import * as THREE from "three";
import { kit, place, mergeGeometries } from "./merge.js";
import { Box, vary } from "./room.js";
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
  dust: "#5b5a86", // what a footfall kicks up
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

  // Concrete road barriers with hazard stripes and a rail, some with a junction box or posters; a pylon at corners.
  wall({ wallRun }, x0, x1, z0, z1) {
    const corner = Math.max(x1 - x0, z1 - z0) < 3;
    return wallRun(x0, x1, z0, z1, 2.2, (i, o) => (corner ? "neon_corner" : `neon_wall_${[0, 1, 0, 2, 0][vary(o, x0 + z0, 5)]}`));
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
  // A lit gate over each doorway.
  mounts({ room, W, D, T, put }) {
    for (const dir of Object.keys(room.doors)) {
      const [ox, oz] = AT[dir], x = ox * (W + T / 2), z = oz * (D + T / 2);
      put("neon_gate", x, 0, z, ox ? Math.PI / 2 : 0, { to: "wall", by: ox ? [x, 1.55] : [1.55, z] });
    }
  },
  // The room's 2 point lights (a holo sign and a street lamp), vending machines (tall), cars and crates (low, jump onto
  // them), and the room type's props.
  props({ P, rng, room, group, lights, solids, solid, gapTo, put }) {
    const M = materials(), neon = pieces(), holo = pieces(), wet = pieces();
    const free = (x, z, r) => Math.hypot(x, z) > 2.6 && !solids.some((b) => gapTo(b, x, z) < r);
    const lamp = (x, y, z, color, power, reach, size) => {
      const glow = glowSprite(color, size), light = new THREE.PointLight(color, power, reach, 2);
      glow.position.set(x, y, z); light.position.set(x, y + 0.4, z);
      group.add(glow, light); lights.push(light);
    };
    const spots = rng.pick([[[-6.4, -4.2], [6.4, 4.2]], [[6.4, -4.2], [-6.4, 4.2]], [[-6.6, 0], [6.6, 0]]]);
    spots.forEach(([x, z], i) => {
      if (i === 0) { // a hologram turning over its projector
        put("holo_base", x, 0, z);
        for (let k = 0; k < 5; k++) holo.add(k % 2 ? "#59103a" : "#7a1650", place(new THREE.TorusGeometry(0.5 - Math.abs(k - 2) * 0.13, 0.035, 5, 18), x, 1.1 + k * 0.28, z, Math.PI / 2 + 0.25));
        holo.add("#3a0a26", place(new THREE.CylinderGeometry(0.62, 0.36, 1.7, 14, 1, true), x, 1.3, z));
        lamp(x, 1.6, z, PINK, 9, 11, 3.4);
      } else { // a street lamp, its arm over the street
        put("street_lamp", x, 0, z, x > 0 ? Math.PI : 0);
        lamp(x - Math.sign(x) * 0.7, 2.9, z, CYAN, 8, 11, 2.6);
      }
      pool(wet, x, z, 2.6, i ? CYAN : PINK, 0.3);
      solid(x, z, 0.5, 0.5, false, 0.5);
    });
    // Vending machines against the barriers.
    for (let n = room.type === "boss" ? 0 : rng.int(1, 2), t = 0; n > 0 && t < 60; t++) {
      const x = (rng.next() * 2 - 1) * 7.4, s = rng.next() < 0.5 ? -1 : 1, z = s * 5.1, c = rng.pick(NEONS);
      if (Math.abs(x) < 2.4 || !free(x, z, 0.9)) continue;
      put("vending", x, 0, z, s > 0 ? Math.PI : 0, { swap: { [PINK]: c } });
      pool(wet, x, z - s * 0.9, 1.3, c, 0.3);
      solid(x, z, 0.5, 0.35);
      n--;
    }
    // Low cover: a parked car or a crate.
    for (let n = rng.int(2, 3), t = 0; n > 0 && t < 40; t++) {
      const x = (rng.next() * 2 - 1) * 6, z = (rng.next() * 2 - 1) * 3.4;
      if (!free(x, z, 1.6)) continue;
      if (rng.next() < 0.5) {
        const alongX = rng.next() < 0.5, swap = { "#8a2350": rng.pick(["#8a2350", "#2a5c86", "#77702c"]) };
        put(`car_${vary(x, z, 2)}`, x, 0, z, alongX ? 0 : -Math.PI / 2, { swap });
        pool(wet, x, z, 1.7, VIOLET, 0.35, 0.7, alongX ? 0 : Math.PI / 2);
        solid(x, z, alongX ? 1.25 : 0.58, alongX ? 0.58 : 1.25, false, 0.84);
      } else {
        put("tech_crate", x, 0, z, 0, { swap: { [CYAN]: rng.pick([CYAN, YELLOW]) } });
        solid(x, z, 0.55, 0.5, false, 0.8);
      }
      n--;
    }
    if (room.type === "boss") { // the roof pad: a landing mark and four warning lamps
      for (const [r, c] of [[4.4, YELLOW], [4.1, "#6a5a18"]]) neon.add(c, place(new THREE.RingGeometry(r - 0.07, r + 0.03, 48), 0, 0.024, 0, -Math.PI / 2));
      for (const [w, d, x] of [[0.22, 2.6, -0.9], [0.22, 2.6, 0.9], [1.8, 0.22, 0]]) neon.add("#5a4c14", place(new THREE.PlaneGeometry(w, d), x, 0.022, 0, -Math.PI / 2));
      for (const [x, z] of [[-6.5, -3.8], [6.5, -3.8], [-6.5, 3.8], [6.5, 3.8]]) {
        if (!free(x, z, 0.7)) continue;
        put("beacon", x, 0, z);
        solid(x, z, 0.4, 0.4);
      }
    } else if (room.type === "treasure") { // a data vault in a ring of light
      put("vault", 0, 0, 0);
      solid(0, 0, 0.55, 0.4, false, 0.7);
      neon.add(YELLOW, place(new THREE.RingGeometry(1.9, 1.98, 40), 0, 0.024, 0, -Math.PI / 2));
      for (let k = 0; k < 4; k++) {
        const a = k * 1.571 + 0.785, x = Math.cos(a) * 2.2, z = Math.sin(a) * 2.2;
        put("data_post", x, 0, z, -a);
        solid(x, z, 0.22, 0.22);
      }
      const glow = glowSprite(P.gold, 1.8);
      glow.position.set(0, 1.2, 0);
      group.add(glow);
    } else if (room.type === "shrine") { // a street shrine: a small roof, a screen for a face, offerings of light
      put("street_shrine", 0, 0, -4.2);
      solid(0, -4.2, 0.9, 0.5, false, 0.6);
      pool(wet, 0, -3.2, 1.6, CYAN, 0.35);
    } else if (room.type === "start") put("neon_ring", 0, 0, 0); // a painted landing ring
    plant(group, neon, M.lit); plant(group, holo, M.holo); plant(group, wet, M.haze);
  },
  ceiling() {},
  // The city round the corner: streets out of every doorway, pavements with stalls and lamps, towers with lit windows
  // rising into the haze, shop signs hung off them, cables overhead and big holograms far off.
  surround({ P, W, D, T, rng, mat, floor, group, ceiling, room, put }) {
    const M = materials(), dirs = Object.keys(room.doors), neon = pieces(), far = pieces(), towers = pieces(), holo = pieces(), wet = pieces(), city = kit(), boards = [];
    floor.add(mat("#1d1c2e"), place(new THREE.PlaneGeometry(140, 140), 0, -0.02, 0, -Math.PI / 2));
    const road = mat("#2b2a40"), kerb = mat("#3d3c56"), paint = mat("#8f8aa8");
    for (const dir of dirs) {
      const [ox, oz] = AT[dir], edge = (ox ? W : D) + T, x = ox * (edge + 14), z = oz * (edge + 14);
      floor.add(road, place(new THREE.PlaneGeometry(ox ? 28 : 4, ox ? 4 : 28), x, 0.004, z, -Math.PI / 2));
      for (let q = 1; q < 27; q += 1.8) floor.add(paint, place(new THREE.PlaneGeometry(ox ? 0.9 : 0.13, ox ? 0.13 : 0.9), ox * (edge + q), 0.012, oz * (edge + q), -Math.PI / 2));
      for (const s of [-1, 1]) // a strip of light along each side of the street
        neon.add(PINK, place(ox ? Box(27, 0.04, 0.06) : Box(0.06, 0.04, 27), ox ? x : s * 2.05, 0.03, ox ? s * 2.05 : z));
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
        const k = rng.int(0, 1), c2 = k ? CYAN : PINK, y0 = 2.4, ry = fx ? fx * Math.PI / 2 : fz > 0 ? 0 : Math.PI;
        put(`shop_${k}`, px, 0, pz, ry, { sx: (wide * 0.94) / 3, to: city });
        if (h < 10) put("rooftop", x, h * (towers.gs.at(-1).attributes.position.getY(0) > h + 0.01 ? 1.245 : 1), z, ry, { s: 0.75, to: city });
        pool(wet, px + fx * 1.4, pz + fz * 1.4, 2.2, c2, 0.4);
        boards.push([px + fx * 0.2, y0 + 0.65, pz + fz * 0.2, Math.min(3.4, wide * 0.8), ry, 0, rng.int(0, 7)]);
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
      const k = i % 3, out = along ? (s < 0 ? 0 : Math.PI) : -s * Math.PI / 2; // facing the room
      put(["food_stall", "trash", "bollard"][k], x, 0, z, k ? x : out, { s: k ? 1 : 0.9 });
    }
    // Far holograms: tall see-through screens of drifting bars.
    for (const [x, z, ry] of [[-15, -21, 0.45], [17, -19, -0.5], [-24, 9, 1.35], [23, 13, -1.8], [3, 24, 3.1]]) {
      const c = rng.pick(["#2a0a22", "#08243a", "#1c0c3a"]), bar = c === "#08243a" ? "#1a6a8a" : c === "#1c0c3a" ? "#4a2a9a" : "#8a2058";
      holo.add(c, place(new THREE.PlaneGeometry(5, 9), x, 10, z, 0, ry));
      for (let k = 0; k < 7; k++) { const w = 1 + rng.next() * 3; holo.add(bar, place(new THREE.PlaneGeometry(w, 0.35), x, 6.4 + k * 1.15, z, 0, ry)); }
    }
    plant(group, neon, M.lit); plant(group, wet, M.haze);
    // From straight above only the street shows: whatever is tall goes with the ceiling.
    city.build(ceiling); plant(ceiling, towers, M.tower); plant(ceiling, far, M.lit); plant(ceiling, holo, M.holo); signs(ceiling, boards);
  },
};
