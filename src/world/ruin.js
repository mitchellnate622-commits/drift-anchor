import * as THREE from "three";
import { place, mergeGeometries } from "./merge.js";
import { toonMaterial } from "../render/toon.js";
import { Box, Cyl } from "./room.js";
import { glowSprite } from "./models.js";

const ball = (r) => new THREE.IcosahedronGeometry(r, 0);
const tube = (rt, rb, h, n = 5) => new THREE.CylinderGeometry(rt, rb, h, n, 1, true); // no caps: they'd never show
const LEAVES = ["#d8482e", "#e8702c", "#b52d3a", "#f0923a", "#8f2440", "#e05a4a"].map((c) => new THREE.Color(c));
const BARK = ["#e6dce4", "#d6c8d6", "#c9b8cc"].map((c) => new THREE.Color(c)), SCAR = new THREE.Color("#3a2c38"), TWIG = new THREE.Color("#a894ac");
const UP = new THREE.Vector3(0, 1, 0), limbQ = new THREE.Quaternion(), limbD = new THREE.Vector3();

// The wood is built from coloured pieces merged into a few meshes (one draw each, whatever the number of trees).
const pieces = () => ({ gs: [], cs: [], add(c, g) { this.gs.push(g); this.cs.push(c); } });
let painted = null, leafFall = null;
function plant(parent, p, { cast = false, receive = false } = {}) {
  if (!p.gs.length) return;
  painted ??= Object.assign(toonMaterial({ color: "#ffffff" }).clone(), { vertexColors: true, side: THREE.DoubleSide }); // shared by every room
  const m = new THREE.Mesh(mergeGeometries(p.gs, p.cs), painted);
  for (const g of p.gs) g.dispose();
  m.castShadow = cast; m.receiveShadow = receive;
  parent.add(m);
}
// A thin limb from a to b.
function limb(a, b, r0, r1, n = 4) {
  limbD.subVectors(b, a);
  const L = limbD.length();
  return tube(r1, r0, L, n).applyQuaternion(limbQ.setFromUnitVectors(UP, limbD.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
// A birch at (x, z): a tall pale trunk with dark scars, limbs forking up into a flat, airy crown well over the camera.
// far: seen only through the mist, so a plainer one, and lower: from the room its crown shows under the top of the view. trunks and crowns go to their own piles.
function birch(rng, trunks, crowns, x, z, far = false) {
  const h = far ? 3.6 + rng.next() * 3 : 6.2 + rng.next() * 3, r = 0.13 + rng.next() * 0.12, bark = rng.pick(BARK), lean = (rng.next() - 0.5) * 0.7;
  const top = new THREE.Vector3(x + lean, h, z + (rng.next() - 0.5) * 0.5), foot = new THREE.Vector3(x, -0.05, z), at = (k) => new THREE.Vector3().lerpVectors(foot, top, k);
  trunks.add(bark, limb(foot, top, r * 1.25, r * 0.45, far ? 4 : 6));
  const n = far ? 2 : rng.int(3, 4), tone = rng.int(0, LEAVES.length - 1), turn = rng.next() * 6.28;
  if (!far) for (let k = rng.int(3, 5); k > 0; k--) { // scars: short dark bands part of the way round
    const p = at(0.06 + rng.next() * 0.5), q = r * 1.22;
    trunks.add(SCAR, new THREE.CylinderGeometry(q, q, 0.04 + rng.next() * 0.06, 4, 1, true, rng.next() * 6.28, 1.2 + rng.next() * 1.4).translate(p.x, p.y, p.z));
  }
  for (let k = 0; k < n; k++) {
    const a = turn + (k / n) * 6.28 + rng.next() * 0.6, out = 1.1 + rng.next() * 1.3, from = at(0.52 + rng.next() * 0.2);
    const to = new THREE.Vector3(from.x + Math.cos(a) * out, h - 0.4 + rng.next() * 1.1, from.z + Math.sin(a) * out);
    trunks.add(far ? bark : TWIG, limb(from, to, r * 0.5, 0.03, 3));
    const R = (far ? 1.3 : 0.9) + rng.next() * 0.9;
    crowns.add(LEAVES[(tone + (rng.next() < 0.3 ? 1 : 0)) % LEAVES.length], place(ball(R), to.x, to.y + 0.25, to.z, 0, rng.next() * 3, 0, 1.15, far ? 0.6 : 0.42, 1.15));
  }
  crowns.add(LEAVES[tone], place(ball(1.1 + rng.next() * 0.5), top.x, top.y + 0.35, top.z, 0, rng.next() * 3, 0, 1.2, 0.45, 1.2));
}
// A tuft of red fern: a few narrow blades leaning out.
function fern(rng, p, x, z, k = 1) {
  const c = rng.pick(LEAVES);
  for (let n = 5, i = 0; i < n; i++) {
    const a = (i / n) * 6.28 + rng.next(), h = (0.35 + rng.next() * 0.4) * k;
    p.add(c, new THREE.ConeGeometry(0.07 * k, h, 3, 1, true).translate(0, h / 2, 0).rotateX(0.35 + rng.next() * 0.5).rotateY(a).translate(x, 0, z));
  }
}
// Leaves drifting down through the room: one cloud of points, moved in its own shader.
function falling(rng) {
  const N = 70, pos = new Float32Array(N * 3), seed = new Float32Array(N), col = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { pos.set([(rng.next() * 2 - 1) * 10, rng.next() * 7, (rng.next() * 2 - 1) * 8], i * 3); seed[i] = rng.next(); rng.pick(LEAVES).toArray(col, i * 3); }
  leafFall ??= new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, k: { value: 1 } }, transparent: true, depthWrite: false,
    vertexShader: `uniform float t, k; attribute float seed; attribute vec3 color; varying vec3 c; varying float spin;
      void main() { vec3 p = position; float s = 0.35 + seed * 0.35; p.y = mod(p.y - t * s, 7.0); p.x += sin(t * (0.6 + seed) + seed * 40.0) * 0.6; p.z += cos(t * (0.5 + seed) + seed * 70.0) * 0.4;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min(14.0, k * (0.10 + seed * 0.07) / max(0.3, -mv.z)); c = color; spin = t * (1.0 + seed * 2.0) + seed * 9.0; }`,
    fragmentShader: `varying vec3 c; varying float spin;
      void main() { vec2 q = gl_PointCoord - 0.5; float a = cos(spin), b = sin(spin); q = vec2(a * q.x - b * q.y, b * q.x + a * q.y); if (abs(q.x) * 2.2 + abs(q.y) > 0.48) discard; gl_FragColor = vec4(c, 0.95); }`,
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3)).setAttribute("seed", new THREE.BufferAttribute(seed, 1)).setAttribute("color", new THREE.BufferAttribute(col, 3));
  const m = new THREE.Points(g, leafFall);
  m.frustumCulled = false;
  m.onBeforeRender = (r, _s, cam) => { leafFall.uniforms.t.value = performance.now() / 1000; leafFall.uniforms.k.value = r.getRenderTarget().height * 0.5 * cam.projectionMatrix.elements[5]; };
  return m;
}

