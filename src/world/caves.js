import * as THREE from "three";
import { place } from "./merge.js";
import { Box } from "./room.js";
import { glowSprite } from "./models.js";

// Jittered rock: a low-poly lump with each vertex pushed in or out (shared vertices move together, so faces stay closed).
function lump(r, rng, squash = 1) {
  const g = new THREE.DodecahedronGeometry(r, 0), p = g.attributes.position, sd = rng.next() * 100;
  for (let k = 0; k < p.count; k++) {
    const h = Math.sin((p.getX(k) * 12.9 + p.getY(k) * 78.2 + p.getZ(k) * 37.7) * 43758.5 + sd) * 0.5 + 0.5;
    p.setXYZ(k, p.getX(k) * (0.75 + h * 0.5), p.getY(k) * (0.6 + h * 0.5) * squash, p.getZ(k) * (0.75 + h * 0.5));
  }
  g.computeVertexNormals();
  return g;
}
const cone = (r, h, n = 6) => new THREE.ConeGeometry(r, h, n);

export const CAVES = {
  id: "caves",
  name: "The Hollow Deep",
  style: "caves",
  palette: {
    sky: "#07060d",
    floor: "#3a3646",
    mortar: "#1c1a24",
    wall: "#4a4558",
    stone: "#5a5468",
    wood: "#3d3346",
    metal: "#2c2a34",
    gold: "#7fe0ff",
    fire: "#ff9a3c",
    crystal: "#6fd6ff",
    crystalDeep: "#9d7bff",
    banners: ["#2a2440"],
  },
  ambient: { sky: "#5a6aa8", ground: "#100d18", intensity: 1.2 }, // cool cave air, nearly black from below
  sun: { color: "#9fb4ff", dir: [0.3, 1, 0.2], intensity: 1.8 }, // a pale shaft through the cracks: it still casts the shadows
  fog: [10, 38],
  enemies: ["knight", "gargoyle", "archer"], // shortcut: the keep's enemies until the cave's own arrive (plan Task 5)
  boss: "hollow_regent", // shortcut: until the Deep Maw (plan Task 6)
  intro: [
    "Under the world, the light comes from the stone itself.",
    "Something vast moves through the rock. You can feel it before you hear it.",
    "The Anchor dims to match the dark. It does not go out.",
  ],

  // Jagged walls: the shell's straight body roughened with leaning slabs pushed out of its inner face, no merlons.
  wall({ P, BODY, rng }, x0, x1, z0, z1) {
    const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, alongX = w >= d, len = alongX ? w : d;
    const gs = [place(Box(w, BODY, d), cx, BODY / 2, cz)], cs = [new THREE.Color(P.wall)];
    const tones = ["#4a4558", "#3c3848", "#55506a"].map((c) => new THREE.Color(c));
    for (let n = Math.max(2, Math.round(len / 1.6)), i = 0; i < n; i++) {
      const o = (alongX ? x0 : z0) + ((i + 0.3 + rng.next() * 0.4) * len) / n, h = 1.5 + rng.next() * 3.5, y = rng.next() * (BODY - h) + h / 2;
      const sw = 0.9 + rng.next() * 1.3, sd = (alongX ? d : w) + 0.2 + rng.next() * 0.35;
      gs.push(alongX ? place(Box(sw, h, sd), o, y, cz, 0, rng.next() * 0.6 - 0.3, rng.next() * 0.3 - 0.15)
        : place(Box(sd, h, sw), cx, y, o, rng.next() * 0.3 - 0.15, rng.next() * 0.6 - 0.3));
      cs.push(tones[i % tones.length]);
    }
    return { gs, cs };
  },
  // Uneven dark slabs over the darker base, a few still pools between them.
  floor({ P, W, D, rng, mat, floor }) {
    for (let x = -W + 1.2; x < W; x += 2.4) for (let z = -D + 1.2; z < D; z += 2.4) {
      const r = 0.95 + rng.next() * 0.3;
      floor.add(mat(P.floor), place(new THREE.CircleGeometry(r, 7), x + rng.next() * 0.5 - 0.25, 0.01, z + rng.next() * 0.5 - 0.25, -Math.PI / 2, 0, rng.next() * 3));
    }
    for (let i = rng.int(1, 2); i > 0; i--) // pools: flat, faintly lit by the crystals
      floor.add(mat("#14283a", "#0c2a44"), place(new THREE.CircleGeometry(0.9 + rng.next() * 0.8, 10), (rng.next() * 2 - 1) * 6, 0.02, (rng.next() * 2 - 1) * 3.6, -Math.PI / 2));
  },
  // Crystal veins in the walls (they fade with their wall).
  mounts({ P, rng, W, D, mount }) {
    for (let i = 0; i < 4; i++) {
      // Clear of the doorway gap (|x| < 1.2 on a wall with a door has no wall to hold a vein).
      const north = i < 2, x = (i % 2 ? 1 : -1) * (1.9 + rng.next() * (W - 3.9)), z = north ? -D - 0.05 : D + 0.05, y = 1 + rng.next() * 3;
      for (let k = 0; k < 3; k++) mount(x, z, k === 1 ? P.crystalDeep : P.crystal, place(cone(0.12 + k * 0.03, 0.7 + k * 0.25, 5), x + (k - 1) * 0.25, y + k * 0.1, z, north ? 1.3 : -1.3, 0, (k - 1) * 0.5));
    }
  },
  // The room's 2 point lights (a crystal cluster and a torch), stalagmites, boulders, and the room type's props.
  props({ P, rng, room, mat, group, props, bare, lights, solids, solid, gapTo, stone }) {
    const crystal = mat(P.crystal, P.crystal), deep = mat(P.crystalDeep, P.crystalDeep), rock = mat(P.stone), dark = mat("#2a2734");
    const free = (x, z, r) => Math.hypot(x, z) > 2.6 && !solids.some((b) => gapTo(b, x, z) < r);
    const spots = rng.pick([[[-6.4, -4.2], [6.4, 4.2]], [[6.4, -4.2], [-6.4, 4.2]], [[-6.6, 0], [6.6, 0]]]);
    spots.forEach(([x, z], i) => {
      if (i === 0) { // a crystal cluster, glowing cyan
        for (let k = 0; k < 5; k++) {
          const a = k * 1.3, r = 0.25 + (k % 2) * 0.2, h = 0.9 + rng.next() * 1.1;
          bare.add(k % 2 ? deep : crystal, place(cone(0.16 + rng.next() * 0.08, h, 5), x + Math.cos(a) * r, h / 2, z + Math.sin(a) * r, Math.cos(a) * 0.35, 0, Math.sin(a) * 0.35));
        }
        const glow = glowSprite(P.crystal, 2.8);
        glow.position.set(x, 1.2, z);
        const light = new THREE.PointLight(P.crystal, 7, 10, 2);
        light.position.set(x, 1.6, z);
        group.add(glow, light);
        lights.push(light);
      } else { // a torch wedged in a rock
        props.add(dark, place(lump(0.45, rng, 0.8), x, 0.25, z));
        props.add(mat(P.wood), place(new THREE.CylinderGeometry(0.05, 0.06, 1.1, 6), x, 0.85, z));
        bare.add(mat(P.fire, P.fire), place(cone(0.16, 0.36, 6), x, 1.5, z));
        const glow = glowSprite(P.fire, 2.2);
        glow.position.set(x, 1.55, z);
        const light = new THREE.PointLight(P.fire, 4, 7, 2);
        light.position.set(x, 1.8, z);
        group.add(glow, light);
        lights.push(light);
      }
      solid(x, z, 0.5, 0.5);
    });
    // Stalagmites: too tall to jump (no h). Boulders: low, can be jumped onto.
    for (let n = room.type === "boss" ? 0 : rng.int(2, 3), t = 0; n > 0 && t < 40; t++) {
      const x = (rng.next() * 2 - 1) * 6.2, z = (rng.next() * 2 - 1) * 3.6, h = 2.2 + rng.next() * 1.4;
      if (!free(x, z, 1.6)) continue;
      props.add(rock, place(cone(0.5, h, 7), x, h / 2, z));
      props.add(rock, place(cone(0.28, h * 0.6, 6), x + 0.45, h * 0.3, z + 0.2));
      solid(x, z, 0.45, 0.45);
      n--;
    }
    for (let n = rng.int(2, 3), t = 0; n > 0 && t < 40; t++) {
      const x = (rng.next() * 2 - 1) * 6.4, z = (rng.next() * 2 - 1) * 3.8, h = 0.6 + rng.next() * 0.4, r = 0.75 + rng.next() * 0.3;
      if (!free(x, z, 1.5)) continue;
      props.add(stone, place(lump(r, rng, h / r), x, h / 2, z));
      solid(x, z, r * 0.7, r * 0.7, false, h);
      n--;
    }
    if (room.type === "treasure") { // a crystal-studded cache on a flat rock
      props.add(rock, place(lump(0.9, rng, 0.6), 0, 0.3, 0));
      solid(0, 0, 0.7, 0.7, false, 0.6);
      for (let k = 0; k < 4; k++) bare.add(crystal, place(cone(0.1, 0.5, 5), Math.cos(k * 1.6) * 0.35, 0.8, Math.sin(k * 1.6) * 0.35));
      const glow = glowSprite(P.crystal, 1.8);
      glow.position.set(0, 1.2, 0);
      group.add(glow);
    } else if (room.type === "shrine") { // a dark altar stone with a red crystal
      props.add(dark, place(Box(2.4, 1, 1), 0, 0.5, -4.2));
      solid(0, -4.2, 1.2, 0.5, false, 1);
      bare.add(mat("#c8384a", "#c8384a"), place(cone(0.2, 0.8, 5), 0, 1.4, -4.2));
    } else if (room.type === "start") { // a ring of small crystals where the Wanderer lands
      for (let k = 0; k < 10; k++) bare.add(k % 2 ? deep : crystal, place(cone(0.08, 0.35, 5), Math.cos(k * 0.628) * 1.5, 0.17, Math.sin(k * 0.628) * 1.5));
    }
  },
  // A rock roof with stalactites hanging from it.
  ceiling({ W, D, T, BODY, rng, mat }, roof) {
    const rock = mat("#26232f"), drip = mat("#3a3646");
    roof.add(rock, place(new THREE.PlaneGeometry(2 * (W + T), 2 * (D + T)), 0, BODY, 0, Math.PI / 2));
    for (let i = 0; i < 18; i++) {
      const h = 0.5 + rng.next() * 1.4;
      roof.add(drip, place(cone(0.18 + rng.next() * 0.2, h, 5), (rng.next() * 2 - 1) * (W - 0.6), BODY - h / 2, (rng.next() * 2 - 1) * (D - 0.6), Math.PI));
    }
  },
};
