import * as THREE from "three";
import { createRenderer } from "./render/renderer.js";
import { createLightRig } from "./render/lights.js";
import { STYLES } from "./render/styles.js";
import { MEDIEVAL } from "./world/medieval.js";
import { buildRoom, CEILING_Y } from "./world/room.js";
import { enemyTemplate, poseHero, heroShadowProxy } from "./world/models.js";
import { createCamera } from "./camera.js";
import { createFeel } from "./core/feel.js";
import { createRng } from "./core/rng.js";
import { clampDt } from "./core/aim.js";
import { computeStats } from "./core/loot.js";
import { perkPrice, rerollCost, pickBoon } from "./core/meta.js";
import { RIFT_BLADE } from "./core/combat.js";
import { createTouchRouter } from "./core/touchRouter.js";
import { createInput } from "./input.js";
import { createHero } from "./game/hero.js";
import { createEnemies } from "./game/enemies.js";
import { ACTIONS } from "./core/enemyPose.js";
import { createProjectiles } from "./game/projectiles.js";
import { createFx, CAPS } from "./game/fx.js";
import { createRun } from "./game/run.js";
import { createHub } from "./game/hub.js";
import { createAudio } from "./audio.js";
import { createStore, defaultSave, migrate } from "./core/save.js";
import { createDynRes, createCapDetector } from "./core/perf.js";
import * as ui from "./ui.js";

const params = new URLSearchParams(location.search);
const test = params.get("test") === "1";
const skipToRun = test && params.get("skip") === "run"; // older e2e scenarios boot straight into a run
const seedOf = () => (test && Number(params.get("seed"))) || Date.now() >>> 0; // a fixed seed is test-only
const canvas = document.getElementById("c");
const perfEl = document.getElementById("perf"), rotateEl = document.getElementById("rotate");

// Saves. The local copy is read synchronously so the quality preset (fixed when the renderer is made) and the
// Motes are right from the first frame; the cloud save arrives later through store.load() and is adopted.
const local = (() => { try { return window.localStorage; } catch { return null; } })();
let save = (() => { try { return migrate(JSON.parse(local?.getItem("drift-anchor-save") ?? "null")); } catch { return defaultSave(); } })();
// Shake defaults off under reduced motion; save.settings.shake stays undefined until the player changes the toggle.
const shakeDefault = (() => { try { return !matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return true; } })();
const feel = createFeel({ enabled: save.settings.shake ?? shakeDefault });
const store = createStore({
  getDb: () => window.claude?.use?.("db") ?? Promise.resolve(null),
  getUserId: async () => { const u = await window.claude?.use?.("user"); return u ? await u.id() : null; },
  local,
  onRemoteNewer: (s) => adopt(s),
  timeoutMs: 10000,
});
// Every save goes through persist(): rev orders saves (runs alone misses purchases and settings).
let changed = false, loaded = false;
const persist = () => { save.rev++; changed = true; store.save(save); };
store.load().then((s) => {
  if (s.rev > save.rev) adopt(s);
  else if (changed) store.save(save); // ours is newer: make sure it reaches the db too
}).finally(() => { loaded = true; ui.setBoonsReady(true); }); // load() settles within the store's timeout

// Quality: shadow map size and effect caps are fixed at start; real-time shadows and the pixel-ratio range apply at once.
// Phones start on High (a saved choice still wins); dynres steps down only if frames get slow.
// Test-only ?quality= stands in for the default (gameplay-timing e2e scenarios run on Low: software GL is slow on High).
const quality = save.settings.quality ?? ((test && params.get("quality")) || (matchMedia("(pointer: coarse)").matches ? "high" : "medium"));
const DYN = { low: { start: 1, max: 1.5 }, medium: { start: 1.5, max: 2 }, high: { start: 2, max: 2 } };
let dynQ = quality, dyn = createDynRes(DYN[quality]);
const capDetector = createCapDetector();
const audio = createAudio();
for (const ev of ["touchend", "click"]) window.addEventListener(ev, audio.unlock, true); // resume after iOS interruptions

const r = createRenderer(canvas, quality);
const def = MEDIEVAL;
const style = STYLES[def.style];

