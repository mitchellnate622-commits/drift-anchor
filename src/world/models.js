import * as THREE from "three";
import { fpHand, FP_REST } from "../core/fpHand.js";
import { COLORS } from "../core/colors.js";
import { heroMaterial, heroOutline, withHeroDepth } from "../render/toon.js";
import { mergeGeometries, place } from "./merge.js";
import { enemyMesh, heroParts } from "./bodies.js";
import { JOINTS, createPose, heroPose, copyPose, crossfade, createSway, sway } from "../core/heroPose.js";
import { swirlMaterial } from "../render/cards.js";
import { gripWeight, twoBone } from "../core/reach.js";

// Every model faces +z (Object3D.lookAt points +z at the target) and stands on y = 0.
const { Box, Cyl, Cone, Ico, Torus } = {
  Box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  Cyl: (rt, rb, h, n = 8, open = false) => new THREE.CylinderGeometry(rt, rb, h, n, 1, open),
  Cone: (r, h, n = 6) => new THREE.ConeGeometry(r, h, n),
  Ico: (r) => new THREE.IcosahedronGeometry(r, 0),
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

// A hero: a rig of pivots (names from core/heroPose JOINTS) posed each frame by applyHeroPose, wearing a body modelled in
// Blender (world/bodies.js). Each joint's plain parts are one vertex-coloured mesh with an ink outline; glowing parts
// (mask, gear, rune line) are a mesh each. color: the palette (core/colors), which swaps some body colours and the glow.
// ghosts: also build userData.ghost, the afterimage's silhouette (only the player's own hero leaves one).
export function makeHero(kind = "wanderer", color = 0, ghosts = true) {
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

  const { tip, tipJoint, gripAt, rest, haloAt, bow: bowAt } = B.at, big = [];
  body.updateMatrixWorld(true);
  for (const q of heroParts(BODIES[kind] ? kind : "wanderer", paint, ghosts)) { // its body: one mesh a joint, and one for each glow on it
    const mesh = new THREE.Mesh(q.geometry, [skin, mask, gear, blade][q.mat]);
    mesh.userData.body = true;
    if (!q.mat) mesh.add(heroOutline(mesh));
    joints[q.joint].add(mesh);
    if (q.ghost) big.push(q.ghost.applyMatrix4(joints[q.joint].matrixWorld));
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

  const ghost = ghosts ? mergeGeometries(big) : null; // the big pieces in the rest pose
  for (const g of big) g.dispose();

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
  const fpCoat = heroMaterial(paint("#2e3a4c")), fpDark = heroMaterial(paint("#1b1a22")), fpMetal = heroMaterial("#7c8798"), fpLeather = heroMaterial("#4a3426");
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

  hero.userData = { kind, forms, cape: B.cape, scale: B.scale, glow: GLOW, body, hand, blobR: 0.45, joints, bladeTip, grip, gripZ: gripAt?.[2] ?? 0, lHand, bow, fpBow, ghost, gear, halo, wings: { group: wings, pivots, mats: wingMats } };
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
  const whirl = new THREE.Mesh(new THREE.CircleGeometry(1.05, 32).rotateX(-Math.PI / 2).translate(0, 0.07, 0), swirlMaterial("#7ff4ff"));
  const glow = glowSprite("#7ff4ff", 3.2);
  glow.position.y = 1.2;
  g.add(whirl, glow);
  return g;
}

// A still Wanderer at rest in one mesh (Echo Step's ghosts).
export function makeStillHero(tint) {
  const src = makeHero("wanderer", 0, false), gs = [], cs = [];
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
  const obj = makeHero(kind, color, false), { body, hand, halo, bow, forms } = obj.userData, meshes = [], gs = [], cs = [], bones = [], drop = [hand, halo];
  obj.updateMatrixWorld(true);
  // A Werewolf's pieces in the order man, both, beast, so that either body is one run of the index: only that is drawn.
  const form = (m) => (forms?.some(([a]) => a === m.parent) ? 0 : forms?.some(([, b]) => b === m.parent) ? 2 : 1), count = [0, 0, 0];
  body.traverse((m) => { if (m === bow?.arrow || bodyPart(m)) meshes.push(m); });
  meshes.sort((a, b) => form(a) - form(b)).forEach((m) => {
    const arrow = m === bow?.arrow;
    addPart(gs, cs, m);
    count[form(m)] += (m.geometry.index ?? m.geometry.attributes.position).count;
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
  const pose = createPose(), from = createPose(), cloth = createSway();
  let last = "none", fade = 0;
  return {
    obj, mesh, shadow: skinned, isArrow: (v) => index[v * 4] === arrowAt,
    pose(anim, dt) {
      if (anim.action !== last) { copyPose(pose, from); fade = FADE; last = anim.action; } // as in game/hero.js: no snap between moves
      heroPose(anim, pose);
      if ((fade -= dt) > 0) crossfade(from, pose, fade / FADE);
      applyHeroPose(obj, sway(pose, cloth, dt, anim.turn));
      if (forms) geo.setDrawRange(...(forms[0][1].visible ? [count[0], count[1] + count[2]] : [0, count[0] + count[1]]));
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
  if (hero.userData.cape) j.scarf.rotation.x *= 0.45; // a heavy cape lifts, it doesn't stream like the Wanderer's scarf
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
export const GLOW_PART = 16; // added to a glowing piece's part id (tools/blender/kit.py too)

const templates = new Map();
// One vertex-colored geometry per kind, with a part id per vertex, drawn as an instanced crowd (game/enemies.js).
export function enemyTemplate(kind) {
  if (!templates.has(kind)) {
    const scale = SCALE[kind] ?? 1;
    templates.set(kind, { geometry: enemyMesh(kind), scale, blobR: BLOB[kind] * scale });
  }
  return templates.get(kind);
}

// ---- What each hero's body (tools/blender/heroes.py) needs known here: its glow, size, where its weapon's tip, two-handed
// grip and gear halo are, and its first-person hands.
const PI = Math.PI, ID = new THREE.Matrix4(), BEAST = ["spine", "head", "coat", "lArm", "lFore", "rArm", "rFore", "lThigh", "lShin", "rThigh", "rShin"];

// The Archer's bow, gripped at y = g on an axis pointing back at the archer (+y), its tips up and down z: the grip and
// two limbs bent back. BOW_UP: how far behind the grip the tips are; BOW_HALF: how far apart from the middle.
const LIMB = 0.52, BOW_UP = Math.cos(PI / 2 - 0.3) * LIMB, BOW_HALF = Math.sin(PI / 2 - 0.3) * LIMB;
const bowLimbs = (g) => [place(Cyl(0.025, 0.025, 0.14, 6), 0, g, 0, PI / 2),
  ...[1, -1].map((s) => place(Cyl(0.012, 0.02, LIMB, 5), 0, g + BOW_UP / 2, s * BOW_HALF / 2, s * (PI / 2 - 0.3)))];
// First person holds the same bow upright: the string side (+y) toward the eye (+z), the tips (z) up and down.
const FP_GRIP = -0.12, FP_BOW = new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0));
// First-person sleeve and glove (camera space, the hand group's own frame).
const fpArm = (sleeve, glove) => [[sleeve, place(Cyl(0.05, 0.06, 0.34, 6), 0, 0, 0.12, PI / 2)], [glove, place(Box(0.09, 0.1, 0.11), 0, 0, -0.08)]];

const BODIES = {
  wanderer: { glow: CYAN, scale: 1, at: { tip: [0, 0, BLADE_LEN], tipJoint: "blade", gripAt: [0, 0, GRIP_Z], rest: BLADE_REST, haloAt: ["spine", 0, 0.3, 0.24] } },
  // Tall and lean: grey-green hooded cloak and half cape, a cloth mask, amber eyes, a quiver; the bow in the left hand.
  archer: { cape: true, glow: "#ffb347", mask: "#ffd9a0", edge: "#ffe2b0", scale: 1.06,
    at: { tip: [0, -FORE + BOW_UP, BOW_HALF], tipJoint: "lFore", gripAt: null, rest: ID, haloAt: ["spine", 0, 0.3, 0.21],
      bow: { grip: -FORE, side: -0.3 } }, // side: the string comes back this much to its right per metre drawn, to the cheek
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
    at: { tip: [0, -0.34, 0], tipJoint: "blade", gripAt: null, rest: ID, haloAt: ["spine", 0, 0.03, 0.18] },
    fp: () => [...fpArm("#4a2c4f", "#1b1a22"), ["#cfd3e0", place(Box(0.03, 0.3, 0.012), 0, 0.17, -0.14, -0.45)], [1, place(Box(0.008, 0.24, 0.014), 0.016, 0.16, -0.15, -0.45)]],
  },
  // Broad and armoured: plated shoulders, a crested helmet, a long spear with a red banner under its head.
  spear: { cape: true, glow: "#ffd25f", mask: "#fff0c0", edge: "#fff0c0", scale: 1.1, alt: true, // alt: thrown, the hand is empty
    at: { tip: [0, 0, 1.64], tipJoint: "blade", gripAt: [0, 0, 0.38], rest: ID, haloAt: ["spine", 0, 0.32, 0.26] },
    fp: () => [...fpArm("#6b7486", "#2c2f3a"), ["#5a3d26", place(Cyl(0.02, 0.02, 1.4, 6), 0, 0.02, -0.55, PI / 2)],
      ["#8d97a8", place(Cone(0.05, 0.28, 4), 0, 0.02, -1.38, -PI / 2, 0, 0, 1, 1, 0.35)], [1, place(Box(0.008, 0.012, 0.24), 0, 0.02, -1.36)]],
  },
  // Big and bare-armed: wrapped hands and shins, a sash, a topknot. No weapon: the fists are the weapon.
  monk: { glow: "#7dffb2", mask: "#d8ffe8", scale: 1.1,
    at: { tip: [0, -FORE, 0.02], tipJoint: "rFore", gripAt: null, rest: ID, haloAt: ["spine", 0, 0.03, 0.21] },
    fp: () => [...fpArm("#c08a62", "#e8dcc4"), ["#c08a62", place(Cyl(0.05, 0.06, 0.34, 6), -0.5, -0.06, 0.12, PI / 2)], ["#e8dcc4", place(Box(0.1, 0.11, 0.12), -0.5, -0.06, -0.08)]],
  },
  // A long coat, a wide-brim hat and goggles with one glowing lens; a rifle with a glowing coil.
  marksman: { glow: "#ff7a4d", mask: "#ffc0a8", edge: "#ffd0bf", scale: 1, alt: true,
    at: { tip: [0, 0.01, 0.92], tipJoint: "blade", gripAt: [0, -0.02, 0.28], rest: ID, haloAt: ["head", 0, 0.27, 0.21] },
    fp: () => [...fpArm("#5a4632", "#2a2420"), ["#5c6470", place(Box(0.06, 0.08, 0.42), 0, 0.04, -0.2)],
      ["#5c6470", place(Cyl(0.02, 0.02, 0.55, 6), 0, 0.05, -0.62, PI / 2)], [1, place(Torus(0.034, 0.01, 4, 10), 0, 0.05, -0.5)], [1, place(Torus(0.034, 0.01, 4, 10), 0, 0.05, -0.62)]],
    fpAlt: () => launcher().map(([c, g]) => [c, g.rotateY(PI).translate(0, 0.12, -0.1)]),
  },
  // Lacquered red shoulder and chest plates over an indigo robe, wide hakama trousers, a horned helmet; a long katana
  // and its scabbard at the left hip.
  samurai: { glow: "#ff6f91", mask: "#ffd3dd", edge: "#ffe3ea", scale: 1.02, alt: true, // alt: sheathed, the blade itself is out of sight
    at: { tip: [0, 0.05, 1], tipJoint: "blade", gripAt: [0, 0, -0.2], rest: ID, haloAt: ["spine", 0, 0.29, 0.24] },
    fp: () => [...fpArm("#2c3560", "#1d1a24"), ["#1d1a24", place(Cyl(0.02, 0.022, 0.3, 6), 0, -0.07, -0.05, -0.8)], ["#d9a94a", place(Cyl(0.06, 0.06, 0.016, 8), 0, 0.06, -0.18, -0.8)],
      ["#dfe6ee", place(Box(0.036, 0.72, 0.012), 0, 0.31, -0.44, -0.8)], [1, place(Box(0.008, 0.7, 0.016), -0.018, 0.31, -0.44, -0.8)]],
  },
  // A long midnight robe with a star-trimmed hem, a tall bent hat with a wide brim, a silver beard; a staff whose head
  // holds a floating crystal.
  mage: { cape: true, glow: "#6fb4ff", mask: "#e4f2ff", edge: "#cfe6ff", scale: 1.03,
    at: { tip: [0, 0, 1.02], tipJoint: "blade", gripAt: null, rest: ID, haloAt: ["spine", 0, 0.06, 0.2] },
    fp: () => [...fpArm("#2b2f6b", "#d9a988"), ["#6b4c33", place(Cyl(0.018, 0.022, 0.9, 6), 0, 0.12, -0.22, -0.5)],
      ...[0, 1, 2].map((a) => ["#d8b860", place(Box(0.016, 0.2, 0.016), Math.sin(a * 2.09) * 0.06, 0.6, -0.48 + Math.cos(a * 2.09) * 0.06, -0.5)]), [1, place(new THREE.OctahedronGeometry(0.06), 0, 0.64, -0.5, -0.5, 0, 0, 1, 1.5, 1)]],
  },
  // More machine than not: plated chrome limbs with lit seams, a cropped jacket with a stiff collar over a dark chest, a
  // lit visor, a swept crest; a long blade out of each forearm. alt: the right arm opened into the Arm Cannon.
  cyborg: { glow: "#4dfff0", mask: "#d4fffb", edge: "#d4fffb", scale: 1.04, alt: true,
    at: { tip: [0, -0.56, 0.11], tipJoint: "blade", gripAt: null, rest: ID, haloAt: ["spine", 0, 0.34, 0.215] },
    fp: () => [...fpArm("#6d7787", "#1f222b"), ["#e2e9f0", place(Box(0.018, 0.62, 0.05), 0.02, 0.18, -0.34, -0.95)], [1, place(Box(0.022, 0.6, 0.01), 0.02, 0.2, -0.36, -0.95)]],
    fpAlt: () => [["#6d7787", place(Cyl(0.05, 0.06, 0.34, 6), 0, 0, 0.12, PI / 2)], ["#1f222b", place(Cyl(0.085, 0.075, 0.34, 8), 0, 0.02, -0.18, -PI / 2)], [1, place(Cyl(0.06, 0.06, 0.02, 8), 0, 0.02, -0.355, PI / 2)], [1, place(Cyl(0.09, 0.09, 0.02, 8), 0, 0.02, -0.2, PI / 2)]],
  },
  // A lean man with a wolf's ears, tail and claws in torn clothes; the beast is a head taller, all fur, muzzle and mane.
  wolf: { glow: "#ff4034", mask: "#ffd8a8", edge: "#fff0e0", scale: 1.02, beast: true,
    at: { tip: [0, -FORE - 0.12, 0.05], tipJoint: "rFore", gripAt: null, rest: ID, haloAt: ["spine", 0, 0.29, 0.24] },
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
