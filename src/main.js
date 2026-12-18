import * as THREE from "three";
import { createRenderer } from "./render/renderer.js";
import { toonMaterial, outlineFor, heroMaterial } from "./render/toon.js";
import { STYLES } from "./render/styles.js";

const test = new URLSearchParams(location.search).has("test");
const quality = matchMedia("(pointer: coarse)").matches ? "low" : "medium";
const canvas = document.getElementById("c");
const r = createRenderer(canvas, quality);
const style = STYLES.medieval;

// Test scene: a room of four outlined walls, one hero half hidden behind the front wall.
const world = new THREE.Scene();
world.background = new THREE.Color(style.fog);
world.fog = new THREE.Fog(style.fog, 12, 40);
const hero = new THREE.Scene();
for (const s of [world, hero]) s.add(new THREE.HemisphereLight(style.light.sun, style.light.ambient, 2.0));
const sun = new THREE.DirectionalLight(style.light.sun, 1.8);
sun.position.set(5, 10, 4);
sun.castShadow = true;
sun.shadow.normalBias = 0.03;
sun.shadow.mapSize.setScalar(r.shadowSize);
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 }).updateProjectionMatrix();
world.add(sun);
const heroSun = sun.clone();
heroSun.castShadow = false; // actors get blob shadows; only the world casts
hero.add(heroSun);

const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), toonMaterial({ color: "#8a7458" }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
world.add(floor);
const wallMat = toonMaterial({ color: "#b8a07c" });
for (const [w, h, d, x, z] of [[4, 2.2, 0.5, -1, 2], [12, 3, 0.5, 0, -6], [0.5, 3, 12, -6, 0], [0.5, 3, 12, 6, 0]]) {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  wall.position.set(x, h / 2, z);
  wall.castShadow = wall.receiveShadow = true;
  wall.add(outlineFor(wall, { color: style.outline }));
  world.add(wall);
}
const capsule = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 1, 8, 16), heroMaterial("#d9dde6"));
capsule.position.set(1.65, 0.9, 0);
hero.add(capsule);

const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 80);
camera.position.set(0, 4.5, 9);
camera.lookAt(0, 1, 0);

function resize() {
  r.resize();
  camera.aspect = canvas.clientWidth / canvas.clientHeight;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();
r.compileAll([world, hero], camera);
r.renderShadows();

let first = true;
r.three.setAnimationLoop((t) => {
  r.render(world, hero, camera, "medieval", t / 1000);
  if (first) {
    first = false;
    document.getElementById("overlay").hidden = true;
    if (test) window.__game = { info: () => r.info(), ready: true };
  }
});
