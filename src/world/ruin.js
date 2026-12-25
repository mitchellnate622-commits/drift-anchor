import * as THREE from "three";
import { kit, place, mergeGeometries } from "./merge.js";
import { toonMaterial } from "../render/toon.js";
import { vary } from "./room.js";
import { glowSprite } from "./models.js";

const ball = (r) => new THREE.IcosahedronGeometry(r, 0);
const tube = (rt, rb, h, n = 5) => new THREE.CylinderGeometry(rt, rb, h, n, 1, true); // no caps: they'd never show
const LEAVES = ["#d8482e", "#e8702c", "#b52d3a", "#f0923a", "#8f2440", "#e05a4a"].map((c) => new THREE.Color(c));
const BARK = ["#e6dce4", "#d6c8d6", "#c9b8cc"].map((c) => new THREE.Color(c));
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
// A birch at (x, z): 0 and 1 are the finer ones, that stand in the room itself.
function birch(rng, put, trunks, crowns, x, z, kind) {
  const sy = (6.2 + rng.next() * 3) / 7.5, s = 0.85 + rng.next() * 0.35, ry = rng.next() * 6.28, hue = (c) => `#${c.getHexString()}`;
  put(`birch_${kind}_trunk`, x, 0, z, ry, { s, sy, to: trunks, swap: { "#e6dce4": hue(rng.pick(BARK)) } });
  put(`birch_${kind}_crown`, x, 0, z, ry, { s, sy, to: crowns, swap: { "#d8482e": hue(rng.pick(LEAVES)) } });
}
// One far off, seen only through the mist: plainer, and lower, so that from the room its crown shows under the top of the view.
function farBirch(rng, p, x, z) {
  const h = 3.6 + rng.next() * 3, r = 0.13 + rng.next() * 0.12, bark = rng.pick(BARK), lean = (rng.next() - 0.5) * 0.7;
  const top = new THREE.Vector3(x + lean, h, z + (rng.next() - 0.5) * 0.5), foot = new THREE.Vector3(x, -0.05, z), turn = rng.next() * 6.28, tone = rng.int(0, LEAVES.length - 1);
  p.add(bark, limb(foot, top, r * 1.25, r * 0.45, 4));
  for (let k = 0; k < 2; k++) {
    const a = turn + k * 3.14 + rng.next() * 0.6, out = 1.1 + rng.next() * 1.3, from = new THREE.Vector3().lerpVectors(foot, top, 0.52 + rng.next() * 0.2);
    const to = new THREE.Vector3(from.x + Math.cos(a) * out, h - 0.4 + rng.next() * 1.1, from.z + Math.sin(a) * out), R = 1.3 + rng.next() * 0.9;
    p.add(bark, limb(from, to, r * 0.5, 0.03, 3));
    p.add(LEAVES[(tone + (rng.next() < 0.3 ? 1 : 0)) % LEAVES.length], place(ball(R), to.x, to.y + 0.25, to.z, 0, rng.next() * 3, 0, 1.15, 0.6, 1.15));
  }
  p.add(LEAVES[tone], place(ball(1.1 + rng.next() * 0.5), top.x, top.y + 0.35, top.z, 0, rng.next() * 3, 0, 1.2, 0.45, 1.2));
}
const fern = (rng, put, to, x, z, s = 1) => put("fern", x, 0, z, rng.next() * 6.28, { s, to, swap: { "#d8482e": `#${rng.pick(LEAVES).getHexString()}` } });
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
  dust: "#c2767a", // what a footfall kicks up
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

  gate: "ruin_gate",
  // What's left of the temple walls: low broken stubs under red creeper, some gaps, now and then a taller stone. The wall's
  // full height still stops everyone (an invisible barrier). A short segment (a corner tower's) is a ruined pillar.
  wall({ wallRun }, x0, x1, z0, z1) {
    if (Math.max(x1 - x0, z1 - z0) < 3) return wallRun(x0, x1, z0, z1, 2.2, () => "ruin_corner");
    return wallRun(x0, x1, z0, z1, 1.2, (i, o) => { const v = vary(o, x0 + z0, 20); return i && v < 4 ? null : `ruin_wall_${v > 18 ? 2 : v > 10 ? 1 : 0}`; });
  },
  // Red leaf litter over dark earth, broken flagstones showing through, and a worn path from the middle to every
  // doorway. The fallen leaves lie thinner on the paths.
  floor({ P, W, D, rng, mat, floor, room, group, put }) {
    floor.add(mat(P.floor), place(new THREE.PlaneGeometry(2 * W, 2 * D), 0, 0.005, 0, -Math.PI / 2));
    const dirt = mat(P.path), dirs = Object.keys(room.doors);
    for (const dir of dirs) {
      const alongZ = dir === "n" || dir === "s", sgn = dir === "s" || dir === "e" ? 1 : -1, L = alongZ ? D : W;
      floor.add(dirt, place(new THREE.PlaneGeometry(2, L), alongZ ? 0 : (sgn * L) / 2, 0.015, alongZ ? (sgn * L) / 2 : 0, -Math.PI / 2, 0, alongZ ? 0 : Math.PI / 2));
    }
    floor.add(dirt, place(new THREE.CircleGeometry(1.6, 14), 0, 0.016, 0, -Math.PI / 2));
    for (let x = -W + 1.5; x < W; x += 2.2) for (let z = -D + 1.3; z < D; z += 2.2)
      if (rng.next() < 0.3) put(`ruin_flag_${vary(x, z, 2)}`, x + rng.next() * 0.4 - 0.2, 0, z + rng.next() * 0.4 - 0.2, rng.next() * 6.28, { to: "floor" });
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
  mounts({ room, W, D, T, put }) {
    const at = { n: [0, -D - T / 2], s: [0, D + T / 2], w: [-W - T / 2, 0], e: [W + T / 2, 0] };
    for (const dir of Object.keys(room.doors)) {
      const [x, z] = at[dir];
      put("ruin_arch", x, 0, z, x ? Math.PI / 2 : 0, { to: "wall", by: x ? [x, 1.55] : [1.55, z] });
    }
  },
  // The room's 2 point lights (a shaft of sun and a firefly wisp), trees (too tall to jump), fallen columns and stumps
  // (low, jump onto them), and the room type's props.
  props({ P, rng, room, group, ceiling, lights, solids, solid, gapTo, put }) {
    const free = (x, z, r) => Math.hypot(x, z) > 2.6 && !solids.some((b) => gapTo(b, x, z) < r);
    const spots = rng.pick([[[-6.4, -4.2], [6.4, 4.2]], [[6.4, -4.2], [-6.4, 4.2]], [[-6.6, 0], [6.6, 0]]]);
    spots.forEach(([x, z], i) => { // a sun shaft onto a mossy stone; a wisp of fireflies over a stump
      const hex = i ? P.fire : P.gold, glow = glowSprite(hex, i ? 2.2 : 3.2), light = i ? new THREE.PointLight(hex, 4, 7, 2) : new THREE.PointLight(hex, 6, 10, 2);
      put(i ? "wisp_stump" : "sun_stone", x, 0, z, x);
      glow.position.set(x, i ? 1.4 : 2.2, z);
      light.position.set(x, i ? 1.6 : 3, z);
      group.add(glow, light);
      lights.push(light);
      solid(x, z, 0.5, 0.5, false, 0.5);
    });
    // Birches in the clearing itself: slim trunks, too tall to jump, their crowns over the camera. None in the boss
    // room: the Goblin King needs the space.
    const trunks = kit(), crowns = kit(), under = kit();
    for (let n = room.type === "boss" ? 0 : rng.int(4, 5), t = 0; n > 0 && t < 80; t++) {
      const x = (rng.next() * 2 - 1) * 7.6, z = (rng.next() * 2 - 1) * 4.6;
      if (!free(x, z, 1.5) || (Math.abs(x) < 4.5 && Math.abs(z) < 3)) continue; // the middle stays open to fight in
      birch(rng, put, trunks, crowns, x, z, n % 2);
      fern(rng, put, under, x + 0.3, z + 0.15, 0.8);
      solid(x, z, 0.24, 0.24);
      n--;
    }
    for (let i = 0; i < 16; i++) { // ferns along the walls' feet
      const side = rng.next() < 0.6, x = side ? (rng.next() * 2 - 1) * 8.4 : (rng.next() < 0.5 ? -8.4 : 8.4), z = side ? (rng.next() < 0.5 ? -5.4 : 5.4) : (rng.next() * 2 - 1) * 5;
      if (Math.abs(x) > 1.8 && Math.abs(z) > 1.6) fern(rng, put, under, x, z);
    }
    trunks.build(group, { cast: true });
    under.build(group);
    crowns.build(ceiling);
    // Fallen columns (lying along x or z) and mossy stumps: low, can be jumped onto.
    for (let n = rng.int(2, 3), t = 0; n > 0 && t < 40; t++) {
      const x = (rng.next() * 2 - 1) * 6.2, z = (rng.next() * 2 - 1) * 3.6;
      if (!free(x, z, 1.5)) continue;
      if (rng.next() < 0.6) {
        const alongX = rng.next() < 0.5, L = 1.8 + rng.next() * 0.8;
        put("ruin_column", x, 0, z, alongX ? 0 : Math.PI / 2, { sx: L / 2.2 });
        solid(x, z, alongX ? L / 2 : 0.35, alongX ? 0.35 : L / 2, false, 0.7);
      } else {
        put("stump", x, 0, z, x);
        solid(x, z, 0.5, 0.5, false, 0.85);
      }
      n--;
    }
    if (room.type === "boss") { // a ring of broken pillars at the edges
      for (const [x, z] of [[-6.5, -3.8], [6.5, -3.8], [-6.5, 3.8], [6.5, 3.8]]) {
        put("ruin_pillar", x, 0, z, x * z, { sy: (1.4 + rng.next() * 1.6) / 2.4 });
        solid(x, z, 0.45, 0.45);
      }
    } else if (room.type === "treasure") { // a chest inside a ring of standing stones
      put("chest", 0, 0, 0, 0, { sx: 1.1, sz: 1.1 });
      solid(0, 0, 0.55, 0.4, false, 0.7);
      for (let k = 0; k < 5; k++) {
        const a = k * 1.2566, x = Math.cos(a) * 2.2, z = Math.sin(a) * 2.2;
        put("standing_stone", x, 0, z, -a - Math.PI / 2);
        solid(x, z, 0.25, 0.25);
      }
      const glow = glowSprite(P.gold, 1.8);
      glow.position.set(0, 1.2, 0);
      group.add(glow);
    } else if (room.type === "shrine") { // an old statue the leaves have settled on
      put("statue", 0, 0, -4.2);
      solid(0, -4.2, 0.8, 0.5, false, 0.6);
    } else if (room.type === "start") put("flower_ring", 0, 0, 0); // where the hero lands
  },
  // No roof: only the treetops join the ceiling group (props, surround).
  ceiling() {},
  // The wood round the room: leaf litter out to the mist, birches standing close behind the old walls and plainer ones
  // fading out behind those, boulders and ferns at their feet, light from behind the trees, and each doorway's path.
  surround({ P, W, D, T, rng, mat, floor, group, ceiling, room, put }) {
    floor.add(mat(P.floor), place(new THREE.PlaneGeometry(140, 140), 0, -0.02, 0, -Math.PI / 2));
    const dirt = mat(P.path), OUT = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }, dirs = Object.keys(room.doors);
    for (const dir of dirs) {
      const [ox, oz] = OUT[dir], edge = (ox ? W : D) + T;
      floor.add(dirt, place(new THREE.PlaneGeometry(2, 24), ox * (edge + 12), 0.005, oz * (edge + 12), -Math.PI / 2, 0, ox ? Math.PI / 2 : 0));
    }
    const onPath = (x, z, r = 1.7) => dirs.some((dir) => { const [ox, oz] = OUT[dir]; return (ox ? Math.abs(z) : Math.abs(x)) < r && (ox ? x * ox : z * oz) > 0; });
    const inside = (x, z, m) => Math.abs(x) < W + T + m && Math.abs(z) < D + T + m;
    const trunks = kit(), crowns = kit(), far = pieces(), under = kit(), spots = [];
    // Near birches: at least 1.1 m apart, within 7 m of the walls. Far ones: a grid with jitter, thinner to build.
    for (let t = 0; spots.length < 62 && t < 900; t++) {
      const x = (rng.next() * 2 - 1) * (W + 7), z = (rng.next() * 2 - 1) * (D + 7);
      if (inside(x, z, 0.5) || onPath(x, z) || spots.some(([a, b]) => Math.hypot(a - x, b - z) < 1.1)) continue;
      spots.push([x, z]);
      birch(rng, put, trunks, crowns, x, z, 2 + (spots.length % 3));
      if (rng.next() < 0.8) fern(rng, put, under, x + rng.next() - 0.5, z + rng.next() - 0.5, 1.3);
    }
    for (let x = -30; x <= 30; x += 3.1) for (let z = -26; z <= 26; z += 3.1) {
      const a = x + rng.next() * 2.4, b = z + rng.next() * 2.4;
      if (!inside(a, b, 6.5) && !onPath(a, b)) farBirch(rng, far, a, b);
    }
    for (let i = 0; i < 150; i++) { // a red undergrowth hugging the walls, and boulders dark as wet slate
      const along = rng.next() < 0.6, d = 0.2 + rng.next() * rng.next() * 5, sx = rng.next() < 0.5 ? -1 : 1;
      const x = along ? (rng.next() * 2 - 1) * (W + 4) : sx * (W + T + d), z = along ? sx * (D + T + d) : (rng.next() * 2 - 1) * (D + 3);
      if (onPath(x, z, 1.5)) continue;
      if (i % 7) { fern(rng, put, under, x, z, 1.2 + rng.next() * 0.9); continue; }
      const r = 0.5 + rng.next() * 0.9;
      put("ruin_boulder", x, 0, z, rng.next() * 6, { s: r, sx: r * 1.3, to: under });
    }
    // From straight above, trunks this tall would only hide the room: they go with the treetops.
    trunks.build(ceiling); crowns.build(ceiling); plant(ceiling, far); under.build(group);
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
