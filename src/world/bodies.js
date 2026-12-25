import * as THREE from "three";
import { toonMaterial } from "../render/toon.js";

// The bodies modelled in Blender (tools/blender), packed into assets/ (the layout: tools/blender/build.py) and read once,
// before anything is built. v: written by build.py, so a browser never pairs this code with an older file.
const FILES = ["props.bin?v=f9bc6478", "enemies.bin?v=dce48ced", "heroes.bin?v=91bf1ab8"];
async function read(file) {
  const url = new URL(`../../assets/${file}`, import.meta.url);
  for (let tries = 0; ; tries++) {
    try {
      const r = await fetch(url, { cache: tries ? "reload" : "default", signal: AbortSignal.timeout(30000 * 2 ** tries) });
      if (!r.ok) throw new Error(`${file}: ${r.status}`);
      const buf = await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
      const start = 4 + new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, start - 4)));
      if (buf.byteLength !== start + head.size) throw new Error(`${file}: cut short`);
      return { buf, start, kinds: head.kinds };
    } catch (e) {
      if (tries < 3) { await new Promise((ok) => setTimeout(ok, 600 * (tries + 1))); continue; } // a dropped connection
      const p = document.getElementById("loading");
      if (p) p.textContent = "Could not load the game. Check your connection and reload.";
      throw e;
    }
  }
}
const [PROPS, ENEMIES, HEROES] = await Promise.all(FILES.map(read));

const pad = (n) => n + (-n & 3), tmp = new THREE.Color();
const attr = (g, name, a, n) => g.setAttribute(name, new THREE.BufferAttribute(a, n));
// Walks a mesh's arrays in order; the first two are the same in both files.
function open({ buf, start }, { v, at, lo, hi }) {
  let o = start + at;
  const take = (T, n) => { const a = new T(buf, o, n); o += pad(n * T.BYTES_PER_ELEMENT); return a; };
  const p = take(Int16Array, v * 3), n = take(Int8Array, v * 3), g = new THREE.BufferGeometry();
  attr(g, "position", Float32Array.from(p, (q, k) => lo[k % 3] + ((q + 32768) / 65535) * (hi[k % 3] - lo[k % 3])), 3);
  attr(g, "normal", Float32Array.from(n, (q) => q / 127), 3);
  return { g, take };
}

// An enemy as one geometry, with a colour and its joint (aPart) per vertex.
export function enemyMesh(kind) {
  const h = ENEMIES.kinds[kind], { g, take } = open(ENEMIES, h), rgb = take(Uint8Array, h.v * 3), part = take(Uint8Array, h.v), col = new Float32Array(h.v * 3);
  for (let k = 0; k < h.v; k++) tmp.setRGB(rgb[k * 3] / 255, rgb[k * 3 + 1] / 255, rgb[k * 3 + 2] / 255, THREE.SRGBColorSpace).toArray(col, k * 3);
  attr(g, "color", col, 3);
  attr(g, "aPart", Float32Array.from(part), 1);
  return g.setIndex(new THREE.BufferAttribute(take(Uint16Array, h.i).slice(), 1));
}

// Vertex colours from a part's [palette index, occlusion, wear, _] bytes: darker in the hollows, lighter on the edges.
function colour(g, a, v, rgb) {
  const col = new Float32Array(v * 3);
  for (let k = 0; k < v; k++) {
    const c = rgb[a[k * 4]], open = a[k * 4 + 1] / 255, wear = (a[k * 4 + 2] / 255) * 0.16 * open, f = (x) => x * open + (1 - x * open) * wear;
    tmp.setRGB(f(c.r), f(c.g), f(c.b), THREE.SRGBColorSpace).toArray(col, k * 3);
  }
  attr(g, "color", col, 3);
}
const palette = (pal, paint) => pal.map((c) => tmp.set(paint(c)).getRGB({}, THREE.SRGBColorSpace));

// A hero as pieces to hang on its joints: [{ joint, mat (0 plain, with vertex colours; 1 mask, 2 gear, 3 blade), geometry,
// ghost (the big pieces, for the afterimage, if asked for; null for none) }]. paint: "#rrggbb" -> its colour in the picked palette.
export function heroParts(kind, paint, ghosts) {
  const { pal, parts } = HEROES.kinds[kind], rgb = palette(pal, paint);
  return parts.map((h) => {
    const { g, take } = open(HEROES, h), a = take(Uint8Array, h.v * 4), idx = take(Uint16Array, h.i);
    if (!h.m) colour(g, a, h.v, rgb);
    g.setIndex(new THREE.BufferAttribute(idx.slice(), 1));
    const big = !ghosts ? [] : idx.filter((_, k) => a[idx[k - (k % 3)] * 4 + 3]);
    return { joint: h.j, mat: h.m, geometry: g, ghost: big.length ? g.clone().deleteAttribute("color").setIndex(new THREE.BufferAttribute(big, 1)) : null };
  });
}

// What the worlds' pieces are drawn with: one material for all of them, and one for what glows.
export const PAINTED = Object.assign(toonMaterial({ color: "#ffffff" }).clone(), { vertexColors: true });
export const LIT = new THREE.MeshBasicMaterial({ vertexColors: true });
LIT.color.setScalar(1.35); // over 1: it blooms

// One of the worlds' pieces: [its plain geometry, its glowing one], vertex-coloured, either null. Kept and shared: clone
// before changing one. swap: { "#rrggbb": its colour in this room }.
const made = new Map();
export function prop(name, swap = {}) {
  const key = name + JSON.stringify(swap);
  if (!made.has(key)) {
    const { pal, parts } = PROPS.kinds[name], rgb = palette(pal, (c) => swap[c] ?? c), out = [null, null];
    for (const h of parts) {
      const { g, take } = open(PROPS, h);
      colour(g, take(Uint8Array, h.v * 4), h.v, rgb);
      out[h.m] = g.setIndex(new THREE.BufferAttribute(take(Uint16Array, h.i).slice(), 1));
    }
    made.set(key, out);
  }
  return made.get(key);
}
