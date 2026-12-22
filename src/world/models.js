import * as THREE from "three";
import { fpHand, FP_REST } from "../core/fpHand.js";
import { COLORS } from "../core/colors.js";
import { heroMaterial, heroOutline, withHeroDepth } from "../render/toon.js";
import { mergeGeometries, place } from "./merge.js";
import { JOINTS, createPose, heroPose, copyPose, crossfade } from "../core/heroPose.js";
import { gripWeight, twoBone } from "../core/reach.js";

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
const HIP_Y = 0.95, BLADE_LEN = 0.97;
// Shoulder pivot (spine space), upper arm and forearm-to-fist lengths: the left arm's reach uses the same numbers.
const ARM_X = 0.26, ARM_Y = 0.43, UPPER = 0.3, FORE = 0.29;
const GRIP_Z = -0.22; // the left fist's place on the grip, along the blade's axis below the right fist
// The blade's rest in the fist: tipped 0.6 rad forward-down, turned 0.2 rad outward (both hands can reach the grip).
const BLADE_REST = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.6, -0.2, 0, "YXZ"));

// The Wanderer: a rig of pivots (names from core/heroPose JOINTS) posed each frame by applyHeroPose.
// Faceted and toon-shaded like the mobs. Each joint's plain parts merge into one vertex-coloured mesh with an ink
// outline; glowing parts (mask, gear, rune line) are a mesh each. About 1k triangles.
// color: the palette (core/colors), which swaps some body colours and the glow.
export function makeHero(kind = "wanderer", color = 0) {
  const B = BODIES[kind] ?? BODIES.wanderer, V = COLORS[kind]?.[color], GLOW = V?.glow ?? B.glow, paint = (c) => V?.map?.[c] ?? c;
  const hero = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(B.scale); // tall, small or big; the same joints, so every move fits
  const skin = heroMaterial("#ffffff"); // the plain parts: vertex colours
  skin.vertexColors = true;
  skin.side = THREE.DoubleSide; // the open coat skirt and hood show their lining
  const mask = heroMaterial(B.mask ?? "#e9f6f8");
  mask.emissive.set(GLOW);
  mask.emissiveIntensity = 0.55;
  const gear = heroMaterial("#1c2c34");
  gear.emissive.set(GLOW);
  gear.emissiveIntensity = 1.6;
  const blade = heroMaterial(B.edge ?? "#d8fbff"); // the weapon's glow (Ember Weapon, hurt flash): hero.js finds it by weaponGlow
  blade.emissive.set(GLOW);
  blade.emissiveIntensity = 1.4;
  blade.userData.weaponGlow = true;
  const COAT = "#2e3a4c", COAT2 = "#222a38", TRIM = "#c9d0da", DARK = "#1b1a22", LEATHER = "#4a3426", METAL = "#7c8798", STEEL = "#cfdde4";

  const joints = {};
  const J = (name, parent, x, y, z) => {
    const o = new THREE.Object3D();
    o.position.set(x, y, z);
    o.rotation.order = "YXZ"; // raise (x) and splay (z) first, then sweep around the vertical (y)
    parent.add(o);
    return (joints[name] = o);
  };
  const hips = J("hips", body, 0, HIP_Y, 0);
  hips.rotation.order = "XZY"; // lean and roll stay put while the hips spin (Spin slash)
  const spine = J("spine", hips, 0, 0.05, 0);
  J("head", spine, 0, 0.55, 0);
  J("scarf", spine, 0, 0.5, -0.1);
  J("coat", hips, 0, 0, 0);
  for (const [s, side] of [[1, "l"], [-1, "r"]]) { // the hero faces +z, so its left is +x
    J(side + "Fore", J(side + "Arm", spine, ARM_X * s, ARM_Y, 0), 0, -UPPER, 0);
    J(side + "Shin", J(side + "Thigh", hips, 0.11 * s, -0.03, 0), 0, -0.44, 0);
  }
  J("blade", joints.rFore, 0, -0.31, 0);
  // A second whole body (the Werewolf's beast): each joint carries both, "m_" and "b_"; applyHeroPose shows one.
  const forms = B.beast ? BEAST.map((n) => [J("m_" + n, joints[n], 0, 0, 0), J("b_" + n, joints[n], 0, 0, 0)]) : null;
  if (forms) for (const [, b] of forms) { b.scale.setScalar(OFF); b.visible = false; }
  if (B.alt) { J("main", joints.blade, 0, 0, 0); J("alt", joints.blade, 0, 0, 0).scale.setScalar(OFF); } // two weapons in one hand: applyHeroPose shows one

  const parts = []; // [joint, colour or glow material, geometry, in the afterimage silhouette]
  const add = (j, c, g, ghost = false) => parts.push([joints[j], paint(c), g, ghost]);
  let tip = [0, 0, BLADE_LEN], tipJoint = "blade", gripAt = [0, 0, GRIP_Z], rest = BLADE_REST, haloAt = ["spine", 0, 0.3, 0.24], bowAt = null;
  if (kind !== "wanderer" && BODIES[kind]) {
    ({ tip, tipJoint, gripAt, rest, haloAt, bow: bowAt } = B.build({ add, gear, mask, blade }));
  } else {
  // Torso: a faceted chest wider at the shoulders, a darker chest plate, lapels, belt, buckle, pouch, the Anchor gear.
  add("spine", COAT, place(Cyl(0.235, 0.165, 0.5, 6), 0, 0.25, 0, 0, Math.PI / 6, 0, 1, 1, 0.72), true);
  add("spine", COAT2, place(Cyl(0.2, 0.15, 0.3, 6), 0, 0.33, 0.04, 0, Math.PI / 6, 0, 1, 1, 0.7));
  add("spine", TRIM, place(Cyl(0.13, 0.18, 0.14, 6, true), 0, 0.53, 0, 0, Math.PI / 6));
  add("spine", LEATHER, place(Cyl(0.19, 0.18, 0.07, 6), 0, 0.03, 0, 0, Math.PI / 6, 0, 1, 1, 0.78));
  add("spine", METAL, place(Box(0.07, 0.06, 0.03), 0, 0.03, 0.15));
  add("spine", LEATHER, place(Box(0.08, 0.09, 0.06), -0.13, -0.02, 0.09, 0, 0.5));
  for (const s of [1, -1]) add("spine", TRIM, place(Box(0.05, 0.34, 0.02), 0.075 * s, 0.31, 0.155, 0, 0, -0.3 * s));
  add("spine", gear, place(Torus(0.075, 0.022, 4, 8), 0, 0.3, 0.17));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    add("spine", gear, place(Box(0.03, 0.03, 0.03), Math.sin(a) * 0.105, 0.3 + Math.cos(a) * 0.105, 0.17, 0, 0, -a));
  }
  // Head: a pointed hood swept back, the glowing mask and its eye slits.
  add("head", DARK, place(Cone(0.18, 0.46, 7), 0, 0.2, -0.04, -0.32, 0, 0, 1, 1, 1.05), true);
  add("head", DARK, place(Cyl(0.18, 0.2, 0.12, 7, true), 0, 0.02, -0.01));
  add("head", mask, place(Cyl(0.1, 0.085, 0.045, 6), 0, 0.11, 0.13, Math.PI / 2, 0, 0, 1, 1, 1.3));
  for (const s of [1, -1]) add("head", DARK, place(Box(0.06, 0.016, 0.02), 0.04 * s, 0.13, 0.16, 0, 0, 0.3 * s));
  // Scarf: two long tapered tails from the back of the neck.
  for (const s of [1, -1]) add("scarf", TRIM, place(Cyl(0.05, 0.028, 0.62, 4), 0.045 * s, -0.3, -0.04, 0, Math.PI / 4, 0.07 * s, 1, 1, 0.3), true);
  // Coat: a faceted skirt open at the front (so the legs stride through), a shorter over-layer, pointed back tails.
  add("coat", COAT, place(new THREE.CylinderGeometry(0.2, 0.39, 0.64, 7, 1, true, 0.75, Math.PI * 2 - 1.5), 0, -0.3), true);
  add("coat", COAT2, place(new THREE.CylinderGeometry(0.205, 0.3, 0.3, 7, 1, true, 0.9, Math.PI * 2 - 1.8), 0, -0.1));
  for (const s of [1, -1]) add("coat", COAT, place(Cone(0.1, 0.34, 3), 0.09 * s, -0.76, -0.36, Math.PI + 0.28, 0, 0, 1, 1, 0.25), true);
  for (const side of ["l", "r"]) {
    const s = side === "l" ? 1 : -1;
    add(side + "Arm", METAL, place(new THREE.SphereGeometry(0.115, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2), 0.015 * s, 0.01, 0, 0, 0, -0.35 * s, 1, 0.8, 1)); // pauldron
    add(side + "Arm", COAT, place(Cyl(0.07, 0.056, 0.3, 6), 0, -0.15), true);
    add(side + "Fore", LEATHER, place(Cyl(0.058, 0.048, 0.24, 6), 0, -0.12), true);
    add(side + "Fore", METAL, place(Cyl(0.078, 0.06, 0.1, 6), 0, -0.19)); // bracer
    add(side + "Fore", DARK, place(Ico(0.05), 0, -FORE, 0.01, 0, 0, 0, 1, 1.25, 1.1)); // gauntlet fist
    add(side + "Thigh", DARK, place(Cyl(0.085, 0.062, 0.44, 6), 0, -0.22), true);
    add(side + "Shin", DARK, place(Cyl(0.06, 0.05, 0.3, 6), 0, -0.17), true);
    add(side + "Shin", LEATHER, place(Cyl(0.085, 0.066, 0.12, 6), 0, -0.3)); // boot cuff
    add(side + "Shin", LEATHER, place(Cyl(0.035, 0.075, 0.24, 5), 0, -0.42, 0.06, Math.PI / 2, 0, 0, 1, 1, 0.55), true); // pointed boot
  }
  // The Rift Blade as a two-hander, built along +z from the right fist, then set to BLADE_REST in the hand: a long
  // wrapped grip (the left fist closes on it at GRIP_Z), swept crossguard, steel blade with a glowing rune line.
  for (const [c, g, ghost] of [
    [LEATHER, place(Cyl(0.024, 0.024, 0.3, 6), 0, 0, -0.1, Math.PI / 2)],
    [METAL, place(Ico(0.04), 0, 0, -0.27)],
    [METAL, place(Box(0.1, 0.04, 0.05), 0, 0, 0.07), true],
    [METAL, place(Cone(0.03, 0.16, 4), 0.12, 0.02, 0.07, 0, 0, -1.9)],
    [METAL, place(Cone(0.03, 0.16, 4), -0.12, 0.02, 0.07, 0, 0, 1.9)],
    [STEEL, place(Cyl(0.032, 0.048, 0.72, 4), 0, 0, 0.46, Math.PI / 2, 0, 0, 1, 1, 0.28), true], // flat diamond section
    [STEEL, place(Cone(0.032, 0.16, 4), 0, 0, 0.9, Math.PI / 2, 0, 0, 1, 1, 0.28), true],
    [blade, place(Box(0.012, 0.016, 0.52), 0, 0, 0.42)],
  ]) add("blade", c, g.applyMatrix4(BLADE_REST), ghost);
  }

  const byJoint = new Map(); // joint -> Map(colour string or material -> [geometries])
  for (const [j, c, g] of parts) {
    if (!byJoint.has(j)) byJoint.set(j, new Map());
    const m = byJoint.get(j);
    if (!m.has(c)) m.set(c, []);
    m.get(c).push(g);
  }
  for (const [j, byC] of byJoint) {
    const plain = [], colors = [];
    for (const [c, gs] of byC) {
      if (typeof c === "string") { for (const g of gs) { plain.push(g); colors.push(new THREE.Color(c)); } continue; }
      const glow = new THREE.Mesh(mergeGeometries(gs), c);
      glow.userData.body = true;
      j.add(glow);
    }
    if (!plain.length) continue;
    const mesh = new THREE.Mesh(mergeGeometries(plain, colors), skin);
    mesh.userData.body = true;
    mesh.add(heroOutline(mesh));
    j.add(mesh);
  }
  const bladeTip = new THREE.Object3D(); // the weapon's tip (a fist for the Martial Artist): trails and the floor check
  bladeTip.position.set(...tip);
  if (tipJoint === "blade") bladeTip.position.applyMatrix4(rest);
  joints[tipJoint].add(bladeTip);
  let grip = null; // where the left fist closes on a two-handed grip (none: the left arm keeps its pose)
  if (gripAt) {
    grip = new THREE.Object3D();
    grip.position.set(...gripAt).applyMatrix4(rest);
    joints.blade.add(grip);
  }
  const lHand = new THREE.Object3D(); // the left fist
  lHand.position.set(0, -FORE, 0);
  joints.lFore.add(lHand);

  const bow = bowAt && makeBow(joints.lFore, bowAt, blade, skin);

  // Rift Wings: four feathered blades a side on the back, glowing; shown only on the mid-air jump (poseWings).
  const wingMat = (color, opacity) => withHeroDepth(new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
  }), "hero-wing-v1");
  const wingMats = [wingMat("#e8fdff", 0.8), wingMat(CYAN, 0.35), wingMat("#ffffff", 0.9)];
  const feather = (len, wid) => { const sh = new THREE.Shape(); sh.moveTo(0, 0);
    sh.quadraticCurveTo(len * 0.35, wid * 1.1, len, wid * 0.25); sh.quadraticCurveTo(len * 0.55, -wid * 0.15, 0, 0); return new THREE.ShapeGeometry(sh, 6); };
  const vein = (len) => { const sh = new THREE.Shape(); sh.moveTo(0, -0.006); sh.lineTo(len * 0.92, 0.04); sh.lineTo(len * 0.92, 0.05); sh.lineTo(0, 0.006); return new THREE.ShapeGeometry(sh); };
  const wings = new THREE.Group();
  wings.position.set(0, 0.36, -0.15);
  wings.visible = false;
  spine.add(wings);
  const pivots = [];
  for (const s of [1, -1]) for (const [len, wid, tilt] of [[0.95, 0.24, 0.55], [0.82, 0.22, 0.22], [0.66, 0.2, -0.1], [0.55, 0.17, -0.42]]) {
    const p = new THREE.Object3D();
    p.rotation.order = "YZX";
    const g = new THREE.Group();
    g.rotation.z = tilt;
    g.scale.x = s;
    const halo = new THREE.Mesh(feather(len * 1.1, wid * 1.5), wingMats[1]);
    halo.position.set(-0.02, -0.03, -0.005);
    g.add(new THREE.Mesh(feather(len, wid), wingMats[0]), halo, new THREE.Mesh(vein(len), wingMats[2]));
    g.traverse((m) => { m.userData.fx = true; }); // not body: no shadow, not in the teammate model
    p.add(g);
    wings.add(p);
    pivots.push([p, s]);
  }

  const halo = new THREE.Sprite(withHeroDepth(new THREE.SpriteMaterial({
    map: radialTexture(), color: GLOW, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  }), "hero-halo-v1"));
  halo.scale.setScalar(0.55);
  halo.position.set(haloAt[1], haloAt[2], haloAt[3]); // over the Anchor gear
  halo.userData.body = true;
  joints[haloAt[0]].add(halo);
  hero.add(body);

  // Afterimage silhouette: the big parts in the rest pose, merged into one geometry.
  body.updateMatrixWorld(true);
  const ghost = mergeGeometries(parts.filter((q) => q[3]).map(([j, , g]) => g.clone().applyMatrix4(j.matrixWorld)));
  for (const q of parts) q[2].dispose();

  // First-person hand in camera space (-z forward): sleeve, glove, the Rift Blade's guard and blade tilted forward,
  // and the left fist on the grip below, its sleeve coming in from the lower left.
  const hand = new THREE.Group();
  if (B.fp) { for (const [c, g] of B.fp()) hand.add(new THREE.Mesh(g, typeof c === "string" ? heroMaterial(paint(c)) : c === 1 ? blade : mask)); // 1: the weapon's glow
  if (B.fpAlt) { // the second weapon, shown in the first's place (poseHero)
    hand.userData.main = [...hand.children];
    hand.userData.alt = B.fpAlt().map(([c, g]) => new THREE.Mesh(g, c === 1 ? blade : heroMaterial(paint(c))));
    hand.add(...hand.userData.alt);
  }
  } else {
  const fpCoat = heroMaterial(paint(COAT)), fpDark = heroMaterial(paint(DARK)), fpMetal = heroMaterial(METAL), fpLeather = heroMaterial(LEATHER);
  const AX = new THREE.Vector3(0, Math.cos(0.8), -Math.sin(0.8)); // the blade's axis, tilted forward away from the eye
  const left = new THREE.Vector3(0, -0.08, -0.08).addScaledVector(AX, -0.16); // the left fist, down the grip
  const sleeve = new THREE.Vector3(-0.5, -0.5, 0).normalize(); // down and out to the left (the slam's wind-up still sweeps it past the centre)
  for (const [m, g] of [
    [fpCoat, place(Cyl(0.05, 0.06, 0.34, 6), 0, 0, 0.12, Math.PI / 2)],
    [fpDark, place(Box(0.09, 0.1, 0.11), 0, 0, -0.08)],
    [fpLeather, place(Cyl(0.022, 0.022, 0.24, 6), 0, -0.08, -0.08, -0.8).translate(...AX.clone().multiplyScalar(-0.1).toArray())],
    [fpDark, place(Ico(0.055), left.x, left.y, left.z, 0, 0, 0, 1, 1.2, 1.1)],
    [fpCoat, Cyl(0.05, 0.06, 0.28, 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), sleeve)).translate(...left.clone().addScaledVector(sleeve, 0.17).toArray())],
    [fpMetal, place(Box(0.2, 0.03, 0.05), 0, 0.06, -0.09, -0.8)],
    [blade, place(Box(0.035, 0.7, 0.012), 0, 0.3, -0.34, -0.8)],
  ]) hand.add(new THREE.Mesh(g, m));
  }
  let fpBow = null;
  if (bow) { // the first-person bow's own string, arrow and string hand, drawn with the body's (poseHero)
    const frame = new THREE.Group();
    frame.applyMatrix4(FP_BOW);
    hand.add(frame);
    fpBow = makeBow(frame, { grip: FP_GRIP, side: 0.12 }, blade, skin);
    fpBow.hand = new THREE.Group();
    for (const [c, g] of B.fpString()) fpBow.hand.add(new THREE.Mesh(g, heroMaterial(paint(c))));
    fpBow.nock.add(fpBow.hand);
  }
  hand.rotation.set(0, 0.15, -0.15);
  hand.updateMatrix();
  hand.userData.rest = hand.matrix.clone();
  hand.matrixAutoUpdate = false;
  hand.visible = false;
  hero.add(hand);

  hero.userData = { kind, forms, scale: B.scale, glow: GLOW, body, hand, blobR: 0.45, joints, bladeTip, grip, gripZ: gripAt?.[2] ?? 0, lHand, bow, fpBow, ghost, gear, halo, wings: { group: wings, pivots, mats: wingMats } };
  return hero;
}