const world = new THREE.Scene();
world.background = new THREE.Color(def.palette.sky);
world.fog = new THREE.Fog(style.fog, 24, 60);
const heroScene = new THREE.Scene();
const rig = createLightRig(def, r.shadowSize);
world.add(...rig.world);
// Lock-on marker: a red ring under the locked target.
const marker = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.8, 32).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
marker.renderOrder = 1;
marker.visible = false;
world.add(marker);
marker.material.color.set(0xff5a5a);
let lockShown = false;
function placeMarker(e) {
  marker.visible = !!e && e.alive;
  if (lockShown !== hero.locking) { lockShown = hero.locking; btnEls[BUTTONS.findIndex(([id]) => id === "target")].classList.toggle("on", lockShown); }
  if (!marker.visible) return;
  marker.position.set(e.x, 0.04, e.z);
  marker.scale.setScalar(Math.max(0.8, (e.radius ?? 0.5) / 0.5));
}
// Locked on, the camera swings round behind the hero to look at the target; dragging only tilts it.
function lockCamera(dt) {
  const t = hero.target;
  if (!t) return;
  const want = Math.atan2(hero.x - t.x, hero.z - t.z); // the yaw whose forward runs from the hero to the target
  const d = Math.atan2(Math.sin(want - cam.yaw), Math.cos(want - cam.yaw));
  cam.yaw += d * (1 - Math.exp(-8 * dt));
}
heroScene.add(...rig.hero);

const hero = createHero(heroScene, computeStats({}, []));
const heroShadow = heroShadowProxy(hero.obj);
world.add(heroShadow.group);
const caps = CAPS[quality === "high" ? "medium" : quality];
const fx = createFx(world, caps, hero.obj.userData.ghost);
const enemies = createEnemies(world, quality);
const projectiles = createProjectiles(world, caps.projectiles);
hero.onSound = enemies.onSound = audio.play;
hero.onHitLanded = (dmg, isSkill, killed) => { feel.freeze(isSkill || killed ? 90 : 40); if (isSkill) feel.shake(1); };
hero.onHeroHit = (dmg) => { if (dmg >= 15) feel.shake(1); };
enemies.onSlamLanded = () => feel.shake(1.5);
hero.onAnchor = () => { ui.toast("Second Anchor!"); feel.shake(1.5); };

// Move effects that follow the hero's actions: blade trail, dash afterimages and dust, the Spin burst.
// None in first person, where the eye is inside the body (the hand has no blade tip to trail).
const tipW = new THREE.Vector3(), hiltW = new THREE.Vector3(), { bladeTip } = hero.obj.userData;
let lastAction = "none", dashGhosts = 0, dashF = 0; // dashGhosts: afterimages still to come this dash (mid, end)
hero.onSwing = (combo) => fx.trail.begin(combo);
hero.onDash = (x, z, f) => {
  dashGhosts = 0;
  if (cam.firstPerson) return;
  fx.afterimage(x, z, f); fx.dust(x, z);
  dashGhosts = 2; dashF = f;
};
function moveFx() {
  const a = hero.anim;
  if (a.action === "skill" && lastAction !== "skill") { if (hero.skillKind === "spin") fx.spinBurst(hero.x, hero.z, RIFT_BLADE.skill.radius); fx.trail.begin(3); }
  lastAction = a.action;
  // Sampled while the action layer is strong (heroPose's envelope ramps over p < 0.2 and p > 0.7).
  if ((a.action !== "swing" && a.action !== "skill") || hero.dead) fx.trail.end();
  else if (a.p > 0.1 && a.p < 0.85 && !cam.firstPerson) fx.trail.push(bladeTip.getWorldPosition(tipW), bladeTip.parent.getWorldPosition(hiltW));
  if (hero.dead) dashGhosts = 0;
  if (dashGhosts === 2 && (a.dashP < 0 || a.dashP >= 0.5)) { fx.afterimage(hero.x, hero.z, dashF); dashGhosts = 1; }
  else if (dashGhosts === 1 && a.dashP < 0) { fx.afterimage(hero.x, hero.z, dashF); dashGhosts = 0; }
}

// On-screen buttons, CSS px from the canvas's bottom-right corner: [id, right, bottom, radius].
const BUTTONS = [["attack", 92, 84, 38], ["dash", 200, 56, 34], ["skill", 72, 196, 34], ["camera", 186, 162, 32],
  ["lock", 262, 118, 26], ["target", 278, 196, 28]];
const router = createTouchRouter();
const input = createInput(canvas, router);
const btnEls = ui.makeButtons(BUTTONS);
const layoutButtons = (w, h) => {
  const b = BUTTONS.map(([id, right, bottom, rad]) => ({ id, x: w - right, y: h - bottom, r: rad }));
  b.forEach((q, i) => {
    btnEls[i].style.left = `${q.x}px`; btnEls[i].style.top = `${q.y}px`;
  });
  btnEls[BUTTONS.findIndex(([id]) => id === "lock")].classList.toggle("on", !!save.settings.shiftLock);
  input.setButtons(b);
  return b;
};
let buttons = [], relayout = true;

