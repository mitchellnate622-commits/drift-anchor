import * as THREE from "three";
import { toonMaterial, outlineFor } from "../render/toon.js";
import { STYLES } from "../render/styles.js";
import { kit, place, mergeGeometries } from "./merge.js";

// Room space: centered on the origin, x in [-9, 9], z in [-6, 6], north = -z. Walls stand outside that box.
const W = 9, D = 6, T = 0.6, BODY = 6.0, MERLON = 0.4, GAP = 1.2, DOOR_H = 2.6;
export const CEILING_Y = BODY; // main.js hides the ceiling when the camera rises above it (top-down view)
export const ROOM_W = W, ROOM_D = D; // the room's half-size: the camera stays inside it
export const Box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const Cyl = (rt, rb, h, n = 8) => new THREE.CylinderGeometry(rt, rb, h, n);
const SIDES = { n: [true, -D - T / 2], s: [true, D + T / 2], w: [false, -W - T / 2], e: [false, W + T / 2] };
const TOWERS = new Set(["boss", "shrine", "treasure"]);

// Invisible door-gap quads: camera ray targets only, so a camera behind a doorway fades the wall around it.
const GAP_MAT = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const gapTo = (b, x, z) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));

// world.open: an outdoor world. Its rooms skip the stone over the doorways and the dark door passages, and its
// surround(ctx) hook dresses the land around the room in place of the solid rock (the walls stay as barriers).
export function buildRoom(room, world, rng) {
  const P = world.palette, open = !!world.open;
  const ink = STYLES[world.style].outline;
  const mat = (color, emissive) => toonMaterial({ color, emissive });
  const group = new THREE.Group();
  const walls = [], doors = [], solids = [], lights = [], gaps = [];
  const props = kit(), bare = kit(), floor = kit(), hall = kit();
  const solid = (x, z, hw, hd, wall = false, h) => solids.push({ x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, wall, h });

  // Walls are collected first: pillars and banners mounted on a wall join its mesh (vertex colors),
  // so they fade with it. Each wall is then its own mesh with its own material, so the camera can fade it alone.
  const wallDefs = [];
  const addWall = (x0, x1, z0, z1) => {
    const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const { gs, cs } = world.wall(ctx, x0, x1, z0, z1); // the world's wall shape (geometries and their colours)
    wallDefs.push({ x0, x1, z0, z1, gs, cs });
    solid(cx, cz, w / 2, d / 2, true);
  };
  const mount = (x, z, hex, geom) => {
    const def = wallDefs.find((d) => gapTo(d, x, z) < 0.8);
    def.gs.push(geom);
    def.cs.push(new THREE.Color(hex));
  };

  const stone = mat(P.stone), metal = mat(P.metal), gold = mat(P.gold), wood = mat(P.wood), fire = mat(P.fire, P.fire), dark = mat("#2a2230");
  // What a world's room hooks (world.wall, mounts, floor, props, ceiling) build with. block is added before props.
  // Whatever joins the ceiling group is hidden while the camera is above it (main.js), so the top-down view stays open.
  const ceiling = new THREE.Group();
  group.add(ceiling);
  const ctx = { P, rng, room, W, D, T, BODY, MERLON, mat, place, Box, Cyl, group, ceiling, props, bare, floor, lights, solids, mount, solid, gapTo,
    stone, metal, gold, wood, fire, dark, block: null };
  for (const [dir, [alongX, c]] of Object.entries(SIDES)) {
    const L = alongX ? W + T : D; // north and south walls run long to close the corners
    const door = room.doors[dir] !== undefined;
    for (const [a, b] of door ? [[-L, -GAP], [GAP, L]] : [[-L, L]])
      alongX ? addWall(a, b, c - T / 2, c + T / 2) : addWall(c - T / 2, c + T / 2, a, b);
    if (!door) continue;
    const at = (o, y) => (alongX ? [o, y, c] : [c, y, o]);
    const bars = [];
    for (let i = 0; i < 7; i++) bars.push(place(Cyl(0.045, 0.045, 2.5, 6), ...at(-1.05 + i * 0.35, 1.25)));
    for (const y of [0.6, 1.9]) bars.push(place(alongX ? Box(2.4, 0.1, 0.08) : Box(0.08, 0.1, 2.4), ...at(0, y)));
    // No shadow: the map is not redrawn when it opens. Own transparent material: the bars fade with their wall.
    const mesh = new THREE.Mesh(mergeGeometries(bars), Object.assign(metal.clone(), { transparent: true }));
    mesh.renderOrder = -1;
    group.add(mesh);
    wallDefs.at(-1).bars = wallDefs.at(-2).bars = mesh;
    const gap = new THREE.Mesh(new THREE.PlaneGeometry(2 * GAP, BODY + MERLON), GAP_MAT);
    gap.position.set(...at(0, (BODY + MERLON) / 2));
    if (!alongX) gap.rotation.y = Math.PI / 2;
    gap.visible = false;
    group.add(gap);
    gaps.push([gap, wallDefs.at(-2), wallDefs.at(-1)]);
    for (const s of open ? [] : [-1, 1]) { // the wall above the door in two halves, each part of the wall segment beside it
      const hh = BODY - DOOR_H, [x, y, z] = at(s * 0.65, DOOR_H + hh / 2);
      mount(x, z, P.stone, place(alongX ? Box(1.3, hh, T + 0.1) : Box(T + 0.1, hh, 1.3), x, y, z));
    }
    // A short dark passage behind the doorway, so it opens onto stone instead of the void.
    const out = c > 0 ? 1 : -1, len = 3, mid = c + out * (T / 2 + len / 2);
    const pass = (o, y, w, h, l) => (alongX ? place(Box(w, h, l), o, y, mid) : place(Box(l, h, w), mid, y, o));
    if (!open) {
      for (const s of [-1, 1]) hall.add(dark, pass(s * (GAP + 0.15), DOOR_H / 2, 0.3, DOOR_H, len));
      hall.add(dark, pass(0, DOOR_H + 0.15, 2 * GAP + 0.6, 0.3, len));
      hall.add(dark, alongX ? place(Box(2 * GAP, DOOR_H, 0.3), 0, DOOR_H / 2, c + out * (T / 2 + len)) : place(Box(0.3, DOOR_H, 2 * GAP), c + out * (T / 2 + len), DOOR_H / 2, 0));
      hall.add(dark, pass(0, 0.005, 2 * GAP, 0.01, len));
    }
    floor.add(mat(P.floor), place(new THREE.PlaneGeometry(alongX ? 2.3 : T + 0.6, alongX ? T + 0.6 : 2.3), ...at(0, 0.01), -Math.PI / 2));
    const [x, , z] = at(0, 0);
    const d = { dir, x, z, mesh, isOpen: false, open() { mesh.visible = false; d.isOpen = true; }, close() { mesh.visible = true; d.isOpen = false; } };
    doors.push(d);
  }

  if (TOWERS.has(room.type))
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x0 = sx * 6.8, z0 = sz * 3.8;
      addWall(Math.min(x0, sx * W), Math.max(x0, sx * W), Math.min(z0, sz * D), Math.max(z0, sz * D));
    }

  // Floor: flagstones over dark mortar (one tone: posterize turns close tones into a checkerboard).
  const base = new THREE.Mesh(new THREE.PlaneGeometry(2 * W + 6, 2 * D + 6).rotateX(-Math.PI / 2), mat(P.mortar));
  base.receiveShadow = true;
  group.add(base);
  world.floor(ctx);

  world.mounts(ctx); // things fixed to the walls join the wall meshes, so they fade with them

  for (const d of wallDefs) {
    const m = mat("#ffffff").clone();
    m.vertexColors = true;
    m.transparent = true; // always: toggling it would recompile the shader (OPAQUE define) on the first fade
    const mesh = new THREE.Mesh(mergeGeometries(d.gs, d.cs), m);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.add(outlineFor(mesh, { color: ink, thickness: 0.04 }));
    // Walls sit in the transparent list; -1 draws them before additive glows so they never cover one.
    mesh.renderOrder = mesh.children[0].renderOrder = -1;
    mesh.userData.bars = d.bars;
    d.mesh = mesh;
    group.add(mesh);
    walls.push(mesh);
  }
  for (const [gap, a, b] of gaps) {
    gap.userData.fadeWith = [a.mesh, b.mesh];
    walls.push(gap);
  }

  const block = (m, x, z, w, h, d) => {
    props.add(m, place(Box(w, h, d), x, h / 2, z));
    solid(x, z, w / 2, d / 2, false, h); // low enough to jump onto
  };
  ctx.block = block;
  world.props(ctx); // the world's props, and exactly 2 point lights (every room shares compiled programs)

  // The ceiling: dark planks with beams across the room. It casts no shadow (the sun still lights the room).
  const roof = kit();
  world.ceiling(ctx, roof);
  roof.build(ceiling);
  if (open) world.surround(ctx); // an open world dresses the land round the room
  // Solid rock around the room, flush with the top of the walls: from the top-down view the room reads as
  // cut into stone, not floating in the void. Each door keeps a channel for its passage, roofed above it.
  let rockMesh = null, rubble = null;
  if (!open) {
    const chunks = [], rockG = [], rockC = [], FAR = 30, PASS_END = 3.3, darks = ["#26232b", "#2e2a33", "#3a3540", "#33292a"];
    for (const [dir, [alongX, c]] of Object.entries(SIDES)) {
      const out = Math.sign(c), inner = Math.abs(c) + T / 2, A = alongX ? FAR : D + T, half = GAP + 0.3;
      const slab = (a0, a1, d0, d1, y0 = 0, y1 = BODY) => {
        const ca = (a0 + a1) / 2, cd = out * (d0 + d1) / 2, la = a1 - a0, ld = d1 - d0, h = y1 - y0, cy = (y0 + y1) / 2;
        rockG.push(alongX ? place(Box(la, h, ld), ca, cy, cd) : place(Box(ld, h, la), cd, cy, ca));
        rockC.push(new THREE.Color(rng.pick(darks)));
      };
      // Uneven run of 3-5 chunks, each a near row (3 m deep, tops BODY - 4.1..BODY - 2.9, rubble sits here) and a far row.
      const run = (a0, a1) => {
        const n = rng.int(3, 5), cuts = [a0];
        for (let i = 1; i < n; i++) cuts.push(a0 + ((i + rng.next() * 0.6 - 0.3) * (a1 - a0)) / n);
        cuts.push(a1);
        for (let i = 0; i < n; i++) {
          const top = BODY - 3.5 + (rng.next() * 2 - 1) * 0.6;
          slab(cuts[i], cuts[i + 1], inner, inner + 3, 0, top);
          slab(cuts[i], cuts[i + 1], inner + 3, FAR, 0, BODY - 2.5 + rng.next() * 2.8);
          chunks.push({ alongX, out, inner, a0: cuts[i], a1: cuts[i + 1], top });
        }
      };
      if (room.doors[dir] === undefined) { run(-A, A); continue; }
      run(-A, -half);
      run(half, A);
      slab(-half, half, inner + PASS_END, FAR, 0, BODY - 2.5 + rng.next() * 2.8);
      slab(-half, half, inner, inner + PASS_END, DOOR_H + 0.3, DOOR_H + 0.9);
    }
    rockMesh = new THREE.Mesh(mergeGeometries(rockG, rockC), Object.assign(mat("#ffffff").clone(), { vertexColors: true }));
    rockMesh.receiveShadow = true;
    group.add(rockMesh);
    // Rubble: boulders (jittered dodecahedra) and tilted wall chunks heaped on the rock, one merged vertex-colored mesh.
    const rg = [], rc = [], tones = ["#2e2a33", "#3a3540", "#4a3d33", "#55493e", "#26232b", "#6a6a72", "#7a6a58"].map((c) => new THREE.Color(c));
    // depth: metres out from the wall's outer face (kept >= r + 0.1 so nothing pokes into the room)
    const rubbleAt = (geom, ch, a, r, color, depth, tilt = 0, lift = 0.2) => {
      const d = ch.inner + Math.max(r + 0.1, Math.min(r + 0.1 + depth, 2.7, 3 - r)), y = ch.top + r * lift;
      rg.push(place(geom, ...(ch.alongX ? [a, y, ch.out * d] : [ch.out * d, y, a]), tilt, rng.next() * 6.28, tilt * 0.7));
      rc.push(color);
    };
    const pickChunk = (r) => {
      for (let t = 0; t < 20; t++) {
        const ch = rng.pick(chunks), lo = ch.a0 + r, hi = ch.a1 - r;
        if (hi > lo) return [ch, lo + rng.next() * (hi - lo)];
      }
    };
    const boulder = (r) => {
      const g = new THREE.DodecahedronGeometry(r, 0), p = g.attributes.position, sd = rng.next() * 100;
      for (let k = 0; k < p.count; k++) { // same jitter for coincident vertices, so faces stay joined
        const h = Math.sin((p.getX(k) * 12.9 + p.getY(k) * 78.2 + p.getZ(k) * 37.7) * 43758.5 + sd) * 0.5 + 0.5;
        p.setXYZ(k, p.getX(k) * (0.7 + h * 0.6), p.getY(k) * (0.55 + h * 0.4), p.getZ(k) * (0.7 + h * 0.6));
      }
      g.computeVertexNormals();
      return g;
    };
    for (let i = rng.int(80, 120); i > 0; i--) { // boulders, mostly within ~3 m of the wall
      const r = 0.3 + rng.next() * rng.next() * 1.1, pc = pickChunk(r);
      if (pc) rubbleAt(boulder(r), pc[0], pc[1], r, rng.pick(tones), 0.2 + rng.next() ** 2 * 2.4);
    }
    for (let i = rng.int(16, 22); i > 0; i--) { // big ones piled right at the edge
      const r = 0.8 + rng.next() * 0.8, pc = pickChunk(r);
      if (pc) rubbleAt(boulder(r), pc[0], pc[1], r, rng.pick(tones), rng.next() * 0.8, 0, 0.1);
    }
    for (let i = rng.int(26, 34); i > 0; i--) { // flat slivers of rock
      const w = 0.5 + rng.next() * 0.8, pc = pickChunk(w);
      if (pc) rubbleAt(Box(w, 0.1 + rng.next() * 0.15, w * (0.5 + rng.next() * 0.5)), pc[0], pc[1], w, rng.pick(tones), rng.next() * 3.5, 0.05 + rng.next() * 0.2, 0.1);
    }
    for (let i = rng.int(12, 16); i > 0; i--) { // broken wall chunks, leaning
      const w = 1.2 + rng.next() * 1.0, h = 0.9 + rng.next() * 0.9, pc = pickChunk(w / 2);
      if (pc) rubbleAt(Box(w, h, 0.6), pc[0], pc[1], w / 2, rng.pick(tones), rng.next() * 3, 0.2 + rng.next() * 0.3, 0.3);
    }
    rubble = new THREE.Mesh(mergeGeometries(rg, rc), Object.assign(mat("#ffffff").clone(), { vertexColors: true }));
    rubble.receiveShadow = true;
    group.add(rubble);
  }
  // Door passages: main.js shows them only while the camera is inside the room (from outside they'd block the view).
  const passages = new THREE.Group();
  hall.build(passages);
  group.add(passages);
  props.build(group, { outline: { color: ink, thickness: 0.03 }, cast: true });
  bare.build(group);
  floor.build(group, { receive: true });

  const spawnPoints = [];
  for (let x = -7; x <= 7; x++) for (let z = -4; z <= 4; z++)
    if (Math.hypot(x, z) >= 4 && !solids.some((b) => gapTo(b, x, z) < (b.wall ? 2 : 1.2))) spawnPoints.push({ x, z });

  // Frees only what this room created. Shared toon/outline materials, the shared sprite geometry
  // and the glow texture stay cached for the next room.
  const dispose = () => {
    group.removeFromParent();
    group.traverse((o) => {
      if (o.isMesh || o.isPoints) o.geometry.dispose(); // outlines share their wall's geometry; a second dispose is a no-op
      if (o.isSprite) o.material.dispose();
    });
    for (const w of walls) if (w.material !== GAP_MAT) w.material.dispose();
    for (const d of doors) d.mesh.material.dispose();
    rubble?.material.dispose();
    rockMesh?.material.dispose();
    for (const l of lights) group.remove(l);
  };
  return { group, ceiling, passages, size: { w: 18, d: 12 }, doors, walls, spawnPoints: rng.shuffle(spawnPoints), solids, lights, dispose };
}