// The Archer's string: two halves from the bow's tips to a nock that the right hand draws back, and the arrow on it.
const OFF = 1e-4; // a teammate's joints are bones, which can't be hidden, only shrunk
function makeBow(fore, at, glow, skin) {
  const line = Cyl(0.006, 0.006, 1, 4).translate(0, 0.5, 0), halves = [1, -1].map((s) => {
    const m = new THREE.Mesh(line, glow);
    m.position.set(0, at.grip + BOW_UP, s * BOW_HALF);
    m.userData.body = true;
    fore.add(m);
    return m;
  });
  const nock = new THREE.Object3D();
  fore.add(nock);
  const gs = [place(Cyl(0.009, 0.009, 0.6, 4), 0, 0.3, 0), place(Cone(0.022, 0.08, 4), 0, 0.64, 0), place(Box(0.05, 0.1, 0.004), 0, 0.07, 0), place(Box(0.004, 0.1, 0.05), 0, 0.07, 0)];
  const arrow = new THREE.Mesh(mergeGeometries(gs, ["#8a6a45", "#dfe6ea", "#e6dcc8", "#e6dcc8"].map((c) => new THREE.Color(c))), skin);
  for (const g of gs) g.dispose();
  arrow.userData.fx = true; // not in the teammate model or the shadow
  arrow.visible = false;
  nock.add(arrow);
  const bow = { nock, halves, arrow, at, pull: 0 };
  drawBow(bow, 0, 0);
  return bow;
}
const UP = new THREE.Vector3(0, 1, 0), bv = new THREE.Vector3();
// pull m back toward the cheek (up the forearm, a little up and inward, clear of the bow arm); an arrow while a hand holds it.
function drawBow(bow, pull, grab) {
  const { nock, halves, arrow, at } = bow;
  bow.pull = pull;
  nock.position.set(at.side * pull, at.grip + BOW_UP + pull, 0.28 * pull);
  for (const m of halves) {
    bv.subVectors(nock.position, m.position);
    m.scale.y = bv.length();
    m.quaternion.setFromUnitVectors(UP, bv.normalize());
  }
  arrow.visible = grab > 0.5;
  arrow.quaternion.setFromUnitVectors(UP, bv.set(at.side * 0.1, at.grip, 0.02).sub(nock.position).normalize()); // over the bow hand
}

// Rift Wings over the mid-air jump (t: seconds since it, -1 for none): unfold in 0.08 s, beat twice, fade by 0.55 s.
export function poseWings(hero, t) {
  const w = hero.userData.wings;
  w.group.visible = t >= 0 && t < 0.55;
  if (!w.group.visible) return;
  const open = Math.min(1, t / 0.08), fade = t < 0.35 ? 1 : Math.max(0, 1 - (t - 0.35) / 0.2);
  const beat = Math.sin(t * 22) * 0.45 * Math.max(0, 1 - t / 0.4);
  for (const [p, s] of w.pivots) { p.rotation.set(0.1, s * (-0.5 + 0.65 * open + beat), 0); p.scale.setScalar(0.3 + 0.7 * open); }
  w.mats[0].opacity = 0.8 * fade; w.mats[1].opacity = 0.35 * fade; w.mats[2].opacity = 0.9 * fade;
}

// A rift to the next world: a glowing ring on the floor with a halo (the run and co-op guests both show one).
export function makeRift() {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.12, 8, 32).rotateX(Math.PI / 2).translate(0, 0.08, 0), new THREE.MeshBasicMaterial({ color: "#7ff4ff" })));
  const glow = glowSprite("#7ff4ff", 3.2);
  glow.position.y = 1.2;
  g.add(glow);
  return g;
}

// A still Wanderer at rest in one mesh (Echo Step's ghosts).
export function makeStillHero(tint) {
  const src = makeHero(), gs = [], cs = [];
  applyHeroPose(src, heroPose({ t: 0, phase: 0, speed: 0 }, createPose()));
  src.updateMatrixWorld(true);
  src.userData.body.traverse((m) => { if (bodyPart(m)) addPart(gs, cs, m); });
  const mat = heroMaterial(tint);
  mat.vertexColors = true;
  const obj = new THREE.Mesh(mergeGeometries(gs, cs), mat);
  for (const g of gs) g.dispose();
  src.traverse((m) => { if (!m.isSprite) m.geometry?.dispose(); });
  return obj;
}
const bodyPart = (m) => m.isMesh && m.material.side !== THREE.BackSide && !m.userData.fx; // not the ink outlines nor the wings
const addPart = (gs, cs, m) => { gs.push(m.geometry.clone().applyMatrix4(m.matrixWorld)); cs.push(m.geometry.attributes.color ? null : m.material.color); }; // null: keep its vertex colours

// A co-op teammate: the hero's body merged into one vertex-coloured skinned mesh (one draw call, plus one in the shadow
// pass), tinted per player. The hero's own joints are its bones, so every pose fits it; the string and arrow of a bow
// are bones too. Returns { obj, mesh, shadow(material): its shadow caster, pose(anim, dt), isArrow(vertex), dispose }.
export function makeRemoteHero(tint, kind = "wanderer", color = 0) {
  const obj = makeHero(kind, color), { body, hand, halo, bow } = obj.userData, gs = [], cs = [], bones = [], drop = [hand, halo];
  obj.updateMatrixWorld(true);
  body.traverse((m) => {
    const arrow = m === bow?.arrow;
    if (!arrow && !bodyPart(m)) return;
    addPart(gs, cs, m);
    if (arrow || bow?.halves.includes(m)) { bones.push(m); m.layers.mask = 0; } // moved by drawBow: kept, unseen
    else { bones.push(m.parent); drop.push(m); }
  });
  const mat = heroMaterial(tint), geo = mergeGeometries(gs, cs, gs.map((_, k) => k)), part = geo.attributes.aPart.array;
  mat.vertexColors = true;
  const index = new Uint16Array(part.length * 4), weight = new Float32Array(part.length * 4);
  for (let v = 0; v < part.length; v++) { index[v * 4] = part[v]; weight[v * 4] = 1; } // each vertex rides one joint
  geo.setAttribute("skinIndex", new THREE.BufferAttribute(index, 4)).setAttribute("skinWeight", new THREE.BufferAttribute(weight, 4)).deleteAttribute("aPart");
  const skeleton = new THREE.Skeleton(bones);
  const skinned = (m) => { const q = new THREE.SkinnedMesh(geo, m); q.frustumCulled = false; q.bind(skeleton, new THREE.Matrix4()); return q; };
  const mesh = skinned(mat), arrowAt = bow ? bones.indexOf(bow.arrow) : -1;
  for (const g of gs) g.dispose();
  for (const m of drop) { m.removeFromParent(); m.traverse((q) => { if (!q.isSprite) q.geometry?.dispose(); }); }
  obj.add(mesh);
  const pose = createPose(), from = createPose();
  let last = "none", fade = 0;
  return {
    obj, mesh, shadow: skinned, isArrow: (v) => index[v * 4] === arrowAt,
    pose(anim, dt) {
      if (anim.action !== last) { copyPose(pose, from); fade = FADE; last = anim.action; } // as in game/hero.js: no snap between moves
      heroPose(anim, pose);
      if ((fade -= dt) > 0) crossfade(from, pose, fade / FADE);
      applyHeroPose(obj, pose);
      if (bow) bow.arrow.scale.setScalar(bow.arrow.visible ? 1 : 1e-4); // a bone can't be hidden, only shrunk
      poseWings(obj, anim.wingT);
      obj.updateMatrixWorld(true); // the shadow draws before the hero scene would
    },
    dispose() { skeleton.dispose(); obj.removeFromParent(); obj.traverse((m) => { if (!m.isSprite) { m.geometry?.dispose(); m.material?.dispose?.(); } }); },
  };
}
const FADE = 0.12;

// The hero's shadow in the world: the hero draws in its own scene after the style pass, but the sun's shadow map is
// drawn from the world scene. So the body meshes again (shared geometry) in a world-scene group, on layer 1 only:
// the sun's shadow camera sees layer 1, the view camera doesn't, so they never draw in colour or into the world
// depth. sync() copies the real meshes' world matrices (call it each frame before the world render).
// The shadow stays in first person (the body is hidden there, but its matrices are still posed).
export function heroShadowProxy(hero) {
  const group = new THREE.Group(), pairs = [];
  const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }); // only its side and visible are read (shadow pass)
  hero.userData.body.traverse((m) => {
    if (!m.isMesh || m.material.side === THREE.BackSide || m.userData.fx) return; // the ink outlines and wings cast no shadow
    const p = new THREE.Mesh(m.geometry, mat);
    p.castShadow = true;
    p.layers.set(1);
    p.matrixAutoUpdate = p.matrixWorldAutoUpdate = false;
    group.add(p);
    pairs.push([p, m]);
  });
  return {
    group,
    sync() {
      hero.updateMatrixWorld();
      for (const [p, m] of pairs) { p.matrixWorld.copy(m.matrixWorld); p.visible = m.parent.visible; }
    },
  };
}

// Lowest point of a boot (toe or heel), in hero space: the hero only turns about y, so world y is local y.
function bootLow(shin) {
  const e = shin.matrixWorld.elements, y = e[5] * -0.48 + e[13];
  return Math.min(y + e[9] * -0.07, y + e[9] * 0.15);
}

// Pose angles straight onto the joints (no smoothing, so the Spin slash's 2*pi -> 0 never unwinds).
export function applyHeroPose(hero, pose) {
  const j = hero.userData.joints;
  for (let i = 0; i < JOINTS.length; i++) { const q = pose[JOINTS[i]]; j[JOINTS[i]].rotation.set(q.x, q.y, q.z); }
  const hips = j.hips;
  hips.rotation.x += pose.lean;
  hips.rotation.z += pose.tilt;
  hips.position.y = HIP_Y + pose.y;
  // Lift the whole rig if a boot would sink into the floor (the dash crouch keeps its front leg straight).
  hips.updateMatrixWorld(true);
  const low = Math.min(bootLow(j.lShin), bootLow(j.rShin));
  if (low < 0) {
    hips.position.y -= low;
    hips.updateMatrixWorld(true);
  }
  // Keep the blade tip above the floor (the overhead follow-through, the dash and death would bury it):
  // Newton steps on the blade's x rotation, then its z (x barely lifts it when the arm is swept back),
  // so the correction is smooth rather than stepped.
  const { bladeTip: tip, bow, grip, gripZ } = hero.userData, b = j.blade.rotation;
  if (bow) {
    drawBow(bow, pose.pull, pose.grab);
    if (pose.grab > 0) reachFor(j, "r", bow.nock, STRING_POLE, pose.grab);
  }
  if (j.alt) { j.alt.scale.setScalar(pose.alt > 0.5 ? 1 : OFF); j.main.scale.setScalar(pose.alt > 0.5 ? OFF : 1); }
  const { forms } = hero.userData;
  if (forms) { // the man, or the beast a head taller
    const beast = pose.alt > 0.5;
    for (const [m, b] of forms) { m.visible = !beast; b.visible = beast; m.scale.setScalar(beast ? OFF : 1); b.scale.setScalar(beast ? 1 : OFF); }
    hero.userData.body.scale.setScalar(hero.userData.scale * (beast ? 1.22 : 1));
  }
  if (tip.parent !== j.blade) return; // no weapon on the blade joint (the bow, the Martial Artist's fists)
  // A long weapon points where the pose aims it, off the hero's facing: the wrist undoes whatever the arm did.
  if (pose.aimW > 0) {
    aimQ.setFromEuler(aimE.set(pose.aimX, pose.aimY, 0)).premultiply(hero.userData.body.getWorldQuaternion(iq)).premultiply(j.rFore.getWorldQuaternion(iq).invert());
    j.blade.quaternion.slerp(aimQ, pose.aimW);
    if (grip) grip.position.z = gripZ + pose.slide;
  }
  let y = tipY(j.blade, tip);
  for (let k = 0; k < 6 && y < TIP_MIN; k++) {
    const ax = k < 3 ? "x" : "z", a = b[ax];
    b[ax] = a + 0.05;
    const slope = (tipY(j.blade, tip) - y) / 0.05;
    b[ax] = Math.abs(slope) < 0.05 ? a : a + Math.max(-1, Math.min(1, (TIP_MIN - y) / slope));
    y = tipY(j.blade, tip);
  }
  if (!(hero.userData.kind === "spear" && pose.alt > 0.5)) gripLeft(hero); // a thrown spear leaves both hands free
}

// Both hands on a two-handed weapon: the left arm reaches (core/reach twoBone, in the spine's frame) so its fist lands
// on the grip. Out of reach (the Spin slash's spread arms) or folded against the shoulder it eases back to the pose's
// own arm (gripWeight). The elbow bends pole-ward.
const POLE = [0.6, -0.6, -0.5], STRING_POLE = [-0.7, 0.15, -0.7], DOWN = new THREE.Vector3(0, -1, 0); // the string arm's elbow: out and back, level
const shoulder = [0, ARM_Y, 0], target = [0, 0, 0], reach = [0, 0, 0, 0, 0, 0], gv = new THREE.Vector3(), dv = new THREE.Vector3();
const iq = new THREE.Quaternion(), armQ = new THREE.Quaternion(), foreQ = new THREE.Quaternion(), aimQ = new THREE.Quaternion(), aimE = new THREE.Euler(0, 0, 0, "YXZ");
function gripLeft(hero) {
  const { joints: j, grip } = hero.userData;
  if (grip) reachFor(j, "l", grip, POLE, 1); // one-handed weapons: the left arm keeps its pose
}
function reachFor(j, side, at, pole, k) {
  const arm = j[side + "Arm"], fore = j[side + "Fore"];
  j.spine.updateMatrixWorld(true);
  j.spine.worldToLocal(at.getWorldPosition(gv)).toArray(target);
  const w = k * gripWeight(gv.distanceTo(arm.position), UPPER, FORE);
  if (w === 0) return; // the pose's own arm
  shoulder[0] = arm.position.x;
  twoBone(shoulder, target, UPPER, FORE, pole, reach);
  armQ.setFromUnitVectors(DOWN, dv.set(reach[0] - shoulder[0], reach[1] - ARM_Y, reach[2]).normalize());
  dv.set(reach[3] - reach[0], reach[4] - reach[1], reach[5] - reach[2]).normalize().applyQuaternion(iq.copy(armQ).invert());
  foreQ.setFromUnitVectors(DOWN, dv);
  arm.quaternion.slerp(armQ, w);
  fore.quaternion.slerp(foreQ, w);
  arm.updateMatrixWorld(true);
}

