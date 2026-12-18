import * as THREE from "three";
import { createRenderer } from "./render/renderer.js";
import { createLightRig } from "./render/lights.js";
import { STYLES } from "./render/styles.js";
import { MEDIEVAL } from "./world/medieval.js";
import { buildRoom } from "./world/room.js";
import { makeEnemy, poseHero } from "./world/models.js";
import { createCamera } from "./camera.js";
import { createRng } from "./core/rng.js";
import { clampDt } from "./core/aim.js";
import { computeStats } from "./core/loot.js";
import { createTouchRouter } from "./core/touchRouter.js";
import { createInput } from "./input.js";
import { createHero } from "./game/hero.js";
import { createEnemies } from "./game/enemies.js";
import { createProjectiles } from "./game/projectiles.js";
import { createFx, CAPS } from "./game/fx.js";

const test = new URLSearchParams(location.search).has("test");
const quality = matchMedia("(pointer: coarse)").matches ? "low" : "medium";
const canvas = document.getElementById("c");
const r = createRenderer(canvas, quality);
const def = MEDIEVAL;
const style = STYLES[def.style];

// Sandbox until the game state machine lands: one combat room, a controllable hero, enemies from the test hooks.
const world = new THREE.Scene();
world.background = new THREE.Color(def.palette.sky);
world.fog = new THREE.Fog(style.fog, 24, 60);
const heroScene = new THREE.Scene();
const rig = createLightRig(def, r.shadowSize);
world.add(...rig.world);
heroScene.add(...rig.hero);

const room = buildRoom({ id: 1, gx: 0, gy: 0, type: "combat", doors: { n: 0, e: 2 } }, def, createRng(7));
world.add(room.group);
const items = {};
const hero = createHero(heroScene, computeStats(items));
const caps = CAPS[quality];
const fx = createFx(world, caps);
const enemies = createEnemies(world, quality);
const projectiles = createProjectiles(world, caps.projectiles);
let kills = 0, bossDead = false;
enemies.onKill = () => { kills++; hero.onKill(); };
enemies.onBossDead = () => { bossDead = true; };

// On-screen buttons, CSS px from the canvas's bottom-right corner: [id, right, bottom, radius].
const BUTTONS = [["attack", 92, 84, 50], ["dash", 200, 56, 34], ["skill", 72, 196, 34], ["camera", 186, 162, 26]];
const router = createTouchRouter();
const input = createInput(canvas, router);
const btnEls = BUTTONS.map(([id, , , rad]) => {
  const el = document.createElement("div");
  el.textContent = id === "camera" ? "\u25ce" : id[0].toUpperCase() + id.slice(1);
  el.style.cssText = `position:absolute;width:${rad * 2}px;height:${rad * 2}px;margin:-${rad}px 0 0 -${rad}px;border-radius:50%;border:2px solid rgba(239,230,216,.55);background:rgba(18,14,22,.35);display:flex;align-items:center;justify-content:center;font-size:12px`;
  document.getElementById("hud").append(el);
  return el;
});
const layoutButtons = (w, h) => {
  const b = BUTTONS.map(([id, right, bottom, rad]) => ({ id, x: w - right, y: h - bottom, r: rad }));
  b.forEach((q, i) => { btnEls[i].style.left = `${q.x}px`; btnEls[i].style.top = `${q.y}px`; });
  input.setButtons(b);
  return b;
};
let buttons = [];

const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 80);
const cam = createCamera(camera);
cam.preset("third");
cam.update(hero.obj.position, room.walls, 0);
r.compileAll([world, heroScene], camera);
r.renderShadows();

let w = 0, h = 0, last = 0, first = true;
const buf = new THREE.Vector2();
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
    fx.resize(r.three.getDrawingBufferSize(buf).y);
    buttons = layoutButtons(w, h);
  }
  const s = input.poll();
  if (s.pressed.has("camera")) cam.cycle();
  cam.apply(s.lookDelta, s.pinch);
  hero.update(dt, s, cam, room, enemies, fx);
  enemies.update(dt, hero, room, projectiles, fx);
  projectiles.update(dt, hero, enemies, room);
  fx.update(dt, enemies);
  cam.update(hero.obj.position, room.walls, dt);
  poseHero(hero.obj, camera, cam.firstPerson);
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
    placeHero(x, z) { hero.place(x, z); },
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
    // Static models only (no AI), for the draw-call crowd check.
    spawnTest(kind, n) {
      const pts = room.spawnPoints;
      for (let i = 0; i < n; i++) {
        const e = makeEnemy(kind), p = pts[i % pts.length], o = Math.floor(i / pts.length) * 0.5;
        e.position.set(p.x + o, 0, p.z + o);
        e.lookAt(hero.obj.position);
        world.add(e);
      }
    },
    modelTris: () => Object.fromEntries([["hero", tris(hero.obj.userData.body)], ...[...def.enemies, def.boss].map((k) => [k, tris(makeEnemy(k))])]),
    // Live enemies with AI at the room's spawn points.
    spawn(kind, n = 1) {
      const pts = room.spawnPoints;
      for (let i = 0; i < n; i++) {
        const p = pts[(enemies.list().length + i) % pts.length];
        enemies.spawn(kind, p.x, p.z);
      }
    },
    giveItem(id, n = 1) {
      items[id] = (items[id] ?? 0) + n;
      hero.setStats(computeStats(items));
    },
    killAll() { for (const e of [...enemies.list()]) enemies.damage(e, e.hp); },
    godMode(on = true) { hero.god = on; },
    // What a room change does: drop enemies, projectiles and effects.
    clearAll() { enemies.clear(); projectiles.clear(); fx.clear(); },
    // simulateTouch(phase, id, x, y): phase "start" | "move" | "end" | "cancel"; x, y in CSS px from the
    // canvas's top-left. Drives the same touch router as real fingers. buttons() gives the button circles.
    simulateTouch(phase, id, x, y) {
      if (phase === "start") return router.start(id, x, y, w, h);
      if (phase === "move") router.move(id, x, y);
      else if (phase === "end") router.end(id);
      else if (phase === "cancel") router.cancelAll();
    },
    buttons: () => buttons,
    stats: () => hero.stats,
    hero: () => ({ x: hero.x, z: hero.z, hp: hero.hp, dead: hero.dead, facing: hero.facing }),
    enemies: () => enemies.list().filter((e) => e.alive).map((e) => ({ kind: e.kind, x: e.x, z: e.z, hp: e.hp })),
    kills: () => kills,
    bossDead: () => bossDead,
    projectilesActive: () => projectiles.active,
    fxActive: () => ({ effects: fx.active, numbers: fx.numbersActive }),
  };
}