export const RUIN = {
  id: "ruin",
  name: "The Verdant Ruin",
  style: "overgrown",
  open: true, // outdoors: no rock round the rooms, no roof; low ruined walls are the barrier (world/room.js)
  palette: {
    sky: "#b9a0c6", // the mist: the same colour as the fog, so the wood has no horizon
    floor: "#8c3040",
    mortar: "#7a2a3a", // the ground just round the room, under the leaves
    wall: "#5f5a68",
    stone: "#6f6a78",
    wood: "#5a3d36",
    metal: "#3a3440",
    gold: "#ffd2b0",
    fire: "#ffb070",
    leaf: "#d8482e",
    leafDark: "#8f2440",
    moss: "#b5413a", // red creeper over the old stones
    path: "#6a4048",
    banners: ["#7a2a3a"],
  },
  ambient: { sky: "#e6d0f2", ground: "#7a4a58", intensity: 1.7 }, // light scattered by the mist
  sun: { color: "#ffd8c8", dir: [0.4, 1, 0.25], intensity: 2.4 }, // a low rose sun through it
  fog: [9, 40],
  danger: [1, 0.85, 0.3], // warning rings in gold: the usual red would be lost on red leaves
  enemies: ["goblin", "mage", "golem", "beetle"],
  boss: "goblin_king",
  win: "The grove exhales. The Anchor holds.",
  intro: [
    "A temple the forest took back, stone by stone.",
    "Roots hold the walls up now. Someone has hung a crown of scrap gold over the door.",
    "The leaves have been falling here for a hundred years. None of them have reached spring.",
  ],

  // What's left of the temple walls: low broken stubs under red creeper, some gaps, now and then a taller stone. The wall's
  // full height still stops everyone (an invisible barrier). A short segment (a corner tower's) is a ruined pillar.
  wall({ P, rng }, x0, x1, z0, z1) {
    const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, alongX = w >= d, len = alongX ? w : d;
    const stone = new THREE.Color(P.stone), wall = new THREE.Color(P.wall), moss = new THREE.Color(P.moss);
    if (len < 3) { // a corner: a broken pillar and a fallen block
      const h = 2.2 + rng.next() * 1.4;
      return { gs: [place(Cyl(0.6, 0.7, h, 8), cx, h / 2, cz), place(Cyl(0.62, 0.62, 0.12, 8), cx, h, cz), place(Box(0.9, 0.5, 0.7), cx + 0.3, 0.25, cz - 0.3, 0, 0.6, 0.15)],
        cs: [wall, moss, stone] };
    }
    const gs = [], cs = [];
    for (let n = Math.max(2, Math.round(len / 1.2)), i = 0; i < n; i++) {
      const o = (alongX ? x0 : z0) + ((i + 0.5) * len) / n, seg = len / n - 0.08, r = rng.next();
      if (r < 0.2) continue; // a gap: the stones are gone
      const h = r > 0.92 ? 1.8 + rng.next() * 0.8 : 0.35 + rng.next() * 0.9;
      gs.push(alongX ? place(Box(seg, h, d), o, h / 2, cz) : place(Box(w, h, seg), cx, h / 2, o));
      cs.push(i % 2 ? stone : wall);
      gs.push(alongX ? place(Box(seg * 0.8, 0.08, d + 0.06), o, h + 0.03, cz) : place(Box(w + 0.06, 0.08, seg * 0.8), cx, h + 0.03, o));
      cs.push(moss);
    }
    if (!gs.length) { gs.push(place(Box(0.6, 0.4, 0.6), cx, 0.2, cz)); cs.push(stone); }
    return { gs, cs };
  },
  // Red leaf litter over dark earth, broken flagstones showing through, and a worn path from the middle to every
  // doorway. The fallen leaves lie thinner on the paths.
  floor({ P, W, D, rng, mat, floor, room, group }) {
    floor.add(mat(P.floor), place(new THREE.PlaneGeometry(2 * W, 2 * D), 0, 0.005, 0, -Math.PI / 2));
    const dirt = mat(P.path), dirs = Object.keys(room.doors);
    for (const dir of dirs) {
      const alongZ = dir === "n" || dir === "s", sgn = dir === "s" || dir === "e" ? 1 : -1, L = alongZ ? D : W;
      floor.add(dirt, place(new THREE.PlaneGeometry(2, L), alongZ ? 0 : (sgn * L) / 2, 0.015, alongZ ? (sgn * L) / 2 : 0, -Math.PI / 2, 0, alongZ ? 0 : Math.PI / 2));
    }
    floor.add(dirt, place(new THREE.CircleGeometry(1.6, 14), 0, 0.016, 0, -Math.PI / 2));
    const flag = mat("#6e6472");
    for (let x = -W + 1.5; x < W; x += 2.2) for (let z = -D + 1.3; z < D; z += 2.2)
      if (rng.next() < 0.2) floor.add(flag, place(new THREE.PlaneGeometry(1.5, 1.5), x + rng.next() * 0.4 - 0.2, 0.012, z + rng.next() * 0.4 - 0.2, -Math.PI / 2, 0, rng.next() * 0.3 - 0.15));
    const litter = pieces(), path = (x, z) => Math.hypot(x, z) < 1.7 || dirs.some((d) => (d === "n" || d === "s" ? Math.abs(x) < 1.05 && z * (d === "s" ? 1 : -1) > 0 : Math.abs(z) < 1.05 && x * (d === "e" ? 1 : -1) > 0));
    for (let i = 0; i < 520; i++) {
      const x = (rng.next() * 2 - 1) * (W + 1.5), z = (rng.next() * 2 - 1) * (D + 1.5), s = 0.1 + rng.next() * 0.16;
      if (path(x, z) && rng.next() < 0.75) continue;
      litter.add(rng.pick(LEAVES), place(new THREE.CircleGeometry(s, 4), x, 0.022 + rng.next() * 0.02, z, -Math.PI / 2 + (rng.next() - 0.5) * 0.25, 0, rng.next() * 6.28, 1, 0.55, 1));
    }
    plant(group, litter, { receive: true });
    group.add(falling(rng));
  },
  // A ruined stone archway over each doorway (it fades with its wall), so every way on stands out.
  mounts({ P, room, W, D, T, mount }) {
    const at = { n: [0, -D - T / 2, true], s: [0, D + T / 2, true], w: [-W - T / 2, 0, false], e: [W + T / 2, 0, false] };
    for (const dir of Object.keys(room.doors)) {
      const [x, z, alongX] = at[dir];
      for (const s of [-1, 1]) {
        const px = alongX ? s * 1.55 : x, pz = alongX ? z : s * 1.55;
        mount(px, pz, P.stone, place(Box(0.7, 3.2, 0.7), px, 1.6, pz));
        mount(px, pz, P.moss, place(Box(0.76, 0.1, 0.76), px, 3.22, pz));
      }
      mount(alongX ? 1.55 : x, alongX ? z : 1.55, P.wall, place(alongX ? Box(3.8, 0.45, 0.6) : Box(0.6, 0.45, 3.8), x, 3.4, z, 0, 0, alongX ? 0.04 : 0));
    }
  },
  // The room's 2 point lights (a shaft of sun and a firefly wisp), trees (too tall to jump), fallen columns and stumps
  // (low, jump onto them), and the room type's props.
  props({ P, rng, room, mat, group, ceiling, props, bare, lights, solids, solid, gapTo, stone, block }) {
    const bark = mat("#6a4a44"), leaf = mat(P.leaf), moss = mat(P.moss), wisp = mat(P.fire, P.fire);
    const free = (x, z, r) => Math.hypot(x, z) > 2.6 && !solids.some((b) => gapTo(b, x, z) < r);
    const spots = rng.pick([[[-6.4, -4.2], [6.4, 4.2]], [[6.4, -4.2], [-6.4, 4.2]], [[-6.6, 0], [6.6, 0]]]);
    spots.forEach(([x, z], i) => {
      if (i === 0) { // a sun shaft onto a mossy stone
        props.add(moss, place(ball(0.5), x, 0.25, z, 0, 0, 0, 1, 0.5, 1));
        const glow = glowSprite(P.gold, 3.2);
        glow.position.set(x, 2.2, z);
        const light = new THREE.PointLight(P.gold, 6, 10, 2);
        light.position.set(x, 3, z);
        group.add(glow, light);
        lights.push(light);
      } else { // a wisp of fireflies over a stump
        props.add(bark, place(Cyl(0.4, 0.5, 0.5, 8), x, 0.25, z));
        for (let k = 0; k < 5; k++) bare.add(wisp, place(ball(0.04), x + Math.cos(k * 1.3) * 0.4, 1.1 + (k % 3) * 0.25, z + Math.sin(k * 1.3) * 0.4));
        const glow = glowSprite(P.fire, 2.2);
        glow.position.set(x, 1.4, z);
        const light = new THREE.PointLight(P.fire, 4, 7, 2);
        light.position.set(x, 1.6, z);
        group.add(glow, light);
        lights.push(light);
      }
      solid(x, z, 0.5, 0.5, false, 0.5);
    });
    // Birches in the clearing itself: slim trunks, too tall to jump, their crowns over the camera. None in the boss
    // room: the Goblin King needs the space.
    const trunks = pieces(), crowns = pieces(), under = pieces();
    for (let n = room.type === "boss" ? 0 : rng.int(4, 5), t = 0; n > 0 && t < 80; t++) {
      const x = (rng.next() * 2 - 1) * 7.6, z = (rng.next() * 2 - 1) * 4.6;
      if (!free(x, z, 1.5) || (Math.abs(x) < 4.5 && Math.abs(z) < 3)) continue; // the middle stays open to fight in
      birch(rng, trunks, crowns, x, z);
      fern(rng, under, x + 0.3, z + 0.15, 0.8);
      solid(x, z, 0.24, 0.24);
      n--;
    }
    for (let i = 0; i < 16; i++) { // ferns along the walls' feet
      const side = rng.next() < 0.6, x = side ? (rng.next() * 2 - 1) * 8.4 : (rng.next() < 0.5 ? -8.4 : 8.4), z = side ? (rng.next() < 0.5 ? -5.4 : 5.4) : (rng.next() * 2 - 1) * 5;
      if (Math.abs(x) > 1.8 && Math.abs(z) > 1.6) fern(rng, under, x, z);
    }
    plant(group, trunks, { cast: true, receive: true });
    plant(group, under);
    plant(ceiling, crowns);
    // Fallen columns (lying along x or z) and mossy stumps: low, can be jumped onto.
    for (let n = rng.int(2, 3), t = 0; n > 0 && t < 40; t++) {
      const x = (rng.next() * 2 - 1) * 6.2, z = (rng.next() * 2 - 1) * 3.6;
      if (!free(x, z, 1.5)) continue;
      if (rng.next() < 0.6) {
        const alongX = rng.next() < 0.5, L = 1.8 + rng.next() * 0.8;
        props.add(stone, place(Cyl(0.35, 0.35, L, 8), x, 0.35, z, alongX ? 0 : Math.PI / 2, 0, alongX ? Math.PI / 2 : 0));
        props.add(moss, place(Box(alongX ? L * 0.6 : 0.5, 0.08, alongX ? 0.5 : L * 0.6), x, 0.7, z));
        solid(x, z, alongX ? L / 2 : 0.35, alongX ? 0.35 : L / 2, false, 0.7);
      } else {
        props.add(bark, place(Cyl(0.45, 0.55, 0.8, 8), x, 0.4, z));
        props.add(moss, place(Cyl(0.46, 0.46, 0.06, 8), x, 0.82, z));
        solid(x, z, 0.5, 0.5, false, 0.85);
      }
      n--;
    }
    if (room.type === "boss") { // a ring of broken pillars at the edges
      for (const [x, z] of [[-6.5, -3.8], [6.5, -3.8], [-6.5, 3.8], [6.5, 3.8]]) {
        const h = 1.4 + rng.next() * 1.6;
        props.add(stone, place(Cyl(0.4, 0.45, h, 8), x, h / 2, z));
        props.add(moss, place(Cyl(0.42, 0.42, 0.1, 8), x, h, z));
        solid(x, z, 0.45, 0.45);
      }
    } else if (room.type === "treasure") { // a chest inside a ring of standing stones
      block(mat("#6b4a2b"), 0, 0, 1.1, 0.7, 0.8);
      props.add(mat(P.gold), place(Box(1.15, 0.1, 0.85), 0, 0.74, 0));
      for (let k = 0; k < 5; k++) {
        const a = k * 1.2566, x = Math.cos(a) * 2.2, z = Math.sin(a) * 2.2;
        props.add(stone, place(Box(0.4, 1.4, 0.3), x, 0.7, z, 0, -a, 0));
        solid(x, z, 0.25, 0.25);
      }
      const glow = glowSprite(P.gold, 1.8);
      glow.position.set(0, 1.2, 0);
      group.add(glow);
    } else if (room.type === "shrine") { // an old moss-covered statue under a tree
      block(stone, 0, -4.2, 1.6, 0.6, 1);
      props.add(stone, place(Box(0.6, 1.2, 0.5), 0, 1.2, -4.2));
      props.add(stone, place(ball(0.3), 0, 2.0, -4.2));
      props.add(moss, place(Box(0.62, 0.1, 0.52), 0, 1.8, -4.2));
      for (const [x, y] of [[-0.35, 1.05], [0.3, 1.9], [0.1, 0.6]]) props.add(leaf, place(ball(0.2), x, y, -3.95, 0, 0, 0, 1, 0.4, 1)); // leaves caught on it
    } else if (room.type === "start") { // a ring of small white flowers where the Wanderer lands
      const petal = mat("#f2eed8", "#f2eed8");
      for (let k = 0; k < 12; k++) bare.add(petal, place(ball(0.06), Math.cos(k * 0.524) * 1.5, 0.06, Math.sin(k * 0.524) * 1.5));
    }
  },
  // No roof: only the treetops join the ceiling group (props, surround).
  ceiling() {},
  // The wood round the room: leaf litter out to the mist, birches standing close behind the old walls and plainer ones
  // fading out behind those, boulders and ferns at their feet, light from behind the trees, and each doorway's path.
  surround({ P, W, D, T, rng, mat, floor, group, ceiling, room }) {
    floor.add(mat(P.floor), place(new THREE.PlaneGeometry(140, 140), 0, -0.02, 0, -Math.PI / 2));
    const dirt = mat(P.path), OUT = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }, dirs = Object.keys(room.doors);
    for (const dir of dirs) {
      const [ox, oz] = OUT[dir], edge = (ox ? W : D) + T;
      floor.add(dirt, place(new THREE.PlaneGeometry(2, 24), ox * (edge + 12), 0.005, oz * (edge + 12), -Math.PI / 2, 0, ox ? Math.PI / 2 : 0));
    }
    const onPath = (x, z, r = 1.7) => dirs.some((dir) => { const [ox, oz] = OUT[dir]; return (ox ? Math.abs(z) : Math.abs(x)) < r && (ox ? x * ox : z * oz) > 0; });
    const inside = (x, z, m) => Math.abs(x) < W + T + m && Math.abs(z) < D + T + m;
    const trunks = pieces(), crowns = pieces(), farTrunks = pieces(), under = pieces(), rock = new THREE.Color("#4a4552"), rock2 = new THREE.Color("#3a3642"), spots = [];
    // Near birches: at least 1.1 m apart, within 7 m of the walls. Far ones: a grid with jitter, thinner to build.
    for (let t = 0; spots.length < 62 && t < 900; t++) {
      const x = (rng.next() * 2 - 1) * (W + 7), z = (rng.next() * 2 - 1) * (D + 7);
      if (inside(x, z, 0.5) || onPath(x, z) || spots.some(([a, b]) => Math.hypot(a - x, b - z) < 1.1)) continue;
      spots.push([x, z]);
      birch(rng, trunks, crowns, x, z);
      if (rng.next() < 0.8) fern(rng, under, x + rng.next() - 0.5, z + rng.next() - 0.5, 1.3);
    }
    for (let x = -30; x <= 30; x += 3.1) for (let z = -26; z <= 26; z += 3.1) {
      const a = x + rng.next() * 2.4, b = z + rng.next() * 2.4;
      if (!inside(a, b, 6.5) && !onPath(a, b)) birch(rng, farTrunks, farTrunks, a, b, true);
    }
    for (let i = 0; i < 150; i++) { // a red undergrowth hugging the walls, and boulders dark as wet slate
      const along = rng.next() < 0.6, d = 0.2 + rng.next() * rng.next() * 5, sx = rng.next() < 0.5 ? -1 : 1;
      const x = along ? (rng.next() * 2 - 1) * (W + 4) : sx * (W + T + d), z = along ? sx * (D + T + d) : (rng.next() * 2 - 1) * (D + 3);
      if (onPath(x, z, 1.5)) continue;
      if (i % 7) { fern(rng, under, x, z, 1.2 + rng.next() * 0.9); continue; }
      const r = 0.5 + rng.next() * 0.9;
      under.add(i % 2 ? rock : rock2, place(ball(r), x, r * 0.25, z, rng.next(), rng.next() * 3, 0, 1.3, 0.75, 1));
    }
    // From straight above, trunks this tall would only hide the room: they go with the treetops.
    plant(ceiling, trunks); plant(ceiling, crowns); plant(ceiling, farTrunks); plant(group, under, { receive: true });
    // The light behind the wood: one broad glow low in the mist, and slanting shafts between the trunks.
    const glow = glowSprite("#ffe0ea", 26);
    glow.position.set(-4, 7, -24);
    glow.material.opacity = 0.55; glow.material.fog = false;
    group.add(glow);
    const shafts = [];
    for (let i = 0; i < 5; i++) shafts.push(place(new THREE.PlaneGeometry(1 + rng.next() * 1.2, 15), -9 + i * 4.4 + rng.next() * 2, 5.5, -D - 1.5 - rng.next() * 3, 0, 0, -0.42));
    group.add(new THREE.Mesh(mergeGeometries(shafts), SHAFT));
    for (const g of shafts) g.dispose();
  },
};
const SHAFT = new THREE.MeshBasicMaterial({ color: "#ffd6e4", transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
