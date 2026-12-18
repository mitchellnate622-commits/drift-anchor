import * as THREE from "three";
import { toonMaterial, outlineFor } from "../render/toon.js";
import { glowSprite, createBlobs } from "../world/models.js";
import { place } from "../world/merge.js";
import { createRng } from "../core/rng.js";

const CYAN = "#5ff4ff", GOLD = "#f0c060", INK = "#120e16";
export const PORTAL_AT = [-2.7, -1.6], KEEPER_AT = [2.6, -1.2];

// The Drift: a floating island under a starry sky, with a rift portal and the keeper's shrine.
// The hero stands at the origin in the hero scene; this scene is drawn as its world.
export function createHub() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#0a0912");
  const rng = createRng(11);
  const outlined = (geom, m) => {
    const mesh = new THREE.Mesh(geom, m);
    mesh.add(outlineFor(mesh, { color: INK, thickness: 0.04 }));
    return mesh;
  };

  // Island: a jagged downward rock with a grass cap.
  const rockGeom = new THREE.ConeGeometry(4.6, 4.2, 10, 3).rotateX(Math.PI).translate(0, -2.2, 0);
  const p = rockGeom.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < -0.2 && p.getY(i) > -4.2) {
    p.setX(i, p.getX(i) * (0.8 + rng.next() * 0.35));
    p.setZ(i, p.getZ(i) * (0.8 + rng.next() * 0.35));
    p.setY(i, p.getY(i) + (rng.next() - 0.5) * 0.5);
  }
  rockGeom.computeVertexNormals();
  scene.add(outlined(rockGeom, toonMaterial({ color: "#5a4a5e" })));
  scene.add(outlined(new THREE.CylinderGeometry(4.75, 4.6, 0.35, 10).translate(0, -0.17, 0), toonMaterial({ color: "#4f8a5a" })));
  for (const [x, z, s] of [[-1.2, 1.6, 0.22], [1.5, 2.2, 0.3], [3.4, 1.2, 0.26], [-3.6, 0.6, 0.34], [0.6, -3.2, 0.28]]) // stones
    scene.add(outlined(place(new THREE.IcosahedronGeometry(s, 0), x, s * 0.4, z, rng.next(), rng.next()), toonMaterial({ color: "#7d6f82" })));
  for (const [x, z, s] of [[-7, -5, 0.8], [7.5, -6, 1.1], [-5.5, 3, 0.5], [6, 2.5, 0.6]]) { // drifting shards
    const g = place(new THREE.IcosahedronGeometry(s, 0), x, -1 + rng.next() * 2, z, rng.next(), rng.next());
    scene.add(outlined(g, toonMaterial({ color: "#4a3d52" })));
  }

  // Rift portal: an emissive ring with a soft glow and a dark core.
  const portal = new THREE.Group();
  portal.position.set(PORTAL_AT[0], 1.45, PORTAL_AT[1]);
  portal.rotation.y = 0.55;
  const ring = outlined(new THREE.TorusGeometry(1.05, 0.11, 6, 28), toonMaterial({ color: CYAN, emissive: CYAN }));
  const core = new THREE.Mesh(new THREE.CircleGeometry(0.98, 28), new THREE.MeshBasicMaterial({ color: "#0b1830" }));
  const glow = glowSprite(CYAN, 3.6);
  glow.position.z = -0.7; // behind the disc, so the sprite's plane never cuts through it
  portal.add(ring, core, glow);
  scene.add(portal);

  // Keeper shrine: a stone plinth with a hovering gold shard.
  const keeper = new THREE.Group();
  keeper.position.set(KEEPER_AT[0], 0, KEEPER_AT[1]);
  const stone = toonMaterial({ color: "#b9ab98" });
  keeper.add(outlined(new THREE.BoxGeometry(1.1, 0.3, 1.1).translate(0, 0.15, 0), stone));
  keeper.add(outlined(new THREE.CylinderGeometry(0.3, 0.38, 1.1, 6).translate(0, 0.85, 0), stone));
  keeper.add(outlined(new THREE.BoxGeometry(0.9, 0.16, 0.9).translate(0, 1.48, 0), stone));
  const shard = outlined(new THREE.OctahedronGeometry(0.24, 0), toonMaterial({ color: GOLD, emissive: GOLD }));
  shard.position.y = 2.0;
  const halo = glowSprite(GOLD, 1.8);
  halo.position.y = 2.0;
  keeper.add(shard, halo);
  scene.add(keeper);

  // Stars: one points draw on a big sphere, a few tinted.
  const n = 500, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const u = rng.next() * 2 - 1, a = rng.next() * Math.PI * 2, r = Math.sqrt(1 - u * u);
    pos.set([Math.cos(a) * r * 60, u * 60, Math.sin(a) * r * 60], i * 3);
    c.set(rng.pick(["#ffffff", "#ffffff", "#bfe8ff", "#ffd9a8", "#d8b8ff"])).multiplyScalar(0.5 + rng.next() * 0.5);
    c.toArray(col, i * 3);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  sg.setAttribute("color", new THREE.BufferAttribute(col, 3));
  scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true })));
  for (const [x, y, z, hex, s] of [[-30, 14, -40, "#5d2f7e", 40], [34, 4, -36, "#2f4a86", 34]]) { // faint nebulae
    const g = glowSprite(hex, s);
    g.position.set(x, y, z);
    g.material.opacity = 0.35;
    scene.add(g);
  }

  const blobs = createBlobs(1);
  blobs.begin(); blobs.add(0, 0, 0.45); blobs.end();
  scene.add(blobs.mesh);
  const sun = new THREE.DirectionalLight("#e8e0ff", 1.6);
  sun.position.set(4, 10, 6);
  scene.add(new THREE.HemisphereLight("#b8c0ff", "#2a2034", 1.6), sun);

  const look = new THREE.Vector3(0, 0.5, -0.6), hits = [];
  return {
    scene, portal, keeper,
    // Frames the island from the front with a slow sway, and animates the portal and the shard.
    update(camera, t) {
      camera.position.set(Math.sin(t * 0.15) * 0.8, 2.3, 8.4);
      camera.lookAt(look);
      ring.rotation.z = t * 0.6;
      shard.rotation.y = t * 1.2;
      shard.position.y = halo.position.y = 2.0 + Math.sin(t * 1.7) * 0.08;
    },
    // "portal" | "keeper" | null for a ray from a tap.
    pick(ray) {
      hits.length = 0;
      ray.intersectObjects([portal, keeper], true, hits);
      let o = hits.find((h) => !h.object.isSprite)?.object; // glow sprites are bigger than what they light
      while (o && o !== portal && o !== keeper) o = o.parent;
      return o === portal ? "portal" : o === keeper ? "keeper" : null;
    },
  };
}