const TIP_MIN = 0.05; // the tip point; the blade's flat edges sit a few cm lower
function tipY(blade, tip) {
  blade.updateMatrixWorld(true);
  return tip.matrixWorld.elements[13];
}

const inv = new THREE.Matrix4(), swing = new THREE.Matrix4(), swingE = new THREE.Euler(0, 0, 0, "YXZ");
const fp = [0, 0, 0, 0, 0, 0];
// First person hides the body and holds the hand in front of the camera. The hand follows the pose's
// arm swing relative to the idle arm (rArm -0.2, rFore -0.5, blade 0.6), mirrored into camera space (-z forward).
// The raise is halved so the blade stays in view (the wind-up would otherwise go over the eye).
// anim (hero.anim) drives the first-person hand's own swing poses (src/core/fpHand.js).
export function poseHero(hero, camera, firstPerson, anim) {
  const { body, hand } = hero.userData;
  body.visible = !firstPerson;
  hand.visible = firstPerson && !(hero.userData.kind === "spear" && anim?.ready > 0.5); // thrown
  if (!firstPerson) return;
  hero.updateMatrixWorld();
  camera.updateMatrixWorld();
  const { bow, fpBow } = hero.userData;
  if (fpBow) {
    drawBow(fpBow, bow.pull * 0.6, bow.arrow.visible ? 1 : 0); // a shorter draw: a full one would reach past the eye
    fpBow.hand.visible = fpBow.arrow.visible; // on the string only while drawing
  }
  if (hand.userData.alt) {
    const k = hero.userData.kind, on = k === "wolf" ? anim?.ready > 0.5 : anim?.action === "skill" && (k !== "cyborg" || anim.combo === 2);
    for (const m of hand.userData.alt) m.visible = on;
    for (const m of hand.userData.main) m.visible = !on;
  }
  const f = anim ? fpHand(anim, fp) : FP_REST;
  swing.makeRotationFromEuler(swingE.set(f[3], f[4], f[5])).setPosition(f[0], f[1], f[2]);
  hand.matrix.multiplyMatrices(inv.copy(hero.matrixWorld).invert(), camera.matrixWorld).multiply(swing).multiply(hand.userData.rest);
}

// Builders name a color per piece, and the part (joint) it moves with: 0 is the body, the rest index ENEMY_PIVOTS.
// A glowing piece is { glow } (the actor shader makes it emissive).
const mat = (color, glow) => (glow ? { glow: color } : color);