const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 80);
const cam = createCamera(camera);
cam.preset("third");
const hub = createHub();

// States: "title" -> "hub" -> "run" -> "end" (the end dialog over the run) -> "hub".
let state = "title", paused = false, run = null, shopOpen = false;
ui.makeHub({ onMenu: openMenu, onEnter: enterRift, onShop: openShop, onBoons: openBoons });
ui.setMode("title");
ui.setBoonsReady(false);
applySettings();

function adopt(s) {
  save = s;
  applySettings();
  ui.updateHub(save);
}

function applySettings() {
  const s = save.settings, q = s.quality ?? quality;
  audio.setEnabled(s.sound);
  feel.setEnabled(s.shake ?? shakeDefault);
  perfEl.hidden = !s.perf;
  hero.shiftLock = !!s.shiftLock;
  const mode = s.targeting ?? "auto";
  if (mode !== hero.targetMode) { hero.target = null; hero.lockOn = false; } // a mode switch starts unlocked
  hero.targetMode = mode;
  input.setPointerLock(hero.shiftLock && state === "run" && !ui.menuOpen());
  relayout = true; // Lock lights up with shift lock
  if (q !== dynQ) { dynQ = q; dyn = createDynRes(DYN[q]); }
  r.setQuality(q);
  enemies.realShadows(r.dynamicShadows);
  heroShadow.group.visible = r.dynamicShadows;
}

function setSetting(key, value) {
  save.settings[key] = value;
  if (key === "quality" && value !== quality) ui.toast("Shadow and effect limits change next time you open the game.");
  applySettings();
  persist();
}

function openMenu() {
  if (ui.menuOpen() || state === "title") return;
  const inRun = state === "run";
  paused = inRun;
  input.setPointerLock(false); // free the mouse for the menu
  ui.showMenu({ ...save.settings, quality: save.settings.quality ?? quality, shake: save.settings.shake ?? shakeDefault }, { inRun, onChange: setSetting }).then((v) => {
    paused = shopOpen; // a shop opened under the menu (hidden tab) stays paused
    if (v === "abandon" && state === "run") run.abandon(); // ends the run as a loss
    else input.setPointerLock(hero.shiftLock && state === "run" && !shopOpen);
  });
}
function openBoons() {
  if (state !== "hub" || !loaded || ui.menuOpen()) return;
  ui.showBoons(() => save, (id) => {
    const r = pickBoon(save, id);
    if (!r.ok) return;
    save = r.save; // pickBoon copies: keep the live object the hooks and persist() use
    persist();
    ui.updateHub(save);
  });
}
function openShop() {
  if (state !== "run" || shopOpen || ui.menuOpen() || !run.shopOpenable()) return;
  shopOpen = true;
  paused = true;
  input.setPointerLock(false);
  ui.showRunShop({
    motes: () => run.motesEarned, offers: () => run.offers, price: (id) => perkPrice(id, run.perksBought),
    rerollCost: () => rerollCost(run.rerollsThisVisit, run.boons.includes("lucky_coin")), owned: (id) => run.perks[id] ?? 0,
    onBuy: (slot) => run.buy(slot), onReroll: () => run.reroll(),
  }).then(() => {
    shopOpen = false;
    if (state !== "run") return; // the run ended meanwhile: its dialog owns what follows
    if (!ui.menuOpen()) paused = false;
    input.setPointerLock(hero.shiftLock && !ui.menuOpen());
  });
}
const pause = () => { if (state === "run") openMenu(); };
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pause();
  else drawnPaused = false; // the paused backdrop may be gone after a tab switch: draw it again
});

function goHub() {
  run?.dispose();
  run = null;
  state = "hub";
  paused = false;
  ui.setMode("hub");
  ui.updateHub(save);
  hero.reset({ facing: -0.4 });
}

function enterRift() {
  if (state !== "hub") return;
  const boons = save.boons;
  save.boons = []; // used up now, so a death, abandon or win can't reuse them
  persist();
  startRun(seedOf(), boons);
}

