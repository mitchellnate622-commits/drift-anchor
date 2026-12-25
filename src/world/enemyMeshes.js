import * as THREE from "three";

// The enemies' bodies, modelled in Blender (tools/blender) and packed into assets/enemies.bin (its layout: build.py).
// Read once, before anything is built: enemyMesh(kind) is a geometry like world/merge.js makes, with aPart per vertex.
async function read() {
  const url = new URL("../../assets/enemies.bin", import.meta.url);
  for (let tries = 0; ; tries++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`enemies.bin: ${r.status}`);
      return await r.arrayBuffer();
    } catch (e) {
      if (tries === 3) throw e;
      await new Promise((ok) => setTimeout(ok, 600 * (tries + 1))); // a dropped connection
    }
  }
}
const buf = await read(), start = 4 + new DataView(buf).getUint32(0, true);
const HEAD = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, start - 4)));
const pad = (n) => n + (-n & 3);

export function enemyMesh(kind) {
  const { v, i, at, lo, hi } = HEAD[kind], g = new THREE.BufferGeometry(), c = new THREE.Color();
  let o = start + at;
  const take = (T, n) => { const a = new T(buf, o, n); o += pad(n * T.BYTES_PER_ELEMENT); return a; };
  const p = take(Int16Array, v * 3), n = take(Int8Array, v * 3), rgb = take(Uint8Array, v * 3), part = take(Uint8Array, v), idx = take(Uint16Array, i);
  const col = new Float32Array(v * 3);
  for (let k = 0; k < v; k++) c.setRGB(rgb[k * 3] / 255, rgb[k * 3 + 1] / 255, rgb[k * 3 + 2] / 255, THREE.SRGBColorSpace).toArray(col, k * 3);
  g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(p, (q, k) => lo[k % 3] + ((q + 32768) / 65535) * (hi[k % 3] - lo[k % 3])), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(Float32Array.from(n, (q) => q / 127), 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setAttribute("aPart", new THREE.BufferAttribute(Float32Array.from(part), 1));
  return g.setIndex(new THREE.BufferAttribute(idx.slice(), 1));
}