const BUILDERS = {
  knight(k) {
    const steel = mat("#a3abc8"), red = mat("#8e2f3a"), dark = mat("#2b2730");
    for (const x of [-0.12, 0.12]) k.add(steel, place(Box(0.16, 0.7, 0.18), x, 0.35), x < 0 ? 1 : 2);
    k.add(red, place(Cyl(0.3, 0.36, 0.3, 8, true), 0, 0.78));
    k.add(steel, place(Box(0.56, 0.6, 0.34), 0, 1.2));
    k.add(red, place(Box(0.34, 0.74, 0.02), 0, 1.02, 0.18));
    for (const x of [-1, 1]) {
      k.add(steel, place(Ico(0.17), 0.36 * x, 1.46));
      k.add(steel, place(Box(0.13, 0.55, 0.14), 0.38 * x, 1.12), x > 0 ? 3 : 4);
    }
    k.add(steel, place(Cyl(0.17, 0.19, 0.34, 8), 0, 1.7));
    k.add(steel, place(Cone(0.17, 0.2, 8), 0, 1.97));
    k.add(dark, place(Box(0.26, 0.04, 0.03), 0, 1.72, 0.18));
    k.add(red, place(Box(0.04, 0.16, 0.32), 0, 2.08));
    k.add(steel, place(Box(0.06, 0.95, 0.02), 0.42, 1.2, 0.3, 0.5), 5);
    k.add(dark, place(Box(0.24, 0.04, 0.06), 0.42, 0.82, 0.1, 0.5), 5);
    k.add(red, place(Box(0.5, 0.66, 0.06), -0.5, 1.05, 0.12, 0, -0.35), 4);
    k.add(steel, place(Cyl(0.09, 0.09, 0.04, 6), -0.48, 1.08, 0.17, Math.PI / 2, -0.35), 4);
  },
  gargoyle(k) {
    const stone = mat("#7d8579"), wing = mat("#5c6359"), dark = mat("#2b2a2e"), eye = mat("#ff9a3c", true);
    k.add(stone, place(Ico(0.32), 0, 1.45, 0, 0, 0, 0, 1, 1.1, 0.9));
    k.add(stone, place(Box(0.3, 0.26, 0.3), 0, 1.86, 0.12));
    k.add(stone, place(Box(0.18, 0.12, 0.16), 0, 1.8, 0.3));
    for (const x of [-1, 1]) {
      k.add(dark, place(Cone(0.05, 0.24, 4), 0.1 * x, 2.06, 0.05, -0.5, 0, -0.3 * x));
      k.add(eye, place(Box(0.07, 0.04, 0.02), 0.08 * x, 1.9, 0.28));
      k.add(wing, place(Box(0.72, 0.04, 0.38), 0.55 * x, 1.66, -0.1, 0, 0, 0.4 * x), x < 0 ? 1 : 2);
      k.add(wing, place(Box(0.55, 0.03, 0.3), 1.05 * x, 1.93, -0.15, 0, 0, 0.75 * x), x < 0 ? 1 : 2);
      k.add(stone, place(Cone(0.07, 0.36, 4), 0.22 * x, 1.18, 0.12, Math.PI));
      k.add(stone, place(Cone(0.09, 0.42, 4), 0.14 * x, 1.0, -0.05, Math.PI));
    }
    k.add(stone, place(Cone(0.06, 0.65, 4), 0, 1.2, -0.42, -2));
  },
  archer(k) {
    const cloth = mat("#4f5a34"), leather = mat("#6b4a2e"), dark = mat("#1e1a1c"), wood = mat("#8a6236"), eye = mat("#ffd27a", true);
    k.add(cloth, place(Cyl(0.2, 0.36, 1.1, 8, true), 0, 0.55));
    k.add(leather, place(Cyl(0.18, 0.21, 0.45, 8, true), 0, 1.32));
    k.add(cloth, place(Cone(0.22, 0.46, 8), 0, 1.78, -0.02));
    k.add(dark, place(Ico(0.13), 0, 1.64, 0.04));
    for (const x of [-1, 1]) {
      k.add(eye, place(Box(0.04, 0.02, 0.02), 0.045 * x, 1.66, 0.16));
      k.add(leather, place(Box(0.1, 0.45, 0.1), 0.26 * x, 1.2, 0.08, -0.5), x < 0 ? 1 : 2);
      k.add(dark, place(Cone(0.06, 0.22, 3), 0.1 * x, 0.05, 0.3, Math.PI / 2, 0, 0, 1, 1, 0.5), x < 0 ? 5 : 6); // feet under the robe
    }
    k.add(cloth, place(Box(0.42, 0.95, 0.03), 0, 1.02, -0.22, 0.1));
    k.add(leather, place(Cyl(0.07, 0.07, 0.5, 6), 0.08, 1.42, -0.24, 0, 0, 0.3));
    k.add(wood, place(Torus(0.5, 0.025, 3, 8, Math.PI), -0.32, 1.25, 0.08, 0, -Math.PI / 2, -Math.PI / 2), 3);
    k.add(dark, place(new THREE.BoxGeometry(0.01, 1.0, 0.01, 1, 2, 1), -0.32, 1.25, 0.08), 4); // a middle row of vertices for the draw
  },
  // An armoured cave grub with crystal spines; its mandibles (1, 2) open over the warning and snap on the eruption.
  burrower(k) {
    const shell = mat("#4a3a52"), plate = mat("#6a5470"), flesh = mat("#8a6a70"), dark = mat("#1c1420"), glow = mat("#7fe6ff", true);
    k.add(flesh, place(Sphere(0.4, 10, 7), 0, 0.3, -0.15, 0, 0, 0, 1, 0.7, 1.3));
    for (const z of [-0.5, -0.15, 0.2]) k.add(plate, place(new THREE.SphereGeometry(0.36, 10, 6, 0, Math.PI * 2, 0, 1.4), 0, 0.33, z, 0, 0, 0, 1.05, 0.85, 0.55));
    k.add(shell, place(Sphere(0.27, 10, 7), 0, 0.33, 0.48));
    for (const [x, z] of [[-0.14, -0.4], [0.14, -0.2], [0, 0.05], [-0.1, 0.22]]) k.add(glow, place(Cone(0.05, 0.3, 4), x, 0.66, z, -0.3));
    for (const x of [-1, 1]) {
      k.add(dark, place(Cone(0.055, 0.34, 4), 0.13 * x, 0.27, 0.74, Math.PI / 2 - 0.2, 0, 0.35 * x), x < 0 ? 1 : 2);
      k.add(glow, place(Box(0.06, 0.04, 0.03), 0.1 * x, 0.42, 0.72));
    }
  },
  // A small creature grown from crystal; its throwing arm (1) winds back and hurls a shard.
  shardling(k) {
    const rock = mat("#4c4860"), crystal = mat("#6fd6ff", true), deep = mat("#9d7bff", true), dark = mat("#1c1a26");
    k.add(rock, place(Ico(0.32), 0, 0.58, 0, 0, 0, 0, 1, 1.15, 0.9));
    k.add(rock, place(Ico(0.2), 0, 0.98, 0.04));
    for (const [x, z, r] of [[-0.18, -0.15, -0.5], [0.12, -0.2, 0.4], [0, -0.25, 0]]) k.add(deep, place(Cone(0.07, 0.42, 5), x, 0.95, z, -0.5, 0, r));
    for (const x of [-1, 1]) {
      k.add(crystal, place(Box(0.07, 0.04, 0.03), 0.07 * x, 1.02, 0.2));
      k.add(dark, place(Cone(0.06, 0.32, 4), 0.16 * x, 0.15, 0.08, Math.PI));
    }
    k.add(rock, place(Box(0.11, 0.42, 0.11), 0.34, 0.6, 0.02), 1);
    k.add(crystal, place(new THREE.OctahedronGeometry(0.1, 0), 0.34, 0.36, 0.06, 0, 0, 0, 0.7, 1.6, 0.7), 1);
  },
  // A cave bat: a fist-sized body and two leathery wings (1, 2), flapping like a gargoyle's.
  bat(k) {
    const fur = mat("#7a6488"), wing = mat("#a98ab4"), eye = mat("#ff5a5a", true); // pale enough to read against the cave
    k.add(fur, place(Sphere(0.15, 8, 6), 0, 0.2, 0, 0, 0, 0, 1, 0.9, 1.2));
    for (const x of [-1, 1]) {
      k.add(fur, place(Cone(0.04, 0.12, 4), 0.07 * x, 0.36, 0.05));
      k.add(eye, place(Box(0.04, 0.03, 0.02), 0.05 * x, 0.24, 0.16));
      k.add(wing, place(Box(0.42, 0.02, 0.24), 0.27 * x, 0.22, -0.02, 0, 0, 0.25 * x), x < 0 ? 1 : 2);
    }
  },
  // The Deep Maw's head (its body is game/worm.js): a round toothed jaw facing +z, crystal eyes and spines.
  deep_maw(k) {
    const hide = mat("#6a4a5e"), gum = mat("#8a2f3e"), tooth = mat("#f2ead8"), throat = mat("#1a0508"), glow = mat("#7fe6ff", true);
    k.add(hide, place(Sphere(0.82, 14, 10), 0, 0.82, 0, 0, 0, 0, 1, 0.95, 1.05));
    k.add(gum, place(Torus(0.6, 0.2, 8, 18), 0, 0.82, 0.72));
    k.add(throat, place(new THREE.CircleGeometry(0.5, 16), 0, 0.82, 0.74));
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      k.add(tooth, place(Cone(0.07, 0.3, 4), Math.cos(a) * 0.52, 0.82 + Math.sin(a) * 0.52, 0.8, Math.PI / 2 - Math.sin(a) * 0.5, 0, -a + Math.PI / 2));
    }
    for (const x of [-1, 1]) k.add(glow, place(new THREE.OctahedronGeometry(0.12, 0), 0.34 * x, 1.42, 0.5));
    for (const [x, z, r] of [[0, -0.2, 0], [-0.3, -0.4, -0.3], [0.3, -0.4, 0.3], [0, -0.6, 0]]) k.add(glow, place(Cone(0.09, 0.42, 5), x, 1.55, z, -0.4, 0, r));
  },
  // A small green raider with big ears and a rusty knife (3); legs 1, 2, free arm 4.
  goblin(k) {
    const skin = mat("#6e9a3c"), cloth = mat("#5a3d26"), dark = mat("#1e1a1c"), steel = mat("#b9bcc4"), eye = mat("#ffd23f", true);
    for (const x of [-1, 1]) {
      k.add(cloth, place(Box(0.11, 0.4, 0.12), 0.1 * x, 0.2), x < 0 ? 1 : 2);
      k.add(dark, place(Box(0.12, 0.05, 0.2), 0.1 * x, 0.03, 0.04), x < 0 ? 1 : 2);
      k.add(skin, place(Cone(0.06, 0.32, 4), 0.24 * x, 1.02, 0, 0, 0, -x * Math.PI / 2)); // ears
      k.add(eye, place(Box(0.05, 0.03, 0.02), 0.07 * x, 1.02, 0.2));
      k.add(skin, place(Box(0.08, 0.36, 0.08), 0.27 * x, 0.62, 0.04), x > 0 ? 3 : 4);
    }
    k.add(skin, place(Ico(0.26), 0, 0.64, 0, 0, 0, 0, 1, 1.05, 0.9));
    k.add(cloth, place(Cyl(0.22, 0.26, 0.2, 7, true), 0, 0.45));
    k.add(skin, place(Ico(0.2), 0, 0.98, 0.04));
    k.add(skin, place(Cone(0.04, 0.14, 4), 0, 0.96, 0.24, Math.PI / 2));
    k.add(dark, place(Box(0.04, 0.1, 0.04), 0.27, 0.42, 0.1), 3);
    k.add(steel, place(Box(0.03, 0.04, 0.3), 0.27, 0.42, 0.28), 3);
  },
  // A hooded caster in a moss-grey robe; the staff arm (1) raises its glowing orb, the free hand (2) reaches out.
  mage(k) {
    const robe = mat("#4a5a48"), trim = mat("#c9b27a"), hood = mat("#2f3a30"), dark = mat("#141616"), wood = mat("#6b4a2b"), glow = mat("#9dff6a", true);
    k.add(robe, place(Cyl(0.18, 0.34, 1.1, 8, true), 0, 0.55));
    k.add(trim, place(Cyl(0.345, 0.35, 0.06, 8, true), 0, 0.04));
    k.add(robe, place(Cyl(0.16, 0.19, 0.45, 8, true), 0, 1.32));
    k.add(hood, place(Cone(0.21, 0.5, 8), 0, 1.8, -0.02));
    k.add(dark, place(Ico(0.12), 0, 1.64, 0.05));
    k.add(trim, place(Box(0.06, 0.8, 0.02), 0, 1.0, 0.27, 0.15));
    for (const x of [-1, 1]) {
      k.add(glow, place(Box(0.04, 0.02, 0.02), 0.045 * x, 1.66, 0.16));
      k.add(robe, place(Box(0.1, 0.5, 0.1), 0.24 * x, 1.22, 0.08, -0.3), x > 0 ? 1 : 2);
    }
    k.add(wood, place(Cyl(0.025, 0.025, 1.7, 6), 0.3, 0.95, 0.22), 1);
    k.add(glow, place(Ico(0.1), 0.3, 1.84, 0.22), 1);
  },
  // A walking ruin: stone blocks under moss, a glowing rune on its front plate (the shell). Legs 1, 2; arms 3, 4.
  golem(k) {
    const stone = mat("#8a8a7e"), stone2 = mat("#6f7066"), moss = mat("#4f7a35"), glow = mat("#7dffb2", true);
    for (const x of [-1, 1]) {
      k.add(stone2, place(Box(0.3, 0.6, 0.32), 0.22 * x, 0.3), x < 0 ? 1 : 2);
      k.add(stone, place(Ico(0.24), 0.6 * x, 1.5));
      k.add(moss, place(Box(0.3, 0.1, 0.3), 0.6 * x, 1.68, -0.02));
      k.add(stone, place(Box(0.26, 0.7, 0.26), 0.62 * x, 1.05, 0.04), x > 0 ? 3 : 4);
      k.add(stone2, place(Box(0.34, 0.3, 0.34), 0.62 * x, 0.6, 0.06), x > 0 ? 3 : 4);
      k.add(glow, place(Box(0.08, 0.04, 0.02), 0.08 * x, 1.8, 0.3));
    }
    k.add(stone2, place(Box(0.7, 0.3, 0.45), 0, 0.72));
    k.add(stone, place(Box(0.95, 0.75, 0.6), 0, 1.25));
    k.add(moss, place(Box(0.9, 0.14, 0.52), 0, 1.66, -0.06));
    k.add(moss, place(Box(0.7, 0.5, 0.06), 0, 1.3, -0.32));
    k.add(stone2, place(Box(0.8, 0.6, 0.08), 0, 1.25, 0.32));
    k.add(glow, place(Box(0.18, 0.18, 0.02), 0, 1.3, 0.37, 0, 0, Math.PI / 4));
    k.add(stone, place(Box(0.36, 0.3, 0.34), 0, 1.78, 0.12));
  },
  // A thorn beetle: a low glossy shell with a few thorns and glowing spots, three legs a side (1, 2).
  beetle(k) {
    const shell = mat("#2f5a4a"), belly = mat("#1c2a22"), dark = mat("#151a16"), thorn = mat("#a8b86a"), glow = mat("#d8ff5a", true);
    k.add(shell, place(Sphere(0.28, 10, 7), 0, 0.22, 0, 0, 0, 0, 1, 0.55, 1.35));
    k.add(belly, place(Sphere(0.14, 8, 6), 0, 0.2, 0.36));
    k.add(dark, place(Box(0.012, 0.03, 0.6), 0, 0.37, -0.02));
    for (const [x, z] of [[0, 0.05], [-0.1, -0.15], [0.1, -0.15], [0, -0.3]]) k.add(thorn, place(Cone(0.04, 0.16, 4), x, 0.4, z));
    for (const x of [-1, 1]) {
      k.add(glow, place(Box(0.06, 0.02, 0.06), 0.12 * x, 0.35, 0.12));
      k.add(glow, place(Box(0.03, 0.02, 0.02), 0.06 * x, 0.24, 0.49));
      k.add(dark, place(Cone(0.03, 0.14, 4), 0.06 * x, 0.17, 0.52, Math.PI / 2, 0, 0.3 * x));
      for (const z of [-0.18, 0, 0.18]) k.add(dark, place(Box(0.3, 0.025, 0.025), 0.24 * x, 0.12, z, 0, 0, 0.45 * x), x < 0 ? 1 : 2);
    }
  },
  // The Goblin King: a lean, hunched goblin under a crooked crown, a red cape and too much fur, bombs on his belt and a
  // notched cleaver in each hand (3 right, 4 left). Authored at 1x, scaled up.
  goblin_king(k) {
    const skin = mat("#5f8f34"), belly = mat("#8db552"), red = mat("#8a2338"), fur = mat("#d3bd98"), gold = mat("#e0b040"), steel = mat("#c4c9d4"), dark = mat("#1e1a1c"), hide = mat("#4a3222"), ivory = mat("#efe6cf");
    const eye = mat("#ffd23f", true), fuse = mat("#ff8a3d", true);
    for (const x of [-1, 1]) {
      const leg = x < 0 ? 1 : 2, arm = x > 0 ? 3 : 4;
      k.add(red, place(Cyl(0.1, 0.075, 0.3, 7), 0.13 * x, 0.42), leg); // breeches, wrapped shins, curled boots
      k.add(fur, place(Cyl(0.055, 0.065, 0.2, 7), 0.13 * x, 0.2), leg);
      k.add(hide, place(Box(0.13, 0.1, 0.26), 0.13 * x, 0.06, 0.05), leg);
      k.add(gold, place(Cone(0.045, 0.14, 5), 0.13 * x, 0.12, 0.2, 0.5), leg);
      k.add(skin, place(Sphere(0.085, 8, 6), 0.27 * x, 1.0, 0.02), arm);
      k.add(skin, place(Cyl(0.055, 0.05, 0.26, 7), 0.3 * x, 0.86, 0.03, -0.1, 0, 0.18 * x), arm);
      k.add(skin, place(Cyl(0.05, 0.045, 0.24, 7), 0.33 * x, 0.66, 0.08, -0.35), arm);
      k.add(gold, place(Cyl(0.062, 0.058, 0.1, 8), 0.33 * x, 0.64, 0.085, -0.35), arm);
      k.add(skin, place(Ico(0.065), 0.33 * x, 0.52, 0.13), arm);
      k.add(dark, place(Cyl(0.022, 0.022, 0.24, 6), 0.33 * x, 0.52, 0.18, Math.PI / 2), arm); // the cleaver, edge down
      k.add(steel, place(Box(0.025, 0.2, 0.42), 0.33 * x, 0.5, 0.5), arm);
      k.add(steel, place(Cone(0.14, 0.16, 4), 0.33 * x, 0.52, 0.78, Math.PI / 2, 0, 0, 0.12, 1, 0.9), arm);
      k.add(gold, place(Box(0.035, 0.05, 0.36), 0.33 * x, 0.61, 0.48), arm);
      k.add(skin, place(Cone(0.085, 0.46, 5), 0.36 * x, 1.3, 0.0, -0.25, 0, -x * 1.25, 1, 1, 0.45)); // ears, ringed
      k.add(gold, place(Torus(0.05, 0.012, 4, 8), 0.4 * x, 1.24, 0.02, 0, Math.PI / 2));
      k.add(eye, place(Box(0.075, 0.035, 0.02), 0.075 * x, 1.27, 0.255, 0, 0, 0.35 * x));
      k.add(ivory, place(Cone(0.018, 0.07, 4), 0.07 * x, 1.17, 0.27));
      k.add(red, place(Box(0.26, 0.78, 0.03), 0.12 * x, 0.72, -0.27, 0.22, 0, 0.06 * x)); // the cape, in two ragged halves
      k.add(red, place(Cone(0.1, 0.18, 3), 0.17 * x, 0.32, -0.38, Math.PI, 0, 0, 1, 1, 0.3));
      k.add(dark, place(Sphere(0.085, 8, 6), 0.2 * x, 0.56, 0.12)); // bombs on the belt
      k.add(fuse, place(Sphere(0.025, 5, 4), 0.2 * x, 0.66, 0.13));
    }
    k.add(hide, place(Cyl(0.2, 0.22, 0.12, 9), 0, 0.58));
    k.add(gold, place(Cyl(0.06, 0.06, 0.03, 8), 0, 0.58, 0.215, Math.PI / 2));
    k.add(red, place(Box(0.16, 0.24, 0.02), 0, 0.44, 0.2, -0.1));
    k.add(skin, place(Sphere(0.21, 10, 8), 0, 0.74, 0.02, 0, 0, 0, 1, 1, 0.92));
    k.add(belly, place(Sphere(0.17, 9, 7), 0, 0.74, 0.08, 0, 0, 0, 1, 1.05, 0.85));
    k.add(skin, place(Sphere(0.25, 10, 8), 0, 0.96, 0.0, 0, 0, 0, 1.05, 0.8, 0.8));
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; k.add(fur, place(Ico(0.1), Math.sin(a) * 0.23, 1.08 - 0.03 * Math.cos(a), Math.cos(a) * 0.17 - 0.02)); }
    k.add(skin, place(Sphere(0.19, 10, 8), 0, 1.27, 0.09, 0, 0, 0, 1.1, 0.95, 1));
    k.add(skin, place(Box(0.2, 0.07, 0.14), 0, 1.14, 0.18)); // the jaw, a grin of crooked teeth
    k.add(dark, place(Box(0.17, 0.025, 0.02), 0, 1.185, 0.26));
    for (const x of [-0.035, 0.005, 0.035]) k.add(ivory, place(Box(0.022, 0.03, 0.015), x, 1.185, 0.27));
    k.add(skin, place(Cone(0.05, 0.24, 6), 0, 1.23, 0.37, Math.PI / 2 + 0.25)); // the nose
    k.add(gold, place(Cyl(0.17, 0.155, 0.09, 10, true), 0.02, 1.44, 0.05, -0.12, 0, -0.16)); // the crown, crooked
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; k.add(gold, place(Cone(0.03, 0.12, 4), 0.04 + Math.sin(a) * 0.16, 1.53 - Math.sin(a) * 0.026, 0.045 + Math.cos(a) * 0.16)); }
    k.add(fuse, place(Ico(0.03), 0.02, 1.44, 0.215));
  },
  // The Neon Sprawl. A street blade: a runner in a hooded jacket on sprung steel legs (1, 2), one arm a long blade (3).
  ganger(k) {
    const coat = mat("#5b638f"), trim = mat("#c23a6a"), steel = mat("#aab6c8"), dark = mat("#14141c"), skin = mat("#b98a72");
    const pink = mat("#ff2f8e", true), cyan = mat("#38ecff", true);
    for (const x of [-1, 1]) {
      const leg = x < 0 ? 1 : 2;
      k.add(dark, place(Cyl(0.1, 0.075, 0.42, 7), 0.12 * x, 0.68), leg);
      k.add(steel, place(Box(0.06, 0.34, 0.07), 0.12 * x, 0.38, -0.07, 0.45), leg); // the sprung shin, bent back
      k.add(steel, place(Box(0.055, 0.3, 0.06), 0.12 * x, 0.15, -0.04, -0.55), leg);
      k.add(dark, place(Box(0.1, 0.05, 0.24), 0.12 * x, 0.03, 0.05), leg);
      k.add(pink, place(Box(0.03, 0.12, 0.03), 0.12 * x + 0.055 * x, 0.68, 0.06), leg);
      k.add(coat, place(Sphere(0.11, 8, 6), 0.27 * x, 1.4), x > 0 ? 3 : 4);
      k.add(x > 0 ? steel : coat, place(Cyl(0.065, 0.055, 0.32, 7), 0.29 * x, 1.22), x > 0 ? 3 : 4);
      k.add(x > 0 ? steel : skin, place(Cyl(0.05, 0.045, 0.28, 7), 0.3 * x, 0.96, 0.05, -0.3), x > 0 ? 3 : 4);
      k.add(trim, place(Box(0.05, 0.42, 0.02), 0.1 * x, 1.24, 0.17, 0, 0, 0.12 * x));
    }
    k.add(steel, place(Box(0.03, 0.09, 0.78), 0.3, 0.84, 0.46), 3); // the blade, its edge lit
    k.add(cyan, place(Box(0.036, 0.022, 0.8), 0.3, 0.79, 0.47), 3);
    k.add(dark, place(Box(0.1, 0.12, 0.14), 0.3, 0.86, 0.08), 3);
    k.add(coat, place(Cyl(0.23, 0.17, 0.5, 8), 0, 1.2, 0, 0, 0, 0, 1, 1, 0.75));
    k.add(coat, place(Cyl(0.18, 0.28, 0.34, 8, true), 0, 0.86, -0.02, 0, 0, 0, 1, 1, 0.8)); // the jacket's skirt
    k.add(pink, place(Box(0.2, 0.05, 0.02), 0, 1.34, -0.18));
    k.add(skin, place(Sphere(0.13, 9, 7), 0, 1.6, 0.03));
    k.add(coat, place(Sphere(0.165, 9, 7), 0, 1.62, -0.03, 0, 0, 0, 1, 1.08, 1));
    k.add(dark, place(Box(0.2, 0.1, 0.06), 0, 1.55, 0.13));
    k.add(pink, place(Box(0.2, 0.035, 0.03), 0, 1.64, 0.155)); // the visor
  },
  // A chrome gunner: broad and plated, a long coat, a heavy gun in both hands (3 the gun arm, 4 the other).
  gunner(k) {
    const coat = mat("#6d559c"), plate = mat("#a9b2c6"), dark = mat("#171620"), gun = mat("#3a3f4c");
    const yellow = mat("#ffd83a", true), pink = mat("#ff2f8e", true);
    for (const x of [-1, 1]) {
      const leg = x < 0 ? 1 : 2, arm = x > 0 ? 3 : 4;
      k.add(dark, place(Cyl(0.12, 0.1, 0.45, 7), 0.14 * x, 0.62), leg);
      k.add(plate, place(Cyl(0.09, 0.115, 0.36, 7), 0.14 * x, 0.24), leg);
      k.add(dark, place(Box(0.15, 0.08, 0.28), 0.14 * x, 0.04, 0.04), leg);
      k.add(plate, place(Sphere(0.15, 9, 7), 0.33 * x, 1.42, 0, 0, 0, 0, 1, 0.85, 1), arm);
      k.add(coat, place(Cyl(0.085, 0.07, 0.34, 7), 0.35 * x, 1.2), arm);
      k.add(plate, place(Cyl(0.07, 0.06, 0.3, 7), 0.35 * x, 0.92), arm);
      k.add(coat, place(Box(0.2, 0.78, 0.04), 0.15 * x, 0.72, -0.2, 0.12, 0, 0.08 * x)); // the coat's tails
      k.add(yellow, place(Box(0.03, 0.24, 0.02), 0.13 * x, 1.24, 0.2));
    }
    k.add(gun, place(Box(0.11, 0.62, 0.15), 0.3, 0.62, 0.02), 3); // the gun hangs along the arm, muzzle down, so it points when the arm comes up
    k.add(gun, place(Cyl(0.04, 0.04, 0.34, 8), 0.3, 0.2, 0.03), 3);
    k.add(dark, place(Box(0.07, 0.12, 0.26), 0.3, 0.7, -0.14), 3);
    k.add(pink, place(Box(0.02, 0.4, 0.05), 0.362, 0.62, 0.03), 3);
    k.add(coat, place(Cyl(0.3, 0.22, 0.56, 9), 0, 1.2, 0, 0, 0, 0, 1, 1, 0.75));
    k.add(dark, place(Box(0.3, 0.3, 0.1), 0, 1.26, 0.17));
    k.add(plate, place(Cyl(0.24, 0.24, 0.1, 9), 0, 0.92, 0, 0, 0, 0, 1, 1, 0.8));
    k.add(plate, place(Sphere(0.15, 10, 8), 0, 1.66, 0.02, 0, 0, 0, 0.95, 1.1, 1));
    k.add(dark, place(Box(0.22, 0.1, 0.08), 0, 1.66, 0.13));
    for (const [x, y] of [[-0.06, 1.68], [0.06, 1.68], [0, 1.635]]) k.add(yellow, place(Sphere(0.022, 6, 5), x, y, 0.18)); // three lenses
    k.add(dark, place(Box(0.03, 0.2, 0.03), -0.13, 1.84, -0.04, 0, 0, 0.15));
  },
  // A delivery drone gone bad: a flat body with one big lens, a ring of light, two shrouded rotors (1, 2).
  drone(k) {
    const shell = mat("#c9ced8"), dark = mat("#22232e"), blade = mat("#5a6070"), pink = mat("#ff2f8e", true), cyan = mat("#38ecff", true);
    k.add(shell, place(Sphere(0.24, 12, 8), 0, 0.3, 0, 0, 0, 0, 1.05, 0.6, 1.15));
    k.add(dark, place(Box(0.2, 0.07, 0.44), 0, 0.2, 0));
    k.add(dark, place(Cyl(0.12, 0.13, 0.1, 10), 0, 0.3, 0.25, Math.PI / 2));
    k.add(pink, place(Sphere(0.085, 9, 7), 0, 0.3, 0.29)); // the lens
    k.add(dark, place(Cyl(0.03, 0.045, 0.24, 7), 0, 0.12, 0.2, Math.PI / 2)); // the emitter under it
    for (const x of [-1, 1]) {
      k.add(dark, place(Box(0.26, 0.04, 0.07), 0.3 * x, 0.34));
      k.add(shell, place(Torus(0.2, 0.03, 5, 14), 0.52 * x, 0.36, 0, Math.PI / 2));
      k.add(cyan, place(Torus(0.2, 0.012, 4, 14), 0.52 * x, 0.325, 0, Math.PI / 2));
      k.add(blade, place(Box(0.36, 0.012, 0.05), 0.52 * x, 0.38), x < 0 ? 1 : 2);
      k.add(blade, place(Box(0.05, 0.012, 0.36), 0.52 * x, 0.38), x < 0 ? 1 : 2);
      k.add(pink, place(Box(0.03, 0.03, 0.08), 0.12 * x, 0.36, -0.25));
    }
  },
  // A riot unit: a squat armoured machine, blue and white, behind a tall shield of hard light (5).
  riot(k) {
    const blue = mat("#2f4478"), white = mat("#c6ccd8"), dark = mat("#1a1c28"), red = mat("#ff4030", true), cyan = mat("#38ecff", true);
    for (const x of [-1, 1]) {
      const leg = x < 0 ? 1 : 2, arm = x > 0 ? 3 : 4;
      k.add(dark, place(Cyl(0.13, 0.13, 0.34, 8), 0.2 * x, 0.56), leg);
      k.add(blue, place(Box(0.24, 0.36, 0.28), 0.2 * x, 0.25, 0.01), leg);
      k.add(white, place(Box(0.26, 0.1, 0.38), 0.2 * x, 0.05, 0.05), leg);
      k.add(blue, place(Box(0.3, 0.28, 0.34), 0.5 * x, 1.42), arm);
      k.add(white, place(Box(0.32, 0.06, 0.36), 0.5 * x, 1.57), arm);
      k.add(dark, place(Cyl(0.09, 0.09, 0.4, 8), 0.52 * x, 1.12), arm);
      k.add(white, place(Box(0.2, 0.34, 0.22), 0.52 * x, 0.82, 0.05), arm);
      k.add(red, place(Box(0.09, 0.07, 0.05), 0.17 * x, 1.98, -0.02)); // the lamps on its head
    }
    k.add(blue, place(Cyl(0.42, 0.3, 0.62, 8), 0, 1.22, 0, 0, Math.PI / 8, 0, 1, 1, 0.75));
    k.add(white, place(Box(0.5, 0.2, 0.08), 0, 1.36, 0.29));
    k.add(dark, place(Cyl(0.26, 0.26, 0.16, 8), 0, 0.82));
    k.add(white, place(Box(0.34, 0.3, 0.34), 0, 1.76, 0.02));
    k.add(dark, place(Box(0.3, 0.1, 0.06), 0, 1.78, 0.19));
    k.add(cyan, place(Box(0.24, 0.035, 0.03), 0, 1.78, 0.215));
    // The shield: a lit frame and bars rather than a solid pane, so its owner shows through.
    for (const x of [-0.44, 0.44]) k.add(cyan, place(Box(0.05, 1.4, 0.04), x - 0.1, 0.98, 0.62), 5);
    for (const y of [0.3, 1.66]) k.add(cyan, place(Box(0.92, 0.05, 0.04), -0.1, y, 0.62), 5);
    for (let i = 0; i < 6; i++) k.add(cyan, place(Box(0.84, 0.018, 0.02), -0.1, 0.5 + i * 0.2, 0.62), 5);
    k.add(dark, place(Box(0.3, 0.4, 0.05), -0.1, 1.0, 0.59), 5);
  },
  // Zero-Day: a tall chrome body on hooked legs with hardly a person left in it. A cannon for its right arm (3), a blade as
  // long as a man for its left (4), a fan of antennae behind a cracked white mask. Authored at 1x, scaled up.
  zero_day(k) {
    const chrome = mat("#a4adc0"), plate = mat("#5c6594"), dark = mat("#1c1c2a"), bone = mat("#e8e6ee"), wire = mat("#7a2a4a");
    const pink = mat("#ff2f6e", true), cyan = mat("#38ecff", true);
    for (const x of [-1, 1]) {
      const leg = x < 0 ? 1 : 2;
      k.add(plate, place(Cyl(0.13, 0.09, 0.36, 8), 0.15 * x, 0.66, 0.02, -0.15), leg);
      k.add(chrome, place(Sphere(0.085, 8, 6), 0.15 * x, 0.48, 0.05), leg);
      k.add(chrome, place(Box(0.09, 0.34, 0.1), 0.15 * x, 0.34, -0.03, 0.4), leg);
      k.add(chrome, place(Box(0.075, 0.24, 0.08), 0.15 * x, 0.14, -0.04, -0.5), leg);
      k.add(dark, place(Box(0.13, 0.06, 0.32), 0.15 * x, 0.03, 0.08), leg);
      k.add(pink, place(Box(0.03, 0.2, 0.02), 0.15 * x + 0.07 * x, 0.66, 0.1), leg);
      k.add(plate, place(Sphere(0.17, 10, 7), 0.37 * x, 1.42, -0.01, 0, 0, 0.3 * x, 1.1, 0.8, 1), x > 0 ? 3 : 4);
      k.add(pink, place(Torus(0.12, 0.014, 4, 12), 0.4 * x, 1.47, 0, Math.PI / 2, 0.3 * x, 0), x > 0 ? 3 : 4);
      k.add(chrome, place(Box(0.03, 0.3, 0.12), 0.1 * x, 1.12, 0.17, 0, 0, 0.3 * x)); // ribs
      for (const [a, l] of [[0.5, 0.62], [0.95, 0.5], [1.35, 0.36]]) k.add(dark, place(Box(0.03, l, 0.05), Math.sin(a) * 0.32 * x, 1.62 + Math.cos(a) * 0.34, -0.17, -0.3, 0, -a * x)); // the fan behind its head
      k.add(cyan, place(Box(0.022, 0.022, 0.03), Math.sin(0.5) * 0.62 * x, 1.62 + Math.cos(0.5) * 0.64, -0.27));
    }
    // The cannon arm: a drum, three barrels and a lit throat.
    k.add(plate, place(Cyl(0.09, 0.1, 0.3, 8), 0.42, 1.2), 3);
    k.add(chrome, place(Cyl(0.13, 0.12, 0.34, 10), 0.42, 0.92), 3);
    k.add(dark, place(Cyl(0.145, 0.145, 0.07, 10), 0.42, 1.0), 3);
    for (let i = 0; i < 3; i++) k.add(dark, place(Cyl(0.035, 0.035, 0.34, 7), 0.42 + Math.sin(i * 2.09) * 0.065, 0.62, Math.cos(i * 2.09) * 0.065), 3);
    k.add(pink, place(Cyl(0.05, 0.03, 0.3, 8), 0.42, 0.62), 3);
    // The blade arm.
    k.add(chrome, place(Cyl(0.07, 0.06, 0.32, 8), -0.42, 1.18), 4);
    k.add(plate, place(Cyl(0.075, 0.085, 0.26, 8), -0.42, 0.92, 0.04, -0.3), 4);
    k.add(chrome, place(Box(0.035, 0.15, 1.05), -0.42, 0.82, 0.62), 4);
    k.add(chrome, place(Cone(0.106, 0.3, 4), -0.42, 0.82, 1.29, Math.PI / 2, Math.PI / 4, 0, 0.24, 1, 1), 4);
    k.add(pink, place(Box(0.042, 0.03, 1.15), -0.42, 0.74, 0.66), 4);
    k.add(dark, place(Box(0.06, 0.2, 0.2), -0.42, 0.83, 0.12), 4);
    // The body: a plated chest round a lit core, a spine of wires, hardly a waist.
    k.add(plate, place(Cyl(0.32, 0.17, 0.46, 9), 0, 1.3, 0, 0, 0, 0, 1, 1, 0.72));
    k.add(chrome, place(Cyl(0.09, 0.09, 0.26, 8), 0, 0.98));
    for (const x of [-0.07, 0, 0.07]) k.add(wire, place(Cyl(0.02, 0.02, 0.36, 5), x, 0.98, -0.1, 0.15));
    k.add(plate, place(Cyl(0.2, 0.15, 0.16, 8), 0, 0.82, 0, 0, 0, 0, 1, 1, 0.8));
    k.add(dark, place(Cyl(0.105, 0.105, 0.05, 10), 0, 1.33, 0.225, Math.PI / 2));
    k.add(pink, place(Sphere(0.075, 9, 7), 0, 1.33, 0.235));
    k.add(dark, place(Cyl(0.06, 0.08, 0.14, 7), 0, 1.57));
    k.add(dark, place(Sphere(0.14, 10, 8), 0, 1.72, 0, 0, 0, 0, 0.95, 1.15, 1.05));
    k.add(bone, place(Sphere(0.128, 10, 8), 0, 1.72, 0.045, 0, 0, 0, 0.9, 1.2, 0.95)); // the mask: one eye whole, one a cracked slit
    k.add(dark, place(Box(0.09, 0.035, 0.03), -0.045, 1.745, 0.155, 0, 0, -0.2));
    k.add(pink, place(Box(0.07, 0.02, 0.03), -0.045, 1.745, 0.165, 0, 0, -0.2));
    k.add(pink, place(Sphere(0.026, 7, 5), 0.05, 1.745, 0.155));
    k.add(pink, place(Box(0.014, 0.16, 0.02), 0.052, 1.67, 0.157, 0.12, 0, 0.12));
  },
  // A giant animated suit of armor with nothing inside but embers. Authored at 1x, scaled up.
  hollow_regent(k) {
    const steel = mat("#686f92"), gold = mat("#d0a548"), cape = mat("#5a2742"), dark = mat("#141218"), ember = mat("#ff8a3d", true);
    for (const x of [-1, 1]) {
      const leg = x < 0 ? 1 : 2, arm = x < 0 ? 3 : 4;
      k.add(steel, place(Cyl(0.2, 0.17, 0.46, 10), 0.15 * x, 0.68), leg);
      k.add(steel, place(Cyl(0.15, 0.2, 0.42, 10), 0.15 * x, 0.24), leg);
      k.add(steel, place(Box(0.2, 0.1, 0.32), 0.15 * x, 0.05, 0.06), leg);
      k.add(gold, place(Torus(0.17, 0.03, 4, 12), 0.15 * x, 0.46, 0, Math.PI / 2), leg);
      k.add(steel, place(Sphere(0.24, 10, 6), 0.42 * x, 1.52));
      k.add(gold, place(Torus(0.22, 0.03, 4, 12), 0.42 * x, 1.44, 0, Math.PI / 2));
      k.add(steel, place(Cyl(0.1, 0.12, 0.4, 8), 0.45 * x, 1.18, 0.02), arm);
      k.add(steel, place(Cyl(0.11, 0.1, 0.36, 8), 0.45 * x, 0.86, 0.12, -0.5), arm);
      k.add(steel, place(Box(0.16, 0.18, 0.2), 0.45 * x, 0.7, 0.24), arm);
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
    k.add(steel, place(Box(0.09, 1.1, 0.025), 0, 0.55, 0.42), 5);
    k.add(gold, place(Box(0.42, 0.05, 0.07), 0, 1.12, 0.42), 5);
    k.add(dark, place(Cyl(0.03, 0.03, 0.2, 6), 0, 1.25, 0.42), 5);
    k.add(gold, place(Ico(0.05), 0, 1.38, 0.42), 5);
  },
};
const SCALE = { hollow_regent: 1.65, bat: 1.4, deep_maw: 1.5, golem: 1.25, goblin_king: 1.5, drone: 1.2, zero_day: 1.5 };
const BLOB = { knight: 0.5, gargoyle: 0.55, archer: 0.42, burrower: 0.55, shardling: 0.4, bat: 0.25, hollow_regent: 0.75, deep_maw: 0.9,
  goblin: 0.38, mage: 0.42, golem: 0.62, beetle: 0.32, goblin_king: 0.55, ganger: 0.42, gunner: 0.46, drone: 0.4, riot: 0.6, zero_day: 0.6 };