function startRun(seed, boons = []) {
  run?.dispose();
  ui.closeDialog();
  hero.setStats(computeStats({}, boons)); // before reset, so Iron Coat and Twin Step start full
  hero.reset();
  dashGhosts = 0; // no afterimage left over from a dash the last run ended in
  cam.preset("third"); // a new run starts behind the hero, whatever view the last one ended in
  cam.yaw = hero.facing + Math.PI;
  const me = createRun({ seed, def, scene: world, renderer: r, hero, enemies, projectiles, fx, quality, boons });
  run = me;
  run.on("room", () => { cam.yaw = hero.facing + Math.PI; cam.snap(); dashGhosts = 0; }); // look into the new room
  run.on("sound", audio.play);
  run.on("end", (res) => {
    save.tokens += res.tokens.total;
    save.runs++;
    if (res.won) { save.wins++; hero.setVictory(true); }
    persist();
    state = "end";
    ui.showEnd(res).then(() => { if (run === me) goHub(); });
  });
  state = "run";
  paused = false;
  ui.setMode("run");
  cam.snap();
  cam.update(hero.obj.position, run.room().walls, 0);
  warm();
  if (!skipToRun) ui.showIntro(def.intro, def.name);
}

// Compiles every program a fight can need (each enemy crowd and its outline, swing arcs) before the first room
// is shown, and draws one styled frame, so nothing compiles mid-fight.
function warm() {
  enemies.warm(true);
  fx.slash(0, 0, 0, 1, 360, "#5ff4ff", 0.01); // the skill's full ring; the swing arc is built with the fx
  fx.warm(); // the blade trail and a dash afterimage
  projectiles.fire({ x: 0, z: 0, dx: 1, dz: 0, speed: 0, dmg: 0, from: "enemy" });
  r.compileAll([world, heroScene], camera);
  r.render(world, heroScene, camera, def.style, 0);
  enemies.warm(false);
  fx.clear();
  projectiles.clear();
}

