import * as THREE from "three";
import { outlineFor } from "../render/toon.js";

// Positions, normals and index only: toon materials here use no textures, so uvs are dropped.
// With `colors` (one THREE.Color per geometry; null keeps that geometry's own color attribute) it also writes a
// vertex color attribute,
// with `parts` (one number per geometry) a float `aPart` attribute.
export function mergeGeometries(geoms, colors, parts) {
  let nv = 0, ni = 0;
  for (const g of geoms) {
    nv += g.attributes.position.count;
    ni += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  const col = colors && new Float32Array(nv * 3), part = parts && new Float32Array(nv);
  let v = 0, i = 0;
  for (const [gi, g] of geoms.entries()) {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array, v * 3);
    nor.set(g.attributes.normal.array, v * 3);
    if (col && !colors[gi]) col.set(g.attributes.color.array.subarray(0, n * 3), v * 3);
    else if (col) for (let k = 0; k < n; k++) colors[gi].toArray(col, (v + k) * 3);
    if (part) part.fill(parts[gi], v, v + n);
    if (g.index) for (const k of g.index.array) idx[i++] = k + v;
    else for (let k = 0; k < n; k++) idx[i++] = k + v;
    v += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  if (col) out.setAttribute("color", new THREE.BufferAttribute(col, 3));
  if (part) out.setAttribute("aPart", new THREE.BufferAttribute(part, 1));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), t = new THREE.Vector3(), s = new THREE.Vector3();
// Bakes a transform into a fresh geometry: place(geom, x, y, z, rx, ry, rz, sx, sy, sz).
export function place(geom, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return geom.applyMatrix4(m4.compose(t.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), s.set(sx, sy, sz)));
}

// Collects geometries per material, then builds one mesh per material (with an outline if asked).
export function kit() {
  const byMat = new Map();
  return {
    add(mat, geom) {
      if (!byMat.has(mat)) byMat.set(mat, []);
      byMat.get(mat).push(geom);
    },
    build(parent, { outline, cast = false, receive = cast } = {}) {
      for (const [mat, geoms] of byMat) {
        const mesh = new THREE.Mesh(mergeGeometries(geoms, mat.vertexColors && geoms.map(() => null)), mat); // vertex-coloured pieces keep their own
        mesh.castShadow = cast;
        mesh.receiveShadow = receive;
        if (outline) mesh.add(outlineFor(mesh, outline));
        parent.add(mesh);
      }
      return parent;
    },
  };
}