// Joint pivots per kind, in the model's own (unscaled) space, indexed by part id; [0] is the root the whole
// body leans and sinks about. Knight [5] is the sword hand (the wrist turns the blade inside the arm's swing).
export const ENEMY_PIVOTS = {
  knight: [[0, 0, 0], [-0.12, 0.7, 0], [0.12, 0.7, 0], [0.38, 1.42, 0], [-0.38, 1.42, 0], [0.41, 0.85, 0.06]],
  gargoyle: [[0, 1.45, 0], [-0.2, 1.62, -0.1], [0.2, 1.62, -0.1]],
  archer: [[0, 0, 0], [-0.26, 1.42, 0], [0.26, 1.42, 0], [-0.32, 1.25, 0.08], [-0.32, 1.25, 0.08], [-0.1, 0.6, 0], [0.1, 0.6, 0]],
  hollow_regent: [[0, 0, 0], [-0.15, 0.92, 0], [0.15, 0.92, 0], [-0.43, 1.48, 0], [0.43, 1.48, 0], [0, 1.48, 0]],
  burrower: [[0, 0, 0], [-0.13, 0.3, 0.62], [0.13, 0.3, 0.62]],
  shardling: [[0, 0, 0], [0.34, 0.8, 0.02]],
  bat: [[0, 0.2, 0], [-0.06, 0.22, 0], [0.06, 0.22, 0]],
  deep_maw: [[0, 0.82, 0]],
  goblin: [[0, 0, 0], [-0.1, 0.4, 0], [0.1, 0.4, 0], [0.27, 0.8, 0.04], [-0.27, 0.8, 0.04]],
  mage: [[0, 0, 0], [0.24, 1.45, 0.08], [-0.24, 1.45, 0.08]],
  golem: [[0, 0, 0], [-0.22, 0.6, 0], [0.22, 0.6, 0], [0.6, 1.5, 0], [-0.6, 1.5, 0]],
  beetle: [[0, 0, 0], [-0.12, 0.16, 0], [0.12, 0.16, 0]],
  ganger: [[0, 0, 0], [-0.12, 0.88, 0], [0.12, 0.88, 0], [0.27, 1.4, 0], [-0.27, 1.4, 0]],
  gunner: [[0, 0, 0], [-0.14, 0.84, 0], [0.14, 0.84, 0], [0.34, 1.42, 0], [-0.34, 1.42, 0]],
  drone: [[0, 0.3, 0], [-0.52, 0.38, 0], [0.52, 0.38, 0]],
  riot: [[0, 0, 0], [-0.2, 0.7, 0], [0.2, 0.7, 0], [0.5, 1.4, 0], [-0.5, 1.4, 0], [-0.5, 1.4, 0]],
  zero_day: [[0, 0, 0], [-0.15, 0.82, 0], [0.15, 0.82, 0], [0.38, 1.42, 0], [-0.38, 1.42, 0]],
  goblin_king: [[0, 0, 0], [-0.13, 0.55, 0], [0.13, 0.55, 0], [0.27, 1.0, 0.02], [-0.27, 1.0, 0.02]],
};
export const GLOW_PART = 16; // added to a glowing piece's part id

const templates = new Map();
// One vertex-colored geometry per kind, with a part id per vertex, drawn as an instanced crowd (game/enemies.js).
export function enemyTemplate(kind) {
  if (!templates.has(kind)) {
    const gs = [], cs = [], ps = [];
    BUILDERS[kind]({
      add(c, geom, part = 0) {
        gs.push(geom);
        cs.push(new THREE.Color(c.glow ?? c));
        ps.push(part + (c.glow ? GLOW_PART : 0));
      },
    });
    const scale = SCALE[kind] ?? 1;
    templates.set(kind, { geometry: mergeGeometries(gs, cs, ps), scale, blobR: BLOB[kind] * scale });
  }
  return templates.get(kind);
}

// ---- The playable heroes' bodies (core/combat KITS). Each builds on the Wanderer's joints with add(joint, colour or
// glow material, geometry, in the afterimage) and returns where its weapon's tip, two-handed grip and gear halo are.
// The Wanderer's own body is built inline in makeHero.
const PI = Math.PI, ID = new THREE.Matrix4(), BEAST = ["spine", "head", "coat", "lArm", "lFore", "rArm", "rFore", "lThigh", "lShin", "rThigh", "rShin"];

// Arms, legs and boots. c: colours (upper, fore, cuff, fist, thigh, shin, cuffLeg, boot, pauldron) and widths.
function limbs(add, c) {
  const aw = c.armW ?? 1, lw = c.legW ?? 1, sw = c.shinW ?? lw;
  for (const side of ["l", "r"]) {
    const s = side === "l" ? 1 : -1;
    if (c.pauldron) add(side + "Arm", c.pauldron, place(new THREE.SphereGeometry(0.115 * (c.pauldronS ?? 1), 6, 3, 0, PI * 2, 0, PI / 2), 0.015 * s, 0.01, 0, 0, 0, -0.35 * s, 1, 0.8, 1));
    add(side + "Arm", c.upper, place(Cyl(0.07 * aw, 0.056 * aw, 0.3, 6), 0, -0.15), true);
    add(side + "Fore", c.fore, place(Cyl(0.058 * aw, 0.048 * aw, 0.24, 6), 0, -0.12), true);
    if (c.cuff) add(side + "Fore", c.cuff, place(Cyl(0.074 * aw, 0.058 * aw, 0.1, 6), 0, -0.19));
    add(side + "Fore", c.fist, place(Ico(0.05 * (c.fistS ?? 1)), 0, -FORE, 0.01, 0, 0, 0, 1, 1.25, 1.1));
    add(side + "Thigh", c.thigh, place(Cyl(0.085 * lw, 0.062 * lw, 0.44, 6), 0, -0.22), true);
    add(side + "Shin", c.shin, place(Cyl(0.06 * sw, 0.05 * sw, 0.3, 6), 0, -0.17), true);
    add(side + "Shin", c.cuffLeg ?? c.boot, place(Cyl(0.085 * sw, 0.066 * sw, 0.12, 6), 0, -0.3));
    add(side + "Shin", c.boot, place(Cyl(0.035, 0.075, 0.24, 5), 0, -0.42, 0.06, PI / 2, 0, 0, 1, 1, 0.55), true);
  }
}
// The Archer's bow, gripped at y = g on an axis pointing back at the archer (+y), its tips up and down z: the grip and
// two limbs bent back. BOW_UP: how far behind the grip the tips are; BOW_HALF: how far apart from the middle.
const LIMB = 0.52, BOW_UP = Math.cos(PI / 2 - 0.3) * LIMB, BOW_HALF = Math.sin(PI / 2 - 0.3) * LIMB;
const bowLimbs = (g) => [place(Cyl(0.025, 0.025, 0.14, 6), 0, g, 0, PI / 2),
  ...[1, -1].map((s) => place(Cyl(0.012, 0.02, LIMB, 5), 0, g + BOW_UP / 2, s * BOW_HALF / 2, s * (PI / 2 - 0.3)))];