// Hub taps on the 3D portal (the DOM button does the same).
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
canvas.addEventListener("pointerup", (e) => {
  if (state !== "hub" || !w) return;
  ndc.set((e.clientX / w) * 2 - 1, -(e.clientY / h) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = hub.pick(ray);
  if (hit === "portal") enterRift();
  else if (hit === "keeper") openBoons();
});

if (skipToRun) startRun(seedOf());
else hero.reset({ facing: -0.4 }); // facing out of the hub, a little toward the portal
hub.update(camera, 0);
r.compileAll([hub.scene, heroScene], camera);

let shake = { x: 0, y: 0 }; // the latest feel offset
let hold = null, timeScale = 1; // test-only: pause on the first frame where hold() is true; slow motion
let w = 0, h = 0, last = 0, first = true, ratio = 0, capToasted = false, drawnPaused = false;
let perfT = 0, frames = 0, msSum = 0;
const buf = new THREE.Vector2();
r.three.setAnimationLoop((t) => {
  const t0 = performance.now();
  const interval = last ? t - last : 16.7;
  const dt = clampDt(interval / 1000) * timeScale;
  last = t;
  const portrait = innerHeight > innerWidth;
  if (rotateEl.hidden === portrait) rotateEl.hidden = !portrait;
  if (portrait) return void pause(); // nothing simulates or draws behind the rotate screen

  // Not fed: hitches and tab switches (> 100 ms), and a detected 30 Hz cap (Low Power Mode) that is not our load.
  // No per-frame 30 Hz guess: work time is JS only, so GPU-bound 33 ms frames must still reach dynres.
  const skipDyn = interval > 100 || capDetector.capped30;
  const pr = Math.min(skipDyn ? dyn.value : dyn.update(interval), window.devicePixelRatio || 1);
  if (pr !== ratio) { ratio = pr; r.setPixelRatio(pr); w = 0; } // w = 0: redo the size-dependent setup below
  // Polled, not only on "resize": iOS reports the new size late after a rotation.
  if ((canvas.clientWidth !== w || canvas.clientHeight !== h) && canvas.clientWidth && canvas.clientHeight) {
    w = canvas.clientWidth; // a hidden 0-size canvas keeps the last good size
    h = canvas.clientHeight;
    r.resize();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    fx.resize(r.three.getDrawingBufferSize(buf).y);
    buttons = layoutButtons(w, h);
    drawnPaused = false; // a resized canvas is cleared: draw the paused frame again
  }
  if (relayout && w) { relayout = false; buttons = layoutButtons(w, h); }
  const s = input.poll();
  if (run) {
    if (!paused) {
      if (s.pressed.has("shop")) openShop();
      if (s.pressed.has("camera")) cam.cycle();
      if (s.pressed.has("lock")) setSetting("shiftLock", !save.settings.shiftLock);
      if (s.pressed.has("target")) hero.pressTarget(enemies.list());
      cam.apply(s.lookDelta, s.pinch, save.settings.sens);
      lockCamera(dt);
      const f = feel.update(dt); // real dt: the freeze counts down in wall time
      run.update(dt * f.simScale, s, cam, dt);
      moveFx();
      shake = f;
      if (hold?.()) { hold = null; paused = true; }
      ui.updateHud({ hp: hero.hp, maxHp: hero.stats.maxHp, motes: run.motesEarned, skillCd: hero.skillCooldown, dash: hero.dashCharges, perks: run.perks, perksRev: run.perksRev, shopOk: run.shopOpenable() });
    }
    // Paused: draw once (the frame behind the menu), then stop rendering to save battery.
    if (!paused || !drawnPaused) {
      cam.update(hero.obj.position, run.room().walls, paused ? 0 : dt);
      if (!paused) cam.shakeOffset(shake.x, shake.y);
      poseHero(hero.obj, camera, cam.firstPerson, hero.anim);
      const rm = run.room(), cp = camera.position;
      rm.ceiling.visible = cp.y < CEILING_Y - 0.25; // open from above (top-down view)
      rm.passages.visible = Math.abs(cp.x) < 9 && Math.abs(cp.z) < 6; // a camera behind a doorway would look into one
      placeMarker(hero.target);
      heroShadow.sync();
      r.render(world, heroScene, camera, def.style, t / 1000);
    }
    drawnPaused = paused;
  } else {
    hub.update(camera, t / 1000);
    hero.animate(dt); // idle breathing in the hub
    poseHero(hero.obj, camera, false);
    r.render(hub.scene, heroScene, camera, "hub", t / 1000);
  }

  const work = performance.now() - t0;
  capDetector.add(interval, work);
  if (capDetector.capped30 && !capToasted) { capToasted = true; ui.toast("Running at 30 FPS. Low Power Mode may be on."); }
  frames++;
  msSum += interval;
  if (t - perfT >= 500) {
    if (save.settings.perf) {
      const i = r.info();
      perfEl.textContent = `${Math.round((frames * 1000) / (t - perfT))} FPS  ${(msSum / frames).toFixed(1)} ms  ${i.calls} calls  ${(i.triangles / 1000).toFixed(1)}k tris  ${ratio.toFixed(2)}x`;
    }
    perfT = t; frames = 0; msSum = 0;
  }

  if (first) {
    first = false;
    if (skipToRun) document.getElementById("overlay").hidden = true;
    else ui.showTitle().then(() => {
      audio.unlock();
      try { document.documentElement.requestFullscreen?.()?.catch(() => {}); } catch (e) { /* iPhone Safari has none */ }
      goHub();
    });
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
    state: () => state,
    paused: () => paused,
    save: () => JSON.parse(JSON.stringify(save)),
    saveLoaded: () => loaded,
    info: () => r.info(),
    shadows: () => ({ dynamic: r.three.shadowMap.autoUpdate, blobs: enemies.blobs.visible, hero: heroShadow.group.visible, map: rig.sun.shadow.mapSize.x }),
    camera: cam,
    fadedWalls: () => cam.faded.size,
    camPos: () => camera.position.toArray(),
    placeHero(x, z, facing) { hero.place(x, z, facing); },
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
    // Enemies without AI (idle), facing the hero, for the draw-call crowd check.
    spawnTest(kind, n) {
      const pts = run.room().spawnPoints;
      for (let i = 0; i < n; i++) {
        const p = pts[i % pts.length], o = Math.floor(i / pts.length) * 0.5;
        const e = enemies.spawn(kind, p.x + o, p.z + o);
        e.idle = true;
        e.facing = Math.atan2(hero.x - e.x, hero.z - e.z);
      }
    },
    modelTris: () => Object.fromEntries([["hero", tris(hero.obj.userData.body)], ...[...def.enemies, def.boss].map((k) => [k, enemyTemplate(k).geometry.index.count / 3])]),
    // The pose action ("move" when none) of the first enemy of a kind, dying ones included; null when there is none.
    enemyState(kind) {
      const e = enemies.list().find((q) => q.kind === kind);
      return e ? (e.act ? Object.keys(ACTIONS)[e.act] : "move") : null;
    },
    setEnemyHp(kind, hp) { const e = enemies.list().find((q) => q.kind === kind && q.alive); if (e) e.hp = hp; },
    enemyProgress: (kind) => enemies.list().find((q) => q.kind === kind)?.actP ?? 0,
    // Live enemies with AI at the room's spawn points.
    spawn(kind, n = 1) {
      const pts = run.room().spawnPoints;
      for (let i = 0; i < n; i++) {
        const p = pts[(enemies.list().length + i) % pts.length];
        enemies.spawn(kind, p.x, p.z);
      }
    },
    giveItem(id, n = 1) { run.grant(id, n); },
    giveTokens(n) { save.tokens += n; persist(); ui.updateHub(save); },
    giveMotes(n) { run.motesEarned += n; },
    startRunWith(boons) { startRun(seedOf(), boons); ui.closeDialog(); }, // a fresh run with these boons, past the hub and the intro
    anchor: () => hero.anchor,
    skillKind: () => hero.skillKind,
    // An idle enemy at an exact spot, for aiming checks.
    spawnAt(kind, x, z) { const e = enemies.spawn(kind, x, z); e.idle = true; },
    setSetting,
    aim: () => ({ shiftLock: hero.shiftLock, mode: hero.targetMode, lockOn: hero.locking, target: hero.target ? [hero.target.x, hero.target.z] : null, marker: marker.visible,
      camOff: hero.target ? Math.abs(Math.atan2(Math.sin(Math.atan2(hero.x - hero.target.x, hero.z - hero.target.z) - cam.yaw), Math.cos(Math.atan2(hero.x - hero.target.x, hero.z - hero.target.z) - cam.yaw))) : null }),
    killNear(x, z) {
      const e = enemies.list().filter((q) => q.alive).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
      if (e) enemies.damage(e, e.hp);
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
    hero: Object.assign(() => ({ x: hero.x, z: hero.z, hp: hero.hp, dead: hero.dead, facing: hero.facing, skillCd: hero.skillCooldown }), { anim: hero.anim }),
    hurt(n) { hero.hit(n); },
    // The hero's on-screen bounding box in CSS px, clamped to the viewport.
    heroScreenRect() {
      const b = new THREE.Box3().setFromObject(hero.obj), v = new THREE.Vector3();
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
        v.set(x, y, z).project(camera);
        x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
      }
      const cx = (n, max) => Math.min(max, Math.max(0, n));
      const l = cx((x0 + 1) / 2 * w, w), r2 = cx((x1 + 1) / 2 * w, w), t = cx((1 - y1) / 2 * h, h), bt = cx((1 - y0) / 2 * h, h);
      return { x: l, y: t, w: r2 - l, h: bt - t };
    },
    feel: () => ({ freezeLeft: feel.freezeLeft, shakeMag: feel.mag, enabled: feel.enabled }),
    // Triangles of the hero meshes drawn now (body in third person, the hand in first).
    heroTris() {
      let n = 0;
      hero.obj.traverseVisible((m) => { if (m.isMesh) n += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3; });
      return n;
    },
    // Runs the simulation at k x speed and pauses (no menu) on the first frame where pred() is true; release() undoes both.
    holdWhen(pred, k = 0.1) { hold = pred; timeScale = k; },
    release() { hold = null; timeScale = 1; paused = false; },
    enemies: () => enemies.list().filter((e) => e.alive).map((e) => ({ kind: e.kind, x: e.x, z: e.z, hp: e.hp, facing: e.facing })),
    kills: () => run.kills,
    bossDead: () => run.state === "victory",
    run: {
      state: () => run.state,
      roomId: () => run.roomId,
      enterDoor: (dir) => run.enterDoor(dir),
      rooms: () => run.rooms.map(({ id, gx, gy, type, doors }) => ({ id, gx, gy, type, doors })),
      motes: () => run.motesEarned,
      cleared: () => run.roomsCleared,
      bossKilled: () => run.bossKilled,
      perks: () => ({ ...run.perks }),
      offers: () => [...run.offers],
      buy: (slot) => run.buy(slot),
      reroll: () => run.reroll(),
    },
    projectilesActive: () => projectiles.active,
    fxActive: () => ({ effects: fx.active, numbers: fx.numbersActive }),
    fxCount: () => fx.active, // pooled effects (capped by CAPS); the trail and 3 ghosts are fixed meshes outside it
    fxCap: () => caps.effects,
    moveFx: () => ({ trail: fx.trail.visible, ghosts: fx.ghostsVisible, ghostSpread: fx.ghostSpread() }),
  };
}
