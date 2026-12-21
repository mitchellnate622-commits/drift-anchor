import * as THREE from "three";
import { place } from "./merge.js";
import { Box, Cyl } from "./room.js";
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
  fog: [24, 60],
  // Room hooks (world/room.js builds the shared shell and calls these in order; ctx carries its helpers).
  // Wall segments: a plain stone body with merlons along the top.
  wall({ P, BODY, MERLON }, x0, x1, z0, z1) {
    const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const gs = [place(Box(w, BODY, d), cx, BODY / 2, cz)];
    const alongX = w >= d, len = alongX ? w : d, n = Math.max(1, Math.round(len / 1.2));
    for (let i = 0; i < n; i++) {
      const o = (alongX ? x0 : z0) + ((i + 0.5) * len) / n;
      gs.push(alongX ? place(Box(0.6, MERLON, d), o, BODY + MERLON / 2, cz) : place(Box(w, MERLON, 0.6), cx, BODY + MERLON / 2, o));
    }
    const wallColor = new THREE.Color(P.wall);
    return { gs, cs: gs.map(() => wallColor) };
  },
  // Flagstones over dark mortar (one tone: posterize turns close tones into a checkerboard).
  floor({ P, W, D, mat, floor }) {
    for (let x = -W + 1; x < W; x += 2) for (let z = -D + 1; z < D; z += 2)
      floor.add(mat(P.floor), place(new THREE.PlaneGeometry(1.88, 1.88), x, 0.01, z, -Math.PI / 2));
  },
  // Pillars and banners, mounted on the walls.
  mounts({ P, rng, room, W, D, BODY, mount, solid }) {
    const pillar = (x, z) => {
      mount(x, z, P.stone, place(Box(0.9, 0.3, 0.9), x, 0.15, z));
      mount(x, z, P.stone, place(Cyl(0.3, 0.3, BODY - 0.6, 8), x, BODY / 2, z)); // floor to ceiling
      mount(x, z, P.stone, place(Box(0.8, 0.3, 0.8), x, BODY - 0.15, z));
      solid(x, z, 0.45, 0.45);
    };
    for (const x of [-5, 5]) for (const sz of [-1, 1]) pillar(x, sz * (D - 0.2));
    if (room.type === "boss" || rng.next() < 0.5) for (const sx of [-1, 1]) for (const z of [-2.6, 2.6]) pillar(sx * (W - 0.2), z);

    const cloth = rng.pick(P.banners);
    const banner = (x, z, sz) => {
      mount(x, z, cloth, place(Box(0.9, 2.8, 0.05), x, 3.4, z));
      mount(x, z, P.gold, place(Box(1.1, 0.06, 0.08), x, 4.83, z));
      mount(x, z, P.gold, place(Box(0.28, 0.28, 0.04), x, 3.7, z + 0.03 * sz, 0, 0, Math.PI / 4));
    };
    for (const x of [-3, 3]) banner(x, -D + 0.05, 1);
    if (rng.next() < 0.5) for (const x of [-3, 3]) banner(x, D - 0.05, -1);
  },
  // Two braziers (the room's 2 point lights) and the room type's props.
  props({ P, rng, room, mat, group, props, bare, lights, solids, solid, gapTo, stone, metal, gold, wood, fire, block }) {
    // Always two braziers, so every room has the same light count and shares compiled programs.
    const spots = rng.pick([[[-2.8, -4.4], [2.8, -4.4]], [[-2.8, 4.4], [2.8, 4.4]], [[-5.5, -3.4], [5.5, 3.4]], [[-5.5, 3.4], [5.5, -3.4]]]);
    for (const [x, z] of spots) {
      props.add(metal, place(Cyl(0.3, 0.3, 0.08, 8), x, 0.04, z));
      props.add(metal, place(Cyl(0.07, 0.12, 0.9, 6), x, 0.5, z));
      props.add(metal, place(Cyl(0.42, 0.24, 0.26, 8), x, 1.05, z));
      bare.add(fire, place(new THREE.ConeGeometry(0.28, 0.55, 6), x, 1.42, z));
      const glow = glowSprite(P.fire, 2.4);
      glow.position.set(x, 1.5, z);
      const light = new THREE.PointLight(P.fire, 4, 7, 2);
      light.position.set(x, 1.9, z);
      group.add(glow, light);
      lights.push(light);
      solid(x, z, 0.45, 0.45);
    }

    if (room.type === "combat") {
      const layout = rng.pick(["blocks", "crates", "low walls"]);
      if (layout === "blocks")
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) block(stone, sx * (4.2 + rng.next() * 0.6), sz * (2 + rng.next() * 0.5), 1.2, 1.1, 1.2);
      else if (layout === "low walls") for (const sx of [-1, 1]) block(stone, sx * 4.5, 0, 0.5, 1, 3);
      else
        for (let n = rng.int(3, 5), tries = 0; n > 0 && tries < 50; tries++) {
          const x = (rng.next() * 2 - 1) * 6, z = (rng.next() * 2 - 1) * 3.4;
          if (Math.hypot(x, z) < 3 || solids.some((b) => gapTo(b, x, z) < 1.4)) continue;
          block(wood, x, z, 0.9, 0.9, 0.9);
          if (rng.next() < 0.4) props.add(wood, place(Box(0.6, 0.6, 0.6), x, 1.2, z, 0, 0.5));
          n--;
        }
    } else if (room.type === "treasure") {
      block(stone, 0, 0, 1.2, 0.8, 1.2);
      props.add(gold, place(Box(1.4, 0.12, 1.4), 0, 0.86, 0));
      const glow = glowSprite(P.gold, 1.8);
      glow.position.set(0, 1.3, 0);
      group.add(glow);
    } else if (room.type === "shrine") {
      block(stone, 0, -4.2, 2.4, 1, 1);
      props.add(gold, place(Box(2.6, 0.1, 1.2), 0, 1.05, -4.2));
    } else if (room.type === "start") {
      bare.add(mat(P.gold, P.gold), place(new THREE.RingGeometry(1.4, 1.6, 24), 0, 0.02, 0, -Math.PI / 2));
    }
  },
  // Dark planks with beams across the room.
  ceiling({ W, D, T, BODY, wood, dark }, roof) {
    roof.add(wood, place(new THREE.PlaneGeometry(2 * (W + T), 2 * (D + T)), 0, BODY, 0, Math.PI / 2));
    for (let x = -W + 1.5; x < W; x += 3) roof.add(dark, place(Box(0.35, 0.35, 2 * D + 2 * T), x, BODY - 0.18, 0));
  },
  win: "The keep falls quiet. The Anchor holds.",
  intro: [
    "A storybook keep, half burned, half remembered.",
    "Its armor still stands guard long after its people left.",
    "The Anchor hums. You do not belong here, and the keep knows it.",
  ],
};
