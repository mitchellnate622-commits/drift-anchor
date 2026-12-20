import * as THREE from "three";
import { fpHand, FP_REST } from "../core/fpHand.js";
import { heroMaterial, heroOutline, withHeroDepth } from "../render/toon.js";
import { mergeGeometries, place } from "./merge.js";
import { JOINTS, createPose, heroPose } from "../core/heroPose.js";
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
export function makeHero() {
  const hero = new THREE.Group();
  const body = new THREE.Group();
  const skin = heroMaterial("#ffffff"); // the plain parts: vertex colours
  skin.vertexColors = true;
  skin.side = THREE.DoubleSide; // the open coat skirt and hood show their lining
  const mask = heroMaterial("#e9f6f8");
  mask.emissive.set(CYAN);
  mask.emissiveIntensity = 0.55;
  const gear = heroMaterial("#1c2c34");
  gear.emissive.set(CYAN);
  gear.emissiveIntensity = 1.6;
  const blade = heroMaterial("#d8fbff"); // hero.js finds the Rift Blade by this colour (Ember Blade, hurt flash)
  blade.emissive.set(CYAN);
  blade.emissiveIntensity = 1.4;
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

  const parts = []; // [joint, colour or glow material, geometry, in the afterimage silhouette]
  const add = (j, c, g, ghost = false) => parts.push([joints[j], c, g, ghost]);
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
  const bladeTip = new THREE.Object3D();
  bladeTip.position.set(0, 0, BLADE_LEN).applyMatrix4(BLADE_REST);
  joints.blade.add(bladeTip);
  const grip = new THREE.Object3D(); // where the left fist closes on the grip
  grip.position.set(0, 0, GRIP_Z).applyMatrix4(BLADE_REST);
  joints.blade.add(grip);
  const lHand = new THREE.Object3D(); // the left fist
  lHand.position.set(0, -FORE, 0);
  joints.lFore.add(lHand);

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
    map: radialTexture(), color: CYAN, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  }), "hero-halo-v1"));
  halo.scale.setScalar(0.55);
  halo.position.set(0, 0.3, 0.24);
  halo.userData.body = true;
  spine.add(halo);
  hero.add(body);

  // Afterimage silhouette: the big parts in the rest pose, merged into one geometry.
  body.updateMatrixWorld(true);
  const ghost = mergeGeometries(parts.filter((q) => q[3]).map(([j, , g]) => g.clone().applyMatrix4(j.matrixWorld)));
  for (const q of parts) q[2].dispose();

  // First-person hand in camera space (-z forward): sleeve, glove, the Rift Blade's guard and blade tilted forward,
  // and the left fist on the grip below, its sleeve coming in from the lower left.
  const hand = new THREE.Group();
  const fpCoat = heroMaterial(COAT), fpDark = heroMaterial(DARK), fpMetal = heroMaterial(METAL), fpLeather = heroMaterial(LEATHER);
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
  hand.rotation.set(0, 0.15, -0.15);
  hand.updateMatrix();
  hand.userData.rest = hand.matrix.clone();
  hand.matrixAutoUpdate = false;
  hand.visible = false;
  hero.add(hand);

  hero.userData = { body, hand, blobR: 0.45, joints, bladeTip, grip, lHand, ghost, gear, halo, wings: { group: wings, pivots, mats: wingMats } };
  return hero;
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

// A co-op teammate: the Wanderer in its idle pose merged into one vertex-coloured mesh (one draw call, plus one in
// the shadow pass), tinted per player. It turns and moves; its actions show through the relayed effects.
export function makeRemoteHero(tint) {
  const src = makeHero(), gs = [], cs = [], pose = createPose();
  heroPose({ t: 0, phase: 0, speed: 0, turn: 0, action: "none", combo: 0, p: 0, hitFrac: 0.4, hurtT: Infinity, deathP: -1, victoryP: -1, dashP: -1 }, pose);
  applyHeroPose(src, pose);
  src.updateMatrixWorld(true);
  src.userData.body.traverse((m) => {
    if (m.isMesh && m.material.side !== THREE.BackSide && !m.userData.fx) { // not the ink outlines nor the wings
      gs.push(m.geometry.clone().applyMatrix4(m.matrixWorld));
      cs.push(m.geometry.attributes.color ? null : m.material.color); // null: keep its vertex colours
    }
  });
  const mat = heroMaterial(tint);
  mat.vertexColors = true;
  const obj = new THREE.Mesh(mergeGeometries(gs, cs), mat);
  for (const g of gs) g.dispose();
  src.traverse((m) => m.geometry?.dispose());
  return obj;
}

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
      for (const [p, m] of pairs) p.matrixWorld.copy(m.matrixWorld);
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
  const b = j.blade.rotation, tip = hero.userData.bladeTip;
  let y = tipY(j.blade, tip);
  for (let k = 0; k < 6 && y < TIP_MIN; k++) {
    const ax = k < 3 ? "x" : "z", a = b[ax];
    b[ax] = a + 0.05;
    const slope = (tipY(j.blade, tip) - y) / 0.05;
    b[ax] = Math.abs(slope) < 0.05 ? a : a + Math.max(-1, Math.min(1, (TIP_MIN - y) / slope));
    y = tipY(j.blade, tip);
  }
  gripLeft(hero);
}

// Both hands on the sword: the left arm reaches (core/reach twoBone, in the spine's frame) so its fist lands on the
// grip. Out of reach (the Spin slash's spread arms) or folded against the shoulder it eases back to the pose's own
// arm (gripWeight). The elbow bends POLE-ward.
const SHOULDER = [ARM_X, ARM_Y, 0], POLE = [0.6, -0.6, -0.5], DOWN = new THREE.Vector3(0, -1, 0);
const target = [0, 0, 0], reach = [0, 0, 0, 0, 0, 0], gv = new THREE.Vector3(), dv = new THREE.Vector3();
const iq = new THREE.Quaternion(), armQ = new THREE.Quaternion(), foreQ = new THREE.Quaternion();
function gripLeft(hero) {
  const { joints: j, grip } = hero.userData;
  j.spine.updateMatrixWorld(true);
  j.spine.worldToLocal(grip.getWorldPosition(gv)).toArray(target);
  const w = gripWeight(gv.distanceTo(j.lArm.position), UPPER, FORE);
  if (w === 0) return; // the pose's own arm
  twoBone(SHOULDER, target, UPPER, FORE, POLE, reach);
  armQ.setFromUnitVectors(DOWN, dv.set(reach[0] - ARM_X, reach[1] - ARM_Y, reach[2]).normalize());
  dv.set(reach[3] - reach[0], reach[4] - reach[1], reach[5] - reach[2]).normalize().applyQuaternion(iq.copy(armQ).invert());
  foreQ.setFromUnitVectors(DOWN, dv);
  j.lArm.quaternion.slerp(armQ, w);
  j.lFore.quaternion.slerp(foreQ, w);
  j.lArm.updateMatrixWorld(true);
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
  hand.visible = firstPerson;
  if (!firstPerson) return;
  hero.updateMatrixWorld();
  camera.updateMatrixWorld();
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
const SCALE = { hollow_regent: 1.65, bat: 1.4, deep_maw: 1.5 };
const BLOB = { knight: 0.5, gargoyle: 0.55, archer: 0.42, burrower: 0.55, shardling: 0.4, bat: 0.25, hollow_regent: 0.75, deep_maw: 0.9 };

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