// First person holds the same bow upright: the string side (+y) toward the eye (+z), the tips (z) up and down.
const FP_GRIP = -0.12, FP_BOW = new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0));
// A small Anchor gear (the device that keeps every hero whole in the falling worlds) facing +z at (x, y, z) on j.
function anchorGear(add, gear, j, x, y, z, k = 0.7) {
  add(j, gear, place(Torus(0.075 * k, 0.022 * k, 4, 8), x, y, z));
  for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2; add(j, gear, place(Box(0.03 * k, 0.03 * k, 0.03 * k), x + Math.sin(a) * 0.105 * k, y + Math.cos(a) * 0.105 * k, z, 0, 0, -a)); }
  return [j, x, y, z + 0.04];
}
// First-person sleeve and glove (camera space, the hand group's own frame).
const fpArm = (sleeve, glove) => [[sleeve, place(Cyl(0.05, 0.06, 0.34, 6), 0, 0, 0.12, PI / 2)], [glove, place(Box(0.09, 0.1, 0.11), 0, 0, -0.08)]];

const BODIES = {
  wanderer: { glow: CYAN, scale: 1 },
  // Tall and lean: grey-green hooded cloak and half cape, a cloth mask, amber eyes, a quiver; the bow in the left hand.
  archer: { glow: "#ffb347", mask: "#ffd9a0", edge: "#ffe2b0", scale: 1.06,
    build({ add, gear, mask, blade }) {
      const CLOAK = "#4d5a4a", HOOD = "#3a463b", CLOTH = "#7a7d68", LEATHER = "#5a3f2b", DARK = "#2a2622", WOOD = "#6b4a2b";
      add("spine", CLOAK, place(Cyl(0.21, 0.15, 0.52, 6), 0, 0.25, 0, 0, PI / 6, 0, 1, 1, 0.72), true);
      add("spine", LEATHER, place(Box(0.045, 0.56, 0.02), 0, 0.27, 0.145, 0, 0, 0.6)); // the quiver strap
      add("spine", LEATHER, place(Cyl(0.17, 0.16, 0.06, 6), 0, 0.03, 0, 0, PI / 6, 0, 1, 1, 0.78));
      add("spine", LEATHER, place(Cyl(0.06, 0.05, 0.44, 6), 0.1, 0.3, -0.17, 0, 0, -0.35), true); // quiver
      for (const [x, z] of [[0.15, -0.15], [0.19, -0.19], [0.12, -0.2]]) add("spine", "#e6dcc8", place(Box(0.035, 0.07, 0.006), x, 0.6, z, 0, 0.5, -0.35)); // fletchings
      add("spine", HOOD, place(Cyl(0.15, 0.2, 0.14, 7, true), 0, 0.5, -0.02)); // the cowl round the neck
      add("scarf", HOOD, place(Box(0.38, 0.6, 0.02), 0, -0.3, -0.06), true); // half cape from the shoulders
      add("head", HOOD, place(Cone(0.19, 0.44, 7), 0, 0.2, -0.05, -0.34, 0, 0, 1, 1, 1.05), true);
      add("head", HOOD, place(Cyl(0.18, 0.2, 0.12, 7, true), 0, 0.02, -0.01));
      add("head", CLOTH, place(Box(0.2, 0.09, 0.07), 0, 0.04, 0.13)); // the cloth mask over the lower face
      for (const s of [1, -1]) add("head", mask, place(Box(0.045, 0.016, 0.02), 0.045 * s, 0.125, 0.16, 0, 0, 0.15 * s)); // amber eyes
      add("coat", CLOAK, place(new THREE.CylinderGeometry(0.19, 0.3, 0.42, 7, 1, true, 0.75, PI * 2 - 1.5), 0, -0.2), true);
      limbs(add, { upper: CLOAK, fore: LEATHER, cuff: LEATHER, fist: DARK, thigh: "#3a3128", shin: "#3a3128", boot: LEATHER, armW: 0.9, legW: 0.92 });
      // The bow in the left fist: two limbs bent back toward the archer, a glowing string.
      bowLimbs(-FORE).forEach((g, i) => add("lFore", WOOD, g, i > 0));
      return { tip: [0, -FORE + BOW_UP, BOW_HALF], tipJoint: "lFore", gripAt: null, rest: ID, haloAt: anchorGear(add, gear, "spine", 0, 0.3, 0.16, 0.6),
        bow: { grip: -FORE, side: -0.3 } }; // side: the string comes back this much to its right per metre drawn, to the cheek
    },
    fp: () => { // the left arm, up from the lower left of the view
      const d = new THREE.Vector3(-0.22, -0.42, 0.75).normalize();
      return [["#2a2622", place(Box(0.07, 0.1, 0.09), 0, 0, -0.1)], ["#4d5a4a", Cyl(0.065, 0.042, 0.8, 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d)).translate(d.x * 0.42, d.y * 0.42, d.z * 0.42 - 0.1)],
        ...bowLimbs(FP_GRIP).map((g) => ["#6b4a2b", g.applyMatrix4(FP_BOW)])];
    },
    fpString: () => { // the string hand, its sleeve going back, down and out to the right
      const d = new THREE.Vector3(-0.75, 0.35, -0.6).normalize();
      return [["#2a2622", Ico(0.035)], ["#4d5a4a", Cyl(0.045, 0.03, 0.3, 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d)).translate(d.x * 0.17, d.y * 0.17, d.z * 0.17)]];
    },
  },
  // Small and crouched: dark plum wraps, a torn short cape, a bone-white half mask, a dagger in each hand.
  rogue: { glow: "#c77dff", mask: "#ece3d0", edge: "#f0e0ff", scale: 0.92,
    build({ add, gear, mask, blade }) {
      const PLUM = "#4a2c4f", DEEP = "#2e1d33", LEATHER = "#3d2a2a", DARK = "#1b1a22", STEEL = "#cfd3e0";
      add("spine", PLUM, place(Cyl(0.2, 0.14, 0.46, 6), 0, 0.23, 0, 0, PI / 6, 0, 1, 1, 0.72), true);
      for (const y of [0.13, 0.31]) add("spine", DEEP, place(Cyl(0.2, 0.185, 0.04, 6), 0, y, 0, 0, PI / 6, 0, 1, 1, 0.75)); // the wraps' bands
      add("spine", LEATHER, place(Cyl(0.17, 0.16, 0.06, 6), 0, 0.02, 0, 0, PI / 6, 0, 1, 1, 0.78));
      for (const x of [-0.13, 0, 0.13]) add("scarf", DEEP, place(Cone(0.1, 0.42 - Math.abs(x), 3), x, -0.24, -0.05, PI, 0, 0, 1, 1, 0.3), x === 0); // a torn short cape
      add("head", DEEP, place(Cone(0.17, 0.34, 7), 0, 0.17, -0.05, -0.4), true);
      add("head", DEEP, place(Cyl(0.17, 0.19, 0.13, 7, true), 0, 0.03));
      add("head", mask, place(Cyl(0.1, 0.09, 0.045, 6), 0, 0.12, 0.13, PI / 2, 0, 0, 1, 1, 1.1)); // the half mask
      for (const s of [1, -1]) add("head", DARK, place(Box(0.05, 0.014, 0.02), 0.04 * s, 0.13, 0.16, 0, 0, -0.35 * s));
      add("coat", PLUM, place(new THREE.CylinderGeometry(0.18, 0.26, 0.3, 7, 1, true, 0.75, PI * 2 - 1.5), 0, -0.14), true);
      limbs(add, { upper: PLUM, fore: DEEP, cuff: LEATHER, fist: DARK, thigh: DEEP, shin: DEEP, boot: LEATHER, armW: 0.85, legW: 0.9 });
      // Two daggers out past the knuckles, each with a glowing edge.
      for (const [j, y] of [["blade", 0], ["lFore", -FORE]]) {
        add(j, LEATHER, place(Cyl(0.018, 0.018, 0.09, 6), 0, y - 0.02, 0));
        add(j, STEEL, place(Box(0.08, 0.016, 0.03), 0, y - 0.07, 0));
        add(j, STEEL, place(Cyl(0.026, 0.004, 0.27, 4), 0, y - 0.21, 0, 0, 0, PI, 1, 1, 0.3), true);
        add(j, blade, place(Box(0.006, 0.2, 0.012), 0.012, y - 0.2, 0));
      }
      return { tip: [0, -0.34, 0], tipJoint: "blade", gripAt: null, rest: ID, haloAt: anchorGear(add, gear, "spine", 0, 0.03, 0.14, 0.55) };
    },
    fp: () => [...fpArm("#4a2c4f", "#1b1a22"), ["#cfd3e0", place(Box(0.03, 0.3, 0.012), 0, 0.17, -0.14, -0.45)], [1, place(Box(0.008, 0.24, 0.014), 0.016, 0.16, -0.15, -0.45)]],
  },
  // Broad and armoured: plated shoulders, a crested helmet, a long spear with a red banner under its head.
  spear: { glow: "#ffd25f", mask: "#fff0c0", edge: "#fff0c0", scale: 1.1, alt: true, // alt: thrown, the hand is empty
    build({ add, gear, mask, blade }) {
      const STEEL = "#8d97a8", STEEL2 = "#6b7486", DARK = "#2c2f3a", RED = "#9b2d34", WOOD = "#5a3d26", LEATHER = "#4a3426";
      add("spine", STEEL, place(Cyl(0.25, 0.18, 0.5, 6), 0, 0.25, 0, 0, PI / 6, 0, 1, 1, 0.76), true);
      add("spine", STEEL2, place(Cyl(0.22, 0.17, 0.3, 6), 0, 0.33, 0.03, 0, PI / 6, 0, 1, 1, 0.72));
      add("spine", RED, place(Box(0.2, 0.5, 0.02), 0, 0.12, 0.18)); // the tabard
      add("spine", LEATHER, place(Cyl(0.2, 0.19, 0.07, 6), 0, 0.03, 0, 0, PI / 6, 0, 1, 1, 0.8));
      add("head", STEEL, place(Cyl(0.17, 0.19, 0.3, 8), 0, 0.1, 0), true); // the helmet
      add("head", STEEL2, place(Cyl(0.2, 0.2, 0.03, 8), 0, -0.04, 0));
      add("head", mask, place(Box(0.2, 0.022, 0.02), 0, 0.12, 0.17)); // the visor slit
      add("head", RED, place(Box(0.045, 0.12, 0.36), 0, 0.31, -0.02), true); // the crest
      add("coat", STEEL2, place(new THREE.CylinderGeometry(0.21, 0.33, 0.42, 8, 1, true), 0, -0.2), true);
      add("coat", RED, place(Box(0.17, 0.4, 0.02), 0, -0.22, 0.29, -0.2));
      limbs(add, { upper: STEEL2, fore: DARK, cuff: STEEL, fist: DARK, fistS: 1.2, thigh: DARK, shin: STEEL, cuffLeg: STEEL2, boot: DARK, pauldron: STEEL, pauldronS: 1.4, armW: 1.15, legW: 1.12 });
      for (const [c, g, ghost] of [
        [WOOD, place(Cyl(0.022, 0.022, 2.2, 6), 0, 0, 0.2, PI / 2), true],
        [STEEL2, place(Cyl(0.03, 0.026, 0.08, 6), 0, 0, -0.92, PI / 2)],
        [STEEL2, place(Cyl(0.032, 0.032, 0.08, 6), 0, 0, 1.3, PI / 2)],
        [STEEL, place(Cone(0.06, 0.32, 4), 0, 0, 1.49, PI / 2, 0, 0, 1, 1, 0.35), true],
        [blade, place(Box(0.01, 0.014, 0.26), 0, 0, 1.45)],
        [RED, place(Box(0.012, 0.24, 0.3), 0, -0.14, 1.12)], // the banner
      ]) add("main", c, g, ghost);
      return { tip: [0, 0, 1.64], tipJoint: "blade", gripAt: [0, 0, 0.38], rest: ID, haloAt: anchorGear(add, gear, "spine", 0, 0.32, 0.2, 0.7) };
    },
    fp: () => [...fpArm("#6b7486", "#2c2f3a"), ["#5a3d26", place(Cyl(0.02, 0.02, 1.4, 6), 0, 0.02, -0.55, PI / 2)],
      ["#8d97a8", place(Cone(0.05, 0.28, 4), 0, 0.02, -1.38, -PI / 2, 0, 0, 1, 1, 0.35)], [1, place(Box(0.008, 0.012, 0.24), 0, 0.02, -1.36)]],
  },
  // Big and bare-armed: wrapped hands and shins, a sash, a topknot. No weapon: the fists are the weapon.
  monk: { glow: "#7dffb2", mask: "#d8ffe8", scale: 1.1,
    build({ add, gear, mask }) {
      const SKIN = "#c08a62", VEST = "#3b3346", PANTS = "#4a4258", WRAP = "#e8dcc4", SASH = "#2f7a5a", HAIR = "#1b1a22";
      add("spine", VEST, place(Cyl(0.25, 0.17, 0.5, 6), 0, 0.25, 0, 0, PI / 6, 0, 1, 1, 0.78), true);
      add("spine", SKIN, place(Box(0.11, 0.3, 0.02), 0, 0.34, 0.175, 0.12)); // the open front of the vest
      add("spine", SKIN, place(Cyl(0.075, 0.085, 0.1, 6), 0, 0.53, 0)); // neck
      add("spine", SASH, place(Cyl(0.2, 0.19, 0.09, 6), 0, 0.03, 0, 0, PI / 6, 0, 1, 1, 0.82));
      add("coat", SASH, place(Box(0.06, 0.34, 0.02), 0.1, -0.18, 0.19, -0.1));
      add("coat", PANTS, place(Cyl(0.2, 0.27, 0.3, 7), 0, -0.12), true);
      add("head", SKIN, place(Ico(0.15), 0, 0.12, 0, 0, 0, 0, 1, 1.1, 1), true);
      add("head", HAIR, place(Cyl(0.155, 0.15, 0.08, 7), 0, 0.22, -0.01));
      add("head", SASH, place(Cyl(0.158, 0.158, 0.035, 7, true), 0, 0.17, 0)); // headband
      add("head", HAIR, place(Ico(0.06), 0, 0.33, -0.04), true); // the topknot
      add("head", HAIR, place(Cyl(0.025, 0.03, 0.07, 5), 0, 0.28, -0.03));
      for (const s of [1, -1]) add("head", mask, place(Box(0.035, 0.012, 0.01), 0.05 * s, 0.13, 0.14));
      limbs(add, { upper: SKIN, fore: WRAP, cuff: WRAP, fist: WRAP, fistS: 1.25, thigh: PANTS, shin: WRAP, boot: WRAP, armW: 1.2, legW: 1.25, shinW: 0.95 });
      return { tip: [0, -FORE, 0.02], tipJoint: "rFore", gripAt: null, rest: ID, haloAt: anchorGear(add, gear, "spine", 0, 0.03, 0.19, 0.6) };
    },
    fp: () => [...fpArm("#c08a62", "#e8dcc4"), ["#c08a62", place(Cyl(0.05, 0.06, 0.34, 6), -0.5, -0.06, 0.12, PI / 2)], ["#e8dcc4", place(Box(0.1, 0.11, 0.12), -0.5, -0.06, -0.08)]],
  },
  // A long coat, a wide-brim hat and goggles with one glowing lens; a rifle with a glowing coil.
  marksman: { glow: "#ff7a4d", mask: "#ffc0a8", edge: "#ffd0bf", scale: 1, alt: true,
    build({ add, gear, mask, blade }) {
      const COAT = "#5a4632", COAT2 = "#463627", DARK = "#2a2420", LEATHER = "#3d2c1f", METAL = "#5c6470", HAT = "#2e2620", WOOD = "#6b4a2b";
      add("spine", COAT, place(Cyl(0.23, 0.16, 0.5, 6), 0, 0.25, 0, 0, PI / 6, 0, 1, 1, 0.72), true);
      add("spine", DARK, place(Cyl(0.18, 0.15, 0.3, 6), 0, 0.33, 0.04, 0, PI / 6, 0, 1, 1, 0.7));
      add("spine", LEATHER, place(Box(0.05, 0.56, 0.02), 0, 0.28, 0.15, 0, 0, -0.6)); // bandolier
      for (let i = 0; i < 4; i++) add("spine", "#c9a25a", place(Box(0.03, 0.05, 0.02), -0.1 + i * 0.06, 0.16 + i * 0.075, 0.165, 0, 0, -0.6));
      add("spine", COAT2, place(Cyl(0.13, 0.17, 0.14, 6, true), 0, 0.53, 0)); // high collar
      add("coat", COAT, place(new THREE.CylinderGeometry(0.2, 0.42, 0.86, 7, 1, true, 0.75, PI * 2 - 1.5), 0, -0.41), true);
      for (const s of [1, -1]) add("coat", COAT, place(Cone(0.1, 0.3, 3), 0.09 * s, -0.95, -0.4, PI + 0.25, 0, 0, 1, 1, 0.25));
      add("head", DARK, place(Cyl(0.15, 0.16, 0.22, 7), 0, 0.1, 0), true);
      add("head", LEATHER, place(Cyl(0.162, 0.162, 0.03, 8, true), 0, 0.13, 0)); // goggle strap
      add("head", METAL, place(Cyl(0.042, 0.042, 0.04, 8), -0.055, 0.13, 0.15, PI / 2));
      add("head", mask, place(Cyl(0.042, 0.042, 0.045, 8), 0.055, 0.13, 0.152, PI / 2)); // the glowing lens
      add("head", HAT, place(Cyl(0.32, 0.32, 0.02, 12), 0, 0.24, 0), true); // brim
      add("head", HAT, place(Cyl(0.14, 0.17, 0.16, 10), 0, 0.33, 0), true);
      add("head", LEATHER, place(Cyl(0.172, 0.172, 0.035, 10, true), 0, 0.27, 0));
      limbs(add, { upper: COAT, fore: COAT, cuff: LEATHER, fist: DARK, thigh: DARK, shin: DARK, boot: LEATHER });
      for (const [c, g, ghost] of [
        [WOOD, place(Box(0.05, 0.1, 0.3), 0, -0.02, -0.2), true],
        [METAL, place(Box(0.06, 0.08, 0.32), 0, 0, 0.12)],
        [METAL, place(Cyl(0.02, 0.02, 0.62, 6), 0, 0.01, 0.56, PI / 2), true],
        [DARK, place(Cyl(0.02, 0.02, 0.18, 6), 0, 0.07, 0.14, PI / 2)], // scope
        [METAL, place(Cyl(0.03, 0.026, 0.06, 6), 0, 0.01, 0.88, PI / 2)],
        ...[0.38, 0.48, 0.58].map((z) => [blade, place(Torus(0.034, 0.01, 4, 10), 0, 0.01, z)]), // the coil
      ]) add("main", c, g, ghost);
      for (const [c, g] of launcher()) add("alt", c === 1 ? blade : c, g); // Rocket Launcher, over the shoulder for the skill
      return { tip: [0, 0.01, 0.92], tipJoint: "blade", gripAt: [0, -0.02, 0.28], rest: ID, haloAt: anchorGear(add, gear, "head", 0, 0.27, 0.17, 0.45) };
    },
    fp: () => [...fpArm("#5a4632", "#2a2420"), ["#5c6470", place(Box(0.06, 0.08, 0.42), 0, 0.04, -0.2)],
      ["#5c6470", place(Cyl(0.02, 0.02, 0.55, 6), 0, 0.05, -0.62, PI / 2)], [1, place(Torus(0.034, 0.01, 4, 10), 0, 0.05, -0.5)], [1, place(Torus(0.034, 0.01, 4, 10), 0, 0.05, -0.62)]],
    fpAlt: () => launcher().map(([c, g]) => [c, g.rotateY(PI).translate(0, 0.12, -0.1)]),
  },
  // Lacquered red shoulder and chest plates over an indigo robe, wide hakama trousers, a horned helmet; a long katana
  // and its scabbard at the left hip.
  samurai: { glow: "#ff6f91", mask: "#ffd3dd", edge: "#ffe3ea", scale: 1.02, alt: true, // alt: sheathed, the blade itself is out of sight
    build({ add, gear, mask, blade }) {
      const ROBE = "#2c3560", LACQ = "#a3262f", LACQ2 = "#7a1b26", GOLD = "#d9a94a", DARK = "#1d1a24", CREAM = "#e6dcc8", STEEL = "#dfe6ee";
      add("spine", ROBE, place(Cyl(0.235, 0.165, 0.5, 6), 0, 0.25, 0, 0, PI / 6, 0, 1, 1, 0.74), true);
      for (const [y, r, c] of [[0.4, 0.235, LACQ], [0.29, 0.225, LACQ2], [0.18, 0.21, LACQ]]) add("spine", c, place(Cyl(r, r - 0.012, 0.095, 6), 0, y, 0.012, 0, PI / 6, 0, 1, 1, 0.78)); // chest bands
      for (const s of [1, -1]) add("spine", CREAM, place(Box(0.04, 0.16, 0.02), 0.045 * s, 0.5, 0.13, -0.2, 0, -0.5 * s)); // the crossed collar
      add("spine", CREAM, place(Cyl(0.195, 0.19, 0.08, 6), 0, 0.04, 0, 0, PI / 6, 0, 1, 1, 0.8)); // the sash
      add("spine", DARK, place(Cyl(0.07, 0.08, 0.1, 6), 0, 0.54, 0));
      for (const s of [1, -1]) for (const [k, c] of [LACQ, LACQ2, LACQ].entries()) add(s > 0 ? "lArm" : "rArm", c, place(Box(0.045, 0.085, 0.23 - k * 0.012), (0.075 + k * 0.012) * s, -0.01 - k * 0.075, 0, 0, 0, 0.16 * s), k === 1); // hanging shoulder plates
      add("head", DARK, place(Ico(0.145), 0, 0.1, 0.01, 0, 0, 0, 1, 1.1, 1), true);
      add("head", LACQ2, place(Box(0.17, 0.08, 0.06), 0, 0.03, 0.12)); // the half mask
      for (const s of [1, -1]) add("head", mask, place(Box(0.055, 0.016, 0.02), 0.045 * s, 0.115, 0.15, 0, 0, 0.18 * s));
      add("head", LACQ, place(new THREE.SphereGeometry(0.185, 8, 4, 0, PI * 2, 0, PI / 2), 0, 0.15, -0.01), true); // the helmet bowl
      add("head", LACQ2, place(new THREE.CylinderGeometry(0.18, 0.27, 0.15, 8, 1, true, 0.9, PI * 2 - 1.8), 0, 0.09, -0.02), true); // its neck guard, open at the face
      add("head", GOLD, place(Cyl(0.19, 0.19, 0.025, 8), 0, 0.155, 0));
      for (const s of [1, -1]) { add("head", GOLD, place(Box(0.035, 0.17, 0.014), 0.07 * s, 0.27, 0.16, -0.1, 0, -0.6 * s)); add("head", GOLD, place(Cone(0.02, 0.17, 4), 0.125 * s, 0.4, 0.15, -0.1, 0, 0.02 * s, 1, 1, 0.5)); } // the crescent
      add("coat", ROBE, place(Cyl(0.19, 0.3, 0.36, 7, true), 0, -0.17), true);
      for (const [x, z, r] of [[0.17, 0.13, 0.5], [-0.17, 0.13, -0.5], [0, -0.23, PI]]) add("coat", LACQ, place(Box(0.19, 0.25, 0.03), x, -0.14, z, r === PI ? 0.25 : -0.25, r === PI ? 0 : r)); // hip plates
      limbs(add, { upper: ROBE, fore: DARK, cuff: LACQ, fist: DARK, thigh: ROBE, shin: ROBE, cuffLeg: CREAM, boot: DARK, armW: 1.05, legW: 1.25, shinW: 1.15 });
      for (const [c, g, ghost] of [ // the katana, gripped below its round guard, a little curved
        [DARK, place(Cyl(0.02, 0.022, 0.32, 6), 0, 0, -0.1, PI / 2)], [CREAM, place(Box(0.046, 0.02, 0.05), 0, 0, -0.03)], [CREAM, place(Box(0.046, 0.02, 0.05), 0, 0, -0.14)],
        [GOLD, place(Cyl(0.065, 0.065, 0.016, 8), 0, 0, 0.075, PI / 2)],
        [STEEL, place(Box(0.014, 0.045, 0.5), 0, 0, 0.33), true], [STEEL, place(Box(0.013, 0.042, 0.36), 0, 0.022, 0.74, -0.11), true], [STEEL, place(Cone(0.024, 0.12, 4), 0, 0.05, 0.96, PI / 2 - 0.2, 0, 0, 0.3)],
        [blade, place(Box(0.018, 0.01, 0.48), 0, -0.02, 0.34)], [blade, place(Box(0.017, 0.01, 0.38), 0, 0, 0.75, -0.11)],
      ]) add(c === STEEL || c === blade ? "main" : "blade", c, g, ghost);
      // The scabbard at the left hip, where the sheathed blade lies (core/heroPose sheath).
      const hip = (g) => place(g, 0.145, 0.074, 0.283, 2.75, 0.62, -2.95);
      add("spine", DARK, hip(Box(0.045, 0.07, 0.88).translate(0, 0.015, 0.53)), true);
      add("spine", GOLD, hip(Box(0.056, 0.082, 0.05).translate(0, 0.012, 0.12)));
      add("spine", LACQ, hip(Box(0.05, 0.076, 0.07).translate(0, 0.015, 0.42)));
      return { tip: [0, 0.05, 1], tipJoint: "blade", gripAt: [0, 0, -0.2], rest: ID, haloAt: anchorGear(add, gear, "spine", 0, 0.29, 0.2, 0.6) };
    },
    fp: () => [...fpArm("#2c3560", "#1d1a24"), ["#1d1a24", place(Cyl(0.02, 0.022, 0.3, 6), 0, -0.07, -0.05, -0.8)], ["#d9a94a", place(Cyl(0.06, 0.06, 0.016, 8), 0, 0.06, -0.18, -0.8)],
      ["#dfe6ee", place(Box(0.036, 0.72, 0.012), 0, 0.31, -0.44, -0.8)], [1, place(Box(0.008, 0.7, 0.016), -0.018, 0.31, -0.44, -0.8)]],
  },
  // A long midnight robe with a star-trimmed hem, a tall bent hat with a wide brim, a silver beard; a staff whose head
  // holds a floating crystal.
  mage: { glow: "#6fb4ff", mask: "#e4f2ff", edge: "#cfe6ff", scale: 1.03,
    build({ add, gear, mask, blade }) {
      const ROBE = "#2b2f6b", ROBE2 = "#1f2150", TRIM = "#d8b860", SKIN = "#d9a988", BEARD = "#d5d9e4", WOOD = "#6b4c33", DARK = "#1c1a2a";
      add("spine", ROBE, place(Cyl(0.225, 0.17, 0.5, 6), 0, 0.25, 0, 0, PI / 6, 0, 1, 1, 0.76), true);
      add("spine", ROBE2, place(Cone(0.34, 0.3, 8), 0, 0.42, -0.01, 0, 0, 0, 1, 1, 0.8), true); // the shoulder cape
      add("spine", TRIM, place(Cyl(0.345, 0.35, 0.022, 8, true), 0, 0.28, -0.01, 0, 0, 0, 1, 1, 0.8));
      add("spine", TRIM, place(Cyl(0.185, 0.18, 0.05, 6), 0, 0.04, 0, 0, PI / 6, 0, 1, 1, 0.8));
      add("head", SKIN, place(Ico(0.14), 0, 0.09, 0, 0, 0, 0, 1, 1.1, 1), true);
      add("head", BEARD, place(Cone(0.115, 0.36, 6), 0, -0.1, 0.1, PI - 0.18, 0, 0, 1, 1, 0.55), true);
      add("head", BEARD, place(Cyl(0.15, 0.13, 0.14, 7, true), 0, 0.06, -0.02));
      for (const s of [1, -1]) { add("head", mask, place(Box(0.04, 0.016, 0.02), 0.05 * s, 0.11, 0.135)); add("head", BEARD, place(Box(0.065, 0.022, 0.03), 0.05 * s, 0.145, 0.13, 0, 0, -0.25 * s)); }
      add("head", ROBE2, place(Cyl(0.33, 0.35, 0.022, 10), 0, 0.2, -0.01, -0.1), true); // the hat: brim, band, a bent point
      add("head", TRIM, place(Cyl(0.172, 0.18, 0.045, 8), 0, 0.23, -0.02, -0.1));
      add("head", ROBE, place(Cyl(0.1, 0.172, 0.24, 8), 0, 0.35, -0.04, -0.16), true);
      add("head", ROBE, place(Cyl(0.045, 0.1, 0.2, 7), 0.02, 0.54, -0.115, -0.55), true);
      add("head", ROBE, place(Cone(0.045, 0.2, 6), 0.03, 0.66, -0.25, -1.25), true);
      add("coat", ROBE, place(new THREE.CylinderGeometry(0.19, 0.38, 0.82, 8, 1, true, 0.5, PI * 2 - 1), 0, -0.39), true);
      add("coat", TRIM, place(new THREE.CylinderGeometry(0.375, 0.388, 0.05, 8, 1, true, 0.5, PI * 2 - 1), 0, -0.79));
      add("coat", ROBE2, place(Box(0.15, 0.6, 0.02), 0, -0.3, 0.235, -0.17));
      add("scarf", ROBE2, place(Box(0.34, 0.66, 0.02), 0, -0.34, -0.09), true);
      limbs(add, { upper: ROBE, fore: ROBE, cuff: TRIM, fist: SKIN, thigh: DARK, shin: DARK, boot: WOOD, armW: 1.05, legW: 0.95 });
      for (const s of ["l", "r"]) add(s + "Fore", ROBE2, place(Cyl(0.06, 0.115, 0.17, 7, true), 0, -0.15)); // wide sleeves
      add("blade", WOOD, place(Cyl(0.02, 0.026, 1.5, 6), 0, 0, 0.02, PI / 2), true); // the staff
      for (const a of [0, 1, 2]) { const x = Math.sin(a * 2.09), y = Math.cos(a * 2.09); add("blade", TRIM, place(Box(0.018, 0.018, 0.24), x * 0.075, y * 0.075, 0.86, -0.28 * y, 0.28 * x)); } // three prongs
      add("blade", TRIM, place(Cyl(0.036, 0.026, 0.05, 6), 0, 0, 0.76, PI / 2));
      add("blade", blade, place(new THREE.OctahedronGeometry(0.075), 0, 0, 0.95, 0, 0, 0, 1, 1, 1.5), true);
      return { tip: [0, 0, 1.02], tipJoint: "blade", gripAt: null, rest: ID, haloAt: anchorGear(add, gear, "spine", 0, 0.06, 0.18, 0.6) };
    },
    fp: () => [...fpArm("#2b2f6b", "#d9a988"), ["#6b4c33", place(Cyl(0.018, 0.022, 0.9, 6), 0, 0.12, -0.22, -0.5)],
      ...[0, 1, 2].map((a) => ["#d8b860", place(Box(0.016, 0.2, 0.016), Math.sin(a * 2.09) * 0.06, 0.6, -0.48 + Math.cos(a * 2.09) * 0.06, -0.5)]), [1, place(new THREE.OctahedronGeometry(0.06), 0, 0.64, -0.5, -0.5, 0, 0, 1, 1.5, 1)]],
  },
  // More machine than not: plated chrome limbs with lit seams, a cropped jacket with a stiff collar over a dark chest, a
  // lit visor, a swept crest; a long blade out of each forearm. alt: the right arm opened into the Arm Cannon.
  cyborg: { glow: "#4dfff0", mask: "#d4fffb", edge: "#d4fffb", scale: 1.04, alt: true,
    build({ add, gear, mask, blade }) {
      const JACKET = "#c92e76", JACKET2 = "#8a1f55", TRIM = "#2fb6d8", CHROME = "#aab4c2", CHROME2 = "#6d7787", DARK = "#1f222b", STEEL = "#e2e9f0", SKIN = "#c99a80";
      add("spine", DARK, place(Cyl(0.215, 0.145, 0.5, 6), 0, 0.25, 0, 0, PI / 6, 0, 1, 1, 0.74), true);
      for (const [y, w] of [[0.1, 0.17], [0.17, 0.2]]) add("spine", CHROME2, place(Box(w, 0.045, 0.03), 0, y, 0.125)); // stomach plates
      add("spine", JACKET, place(new THREE.CylinderGeometry(0.262, 0.215, 0.34, 7, 1, true, 0.42, PI * 2 - 0.84), 0, 0.33, 0, 0, 0, 0, 1, 1, 0.82), true); // the jacket, open in front, cut short
      add("spine", TRIM, place(new THREE.CylinderGeometry(0.222, 0.222, 0.03, 7, 1, true, 0.42, PI * 2 - 0.84), 0, 0.17, 0, 0, 0, 0, 1, 1, 0.82));
      add("spine", JACKET2, place(new THREE.CylinderGeometry(0.19, 0.15, 0.17, 7, 1, true, 0.55, PI * 2 - 1.1), 0, 0.56, -0.01, -0.12), true); // the collar
      for (const s of [1, -1]) add("spine", blade, place(Box(0.012, 0.3, 0.012), 0.1 * s, 0.33, 0.2, 0, 0, 0.05 * s)); // lit edges
      add("spine", CHROME2, place(Cyl(0.165, 0.16, 0.07, 6), 0, 0.03, 0, 0, PI / 6, 0, 1, 1, 0.8));
      for (const y of [0.18, 0.28, 0.38]) add("spine", CHROME, place(Box(0.07, 0.055, 0.05), 0, y, -0.21)); // a steel spine
      add("head", SKIN, place(Ico(0.135), 0, 0.1, 0.01, 0, 0, 0, 1, 1.12, 1), true);
      add("head", CHROME2, place(Box(0.2, 0.075, 0.1), 0, 0.02, 0.085)); // the steel jaw
      add("head", CHROME, place(Box(0.05, 0.16, 0.18), -0.115, 0.11, -0.01)); // and one steel side
      add("head", DARK, place(Box(0.265, 0.07, 0.09), 0, 0.125, 0.1));
      add("head", mask, place(Box(0.235, 0.03, 0.02), 0, 0.128, 0.148)); // the visor
      add("head", DARK, place(Cyl(0.145, 0.15, 0.08, 7), 0, 0.2, -0.02));
      for (const [y, z, l, r] of [[0.27, 0.07, 0.2, 0.75], [0.3, -0.02, 0.24, 0.2], [0.27, -0.11, 0.24, -0.45], [0.18, -0.16, 0.2, -1.05]]) add("head", JACKET, place(Cone(0.05, l, 4), 0.01, y, z, r - 0.5, 0, 0, 0.62), y > 0.26); // the crest, swept back
      add("coat", DARK, place(Cyl(0.165, 0.2, 0.18, 7), 0, -0.06), true);
      for (const s of [1, -1]) add("coat", CHROME2, place(Box(0.05, 0.16, 0.14), 0.185 * s, -0.1, 0, 0, 0, 0.12 * s));
      limbs(add, { upper: CHROME2, fore: CHROME, cuff: DARK, fist: DARK, thigh: DARK, shin: CHROME, cuffLeg: CHROME2, boot: DARK, pauldron: JACKET, pauldronS: 1.12, armW: 1.05, legW: 1.08 });
      for (const [k, s] of [["l", 1], ["r", -1]]) {
        add(k + "Arm", blade, place(Cyl(0.072, 0.07, 0.014, 6), 0, -0.21));
        add(k + "Thigh", CHROME2, place(Box(0.07, 0.26, 0.04), 0.03 * s, -0.2, 0.06));
        add(k + "Shin", blade, place(Box(0.014, 0.2, 0.014), 0, -0.16, 0.062));
        add(k + "Shin", CHROME2, place(Ico(0.07), 0, 0, 0.03)); // knee
      }
      // The blades: a steel housing along the forearm, a long edge past the knuckles, bent a little like a sickle.
      for (const [j, y] of [["main", 0], ["lFore", -0.31]]) for (const [c, g, ghost] of [
        [CHROME2, place(Box(0.05, 0.2, 0.05), 0, y + 0.13, 0.06)], [STEEL, place(Box(0.014, 0.34, 0.075), 0, y - 0.12, 0.075), true],
        [STEEL, place(Cyl(0.053, 0.006, 0.3, 4), 0, y - 0.43, 0.105, -0.2, 0, 0, 0.18, 1, 1), true], [blade, place(Box(0.02, 0.5, 0.012), 0, y - 0.23, 0.128, -0.08)],
      ]) add(j, c, g, ghost);
      // The Arm Cannon: the forearm split open round a wide barrel, a lit coil and core.
      for (const [c, g] of [[DARK, place(Cyl(0.075, 0.09, 0.34, 8), 0, 0.03, 0)], [CHROME, place(Cyl(0.1, 0.09, 0.09, 8, true), 0, -0.16, 0)], [blade, place(Cyl(0.07, 0.07, 0.03, 8), 0, -0.16, 0)],
        [blade, place(Cyl(0.088, 0.09, 0.025, 8), 0, -0.03, 0)], [blade, place(Cyl(0.094, 0.096, 0.025, 8), 0, 0.06, 0)],
        ...[0, 1, 2].map((a) => [CHROME, place(Box(0.05, 0.3, 0.02), Math.sin(a * 2.09) * 0.13, 0.05, Math.cos(a * 2.09) * 0.13, 0, a * 2.09)])]) add("alt", c, g);
      return { tip: [0, -0.56, 0.11], tipJoint: "blade", gripAt: null, rest: ID, haloAt: anchorGear(add, gear, "spine", 0, 0.34, 0.165, 0.65) };
    },
    fp: () => [...fpArm("#6d7787", "#1f222b"), ["#e2e9f0", place(Box(0.018, 0.62, 0.05), 0.02, 0.18, -0.34, -0.95)], [1, place(Box(0.022, 0.6, 0.01), 0.02, 0.2, -0.36, -0.95)]],
    fpAlt: () => [["#6d7787", place(Cyl(0.05, 0.06, 0.34, 6), 0, 0, 0.12, PI / 2)], ["#1f222b", place(Cyl(0.085, 0.075, 0.34, 8), 0, 0.02, -0.18, -PI / 2)], [1, place(Cyl(0.06, 0.06, 0.02, 8), 0, 0.02, -0.355, PI / 2)], [1, place(Cyl(0.09, 0.09, 0.02, 8), 0, 0.02, -0.2, PI / 2)]],
  },
  // A lean man with a wolf's ears, tail and claws in torn clothes; the beast is a head taller, all fur, muzzle and mane.
  wolf: { glow: "#ff4034", mask: "#ffd8a8", edge: "#fff0e0", scale: 1.02, beast: true,
    build({ add, gear, mask, blade }) {
      const FUR = "#6a6462", FUR2 = "#4b4645", PALE = "#8f8783", CLOTH = "#5b2f2a", SKIN = "#c08d6c", PANTS = "#3b3a42", DARK = "#191820", BONE = "#efe6d2";
      const m = (j, ...a) => add("m_" + j, ...a), b = (j, ...a) => add("b_" + j, ...a);
      // Man
      m("spine", SKIN, place(Cyl(0.215, 0.15, 0.5, 6), 0, 0.25, 0, 0, PI / 6, 0, 1, 1, 0.74), true);
      for (const s of [1, -1]) m("spine", SKIN, place(Box(0.13, 0.1, 0.03), 0.068 * s, 0.38, 0.145, 0, 0, 0.12 * s));
      m("spine", CLOTH, place(new THREE.CylinderGeometry(0.25, 0.19, 0.5, 7, 1, true, 0.7, PI * 2 - 1.4), 0, 0.26, 0, 0, 0, 0, 1, 1, 0.8), true); // the torn vest, open
      for (let i = 0; i < 7; i++) m("spine", i % 2 ? FUR2 : FUR, place(Cone(0.075, 0.24, 4), Math.sin(1 + i * 0.714) * 0.17, 0.49, Math.cos(1 + i * 0.714) * 0.14, -Math.cos(1 + i * 0.714) * 2.3, 0, Math.sin(1 + i * 0.714) * 2.3), i === 3); // a ruff of fur
      m("head", SKIN, place(Ico(0.14), 0, 0.1, 0.01, 0, 0, 0, 0.95, 1.12, 1), true);
      m("head", FUR2, place(Cyl(0.12, 0.158, 0.13, 7), 0, 0.21, -0.025, -0.1), true);
      for (const [x, y, z, rx, rz, l] of [[0.05, 0.27, 0.08, 0.7, -0.4, 0.17], [-0.06, 0.28, 0.07, 0.6, 0.5, 0.18], [0.1, 0.17, -0.1, -2.1, -0.6, 0.26], [-0.1, 0.17, -0.1, -2.1, 0.6, 0.26], [0, 0.2, -0.14, -2, 0, 0.3], [0.13, 0.12, 0.03, 0, -2.6, 0.18], [-0.13, 0.12, 0.03, 0, 2.6, 0.18]]) m("head", FUR2, place(Cone(0.06, l, 4), x, y, z, rx, 0, rz), l > 0.25); // wild hair
      for (const s of [1, -1]) {
        m("head", FUR, place(Cone(0.055, 0.17, 4), 0.095 * s, 0.33, -0.02, -0.1, 0, -0.3 * s, 1, 1, 0.55), true); // ears
        m("head", PALE, place(Cone(0.03, 0.1, 4), 0.095 * s, 0.32, 0.005, -0.1, 0, -0.3 * s, 1, 1, 0.5));
        m("head", mask, place(Box(0.042, 0.016, 0.012), 0.052 * s, 0.12, 0.138, 0, 0, 0.25 * s)); m("head", DARK, place(Box(0.06, 0.018, 0.014), 0.052 * s, 0.148, 0.138, 0, 0, 0.3 * s));
      }
      m("coat", PANTS, place(Cyl(0.17, 0.215, 0.24, 7), 0, -0.09), true);
      m("coat", CLOTH, place(Box(0.2, 0.3, 0.02), 0.09, -0.16, 0.2, -0.12, 0.3, 0.2)); // a rag tied at the hip
      limbs(m, { upper: SKIN, fore: SKIN, cuff: DARK, fist: FUR2, fistS: 1.15, thigh: PANTS, shin: PANTS, cuffLeg: PANTS, boot: FUR2, armW: 1.05, legW: 1.05 });
      // Beast
      b("spine", FUR, place(Cyl(0.31, 0.17, 0.52, 7), 0, 0.27, 0, 0, 0, 0, 1, 1, 0.86), true);
      b("spine", PALE, place(Cyl(0.2, 0.11, 0.44, 6), 0, 0.27, 0.1, 0, PI / 6, 0, 1, 1, 0.75));
      for (let i = 0; i < 10; i++) { const a = i * 0.628; b("spine", i % 2 ? FUR2 : FUR, place(Cone(0.1, 0.34, 4), Math.sin(a) * 0.2, 0.52 - 0.05 * Math.cos(a), Math.cos(a) * 0.17 - 0.02, Math.cos(a) * 2.35, 0, -Math.sin(a) * 2.35), i === 5 || i === 4); } // the mane
      for (const [y, l] of [[0.42, 0.28], [0.28, 0.26], [0.13, 0.22]]) b("spine", FUR2, place(Cone(0.07, l, 4), 0, y, -0.25, -1.9), true); // hackles
      b("head", FUR, place(Ico(0.175), 0, 0.12, 0.03, 0, 0, 0, 0.95, 0.95, 1.1), true);
      b("head", FUR, place(Cyl(0.062, 0.115, 0.24, 6), 0, 0.09, 0.25, PI / 2, 0, 0, 1, 1, 0.8), true); // the muzzle
      b("head", PALE, place(Box(0.1, 0.045, 0.2), 0, 0.005, 0.24, 0.22));
      b("head", DARK, place(Ico(0.034), 0, 0.125, 0.37)); // nose
      for (const s of [1, -1]) {
        b("head", FUR2, place(Cone(0.07, 0.27, 4), 0.11 * s, 0.33, -0.05, -0.35, 0, -0.32 * s, 1, 1, 0.55), true);
        b("head", PALE, place(Cone(0.038, 0.16, 4), 0.11 * s, 0.31, -0.018, -0.35, 0, -0.32 * s, 1, 1, 0.5));
        b("head", blade, place(Box(0.062, 0.024, 0.02), 0.075 * s, 0.17, 0.175, 0, 0.35 * s, 0.4 * s)); b("head", FUR2, place(Box(0.09, 0.03, 0.05), 0.075 * s, 0.2, 0.165, 0, 0.35 * s, 0.4 * s));
        for (const z of [0.31, 0.22]) b("head", BONE, place(Cone(0.014, 0.06, 4), 0.045 * s, 0.035, z, PI)); // fangs
      }
      b("coat", CLOTH, place(Cyl(0.2, 0.27, 0.24, 7), 0, -0.08), true);
      for (let i = 0; i < 7; i++) b("coat", CLOTH, place(Cone(0.09, 0.2, 3), Math.sin(i * 0.9) * 0.22, -0.26, Math.cos(i * 0.9) * 0.22, PI, i * 0.9, 0, 1, 1, 0.4)); // the rags left of his trousers
      limbs(b, { upper: FUR, fore: FUR, cuff: FUR2, fist: FUR2, fistS: 1.9, thigh: FUR, shin: FUR, cuffLeg: PALE, boot: FUR2, armW: 1.65, legW: 1.6, shinW: 1.15 });
      for (const k of ["l", "r"]) { b(k + "Arm", FUR2, place(Cone(0.12, 0.3, 5), 0, 0.03, -0.05, -2.2)); b(k + "Fore", FUR2, place(Cone(0.08, 0.24, 4), 0, -0.1, -0.1, -2.4)); b(k + "Shin", FUR2, place(Cone(0.08, 0.22, 4), 0, -0.06, -0.07, -2.5)); }
      // Claws and tails, both forms.
      for (const [put, r, l, tw, tl] of [[m, 0.045, 0.13, 0.07, 0.34], [b, 0.075, 0.24, 0.11, 0.46]]) {
        for (const k of ["l", "r"]) for (const x of [-1, 0, 1]) { put(k + "Fore", BONE, place(Cone(0.017 + r * 0.1, l, 4), x * r * 0.75, -FORE - r - l * 0.42, 0.035 + r * 0.3, PI - 0.22), x === 0); put(k + "Fore", blade, place(Box(0.007, l * 0.5, 0.007), x * r * 0.75, -FORE - r - l * 0.38, 0.055 + r * 0.42, -0.22)); }
        put("coat", FUR, place(Cyl(tw, tw * 0.5, tl, 6), 0, -0.16, -0.27, 0.75), true); put("coat", FUR2, place(Cone(tw * 1.05, tl * 0.8, 6), 0, -0.16 - tl * 0.62, -0.27 - tl * 0.55, PI + 0.55), true);
      }
      return { tip: [0, -FORE - 0.12, 0.05], tipJoint: "rFore", gripAt: null, rest: ID, haloAt: anchorGear(add, gear, "spine", 0, 0.03, 0.18, 0.55) };
    },
    fp: () => [-0.5, 0].flatMap((x) => [["#c08d6c", place(Cyl(0.045, 0.055, 0.34, 6), x, -0.02, 0.12, PI / 2)], ["#4b4645", place(Box(0.09, 0.09, 0.1), x, -0.02, -0.08)], ...[-1, 0, 1].map((k) => ["#efe6d2", place(Cone(0.014, 0.15, 4), x + k * 0.032, 0.03, -0.18, -1.2)])]),
    fpAlt: () => [-0.52, 0].flatMap((x) => [["#6a6462", place(Cyl(0.075, 0.095, 0.36, 6), x, -0.03, 0.12, PI / 2)], ["#4b4645", place(Box(0.15, 0.13, 0.15), x, -0.02, -0.1)], ...[-1, 0, 1].map((k) => ["#efe6d2", place(Cone(0.024, 0.26, 4), x + k * 0.055, 0.04, -0.25, -1.2)])]),
  },
};
// The Marksman's Rocket Launcher, along +z from the right fist: a wide tube with a flared back, a sight, a glowing round.
function launcher() {
  const TUBE = "#59634f", DARK = "#2a2d33", BAND = "#c9a25a";
  return [
    [TUBE, place(Cyl(0.085, 0.085, 1.05, 9, true), 0, 0.09, 0.02, PI / 2)], [DARK, place(Cyl(0.1, 0.1, 0.09, 9, true), 0, 0.09, 0.53, PI / 2)],
    [DARK, place(Cyl(0.085, 0.14, 0.18, 9, true), 0, 0.09, -0.58, PI / 2)], [BAND, place(Cyl(0.09, 0.09, 0.04, 9, true), 0, 0.09, 0.3, PI / 2)], [BAND, place(Cyl(0.09, 0.09, 0.04, 9, true), 0, 0.09, -0.32, PI / 2)],
    [DARK, place(Box(0.035, 0.12, 0.05), 0, -0.02, 0)], [DARK, place(Box(0.035, 0.12, 0.05), 0, -0.02, 0.28)], [DARK, place(Box(0.04, 0.07, 0.16), 0.07, 0.2, 0.12)],
    [1, place(Cone(0.07, 0.16, 8), 0, 0.09, 0.52, PI / 2)],
  ];
}
