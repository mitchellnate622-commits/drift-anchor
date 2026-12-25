import * as THREE from "three";
import { kit, place, mergeGeometries } from "./merge.js";
import { Box, vary } from "./room.js";
import { glowSprite } from "./models.js";
import { createCards, EMBER } from "../render/cards.js";

const AT = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }; // each doorway's way out
const GREEN = { "#d8482e": "#6f9a4a", "#e6dce4": "#a89a80", "#3a2c38": "#6a5c48", "#cbb9c8": "#8f8068", "#b9a6ba": "#8f8068", "#f0923a": "#9dbb5e" }; // the autumn wood's birches and ferns, in summer
const FLAT = (w, d) => new THREE.PlaneGeometry(w, d);

// Dead buildings: rows of windows worked out from where on the wall a pixel is, most of them dark, green creeping up from
// the street.
let shell = null;
function shellMaterial() {
  if (shell) return shell;
  shell = new THREE.MeshLambertMaterial({ vertexColors: true });
  shell.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt, vSide;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position; vSide = normal;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
      varying vec3 vAt, vSide;
      float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
      if (abs(vSide.y) < 0.5) {
        float along = abs(vSide.x) > abs(vSide.z) ? vAt.z : vAt.x;
        vec2 q = vec2(along / 1.15, vAt.y / 1.7), c = floor(q), f = fract(q);
        float h = hash(c + floor(vAt.x * 0.17) + 40.0), soft = clamp(1.3 - max(fwidth(q.x), fwidth(q.y)) * 1.5, 0.0, 1.0);
        float open = step(0.22, f.x) * step(f.x, 0.78) * step(0.25, f.y) * step(f.y, 0.8);
        diffuseColor.rgb = mix(diffuseColor.rgb, h > 0.82 ? vec3(0.30, 0.37, 0.35) : vec3(0.045, 0.05, 0.042), open * mix(0.45, 1.0, soft));
        float creep = hash(vec2(floor(along * 1.6), 3.0)) * 7.0 + hash(vec2(floor(along * 4.0), 9.0)) * 2.0;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.24, 0.06) * (0.8 + 0.5 * hash(floor(vAt.xy * 3.0 + vAt.z))), step(vAt.y, creep) * 0.85);
      }`);
  };
  return shell;
}

export const APOCALYPSE = {
  id: "apocalypse",
  name: "Apocalypse",
  style: "postapoc",
  open: true, // a street the plants took back: the old cordon is the barrier, no roof
  palette: {
    sky: "#c9d2b4", // the haze: the fog's colour
    floor: "#73746c",
    mortar: "#5d6152",
    wall: "#a3a89c",
    stone: "#8f958a",
    wood: "#8a6a48",
    metal: "#74806c", // the chain-link across the doorways
    gold: "#ffd27a",
    fire: "#ff9a3c",
    banners: ["#b8402e"],
  },
  ambient: { sky: "#e6ece0", ground: "#a39a80", intensity: 2.3 },
  sun: { color: "#ffe6b4", dir: [-0.55, 1, 0.8], intensity: 2.7 }, // late sun through the pollen
  dust: "#a8a384", // what a footfall kicks up
  fog: [13, 50],
  enemies: ["husk", "listener", "puffer", "scavenger"],
  boss: "first_host",
  win: "The street goes quiet, the good kind. The Anchor holds.",
  intro: [
    "Twenty summers since anyone mowed the lawn.",
    "The signs say to wait here for help. The ivy has read them many times.",
    "Walk softly. Some of what's left can't see you. All of it can listen.",
  ],

  gate: "apo_gate",
  // The old quarantine line: barriers, barriers with a fence on them, sandbags and boards; a lookout's post at corners.
  wall({ wallRun }, x0, x1, z0, z1) {
    const corner = Math.max(x1 - x0, z1 - z0) < 3;
    return wallRun(x0, x1, z0, z1, 2.2, (i, o) => (corner ? "apo_corner" : `apo_wall_${[0, 1, 2, 0, 1][vary(o, x0 + z0, 5)]}`));
  },
  // Cracked asphalt: slabs a shade apart, faded lane marks to each doorway, and grass through every seam.
  floor({ P, W, D, rng, mat, floor, room, put }) {
    floor.add(mat(P.floor), place(FLAT(2 * W, 2 * D), 0, 0.004, 0, -Math.PI / 2));
    const slab = [mat("#7d7e76"), mat("#6a6b62")], paint = mat("#c9c4a4"), moss = [mat("#6b7a54"), mat("#738258")], crack = mat("#454839");
    for (let x = -W + 1.5; x < W; x += 3) for (let z = -D + 1.5; z < D; z += 3) if (rng.next() < 0.55) floor.add(rng.pick(slab), place(FLAT(2.94, 2.94), x, 0.008, z, -Math.PI / 2));
    for (let i = 0; i < 16; i++) { // cracks, each a few short bends
      let x = (rng.next() * 2 - 1) * W * 0.95, z = (rng.next() * 2 - 1) * D * 0.95, a = rng.next() * 6.28;
      for (let k = 0; k < 4; k++) { const l = 0.35 + rng.next() * 0.5, nx = x + Math.cos(a) * l, nz = z + Math.sin(a) * l; floor.add(crack, place(FLAT(l + 0.04, 0.035), (x + nx) / 2, 0.012, (z + nz) / 2, -Math.PI / 2, 0, -a)); x = nx; z = nz; a += rng.next() * 1.6 - 0.8; }
    }
    for (let i = 0; i < 16; i++) floor.add(rng.pick(moss), place(new THREE.CircleGeometry(0.25 + rng.next() * 0.5, 9), (rng.next() * 2 - 1) * W, 0.014, (rng.next() * 2 - 1) * D, -Math.PI / 2, 0, rng.next() * 3, 1, 0.5 + rng.next() * 0.4, 1));
    for (const dir of Object.keys(room.doors)) {
      const [ox, oz] = AT[dir], L = ox ? W : D;
      for (let q = 2.6; q < L; q += 1.3) if (rng.next() < 0.75) floor.add(paint, place(FLAT(ox ? 0.7 : 0.13, ox ? 0.13 : 0.7), ox * q, 0.018, oz * q, -Math.PI / 2));
    }
    for (let i = 0; i < 34; i++) { // tufts: thin in the middle, thick along the cordon
      const edge = i > 11, side = rng.next() < 0.6, x = edge && !side ? (rng.next() < 0.5 ? -1 : 1) * (W - 0.5) : (rng.next() * 2 - 1) * (W - 0.4), z = edge && side ? (rng.next() < 0.5 ? -1 : 1) * (D - 0.5) : (rng.next() * 2 - 1) * (D - 0.4);
      if (edge && Math.abs(side ? x : z) < 1.7) continue; // a doorway
      put("tuft", x, 0, z, rng.next() * 6.28, { s: edge ? 0.9 + rng.next() * 0.6 : 0.5 + rng.next() * 0.3, to: "floor" });
    }
  },
  // The checkpoint over each doorway.
  mounts({ room, W, D, T, put }) {
    for (const dir of Object.keys(room.doors)) {
      const [ox, oz] = AT[dir], x = ox * (W + T / 2), z = oz * (D + T / 2);
      put("apo_arch", x, 0, z, ox ? Math.PI / 2 : 0, { to: "wall", by: ox ? [x, 1.55] : [1.55, z] });
    }
  },
  // The room's 2 point lights (a glowing growth and a burning drum), trees through the asphalt (tall), wrecks and crates
  // (low, jump onto them), and the room type's props.
  props({ P, rng, room, group, ceiling, lights, solids, solid, gapTo, put, trim, flame }) {
    const free = (x, z, r) => Math.hypot(x, z) > 2.6 && !solids.some((b) => gapTo(b, x, z) < r);
    const spots = rng.pick([[[-6.4, -4.2], [6.4, 4.2]], [[6.4, -4.2], [-6.4, 4.2]], [[-6.6, 0], [6.6, 0]]]);
    spots.forEach(([x, z], i) => {
      const hex = i ? P.fire : "#ffb24a", glow = glowSprite(hex, i ? 2.2 : 2.6), light = i ? new THREE.PointLight(hex, 4, 7, 2) : new THREE.PointLight(hex, 5, 8, 2);
      put(i ? "oil_drum" : "growth", x, 0, z, x);
      glow.position.set(x, i ? 1.3 : 0.9, z);
      light.position.set(x, i ? 1.7 : 1.5, z);
      group.add(glow, light);
      lights.push(light);
      if (i) flame(x, 0.92, z, 0.62, light, glow);
      solid(x, z, i ? 0.35 : 0.45, i ? 0.35 : 0.45);
    });
    const trunks = kit(), crowns = kit();
    for (let n = room.type === "boss" ? 0 : rng.int(1, 3), t = 0; n > 0 && t < 60; t++) {
      const x = (rng.next() * 2 - 1) * 7.6, z = (rng.next() * 2 - 1) * 4.6;
      if (!free(x, z, 1.5) || (Math.abs(x) < 4.5 && Math.abs(z) < 3)) continue; // the middle stays open to fight in
      const kind = n % 2, sy = 0.75 + rng.next() * 0.25, s = 1.05 + rng.next() * 0.35, ry = rng.next() * 6.28;
      put(`birch_${kind}_trunk`, x, 0, z, ry, { s, sy, to: trunks, swap: GREEN });
      put(`birch_${kind}_crown`, x, 0, z, ry, { s, sy, to: crowns, swap: GREEN });
      put("tuft", x + 0.3, 0, z + 0.2, ry, { s: 1.2 });
      solid(x, z, 0.24, 0.24);
      n--;
    }
    trunks.build(group, { cast: true });
    crowns.build(ceiling);
    for (let n = rng.int(2, 3), t = 0; n > 0 && t < 40; t++) {
      const x = (rng.next() * 2 - 1) * 6, z = (rng.next() * 2 - 1) * 3.4;
      if (!free(x, z, 1.6)) continue;
      if (rng.next() < 0.55) {
        const alongX = rng.next() < 0.5;
        put(`wreck_${vary(x, z, 2)}`, x, 0, z, alongX ? 0 : -Math.PI / 2, { swap: { "#8a5a4a": rng.pick(["#8a5a4a", "#5f7f86", "#b09a58", "#7a8a6a"]) } });
        solid(x, z, alongX ? 1.25 : 0.58, alongX ? 0.58 : 1.25, false, 0.84);
      } else {
        put("supply_crate", x, 0, z);
        solid(x, z, 0.55, 0.5, false, 0.8);
      }
      n--;
    }
    if (room.type === "boss") { // what grew round it
      for (const [x, z] of [[-6.5, -3.8], [6.5, -3.8], [-6.5, 3.8], [6.5, 3.8]]) {
        if (!free(x, z, 0.7)) continue;
        put("spore_tree", x, 0, z, x * z);
        solid(x, z, 0.4, 0.4);
      }
    } else if (room.type === "treasure") { // a case of what matters, somebody's lanterns still lit round it
      put("cache", 0, 0, 0);
      solid(0, 0, 0.55, 0.4, false, 0.7);
      for (let k = 0; k < 4; k++) {
        const a = k * 1.571 + 0.785, x = Math.cos(a) * 2.2, z = Math.sin(a) * 2.2;
        put("lantern", x, 0, z, -a);
        solid(x, z, 0.22, 0.22);
      }
      const glow = glowSprite(P.gold, 1.8);
      glow.position.set(0, 1.1, 0);
      group.add(glow);
    } else if (room.type === "shrine") { // names, photographs and candles
      put("memorial", 0, 0, -4.2);
      solid(0, -4.2, 0.95, 0.5, false, 0.6);
      [[-0.62, 0.15, 0.7], [-0.2, 0.3, 0.75], [0.25, 0.22, 0.7], [0.66, 0.12, 0.75]].forEach(([x, z, y]) => flame(x, y, -4.2 + z, 0.12));
    } else if (room.type === "start") put("apo_ring", 0, 0, 0);
    trim(["slab_heap", "tuft"], 6);
  },
  ceiling() {},
  // The rest of the street: overgrown roads out of every doorway, dead shops close by, taller shells leaning in the haze,
  // trees where the traffic was, and pollen on the light.
  surround({ W, D, T, rng, mat, floor, group, ceiling, room, put }) {
    const dirs = Object.keys(room.doors), shells = { gs: [], cs: [] }, street = kit(), trunks = kit(), crowns = kit(), low = kit();
    floor.add(mat("#71804f"), place(FLAT(140, 140), 0, -0.02, 0, -Math.PI / 2));
    const road = mat("#6a6d60"), paint = mat("#b9b594"), kerb = mat("#94998a"), moss = mat("#61784a");
    for (const dir of dirs) {
      const [ox, oz] = AT[dir], edge = (ox ? W : D) + T;
      floor.add(road, place(FLAT(ox ? 28 : 4.4, ox ? 4.4 : 28), ox * (edge + 14), 0.004, oz * (edge + 14), -Math.PI / 2));
      for (let q = 1; q < 27; q += 1.8) if (rng.next() < 0.7) floor.add(paint, place(FLAT(ox ? 0.9 : 0.13, ox ? 0.13 : 0.9), ox * (edge + q), 0.012, oz * (edge + q), -Math.PI / 2));
      for (let q = 2; q < 26; q += 3) floor.add(moss, place(new THREE.CircleGeometry(0.5 + rng.next() * 0.9, 7), ox * (edge + q) + (ox ? 0 : (rng.next() * 2 - 1) * 1.9), 0.01, oz * (edge + q) + (ox ? (rng.next() * 2 - 1) * 1.9 : 0), -Math.PI / 2, 0, rng.next() * 3));
    }
    const onRoad = (x, z, r) => dirs.some((dir) => { const [ox, oz] = AT[dir]; return (ox ? Math.abs(z) : Math.abs(x)) < r && (ox ? x * ox : z * oz) > 0; });
    for (const s of [-1, 1]) {
      floor.add(kerb, place(Box(2 * W + 5, 0.12, 0.3), 0, 0.03, s * (D + 2)));
      floor.add(kerb, place(Box(0.3, 0.12, 2 * D + 4), s * (W + 2.4), 0.03, 0));
    }
    const building = (x, z, w, h, d, near) => {
      const c = new THREE.Color(rng.pick(["#a08a72", "#8f9890", "#a89c84", "#7f8a88", "#9a7a66"])), lean = near ? 0 : (rng.next() - 0.5) * (rng.next() < 0.25 ? 0.3 : 0.04);
      const add = (g) => { shells.gs.push(g); shells.cs.push(c); };
      add(place(Box(w, h, d), x, h / 2 - (near ? 0 : 0.6), z, 0, 0, lean));
      if (rng.next() < 0.7) add(place(Box(w * (0.35 + rng.next() * 0.3), h * 0.22, d * 0.8), x + (rng.next() - 0.5) * w * 0.4 - Math.sin(lean) * h * 0.5, h * 1.08 - (near ? 0 : 0.6), z, 0, 0, lean)); // what is left of the next floor
      if (!near) return;
      const [fx, fz] = Math.abs(x) / (W + 3) > Math.abs(z) / (D + 3) ? [-Math.sign(x), 0] : [0, -Math.sign(z)], wide = fx ? d : w; // the side that looks at the room
      put(`facade_${rng.int(0, 1)}`, x + (fx * w) / 2, 0, z + (fz * d) / 2, fx ? fx * Math.PI / 2 : fz > 0 ? 0 : Math.PI, { sx: (wide * 0.96) / 3, to: street });
    };
    for (const s of [-1, 1]) {
      for (let x = -W - 6; x < W + 6; x += 4.6) { const w = 3.5 + rng.next() * 0.9, d = 3.5; if (!onRoad(x, s * 20, 2.2 + w / 2) || !dirs.includes(s < 0 ? "n" : "s")) building(x, s * (D + 6 + d / 2 + rng.next()), w, 5.6 + rng.next() * 6, d, true); }
      for (let z = -D - 2; z < D + 3; z += 4.6) { const d = 3.5 + rng.next() * 0.9, w = 3.5; if (!onRoad(s * 20, z, 2.2 + d / 2) || !dirs.includes(s < 0 ? "w" : "e")) building(s * (W + 6 + w / 2 + rng.next()), z, w, 5.6 + rng.next() * 6, d, true); }
    }
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * Math.PI * 2 + rng.next() * 0.12, r = 26 + rng.next() * 16, x = Math.cos(a) * r * 1.15, z = Math.sin(a) * r;
      if (!onRoad(x, z, 5)) building(x, z, 5 + rng.next() * 4, 13 + rng.next() * 20, 5 + rng.next() * 4, false);
    }
    const tree = (x, z, k) => {
      const kind = 2 + (k % 3), s = 1 + rng.next() * 0.5, sy = 0.7 + rng.next() * 0.3, ry = rng.next() * 6.28;
      put(`birch_${kind}_trunk`, x, 0, z, ry, { s, sy, to: trunks, swap: GREEN });
      put(`birch_${kind}_crown`, x, 0, z, ry, { s: s * 1.1, sy, to: crowns, swap: GREEN });
    };
    for (let i = 0; i < 26; i++) { // on the pavement and down the streets
      const along = rng.next() < 0.6, s = rng.next() < 0.5 ? -1 : 1, x = along ? (rng.next() * 2 - 1) * (W + 2) : s * (W + 2.9 + rng.next() * 1.6), z = along ? s * (D + 2.6 + rng.next() * 1.6) : (rng.next() * 2 - 1) * (D + 1);
      if (onRoad(x, z, 2.8)) continue;
      if (i % 3 === 0) tree(x, z, i);
      else if (i % 3 === 1) put(rng.pick(["growth", "slab_heap", "oil_drum"]), x, 0, z, x, { s: 0.8, to: low });
      put("fern", x + 0.5, 0, z, rng.next() * 6.28, { s: 1.1 + rng.next() * 0.7, to: low, swap: GREEN });
    }
    for (const dir of dirs) for (let k = 0; k < 4; k++) {
      const [ox, oz] = AT[dir], q = (ox ? W : D) + 6 + k * 5, side = (k % 2 ? 1 : -1) * (2.9 + rng.next());
      tree(ox * q + (ox ? 0 : side), oz * q + (ox ? side : 0), k);
      if (k === 1) put(`wreck_${rng.int(0, 1)}`, ox * q - (ox ? 0 : side * 0.35), 0, oz * q - (ox ? side * 0.35 : 0), rng.next() * 3, { to: low });
    }
    const pollen = createCards(36);
    for (let i = 0; i < 36; i++) pollen.add(EMBER, (rng.next() * 2 - 1) * 9, rng.next() * 0.8, (rng.next() * 2 - 1) * 6, 0.9, 3.2, 0.045 + rng.next() * 0.03, 0.022 + rng.next() * 0.014, 0.95, 0.75, 0.32, 1, rng.next());
    pollen.end();
    group.add(pollen.mesh);
    // From straight above only the street shows: whatever is tall goes with the ceiling.
    low.build(group); street.build(ceiling); trunks.build(ceiling); crowns.build(ceiling);
    const m = new THREE.Mesh(mergeGeometries(shells.gs, shells.cs), shellMaterial());
    for (const g of shells.gs) g.dispose();
    ceiling.add(m);
  },
};
