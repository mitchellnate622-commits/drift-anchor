import * as THREE from "three";
import { place } from "./merge.js";
import { vary } from "./room.js";
import { glowSprite } from "./models.js";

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
  dust: "#4a4668", // what a footfall kicks up
  fog: [10, 38],
  enemies: ["burrower", "shardling", "bat"],
  boss: "deep_maw",
  win: "The deep goes still. The crystals dim. The Anchor holds.",
  intro: [
    "Under the world, the light comes from the stone itself.",
    "Something vast moves through the rock. You can feel it before you hear it.",
    "The Anchor dims to match the dark. It does not go out.",
  ],

  gate: "cave_gate", arch: "cave_arch",
  // Rough rock faces, some with glowing caps or a crystal seam; bulging columns of rock at corners.
  wall({ wallRun }, x0, x1, z0, z1) {
    const corner = Math.max(x1 - x0, z1 - z0) < 3;
    return wallRun(x0, x1, z0, z1, corner ? 2.2 : 2.4, (i, o) => (corner ? "cave_corner" : `cave_wall_${[0, 3, 0, 2, 3, 0, 3, 1][vary(o, x0 + z0, 8)]}`));
  },
  // Uneven dark slabs over the darker base, a few still pools between them.
  floor({ W, D, rng, mat, floor, put }) {
    for (let x = -W + 1.2; x < W; x += 2.4) for (let z = -D + 1.2; z < D; z += 2.4) {
      const s = (0.95 + rng.next() * 0.3) / 1.02;
      put(`cave_slab_${vary(x, z, 4)}`, x + rng.next() * 0.5 - 0.25, 0, z + rng.next() * 0.5 - 0.25, rng.next() * 6, { s, sy: 1, to: "floor" });
      if (!vary(z, x, 3)) put("cave_pebbles", x + 1.2, 0, z + 1.2, x, { to: "floor" });
    }
    for (let i = rng.int(1, 2); i > 0; i--) { // pools: flat, faintly lit by the crystals
      const r = 0.9 + rng.next() * 0.8, x = (rng.next() * 2 - 1) * 6, z = (rng.next() * 2 - 1) * 3.6;
      floor.add(mat("#14283a", "#0c2a44"), place(new THREE.CircleGeometry(r, 20), x, 0.02, z, -Math.PI / 2));
      put("pool_rim", x, 0, z, x, { s: r, sy: 1, to: "floor" });
    }
  },
  // Crystal veins in the walls (they fade with their wall).
  mounts({ rng, W, D, put }) {
    for (let i = 0; i < 4; i++) {
      // Clear of the doorway gap (|x| < 1.2 on a wall with a door has no wall to hold a vein).
      const north = i < 2, x = (i % 2 ? 1 : -1) * (1.9 + rng.next() * (W - 3.9)), y = 1 + rng.next() * 3;
      put("cave_vein", x, y, north ? -D - 0.02 : D + 0.02, north ? 0 : Math.PI, { s: 0.8, sz: 0.3, to: "wall", by: [x, north ? -D : D] });
    }
  },
  // The room's 2 point lights (a crystal cluster and a torch), stalagmites, boulders, and the room type's props.
  props({ P, rng, room, group, lights, solids, solid, gapTo, put, trim, flame }) {
    const free = (x, z, r) => Math.hypot(x, z) > 2.6 && !solids.some((b) => gapTo(b, x, z) < r);
    const spots = rng.pick([[[-6.4, -4.2], [6.4, 4.2]], [[6.4, -4.2], [-6.4, 4.2]], [[-6.6, 0], [6.6, 0]]]);
    spots.forEach(([x, z], i) => {
      const hex = i ? P.fire : P.crystal, glow = glowSprite(hex, i ? 2.2 : 2.8), light = i ? new THREE.PointLight(hex, 4, 7, 2) : new THREE.PointLight(hex, 7, 10, 2);
      put(i ? "cave_torch" : "crystal_cluster", x, 0, z, x);
      glow.position.set(x, i ? 1.55 : 1.2, z);
      light.position.set(x, i ? 1.8 : 1.6, z);
      group.add(glow, light);
      lights.push(light);
      if (i) flame(x, 1.37, z, 0.66, light, glow);
      solid(x, z, 0.5, 0.5);
    });
    // Stalagmites: too tall to jump (no h). Boulders: low, can be jumped onto.
    for (let n = room.type === "boss" ? 0 : rng.int(2, 3), t = 0; n > 0 && t < 40; t++) {
      const x = (rng.next() * 2 - 1) * 6.2, z = (rng.next() * 2 - 1) * 3.6, h = 2.2 + rng.next() * 1.4;
      if (!free(x, z, 1.6)) continue;
      put(`stalagmite_${vary(x, z, 2)}`, x, 0, z, x, { sy: h / 3 });
      solid(x, z, 0.45, 0.45);
      n--;
    }
    for (let n = rng.int(2, 3), t = 0; n > 0 && t < 40; t++) {
      const x = (rng.next() * 2 - 1) * 6.4, z = (rng.next() * 2 - 1) * 3.8, h = 0.6 + rng.next() * 0.4, r = 0.75 + rng.next() * 0.3;
      if (!free(x, z, 1.5)) continue;
      put(`cave_boulder_${vary(x, z, 3)}`, x, 0, z, z * 3, { s: r, sy: h });
      solid(x, z, r * 0.7, r * 0.7, false, h);
      n--;
    }
    if (room.type === "treasure") { // a rock split open over its crystals
      put("geode", 0, 0, 0);
      solid(0, 0, 0.7, 0.7, false, 0.6);
      const glow = glowSprite(P.crystal, 1.8);
      glow.position.set(0, 1.2, 0);
      group.add(glow);
    } else if (room.type === "shrine") { // a dark altar stone with red crystals
      put("cave_altar", 0, 0, -4.2);
      solid(0, -4.2, 1.2, 0.5, false, 1);
    } else if (room.type === "start") put("cave_ring", 0, 0, 0); // where the hero lands
    trim(["cave_mushrooms", "cave_pebbles", "cave_mushrooms", "cave_bones"], 12);
  },
  // A rock roof with stalactites hanging from it.
  ceiling({ W, D, T, BODY, rng, mat, put }, roof) {
    roof.add(mat("#26232f"), place(new THREE.PlaneGeometry(2 * (W + T), 2 * (D + T)), 0, BODY, 0, Math.PI / 2));
    for (let i = 0; i < 18; i++) {
      const h = 0.5 + rng.next() * 1.4, s = (0.18 + rng.next() * 0.2) / 0.24;
      put("stalactite", (rng.next() * 2 - 1) * (W - 0.6), BODY, (rng.next() * 2 - 1) * (D - 0.6), i, { s, sy: h, to: "roof" });
    }
  },
};
