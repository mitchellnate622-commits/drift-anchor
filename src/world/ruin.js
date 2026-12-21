import * as THREE from "three";
import { place } from "./merge.js";
import { Box, Cyl } from "./room.js";
import { glowSprite } from "./models.js";

const cone = (r, h, n = 6) => new THREE.ConeGeometry(r, h, n);
const ball = (r) => new THREE.IcosahedronGeometry(r, 0);

export const RUIN = {
  id: "ruin",
  name: "The Verdant Ruin",
  style: "overgrown",
  open: true, // outdoors: no rock round the rooms, no roof; low ruined walls are the barrier (world/room.js)
  palette: {
    sky: "#a8cfe0",
    floor: "#5f7a3e",
    mortar: "#5a7438", // the ground just round the room, under the grass
    wall: "#9a9784",
    stone: "#a8a48e",
    wood: "#5a3d26",
    metal: "#3a3f36",
    gold: "#e8d27a",
    fire: "#d8ff7a",
    leaf: "#4f7a35",
    leafDark: "#355a26",
    moss: "#5f8a3a",
    path: "#8a7350",
    banners: ["#3f5a2a"],
  },
  ambient: { sky: "#d8ecff", ground: "#4a5a3a", intensity: 1.5 }, // open sky over grass
  sun: { color: "#fff2c0", dir: [0.4, 1, 0.25], intensity: 2.8 }, // a warm afternoon
  fog: [22, 60],
  enemies: ["goblin", "mage", "golem", "beetle"],
  boss: "troll",
  win: "The grove exhales. The Anchor holds.",
  intro: [
    "A temple the forest took back, stone by stone.",
    "Roots hold the walls up now. Something heavy sleeps under the moss.",
    "The Anchor glows green to match the leaves. It is not fooled.",
  ],

  // What's left of the temple walls: low broken stubs with moss, some gaps, now and then a taller stone. The wall's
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
  // Grass over the dark earth, broken flagstones showing through, and a dirt path from the middle to every doorway.
  floor({ P, W, D, rng, mat, floor, room }) {
    floor.add(mat(P.floor), place(new THREE.PlaneGeometry(2 * W, 2 * D), 0, 0.005, 0, -Math.PI / 2));
    const dirt = mat(P.path);
    for (const dir of Object.keys(room.doors)) {
      const alongZ = dir === "n" || dir === "s", sgn = dir === "s" || dir === "e" ? 1 : -1, L = alongZ ? D : W;
      floor.add(dirt, place(new THREE.PlaneGeometry(2, L), alongZ ? 0 : (sgn * L) / 2, 0.015, alongZ ? (sgn * L) / 2 : 0, -Math.PI / 2, 0, alongZ ? 0 : Math.PI / 2));
    }
    floor.add(dirt, place(new THREE.CircleGeometry(1.6, 14), 0, 0.016, 0, -Math.PI / 2));
    const flag = mat("#8a8674");
    for (let x = -W + 1.5; x < W; x += 2.2) for (let z = -D + 1.3; z < D; z += 2.2)
      if (rng.next() < 0.35) floor.add(flag, place(new THREE.PlaneGeometry(1.5, 1.5), x + rng.next() * 0.4 - 0.2, 0.012, z + rng.next() * 0.4 - 0.2, -Math.PI / 2, 0, rng.next() * 0.3 - 0.15));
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
  props({ P, rng, room, mat, group, props, bare, lights, solids, solid, gapTo, stone, block }) {
    const bark = mat("#5a4232"), leaf = mat(P.leaf), leafDark = mat(P.leafDark), moss = mat(P.moss), wisp = mat(P.fire, P.fire);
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
    // Trees: a trunk and two clumps of leaves, too tall to jump. None in the boss room: the troll needs the space.
    for (let n = room.type === "boss" ? 0 : rng.int(2, 3), t = 0; n > 0 && t < 40; t++) {
      const x = (rng.next() * 2 - 1) * 6.2, z = (rng.next() * 2 - 1) * 3.6, h = 2.6 + rng.next() * 1.2;
      if (!free(x, z, 1.6)) continue;
      props.add(bark, place(Cyl(0.22, 0.32, h, 7), x, h / 2, z));
      for (const [s, rx] of [[1, 0.5], [-1, -0.4]]) props.add(bark, place(Cyl(0.08, 0.14, 0.7, 5), x + 0.25 * s, 0.2, z + 0.1 * s, rx, 0, 0.9 * s)); // roots
      props.add(leaf, place(ball(1.2), x, h + 0.4, z, 0, rng.next(), 0, 1, 0.75, 1));
      props.add(leafDark, place(ball(0.8), x + 0.5, h + 1.0, z - 0.3));
      solid(x, z, 0.35, 0.35);
      n--;
    }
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
      props.add(leaf, place(ball(1.4), 0.4, 3.6, -4.6, 0, 0, 0, 1, 0.7, 1));
    } else if (room.type === "start") { // a ring of small white flowers where the Wanderer lands
      const petal = mat("#f2eed8", "#f2eed8");
      for (let k = 0; k < 12; k++) bare.add(petal, place(ball(0.06), Math.cos(k * 0.524) * 1.5, 0.06, Math.sin(k * 0.524) * 1.5));
    }
  },
  // Open sky: no roof.
  ceiling() {},
  // The land round the room: grass out to the fog, a ring of trees and bushes behind the old walls, scattered stones,
  // and each doorway's path running on out of sight.
  surround({ P, W, D, T, rng, mat, floor, bare, room }) {
    floor.add(mat(P.floor), place(new THREE.PlaneGeometry(140, 140), 0, -0.02, 0, -Math.PI / 2));
    const dirt = mat(P.path), bark = mat("#5a4232"), leaf = mat(P.leaf), leafDark = mat(P.leafDark), stone = mat(P.stone);
    const OUT = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };
    for (const dir of Object.keys(room.doors)) {
      const [ox, oz] = OUT[dir], edge = (ox ? W : D) + T;
      floor.add(dirt, place(new THREE.PlaneGeometry(2, 24), ox * (edge + 12), 0.005, oz * (edge + 12), -Math.PI / 2, 0, ox ? Math.PI / 2 : 0));
    }
    // Clear of every doorway's path (|across| > 2 within 26 m of it), outside the walls.
    const onPath = (x, z) => Object.keys(room.doors).some((dir) => { const [ox, oz] = OUT[dir]; return (ox ? Math.abs(z) : Math.abs(x)) < 2.2 && (ox ? x * ox : z * oz) > 0; });
    for (let n = 0, t = 0; n < 46 && t < 400; t++) {
      const x = (rng.next() * 2 - 1) * 26, z = (rng.next() * 2 - 1) * 20;
      if ((Math.abs(x) < W + T + 1 && Math.abs(z) < D + T + 1) || onPath(x, z)) continue;
      const h = 2.4 + rng.next() * 2.2, r = 1 + rng.next() * 0.8;
      bare.add(bark, place(Cyl(0.2, 0.3, h, 6), x, h / 2, z));
      bare.add(n % 2 ? leaf : leafDark, place(ball(r), x, h + r * 0.5, z, 0, rng.next(), 0, 1, 0.8, 1));
      if (n % 3 === 0) bare.add(leaf, place(ball(0.6), x + 0.9, 0.4, z + 0.3, 0, 0, 0, 1, 0.6, 1)); // a bush at its foot
      if (n % 5 === 0) bare.add(stone, place(Box(0.8, 0.5 + rng.next(), 0.6), x - 1.2, 0.4, z, 0, rng.next(), 0.2));
      n++;
    }
  },
};
