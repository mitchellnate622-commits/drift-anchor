import * as THREE from "three";
import { createRenderer } from "./render/renderer.js";
import { createLightRig } from "./render/lights.js";
import { STYLES } from "./render/styles.js";
import { MEDIEVAL } from "./world/medieval.js";
import { buildRoom } from "./world/room.js";
import { makeHero, makeEnemy, poseHero } from "./world/models.js";
import { createCamera } from "./camera.js";
import { createRng } from "./core/rng.js";
import { clampDt } from "./core/aim.js";

const test = new URLSearchParams(location.search).has("test");
const quality = matchMedia("(pointer: coarse)").matches ? "low" : "medium";
const canvas = document.getElementById("c");
const r = createRenderer(canvas, quality);
const def = MEDIEVAL;
const style = STYLES[def.style];

// Stub until the game loop lands: one combat room, the hero, and one of each enemy.
const world = new THREE.Scene();
world.background = new THREE.Color(def.palette.sky);
world.fog = new THREE.Fog(style.fog, 24, 60);
const heroScene = new THREE.Scene();
const rig = createLightRig(def, r.shadowSize);
world.add(...rig.world);
heroScene.add(...rig.hero);

const room = buildRoom({ id: 1, gx: 0, gy: 0, type: "combat", doors: { n: 0, e: 2 } }, def, createRng(7));
world.add(room.group);
const hero = makeHero();
hero.rotation.y = Math.PI; // face north, away from the camera
heroScene.add(hero);
world.add(hero.userData.blob);
const enemies = [...def.enemies, def.boss].map((kind, i) => {
  const e = makeEnemy(kind);
  e.position.set(room.spawnPoints[i].x, 0, room.spawnPoints[i].z);
  e.lookAt(hero.position);
  world.add(e);
  return e;
});

const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 80);
const cam = createCamera(camera);
cam.preset("third");
cam.update(hero.position, room.walls, 0);
r.compileAll([world, heroScene], camera);
r.renderShadows();

let w = 0, h = 0, last = 0, first = true;
r.three.setAnimationLoop((t) => {
  const dt = clampDt((t - last) / 1000);
  last = t;
  // Polled, not only on "resize": iOS reports the new size late after a rotation.
  if ((canvas.clientWidth !== w || canvas.clientHeight !== h) && canvas.clientWidth && canvas.clientHeight) {
    w = canvas.clientWidth; // a hidden 0-size canvas keeps the last good size
    h = canvas.clientHeight;
    r.resize();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  hero.userData.blob.position.set(hero.position.x, 0.02, hero.position.z);
  cam.update(hero.position, room.walls, dt);
  poseHero(hero, camera, cam.firstPerson);
  r.render(world, heroScene, camera, def.style, t / 1000);
  if (first) {
    first = false;
    document.getElementById("overlay").hidden = true;
    if (test) window.__game = testHooks();
  }
});

function testHooks() {
  const tris = (o) => {
    let n = 0;
    o.traverse((m) => {
      if (m.isMesh && m.material.side !== THREE.BackSide) n += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3;
    });
    return n;
  };
  return {
    ready: true,
    info: () => r.info(),
    camera: cam,
    fadedWalls: () => cam.faded.size,
    placeHero(x, z) { hero.position.set(x, 0, z); },
    // Builds, draws once and disposes n rooms; returns GPU geometry counts after the first and the last.
    cycleRooms(n) {
      const types = ["start", "combat", "treasure", "shrine", "boss"];
      let first;
      for (let i = 0; i < n; i++) {
        const doors = Object.fromEntries(["n", "s", "e", "w"].filter((d, j) => ((i + 1) >> j) & 1).map((d) => [d, 0]));
        const rm = buildRoom({ id: 100 + i, gx: 0, gy: 0, type: types[i % types.length], doors }, def, createRng(i));
        world.add(rm.group);
        r.render(world, heroScene, camera, def.style);
        rm.dispose();
        if (i === 0) first = r.three.info.memory.geometries;
      }
      return { first, last: r.three.info.memory.geometries };
    },
    spawnTest(kind, n) {
      const pts = room.spawnPoints;
      for (let i = 0; i < n; i++) {
        const e = makeEnemy(kind), p = pts[i % pts.length], o = Math.floor(i / pts.length) * 0.5;
        e.position.set(p.x + o, 0, p.z + o);
        e.lookAt(hero.position);
        world.add(e);
      }
    },
    modelTris: () => Object.fromEntries([["hero", tris(hero.userData.body)], ...enemies.map((e) => [e.userData.kind, tris(e)])]),
  };
}
