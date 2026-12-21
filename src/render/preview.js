import * as THREE from "three";
import { enemyTemplate } from "../world/models.js";
import { createActorMaterial, createActorOutline } from "./actorShader.js";

// A small extra WebGL canvas for the Mob Info sheets: one enemy at rest, turning slowly, or a still thumbnail (an
// all-dark one for a mob not met yet). Made on first use and kept, so opening sheets never piles up GL contexts.
// shortcut: no context-loss handling; a lost context leaves the sheet's model blank until a reload.
let r = null, scene, cam, dark, shown = null;
const groups = new Map(), thumbs = new Map();

function show(kind) {
  if (!r) {
    r = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    r.setPixelRatio(Math.min(2, devicePixelRatio));
    scene = new THREE.Scene();
    const sun = new THREE.DirectionalLight("#e8e0ff", 1.6);
    sun.position.set(3, 6, 5);
    scene.add(new THREE.HemisphereLight("#b8c0ff", "#2a2034", 1.6), sun);
    cam = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
    dark = new THREE.MeshBasicMaterial({ color: "#000000" });
  }
  if (!groups.has(kind)) {
    const t = enemyTemplate(kind), g = t.geometry.clone(), grp = new THREE.Group();
    g.setAttribute("aPose", new THREE.InstancedBufferAttribute(new Float32Array(4), 4)); // its own rest pose, not a crowd's
    for (const m of [createActorMaterial(kind), createActorOutline(kind)]) {
      const im = new THREE.InstancedMesh(g, m, 1);
      im.setMatrixAt(0, new THREE.Matrix4());
      im.frustumCulled = false;
      grp.add(im);
    }
    g.computeBoundingBox();
    const b = g.boundingBox, size = b.getSize(new THREE.Vector3()).multiplyScalar(t.scale);
    grp.scale.setScalar(t.scale);
    grp.userData = { cy: b.getCenter(new THREE.Vector3()).y * t.scale, size: Math.max(size.x, size.y, size.z) };
    groups.set(kind, grp);
  }
  const grp = groups.get(kind), { cy, size } = grp.userData;
  if (shown !== grp) { if (shown) scene.remove(shown); scene.add(grp); shown = grp; }
  cam.position.set(0, cy + size * 0.25, size * 2.1);
  cam.lookAt(0, cy, 0);
  return grp;
}

// The canvas, sized w x h CSS px, turning the kind until it's taken off the page.
export function spin(kind, w, h) {
  const grp = show(kind), c = r.domElement;
  r.setSize(w, h);
  cam.aspect = w / h;
  cam.updateProjectionMatrix();
  grp.rotation.y = 0.5;
  r.setAnimationLoop(() => {
    if (!c.isConnected || shown !== grp) return r.setAnimationLoop(null);
    grp.rotation.y += 0.012;
    r.render(scene, cam);
  });
  return c;
}

// A still picture (data URL) of the kind; unknown: a dark silhouette.
export function thumb(kind, unknown) {
  const key = kind + (unknown ? "?" : "");
  if (!thumbs.has(key)) {
    r?.setAnimationLoop(null);
    show(kind).rotation.y = 0.5;
    r.setSize(96, 96);
    cam.aspect = 1;
    cam.updateProjectionMatrix();
    scene.overrideMaterial = unknown ? dark : null;
    r.render(scene, cam);
    thumbs.set(key, r.domElement.toDataURL());
    scene.overrideMaterial = null;
  }
  return thumbs.get(key);
}
