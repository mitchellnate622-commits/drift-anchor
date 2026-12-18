import * as THREE from "three";
import { toonMaterial, outlineFor, heroMaterial, withHeroDepth } from "../render/toon.js";
import { STYLES } from "../render/styles.js";
import { mergeGeometries, place } from "./merge.js";

// Every model faces +z (Object3D.lookAt points +z at the target) and stands on y = 0.
const { Box, Cyl, Cone, Ico, Sphere, Torus } = {
  Box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  Cyl: (rt, rb, h, n = 8, open = false) => new THREE.CylinderGeometry(rt, rb, h, n, 1, open),
  Cone: (r, h, n = 6) => new THREE.ConeGeometry(r, h, n),
  Ico: (r) => new THREE.IcosahedronGeometry(r, 0),
  Sphere: (r, w, h) => new THREE.SphereGeometry(r, w, h),
  Torus: (r, t, rs, ts, arc) => new THREE.TorusGeometry(r, t, rs, ts, arc),
};

const radialCache = new Map();
// A soft round texture, white for additive glows, black for blob shadows.
function radialTexture(rgb = "255,255,255") {
  if (radialCache.has(rgb)) return radialCache.get(rgb);
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, `rgba(${rgb},1)`);
  grad.addColorStop(0.4, `rgba(${rgb},0.45)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  radialCache.set(rgb, tex);
  return tex;
}

export function glowSprite(color, size) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: radialTexture(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  }));
  s.scale.setScalar(size);
  return s;
}

const m4 = new THREE.Matrix4();
// All actor blob shadows in one instanced draw: begin(), add(x, z, radius) per actor, end().
export function createBlobs(cap) {
  const geom = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ map: radialTexture("0,0,0"), transparent: true, depthWrite: false, opacity: 0.55 });
  const mesh = new THREE.InstancedMesh(geom, mat, cap);
  mesh.frustumCulled = false;
  mesh.count = 0;
  let n = 0;
  return {
    mesh,
    begin() { n = 0; },
    add(x, z, r) { if (n < cap) mesh.setMatrixAt(n++, m4.makeScale(r, 1, r).setPosition(x, 0.02, z)); },
    end() { mesh.count = n; mesh.instanceMatrix.needsUpdate = true; },
  };
}

const CYAN = "#5ff4ff";

export function makeHero() {
  const hero = new THREE.Group();
  const body = new THREE.Group();
  const coat = heroMaterial("#2a3442"), trim = heroMaterial("#c3cad6"), dark = heroMaterial("#17161c");
  const mask = heroMaterial("#e9f6f8");
  mask.emissive.set(CYAN);
  mask.emissiveIntensity = 0.55;
  const gear = heroMaterial("#1c2c34");
  gear.emissive.set(CYAN);
  gear.emissiveIntensity = 1.6;
  const parts = [
    [dark, place(Cyl(0.08, 0.09, 0.22, 5), -0.11, 0.11)],
    [dark, place(Cyl(0.08, 0.09, 0.22, 5), 0.11, 0.11)],
    [coat, place(Cyl(0.24, 0.42, 0.82, 8, true), 0, 0.6)], // long coat skirt
    [coat, place(Cyl(0.2, 0.24, 0.46, 8, true), 0, 1.24)],
    [trim, place(Cyl(0.13, 0.21, 0.12, 8, true), 0, 1.52)], // collar
    [dark, place(Sphere(0.14, 8, 5), 0, 1.66)],
    [mask, place(Cyl(0.11, 0.1, 0.04, 6), 0, 1.66, 0.125, Math.PI / 2, 0, 0, 1, 1, 1.25)],
    [gear, place(Torus(0.085, 0.025, 3, 10), 0, 1.3, 0.21)],
    [coat, place(Cyl(0.06, 0.075, 0.56, 5), -0.27, 1.16, 0, 0, 0, -0.12)],
    [coat, place(Cyl(0.06, 0.075, 0.56, 5), 0.27, 1.16, 0, 0, 0, 0.12)],
  ];
  for (const [m, g] of parts) {
    const mesh = new THREE.Mesh(g, m);
    mesh.userData.body = true;
    body.add(mesh);
  }
  const halo = new THREE.Sprite(withHeroDepth(new THREE.SpriteMaterial({
    map: radialTexture(), color: CYAN, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  }), "hero-halo-v1"));
  halo.scale.setScalar(0.55);
  halo.position.set(0, 1.3, 0.24);
  halo.userData.body = true;
  body.add(halo);
  hero.add(body);

  // First-person hand in camera space (-z forward): sleeve, glove and the Rift Blade.
  const hand = new THREE.Group();
  const blade = heroMaterial("#d8fbff");
  blade.emissive.set(CYAN);
  blade.emissiveIntensity = 0.7;
  for (const [m, g] of [
    [coat, place(Cyl(0.05, 0.06, 0.34, 6), 0, 0, 0.12, Math.PI / 2)],
    [dark, place(Box(0.09, 0.1, 0.11), 0, 0, -0.08)],
    [dark, place(Box(0.2, 0.03, 0.05), 0, 0.06, -0.09, -0.8)],
    [blade, place(Box(0.035, 0.7, 0.012), 0, 0.3, -0.34, -0.8)], // tilted forward, away from the eye
  ]) hand.add(new THREE.Mesh(g, m));
  hand.rotation.set(0, 0.15, -0.15);
  hand.updateMatrix();
  hand.userData.rest = hand.matrix.clone();
  hand.matrixAutoUpdate = false;
  hand.visible = false;
  hero.add(hand);

  hero.userData = { body, hand, blobR: 0.45 };
  return hero;
}

const inv = new THREE.Matrix4();
const HAND_AT = new THREE.Matrix4().makeTranslation(0.3, -0.32, -0.5);
// First person hides the body and holds the hand in front of the camera.
export function poseHero(hero, camera, firstPerson) {
  const { body, hand } = hero.userData;
  body.visible = !firstPerson;
  hand.visible = firstPerson;
  if (!firstPerson) return;
  hero.updateMatrixWorld();
  camera.updateMatrixWorld();
  hand.matrix.multiplyMatrices(inv.copy(hero.matrixWorld).invert(), camera.matrixWorld).multiply(HAND_AT).multiply(hand.userData.rest);
}

const OUTLINE = { color: STYLES.medieval.outline, thickness: 0.025 };
// Builders name a color per part; a glowing part is { glow, emissive }.
const mat = (color, emissive) => (emissive ? { glow: color, emissive } : color);

const BUILDERS = {
  knight(k) {
    const steel = mat("#a3abc8"), red = mat("#8e2f3a"), dark = mat("#2b2730");
    for (const x of [-0.12, 0.12]) k.add(steel, place(Box(0.16, 0.7, 0.18), x, 0.35));
    k.add(red, place(Cyl(0.3, 0.36, 0.3, 8, true), 0, 0.78));
    k.add(steel, place(Box(0.56, 0.6, 0.34), 0, 1.2));
    k.add(red, place(Box(0.34, 0.74, 0.02), 0, 1.02, 0.18));
    for (const x of [-1, 1]) {
      k.add(steel, place(Ico(0.17), 0.36 * x, 1.46));
      k.add(steel, place(Box(0.13, 0.55, 0.14), 0.38 * x, 1.12));
    }
    k.add(steel, place(Cyl(0.17, 0.19, 0.34, 8), 0, 1.7));
    k.add(steel, place(Cone(0.17, 0.2, 8), 0, 1.97));
    k.add(dark, place(Box(0.26, 0.04, 0.03), 0, 1.72, 0.18));
    k.add(red, place(Box(0.04, 0.16, 0.32), 0, 2.08));
    k.add(steel, place(Box(0.06, 0.95, 0.02), 0.42, 1.2, 0.3, 0.5));
    k.add(dark, place(Box(0.24, 0.04, 0.06), 0.42, 0.82, 0.1, 0.5));
    k.add(red, place(Box(0.5, 0.66, 0.06), -0.5, 1.05, 0.12, 0, -0.35));
    k.add(steel, place(Cyl(0.09, 0.09, 0.04, 6), -0.48, 1.08, 0.17, Math.PI / 2, -0.35));
  },
  gargoyle(k) {
    const stone = mat("#7d8579"), wing = mat("#5c6359"), dark = mat("#2b2a2e"), eye = mat("#ff9a3c", "#ff7a1c");
    k.add(stone, place(Ico(0.32), 0, 1.45, 0, 0, 0, 0, 1, 1.1, 0.9));
    k.add(stone, place(Box(0.3, 0.26, 0.3), 0, 1.86, 0.12));
    k.add(stone, place(Box(0.18, 0.12, 0.16), 0, 1.8, 0.3));
    for (const x of [-1, 1]) {
      k.add(dark, place(Cone(0.05, 0.24, 4), 0.1 * x, 2.06, 0.05, -0.5, 0, -0.3 * x));
      k.add(eye, place(Box(0.07, 0.04, 0.02), 0.08 * x, 1.9, 0.28));
      k.add(wing, place(Box(0.72, 0.04, 0.38), 0.55 * x, 1.66, -0.1, 0, 0, 0.4 * x));
      k.add(wing, place(Box(0.55, 0.03, 0.3), 1.05 * x, 1.93, -0.15, 0, 0, 0.75 * x));
      k.add(stone, place(Cone(0.07, 0.36, 4), 0.22 * x, 1.18, 0.12, Math.PI));
      k.add(stone, place(Cone(0.09, 0.42, 4), 0.14 * x, 1.0, -0.05, Math.PI));
    }
    k.add(stone, place(Cone(0.06, 0.65, 4), 0, 1.2, -0.42, -2));
  },
  archer(k) {
    const cloth = mat("#4f5a34"), leather = mat("#6b4a2e"), dark = mat("#1e1a1c"), wood = mat("#8a6236"), eye = mat("#ffd27a", "#ffb84a");
    k.add(cloth, place(Cyl(0.2, 0.36, 1.1, 8, true), 0, 0.55));
    k.add(leather, place(Cyl(0.18, 0.21, 0.45, 8, true), 0, 1.32));
    k.add(cloth, place(Cone(0.22, 0.46, 8), 0, 1.78, -0.02));
    k.add(dark, place(Ico(0.13), 0, 1.64, 0.04));
    for (const x of [-1, 1]) {
      k.add(eye, place(Box(0.04, 0.02, 0.02), 0.045 * x, 1.66, 0.16));
      k.add(leather, place(Box(0.1, 0.45, 0.1), 0.26 * x, 1.2, 0.08, -0.5));
    }
    k.add(cloth, place(Box(0.42, 0.95, 0.03), 0, 1.02, -0.22, 0.1));
    k.add(leather, place(Cyl(0.07, 0.07, 0.5, 6), 0.08, 1.42, -0.24, 0, 0, 0.3));
    k.add(wood, place(Torus(0.5, 0.025, 3, 8, Math.PI), -0.32, 1.25, 0.08, 0, -Math.PI / 2, -Math.PI / 2));
    k.add(dark, place(Box(0.01, 1.0, 0.01), -0.32, 1.25, 0.08));
  },
  // A giant animated suit of armor with nothing inside but embers. Authored at 1x, scaled up.
  hollow_regent(k) {
    const steel = mat("#686f92"), gold = mat("#d0a548"), cape = mat("#5a2742"), dark = mat("#141218"), ember = mat("#ff8a3d", "#ff6a1a");
    for (const x of [-1, 1]) {
      k.add(steel, place(Cyl(0.2, 0.17, 0.46, 10), 0.15 * x, 0.68));
      k.add(steel, place(Cyl(0.15, 0.2, 0.42, 10), 0.15 * x, 0.24));
      k.add(steel, place(Box(0.2, 0.1, 0.32), 0.15 * x, 0.05, 0.06));
      k.add(gold, place(Torus(0.17, 0.03, 4, 12), 0.15 * x, 0.46, 0, Math.PI / 2));
      k.add(steel, place(Sphere(0.24, 10, 6), 0.42 * x, 1.52));
      k.add(gold, place(Torus(0.22, 0.03, 4, 12), 0.42 * x, 1.44, 0, Math.PI / 2));
      k.add(steel, place(Cyl(0.1, 0.12, 0.4, 8), 0.45 * x, 1.18, 0.02));
      k.add(steel, place(Cyl(0.11, 0.1, 0.36, 8), 0.45 * x, 0.86, 0.12, -0.5));
      k.add(steel, place(Box(0.16, 0.18, 0.2), 0.45 * x, 0.7, 0.24));
      k.add(ember, place(Sphere(0.035, 6, 4), 0.07 * x, 1.93, 0.16));
      k.add(cape, place(Box(0.55, 1.5, 0.04), 0.25 * x, 0.98, -0.3, 0.12, -0.25 * x));
    }
    k.add(steel, place(Cyl(0.36, 0.44, 0.34, 12, true), 0, 0.98));
    k.add(steel, place(Cyl(0.42, 0.33, 0.62, 12), 0, 1.4));
    k.add(gold, place(Torus(0.36, 0.04, 4, 16), 0, 1.12, 0, Math.PI / 2));
    k.add(dark, place(Box(0.06, 0.42, 0.06), 0, 1.4, 0.37));
    k.add(ember, place(Box(0.03, 0.34, 0.03), 0, 1.4, 0.39));
    k.add(steel, place(Cyl(0.16, 0.24, 0.12, 10), 0, 1.74));
    k.add(steel, place(Cyl(0.17, 0.19, 0.32, 10), 0, 1.92));
    k.add(dark, place(Box(0.26, 0.05, 0.04), 0, 1.93, 0.17));
    k.add(gold, place(Cyl(0.2, 0.19, 0.08, 10, true), 0, 2.1));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      k.add(gold, place(Cone(0.035, 0.14, 4), Math.sin(a) * 0.19, 2.2, Math.cos(a) * 0.19));
    }
    // Greatsword planted point-down in front, both gauntlets on the pommel.
    k.add(steel, place(Box(0.09, 1.1, 0.025), 0, 0.55, 0.42));
    k.add(gold, place(Box(0.42, 0.05, 0.07), 0, 1.12, 0.42));
    k.add(dark, place(Cyl(0.03, 0.03, 0.2, 6), 0, 1.25, 0.42));
    k.add(gold, place(Ico(0.05), 0, 1.38, 0.42));
  },
};
const SCALE = { hollow_regent: 1.65 };
const BLOB = { knight: 0.5, gargoyle: 0.55, archer: 0.42, hollow_regent: 0.75 };

const templates = new Map();
let actorMat;
// One vertex-colored mesh per kind (2 draw calls with outline; blobs are instanced), so crowds fit the budget.
// The boss keeps its embers as a second, emissive mesh; small enemies merge glow parts as bright colors.
// Copies share geometry and materials with one template per kind.
export function makeEnemy(kind) {
  if (!templates.has(kind)) {
    const gs = [], cs = [], glow = [];
    let glowColor;
    BUILDERS[kind]({
      add(c, geom) {
        if (c.glow && kind === "hollow_regent") { glow.push(geom); glowColor = c; }
        else { gs.push(geom); cs.push(new THREE.Color(c.glow ?? c)); }
      },
    });
    actorMat ??= Object.assign(toonMaterial({ color: "#ffffff" }).clone(), { vertexColors: true });
    const g = new THREE.Group();
    const mesh = new THREE.Mesh(mergeGeometries(gs, cs), actorMat);
    mesh.add(outlineFor(mesh, OUTLINE));
    g.add(mesh);
    if (glow.length) g.add(new THREE.Mesh(mergeGeometries(glow), toonMaterial({ color: glowColor.glow, emissive: glowColor.emissive })));
    g.scale.setScalar(SCALE[kind] ?? 1);
    templates.set(kind, g);
  }
  const e = templates.get(kind).clone();
  e.userData.kind = kind;
  e.userData.blobR = BLOB[kind] * (SCALE[kind] ?? 1);
  return e;
}
