import * as THREE from "three";
import { place } from "./merge.js";
import { vary } from "./room.js";
import { glowSprite } from "./models.js";

export const MEDIEVAL = {
  id: "medieval",
  name: "The Ashen Keep",
  style: "medieval",
  palette: {
    sky: "#1b1522",
    floor: "#8e6c56",
    mortar: "#553530",
    wall: "#b59f92",
    stone: "#cdbfa8",
    wood: "#7c5636",
    metal: "#3e3a42",
    gold: "#d0a548",
    fire: "#ff9a3c",
    banners: ["#8e2f3a", "#2f4a86", "#5d2f7e"],
  },
  ambient: { sky: "#d8c8d8", ground: "#4a3a52", intensity: 1.2 }, // cool shade under a warm sun
  sun: { color: "#ffcf8a", dir: [0.45, 1, 0.35], intensity: 2.6 },
  enemies: ["knight", "gargoyle", "archer"],
  boss: "hollow_regent",
  dust: "#c79a72", // what a footfall kicks up
  fog: [24, 60],
  // Room hooks (world/room.js builds the shared shell and calls these in order; ctx carries its helpers).
  gate: "keep_gate", arch: "keep_arch",
  // Coursed stone under battlements: arrow slits along the short walls, scorched stretches here and there; towers at corners.
  wall({ wallRun }, x0, x1, z0, z1) {
    const corner = Math.max(x1 - x0, z1 - z0) < 3;
    return wallRun(x0, x1, z0, z1, corner ? 2.2 : 2.4, (i, o, alongX) => (corner ? "keep_corner" : !alongX && Math.abs(o) > 1 && Math.abs(o) < 5 && vary(o, x0, 2) ? "keep_wall_1" : vary(o, z0 + x0, 3) ? "keep_wall_0" : "keep_wall_2"));
  },
  floor({ W, D, put }) {
    for (let x = -W + 1; x < W; x += 2) for (let z = -D + 1; z < D; z += 2) put(`keep_floor_${vary(x, z, 4)}`, x, 0, z, (vary(z, x, 4) * Math.PI) / 2, { to: "floor" });
  },
  // Pillars and banners, mounted on the walls.
  mounts({ P, rng, room, W, D, put, solid }) {
    const pillar = (x, z) => { put("keep_pillar", x, 0, z, 0, { to: "wall" }); solid(x, z, 0.45, 0.45); };
    for (const x of [-5, 5]) for (const sz of [-1, 1]) pillar(x, sz * (D - 0.2));
    if (room.type === "boss" || rng.next() < 0.5) for (const sx of [-1, 1]) for (const z of [-2.6, 2.6]) pillar(sx * (W - 0.2), z);

    const cloth = rng.pick(P.banners), swap = { "#8e2f3a": cloth };
    const banner = (x, z, ry) => put("keep_banner", x, 4.85, z, ry, { swap, to: "wall" });
    for (const x of [-3, 3]) banner(x, -D + 0.05, 0);
    if (rng.next() < 0.5) for (const x of [-3, 3]) banner(x, D - 0.05, Math.PI);
  },
  // Two braziers (the room's 2 point lights) and the room type's props.
  props({ P, rng, room, group, lights, solids, solid, gapTo, put, trim, flame }) {
    // Always two braziers, so every room has the same light count and shares compiled programs.
    const spots = rng.pick([[[-2.8, -4.4], [2.8, -4.4]], [[-2.8, 4.4], [2.8, 4.4]], [[-5.5, -3.4], [5.5, 3.4]], [[-5.5, 3.4], [5.5, -3.4]]]);
    for (const [x, z] of spots) {
      put("keep_brazier", x, 0, z, x + z);
      const glow = glowSprite(P.fire, 2.4);
      glow.position.set(x, 1.5, z);
      const light = new THREE.PointLight(P.fire, 4, 7, 2);
      light.position.set(x, 1.9, z);
      group.add(glow, light);
      lights.push(light);
      flame(x, 1.14, z, 0.72, light, glow);
      solid(x, z, 0.45, 0.45);
    }

    if (room.type === "combat") {
      const layout = rng.pick(["blocks", "crates", "low walls"]);
      if (layout === "blocks")
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          const x = sx * (4.2 + rng.next() * 0.6), z = sz * (2 + rng.next() * 0.5);
          put("keep_block", x, 0, z, (vary(x, z, 4) * Math.PI) / 2);
          solid(x, z, 0.6, 0.6, false, 1.1);
        }
      else if (layout === "low walls") for (const sx of [-1, 1]) { put("keep_lowwall", sx * 4.5, 0, 0, sx > 0 ? 0 : Math.PI); solid(sx * 4.5, 0, 0.25, 1.5, false, 1); }
      else
        for (let n = rng.int(3, 5), tries = 0; n > 0 && tries < 50; tries++) {
          const x = (rng.next() * 2 - 1) * 6, z = (rng.next() * 2 - 1) * 3.4;
          if (Math.hypot(x, z) < 3 || solids.some((b) => gapTo(b, x, z) < 1.4)) continue;
          put(vary(x, z, 3) ? "crate" : "barrel", x, 0, z);
          solid(x, z, 0.45, 0.45, false, 0.9);
          if (rng.next() < 0.4) put("crate_small", x, 0.9, z, 0.5);
          n--;
        }
    } else if (room.type === "treasure") {
      put("keep_block", 0, 0, 0, 0, { sy: 0.8 / 1.1 });
      put("chest", 0, 0.8, 0);
      solid(0, 0, 0.6, 0.6, false, 1.35); // up to the coins
      const glow = glowSprite(P.gold, 1.8);
      glow.position.set(0, 1.3, 0);
      group.add(glow);
    } else if (room.type === "shrine") {
      put("keep_altar", 0, 0, -4.2);
      for (const [cx, h] of [[-1.05, 0.26], [-0.86, 0.16], [1.03, 0.2], [0.84, 0.3]]) flame(cx, 1 + h, -4.08, 0.13); // its candles
      solid(0, -4.2, 1.2, 0.5, false, 1);
    } else if (room.type === "start") put("keep_ring", 0, 0, 0);
    trim(["keep_rubble"], 7);
  },
  // Dark planks on braced beams across the room.
  ceiling({ P, W, D, T, BODY, mat, put }, roof) {
    roof.add(mat(P.wood), place(new THREE.PlaneGeometry(2 * (W + T), 2 * (D + T)), 0, BODY, 0, Math.PI / 2));
    for (let x = -W + 1.5; x < W; x += 3) put("keep_truss", x, BODY, 0, 0, { to: "roof" });
  },
  win: "The keep falls quiet. The Anchor holds.",
  intro: [
    "A storybook keep, half burned, half remembered.",
    "Its armor still stands guard long after its people left.",
    "The Anchor hums. You do not belong here, and the keep knows it.",
  ],
};
