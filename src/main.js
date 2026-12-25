import * as THREE from "three";
import { createRenderer } from "./render/renderer.js";
import { createLightRig } from "./render/lights.js";
import { STYLES } from "./render/styles.js";
import { WORLDS, WORLD_IDS } from "./world/worlds.js";
import { worldOrder, runTokensChain } from "./core/chain.js";
import { buildRoom, CEILING_Y } from "./world/room.js";
import { enemyTemplate, poseHero, heroShadowProxy, makeRemoteHero, makeRift } from "./world/models.js";
import { createCamera } from "./camera.js";
import { createFeel } from "./core/feel.js";
import { createRng } from "./core/rng.js";
import { clampDt } from "./core/aim.js";
import { computeStats, PERKS, perksFor } from "./core/loot.js";
import { cleanColor } from "./core/colors.js";
import { perkPrice, rerollCost, pickBoon, copiesOf, ALTAR, boonsFor, switchHero } from "./core/meta.js";
import { ENEMIES, BOSSES, KIT_IDS } from "./core/combat.js";
import { generateFloor } from "./core/floorgen.js";
import { makeCode, normCode, MAX_PLAYERS, cleanName, newAnim, packAnim, easeAnim } from "./core/coop.js";
import { createLink } from "./net/link.js";
import { DEFAULT_KEYS, rebind } from "./core/keys.js";
import { createTouchRouter } from "./core/touchRouter.js";
import { createInput } from "./input.js";
import { createHero } from "./game/hero.js";
import { createEnemies } from "./game/enemies.js";
import { ACTIONS } from "./core/enemyPose.js";
import { createProjectiles } from "./game/projectiles.js";
import { createDecoys } from "./game/decoys.js";
import { createFx, setDanger, setDust, CAPS } from "./game/fx.js";
import { createRun } from "./game/run.js";
import { createHub } from "./game/hub.js";
import { createAudio } from "./audio.js";
import { createStore, defaultSave, migrate } from "./core/save.js";
import { MOBS, recordKill } from "./core/bestiary.js";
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
const audio = createAudio({ files: !test });
for (const ev of ["touchend", "click"]) window.addEventListener(ev, audio.unlock, true); // resume after iOS interruptions

const r = createRenderer(canvas, quality);
let def = WORLDS.medieval; // the world the run is in (applyWorld switches it)

const world = new THREE.Scene();
world.background = new THREE.Color(def.palette.sky);
world.fog = new THREE.Fog(STYLES[def.style].fog, ...def.fog);
const heroScene = new THREE.Scene();
const rig = createLightRig(def, r.shadowSize);
// Puts the scene in a world: its sky, fog, light and (through def.style at render) its screen style.
function applyWorld(d) {
  def = d;
  audio.music(d.id);
  world.background.set(d.palette.sky);
  world.fog.color.set(STYLES[d.style].fog);
  [world.fog.near, world.fog.far] = d.fog;
  rig.apply(d);
  setDanger(d.danger); // warning rings that show on this floor
  setDust(d.dust);
}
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

function colorOf(id) { return save.colors[id] ?? 0; } // the palette this player picked for a hero
const hero = createHero(heroScene, computeStats({}, [], save.hero), undefined, save.hero, colorOf(save.hero));
let heroShadow = heroShadowProxy(hero.obj);
world.add(heroShadow.group);
const caps = CAPS[quality === "high" ? "medium" : quality];
// A kit: one room's systems (enemies, projectiles, effects, Echo Step ghosts) in groups of their own. Co-op players
// can stand in different rooms, each run by its own kit (game/run.js); only the kit of the room the player sees is
// shown, and the globals below always name it. Kit 0 is made now, the others when a co-op run first needs them.
const kits = [];
function makeKit() {
  const group = new THREE.Group(), heroGroup = new THREE.Group();
  world.add(group); heroScene.add(heroGroup); // Echo Step ghosts are drawn in hero style
  const kit = { group, heroGroup, room: -1, enemies: createEnemies(group, quality), projectiles: createProjectiles(group, caps.projectiles),
    fx: createFx(group, caps, hero.obj.userData.ghost), decoys: createDecoys(heroGroup) };
  kit.enemies.onSound = (n) => { if (kit === curKit) audio.play(n); queueEvent("host", kit.room, "snd", n); };
  kit.enemies.onSlamLanded = () => { if (kit === curKit) feel.shake(1.5); };
  kit.enemies.onArena = (text) => { if (kit === curKit) ui.toast(text); };
  kit.enemies.realShadows(r.dynamicShadows);
  kits.push(kit);
  return kit;
}
let curKit = makeKit(), { enemies, projectiles, fx, decoys } = curKit;
hero.projectiles = projectiles;
function useKit(k) {
  curKit = k;
  ({ enemies, projectiles, fx, decoys } = k);
  for (const q of kits) q.group.visible = q.heroGroup.visible = q === k;
}
// The hub's hero picker: the body, kit and base stats change at once; the shadow caster and afterimage follow.
function swapHero(id, color = colorOf(id)) {
  if (id === hero.kind && color === hero.color) return;
  hero.setKind(id, color);
  hero.setStats(computeStats({}, [], id));
  hero.reset({ facing: -0.4 });
  relayout = true; // its own skill buttons
  heroShadow.group.removeFromParent();
  heroShadow = heroShadowProxy(hero.obj);
  heroShadow.group.visible = r.dynamicShadows;
  world.add(heroShadow.group);
  for (const k of kits) k.fx.setGhost(hero.obj.userData.ghost);
}
hero.onSound = audio.play;
hero.onHitLanded = (dmg, isSkill, killed) => { feel.freeze(isSkill || killed ? 90 : 40); if (isSkill) feel.shake(1); };
hero.onHeroHit = (dmg) => { if (dmg >= 15) feel.shake(1); };
hero.onAnchor = () => { ui.toast("Second Anchor!"); feel.shake(1.5); };
hero.onClash = () => { feel.freeze(70); feel.shake(0.6); };
hero.onBulwark = () => { fx.hitSpark(hero.x, hero.z, 30); audio.play("hit"); feel.shake(0.6); }; // the shimmer breaks

// Move effects that follow the hero's actions: blade trail, dash afterimages and dust, the Spin burst.
// None in first person, where the eye is inside the body (the hand has no blade tip to trail).
const tipW = new THREE.Vector3(), hiltW = new THREE.Vector3();
let lastAction = "none", lastFoot = 0, wasLanded = false, dashGhosts = 0, dashF = 0; // dashGhosts: afterimages still to come this dash (mid, end)
const trailColor = () => (hero.kind === "wanderer" && !hero.color ? undefined : hero.obj.userData.glow);
hero.onSwing = (combo) => fx.trail.begin(combo, trailColor());
hero.onDash = (x, z, f) => {
  dashGhosts = 0;
  if (cam.firstPerson) return;
  fx.afterimage(x, z, f); fx.dust(x, z);
  dashGhosts = 2; dashF = f;
};
function moveFx() {
  const a = hero.anim;
  const K = hero.kit, { bladeTip } = hero.obj.userData;
  if (a.action === "skill" && lastAction !== "skill") { if (K.skill.kind === "spin") fx.spinBurst(hero.x, hero.z, K.skill.radius); fx.trail.begin(3, trailColor()); }
  lastAction = a.action;
  // Sampled while the action layer is strong (heroPose's envelope ramps over p < 0.2 and p > 0.7). Shots draw no trail.
  if ((a.action !== "swing" && a.action !== "skill" && a.action !== "airslash") || hero.dead || (K.shot && a.action !== "airslash")) fx.trail.end();
  else if (a.p > 0.1 && a.p < 0.85 && !cam.firstPerson) fx.trail.push(bladeTip.getWorldPosition(tipW), bladeTip.parent.getWorldPosition(hiltW));
  if (hero.dead) dashGhosts = 0;
  if (dashGhosts === 2 && (a.dashP < 0 || a.dashP >= 0.5)) { fx.afterimage(hero.x, hero.z, dashF); dashGhosts = 1; }
  else if (dashGhosts === 1 && a.dashP < 0) { fx.afterimage(hero.x, hero.z, dashF); dashGhosts = 0; }
  // Dust at each footfall of a run, and at a landing.
  const foot = Math.floor(a.phase / Math.PI), landed = a.landT < 0.05;
  if (cam.firstPerson) { /* the dust would be in one's eyes */ } else if (landed && !wasLanded && !hero.dead) fx.dust(hero.x, hero.z);
  else if (foot !== lastFoot && a.speed > 0.6 && a.air < 0.2 && hero.y < 0.05) fx.step(hero.x, hero.z);
  lastFoot = foot; wasLanded = landed;
}

// ---- Co-op ----
// The host runs the shared run (game/run.js with guests) and sends each guest a snapshot 30 times a second: room,
// doors, heroes, enemies (with pose), projectiles, the effects and sounds since the last one, and that guest's
// wallet and shop. A guest rebuilds the same rooms from the seed, moves its own hero at once (corrected toward the
// host's), draws the rest from snapshots, and sends its stick and buttons 20 times a second.
const netKind = test && params.get("net") === "bc" ? "bc" : "peer"; // bc: two pages in one browser (e2e)
const TINTS = ["#ffffff", "#ffd27a", "#ff9ab0", "#a8ff9a"]; // by join order; the host keeps the Wanderer's colours
const KINDS = [...Object.keys(ENEMIES), ...Object.keys(BOSSES)], KIDX = Object.fromEntries(KINDS.map((k, i) => [k, i]));
const KEYS = new Set(["attack", "dash", "skill", "skill2", "skill3", "jump"]);
const IDLE = { move: { x: 0, y: 0 }, held: new Set(), pressed: new Set() };
let net = null, mirror = null, lobby = null, lobbyStatus = "", snapT = 0, nid = 0;
const events = [];
const r2 = (v) => Math.round(v * 100) / 100;
// room: the room id it happened in (only guests there get it), -1 for everyone.
function queueEvent(owner, room, k, ...a) { if (net?.role === "host" && run?.coop && events.length < 300) events.push([owner, room, k, ...a]); }
// Effects calls made through this go to guests in that kit's room too (owner's own copy is skipped: they predicted it).
const RELAY = ["hitSpark", "dust", "spinBurst", "zap", "glint", "moteBurst", "damageNumber", "healNumber", "arc", "ring", "fireStrip", "slash", "afterimage",
  "tracer", "backstab", "punch", "volley", "smoke", "cone", "boom", "frost", "well", "clash", "flame", "beam", "whip", "jaws", "jet", "blaze"];
const relays = new Map(); // "owner kit" -> its relay, made once
function relayFx(owner, kit) {
  const key = `${owner} ${kits.indexOf(kit)}`;
  if (relays.has(key)) return relays.get(key);
  const f = kit.fx, w = Object.create(f);
  // A hit a guest's hero lands (enemies.by) is that guest's: they already drew it from their own swing.
  // What a shot does where it lands (enemies.shot) only the host sees happen: every guest is sent it.
  const who = () => (kit.enemies.shot ? "host" : owner === "host" && kit.enemies.by ? run?.players.find((p) => p.hero === kit.enemies.by)?.id ?? owner : owner);
  const pack = (a) => a.map((x) => (typeof x === "number" ? r2(x) : typeof x === "object" ? { x: r2(x.x), z: r2(x.z) } : x));
  for (const k of RELAY) w[k] = (...a) => { const v = f[k](...a); queueEvent(who(), kit.room, k, ...pack(a)); return v; };
  w.shared = (k, ...a) => { const v = f[k](...a); queueEvent("host", kit.room, k, ...pack(a)); return v; }; // no one predicted it: every guest draws it
  relays.set(key, w);
  return w;
}
// A player's name for others: what they typed, else "Player n" by join order (i from 0).
const nameOr = (name, i) => cleanName(name) || `Player ${i + 1}`;
// A name over a teammate's head, drawn on top of everything so it shows through walls.
function nameTag(text, color) {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 64;
  const g = c.getContext("2d");
  g.font = "600 34px system-ui, sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = 7; g.strokeStyle = "rgba(10,8,14,.85)"; g.fillStyle = color;
  g.strokeText(text, 128, 33, 240); g.fillText(text, 128, 33, 240); // a long name squeezes to fit
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true, fog: false }));
  s.scale.set(1.6, 0.4, 1);
  s.renderOrder = 3;
  return s;
}
// Teammates: one skinned mesh each (and its shadow caster), posed like the real hero, a name tag, plus a ring under any downed hero. Each is
// drawn only while in the same room as the one watching; room is that teammate's room id.
const remotes = new Map();
const castMat = new THREE.MeshBasicMaterial();
function addRemote(id, i, kind, name, color) {
  const body = makeRemoteHero(TINTS[i % TINTS.length], kind, cleanColor(kind, color)), shadow = body.shadow(castMat), tag = nameTag(nameOr(name, i), TINTS[i % TINTS.length]);
  shadow.castShadow = true;
  shadow.layers.set(1); // only the sun's shadow camera sees it, as with the hero's proxy
  heroScene.add(body.obj, tag);
  world.add(shadow);
  remotes.set(id, { body, anim: newAnim(kind), next: null, shadow, tag, i, name: nameOr(name, i), room: -1, x: 0, y: 0, z: 0, f: 0, tx: 0, ty: 0, tz: 0, tf: 0, dead: false, revP: 0 });
}
function dropRemote(id) {
  const m = remotes.get(id);
  if (!m) return;
  m.shadow.removeFromParent(); m.body.dispose();
  m.tag.removeFromParent(); m.tag.material.map.dispose(); m.tag.material.dispose();
  remotes.delete(id);
  const ring = rings.get(id); // a downed ring goes with its player
  if (ring) { ring.removeFromParent(); ring.material.dispose(); rings.delete(id); }
}
const ringGeo = new THREE.RingGeometry(0.55, 0.75, 32).rotateX(-Math.PI / 2), rings = new Map();
// The downed ring turns from red to cyan as a teammate revives them.
function showRing(id, x, z, dead, revP) {
  let m = rings.get(id);
  if (!m) {
    if (!dead) return;
    m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    m.renderOrder = 1;
    world.add(m);
    rings.set(id, m);
  }
  m.visible = dead;
  if (!dead) return;
  m.position.set(x, 0.05, z);
  m.material.color.setRGB(1 - revP * 0.6, 0.3 + revP * 0.65, 0.3 + revP * 0.7);
  m.scale.setScalar(1 + 0.5 * (1 - revP));
}
// Moves and poses teammates (a guest eases them toward the last snapshot), says who is down and shows only those in
// the watcher's room.
function updateRemotes(dt) {
  const k = 1 - Math.exp(-25 * dt), here = mirror ? mirror.roomId : run.roomId;
  for (const [id, m] of remotes) {
    const wasDead = m.dead;
    if (!mirror) {
      const p = run.player(id);
      if (!p) continue;
      m.tx = m.x = p.hero.x; m.tz = m.z = p.hero.z; m.ty = m.y = p.hero.y; m.tf = m.f = p.hero.facing; m.dead = p.hero.dead; m.revP = run.reviveProgress(p); m.room = p.sim.id; m.anim = p.hero.anim;
    } else {
      const x0 = m.x, z0 = m.z;
      m.x += (m.tx - m.x) * k; m.z += (m.tz - m.z) * k; m.y += (m.ty - m.y) * k;
      m.f += Math.atan2(Math.sin(m.tf - m.f), Math.cos(m.tf - m.f)) * k;
      easeAnim(m.anim, m.next, dt, Math.hypot(m.x - x0, m.z - z0));
    }
    if (m.dead && !wasDead) ui.toast(`${m.name} is down`);
    const vis = m.room === here;
    m.body.obj.position.set(m.x, m.y, m.z);
    m.body.obj.rotation.y = m.f;
    if (vis) m.body.pose(m.anim, dt);
    m.tag.position.set(m.x, m.y + (m.dead ? 0.9 : 2.1), m.z);
    m.body.obj.visible = m.tag.visible = vis;
    m.shadow.visible = vis && r.dynamicShadows;
    showRing(id, m.x, m.z, m.dead && vis, m.revP);
  }
}
// The map's player dots: [room, x, z, facing, colour index, own] for every player.
function mapDots(own) {
  ui.mapDots([[mirror ? mirror.roomId : run.roomId, hero.x, hero.z, hero.facing, own, true],
    ...[...remotes.values()].map((m) => [m.room, m.x, m.z, m.f, m.i, false])], TINTS);
}

function openCoop() {
  if (state !== "hub" || ui.menuOpen()) return;
  lobby = ui.showLobby({
    info: () => ({ role: net?.role ?? null, code: net?.code, players: net ? (net.role === "host" ? net.peers.size + 1 : net.count) : 0, status: lobbyStatus, names: net ? lobbyNames() : [] }),
    onCreate: hostGame, onJoin: joinGame, onLeave: () => { leaveNet(); refreshLobby(); },
  });
  lobby.done.then(() => { lobby = null; });
}
function refreshLobby() {
  lobby?.refresh();
  ui.setCoopLabel(net ? `Co-op \u00b7 ${net.role === "host" ? net.peers.size + 1 : net.count}` : "Co-op"); // short: the code is in the lobby, and a long label ran under Bestiary
}
// Everyone's name, host first (a guest has the host's last list).
const lobbyNames = () => (net.role === "host" ? [nameOr(save.name, 0), ...[...net.peers.values()].map((q, i) => nameOr(q.name, i + 1))] : net.names ?? []);
function lobbyChanged() { net.link.broadcast({ t: "lobby", n: net.peers.size + 1, names: lobbyNames() }); refreshLobby(); }
const failText = (e) => ({ nocode: "No game with that code.", full: "That game is full.", busy: "That game is already in the rift." })[e] ?? "Couldn't connect. Try Wi-Fi.";
async function hostGame() {
  if (net) return;
  lobbyStatus = "Creating\u2026";
  refreshLobby();
  const link = createLink(netKind);
  let code = null;
  for (let k = 0; k < 4 && !code; k++) { // a code already in use gets a new one
    const c = makeCode();
    try { await link.host(c); code = c; } catch (e) { if (e !== "taken") break; }
  }
  if (!code) { link.close(); lobbyStatus = failText("net"); return refreshLobby(); }
  net = { link, role: "host", code, peers: new Map() };
  lobbyStatus = "";
  link.on("join", (id) => {
    if (state !== "hub") return link.refuse(id, "busy"); // no joining mid-run
    if (net.peers.size + 1 >= MAX_PLAYERS) return link.refuse(id, "full");
    net.peers.set(id, { boons: [], kind: "wanderer", color: 0, name: "" });
    link.welcome(id);
    lobbyChanged();
    ui.toast("A friend joined");
  });
  link.on("leave", (id) => {
    if (!net?.peers.delete(id)) return;
    run?.removePlayer(id);
    dropRemote(id);
    lobbyChanged();
    ui.toast("A friend left");
  });
  link.on("msg", onHostMsg);
  refreshLobby();
}
async function joinGame(raw) {
  if (net) return;
  const code = normCode(raw);
  if (!code) { lobbyStatus = "A code is 4 letters or digits."; return refreshLobby(); }
  lobbyStatus = "Joining\u2026";
  refreshLobby();
  const link = createLink(netKind);
  try { await link.join(code); } catch (e) { link.close(); lobbyStatus = failText(e); return refreshLobby(); }
  net = { link, role: "guest", code, count: 2, you: null };
  lobbyStatus = "";
  link.on("msg", (_, m) => onGuestMsg(m));
  link.on("close", hostLeft);
  sendBoons();
  refreshLobby();
}
const sendBoons = () => { if (net?.role === "guest") net.link.send("host", { t: "boons", b: save.boons, k: save.hero, c: colorOf(save.hero), n: save.name }); }; // and the picked hero, its colours and the name
function leaveNet() { net?.link.close(); net = null; }

// Host: a guest's boons (from their own hub), inputs and shop requests. Everything is checked here.
function onHostMsg(id, m) {
  const peer = net?.peers.get(id);
  if (!peer || !m) return;
  if (m.t === "boons") {
    peer.kind = KIT_IDS.includes(m.k) ? m.k : "wanderer";
    peer.color = cleanColor(peer.kind, m.c);
    peer.boons = Array.isArray(m.b) ? m.b.filter((b) => boonsFor(peer.kind).some((q) => q.id === b)).slice(0, 2) : []; // known boons only
    const name = cleanName(m.n);
    if (name !== peer.name) { peer.name = name; lobbyChanged(); }
    return;
  }
  const p = run?.player(id);
  if (!p) return;
  if (m.t === "i") {
    const inp = p.input ?? (p.input = { move: { x: 0, y: 0 }, held: new Set(), pressed: new Set() });
    const c = (v) => Math.max(-1, Math.min(1, Number(v) || 0));
    p.inT = performance.now(); // a guest that stops sending (rotated, locked, app switch) goes idle: see idleStale
    inp.move.x = c(m.mx); inp.move.y = c(m.my);
    inp.held.clear();
    for (const k of Array.isArray(m.h) ? m.h : []) if (KEYS.has(k)) inp.held.add(k);
    for (const k of Array.isArray(m.p) ? m.p : []) if (KEYS.has(k)) inp.pressed.add(k); // kept until the next frame uses them
    p.cam ??= { yaw: 0, firstPerson: false };
    p.cam.yaw = Number(m.y) || 0;
    p.cam.firstPerson = !!m.fp;
    p.hero.target = m.tg == null ? null : p.sim.kit.enemies.list().find((e) => e.nid === m.tg && e.alive) ?? null; // in that player's room
  } else if (m.t === "pick") run.pickReward(p, String(m.id)); // only one of the choices it was sent counts
  else if (m.t === "favor") run.favor(p, String(m.id));
  else if (m.t === "buy") { const slot = Math.trunc(Number(m.slot)) || 0; if (p.offers[slot] === m.id) run.buy(slot, p); } // the card the guest saw, or nothing
  else if (m.t === "reroll") run.reroll(p);
  else if (m.t === "pay") { if (!run.altarPay(p)) net.link.send(id, { t: "refused" }); }
}
// A guest heard from over 0.3 s ago lets go of the stick and every key (its last input would otherwise hold). Never the
// host: its input is this page's own live one, with no arrival time.
function idleStale() {
  const now = performance.now();
  for (const p of run.players) if (p.id !== "host" && p.input && now - (p.inT ?? 0) > 300) { p.input.move.x = p.input.move.y = 0; p.input.held.clear(); }
}
// Each guest gets the room it is in (doors, enemies, projectiles, ghosts and that room's effects and sounds), every
// player's position and room (for the map), and the rooms the team has seen.
function sendSnapshots(dt) {
  snapT -= dt;
  if (snapT > 0) return;
  snapT = 1 / 30;
  const ev = events.splice(0), base = {
    t: "s", w: run.worldIndex, cl: run.roomsCleared, bk: run.bossesKilled, vs: [...run.visited],
    h: run.players.map((p) => [p.id, r2(p.hero.x), r2(p.hero.z), r2(p.hero.facing), Math.ceil(p.hero.hp), p.hero.dead ? 1 : 0, r2(run.reviveProgress(p)), r2(p.hero.y), p.hero.bulwarkReady ? 1 : 0, p.sim.id, packAnim(p.hero.anim), r2(p.hero.rage), r2(p.hero.beastT)]),
  };
  const bySim = new Map();
  for (const p of run.players) {
    if (p.id === "host") continue;
    const sim = p.sim, { enemies: en, projectiles: pr, decoys: dc } = sim.kit;
    if (!bySim.has(sim)) bySim.set(sim, {
      ...base, r: sim.id, rf: run.riftOpen && sim.cur.type === "boss" ? 1 : 0, dr: sim.room.doors.filter((d) => d.isOpen).map((d) => d.dir).join(""),
      // Enemy order matches the destructuring in the guest reader. Pose and flash share the crowd shader's order.
      e: en.list().map((e) => [
        e.nid ??= ++nid, KIDX[e.kind], r2(e.x), r2(e.y), r2(e.z), r2(e.facing),
        r2(e.walkPh ?? 0), e.act ?? 0, r2(e.actP ?? 0), (e.flashT > 0 ? 1 : 0) + (e.broken ? 2 : 0) + (e.burnT > 0 ? 4 : 0),
        e.alive ? 1 : 0, r2(Math.max(0, e.hp / e.maxHp)), e.elite, e.split, e.arena ?? null, r2(Math.min(1, e.age ?? 0)),
      ]),
      bursts: en.bursts, sp: en.clouds.map((c) => ({ x: r2(c.x), z: r2(c.z), r: c.r, t: r2(c.t), age: r2(c.age) })),
      pr: pr.pack([]), ev: ev.filter((x) => x[1] < 0 || x[1] === sim.id), dc: dc.list().map((d) => [r2(d.x), r2(d.z), r2(d.f), r2(d.t)]),
    });
    net.link.send(p.id, { ...bySim.get(sim), me: { m: p.motesEarned, o: p.offers, pb: p.perksBought, rr: p.rerollsThisVisit, pk: p.perks, pv: p.perksRev } });
  }
}
function startCoop(endless) {
  const boons = save.boons, ids = [...net.peers.keys()], offstage = new THREE.Group(); // guests' heroes simulate, unseen
  save.boons = [];
  persist();
  const seed = seedOf();
  const guests = ids.map((id, i) => {
    const { boons: b, kind } = net.peers.get(id), h = createHero(offstage, computeStats({}, b, kind), undefined, kind);
    h.projectiles = projectiles;
    h.targetMode = "manual"; // the guest picks; its input names the target
    h.reset({ x: (i + 1) * 0.8 }); // where the guest puts itself (guestStart)
    addRemote(id, i + 1, kind, net.peers.get(id).name, net.peers.get(id).color);
    return { id, hero: h, boons: b };
  });
  startRun(seed, boons, guests, endless);
  const colors = ["host", ...ids].map((id) => (id === "host" ? hero.color : net.peers.get(id).color));
  const kinds = ["host", ...ids].map((id) => (id === "host" ? hero.kind : net.peers.get(id).kind)); // each player's hero, in ids order
  const names = ["host", ...ids].map((id) => (id === "host" ? save.name : net.peers.get(id).name));
  for (const id of ids) net.link.send(id, { t: "start", seed, ids: ["host", ...ids], you: id, worlds: run.worlds, endless, kinds, colors, names, b: net.peers.get(id).boons }); // b: the boons the host runs for them
}

function onGuestMsg(m) {
  if (m.t === "s") applySnapshot(m);
  else if (m.t === "start") guestStart(m);
  else if (m.t === "end") guestEnd(m);
  else if (m.t === "lobby") { net.count = m.n; net.names = Array.isArray(m.names) ? m.names.slice(0, MAX_PLAYERS).map((n, i) => nameOr(n, i)) : []; refreshLobby(); }
  else if (m.t === "altar" && mirror && state === "run") ui.showAltar({ can: hero.hp > ALTAR.hp }).then((v) => { if (v === "pay") net?.link.send("host", { t: "pay" }); });
  else if (m.t === "refused") ui.toast("The altar refuses.");
  else if (m.t === "toast" && typeof m.text === "string") ui.toast(m.text.slice(0, 80));
  else if (m.t === "reward" && mirror && Array.isArray(m.choices)) {
    const M = mirror;
    bossReward(m.choices.filter((id) => PERKS.some((q) => q.id === id)), M.favor, () => M.econ.pk,
      (id) => net?.link.send("host", { t: "pick", id }), (id) => { M.favor[id] = (M.favor[id] ?? 0) + 1; net?.link.send("host", { t: "favor", id }); });
  }
}
function guestStart(m) {
  if (state === "end") goHub(); // still on the last run's end screen: the host has already gone on
  if (state !== "hub") return;
  net.you = m.you;
  const kind = m.kinds?.[m.ids.indexOf(m.you)];
  if (KIT_IDS.includes(kind)) swapHero(kind); // the hero the host simulates for us
  const boons = Array.isArray(m.b) ? m.b : save.boons;
  save.boons = []; // used up, as for the host
  persist();
  ui.closeDialog();
  hero.setStats(computeStats({}, boons, hero.kind));
  hero.reset({ x: m.ids.indexOf(m.you) * 0.8 });
  hero.anchor = 0; // the host's copy of this hero holds the save
  dashGhosts = 0;
  cam.preset("third");
  cam.yaw = hero.facing + Math.PI;
  enemies.puppet = true;
  m.ids.forEach((id, i) => { if (id !== m.you) addRemote(id, i, KIT_IDS.includes(m.kinds?.[i]) ? m.kinds[i] : "wanderer", m.names?.[i], m.colors?.[i]); });
  applyWorld(WORLDS[m.worlds?.[0]] ?? WORLDS.medieval);
  mirror = { seed: m.seed, boons, worlds: m.worlds ?? ["medieval"], endless: !!m.endless, favor: {}, w: 0, rooms: floorRooms(m.seed, 0), roomId: -1, room: null, visited: new Set(), map: new Map(),
    econ: { m: 0, o: [], pb: 0, rr: 0, pk: {}, pv: -1 }, cleared: 0, myRev: 0, sendT: 0, pressed: new Set(), tag: 0, heroes: [hero, ...remotes.values()], dot: Math.max(0, m.ids.indexOf(m.you)) };
  state = "run";
  paused = false;
  ui.setMode("run");
  ui.showIntro(def.intro, def.name); // its programs are compiled with the first room (mirrorEnter)
}
// World w's floor, exactly as the host's run builds it (run.js loadFloor).
const floorRooms = (seed, w) => generateFloor(createRng(w === 0 ? seed : seed + w * 104729)).rooms;
const guestRift = makeRift();
function mirrorEnter(id, s) {
  const M = mirror, first = M.roomId < 0;
  enemies.clear(); M.map.clear(); projectiles.clear(); fx.clear();
  guestRift.removeFromParent(); // not the room's to free
  if (M.room) { M.room.group.removeFromParent(); M.room.dispose(); audio.play("door"); }
  M.roomId = id;
  M.room = buildRoom(M.rooms[id], def, createRng(M.seed + id * 7919 + M.w * 15485863)); // the host's layout, from the same seed
  world.add(M.room.group);
  if (first) warm(); // a world's first room: only now are the lights the programs depend on in place
  r.renderShadows();
  M.visited.add(id);
  ui.drawMinimap(M.rooms, id, M.visited);
  const me = s.h.find((h) => h[0] === net.you);
  if (me) hero.place(me[1], me[2], me[3]);
  cam.yaw = hero.facing + Math.PI;
  cam.snap();
  dashGhosts = 0;
}
function applySnapshot(s) {
  const M = mirror;
  if (!M || state !== "run") return;
  const tag0 = M.tag + 1; // this snapshot: a teammate it no longer lists has left
  if (s.w !== undefined && s.w !== M.w) { // the host crossed a rift: this world's floor, look and intro
    M.w = s.w;
    M.rooms = floorRooms(M.seed, s.w);
    M.visited = new Set();
    M.roomId = -1; // room ids repeat across floors: always rebuild
    enterWorld(WORLDS[M.worlds[s.w % M.worlds.length]], s.w);
  }
  if (s.r !== M.roomId) mirrorEnter(s.r, s);
  if (!!s.rf !== !!guestRift.parent) (s.rf ? M.room.group.add(guestRift) : guestRift.removeFromParent());
  for (const d of M.room.doors) { const open = s.dr.includes(d.dir); if (open !== d.isOpen) (open ? d.open() : d.close()); }
  if (s.vs && s.vs.length !== M.visited.size) { M.visited = new Set(s.vs); ui.drawMinimap(M.rooms, M.roomId, M.visited); } // the team's map
  for (const [id, x, z, f, hp, dead, revP, y, shield, room, an, rage, beastT] of s.h) {
    if (id !== net.you) {
      const m = remotes.get(id);
      if (m) m.seen = tag0;
      if (m) { if (m.room !== room) { m.x = x; m.z = z; } Object.assign(m, { tx: x, tz: z, tf: f, ty: y, dead: !!dead, revP, room, next: an }); } // a new room: no glide across it
      continue;
    }
    if (hp < hero.hp && !hero.dead) { audio.play("hurt"); if (hero.hp - hp >= 15) feel.shake(1); }
    if (dead && !hero.dead) { hero.dead = true; hero.anim.deathP = 0; }
    else if (!dead && hero.dead) hero.revive(hp);
    hero.hp = hp;
    hero.syncShield(!!shield);
    if (!hero.rushing) { hero.rage = rage || 0; hero.beastT = beastT || 0; }
    M.myRev = revP;
    const err = Math.hypot(x - hero.x, z - hero.z); // the host's word wins; small drift eases back
    if (hero.rushing) continue; // its own dash or blink: the host is only just seeing it
    if (err > 1.5) hero.place(x, z, hero.facing);
    else if (err > 0.3) { hero.x += (x - hero.x) * 0.3; hero.z += (z - hero.z) * 0.3; }
  }
  for (const [id, m] of remotes) if (m.seen !== tag0) dropRemote(id);
  const tag = ++M.tag;
  enemies.bursts = s.bursts ?? [];
  enemies.clouds = s.sp ?? [];
  for (const [id, k, x, y, z, f, w, a, p, fl, alive, hpF, elite, split, arena, age] of s.e) {
    let e = M.map.get(id);
    if (e?.alive && !alive) noteKill(e.kind); // a guest counts the party's defeats as it sees them
    if (!e) {
      e = enemies.spawn(KINDS[k], x, z, elite, split);
      Object.assign(e, { nid: id, y, facing: f, pose: new Float32Array(4), age });
      M.map.set(id, e);
    }
    e.tx = x; e.ty = y; e.tz = z; e.tf = f; e.alive = !!alive; e.tag = tag; e.hp = hpF * e.maxHp; // health for the Lens
    e.arena = arena;
    e.immune = y < -0.5; // underground on the host: not a target here either (a copy runs no AI to clear it)
    e.pose[0] = w; e.pose[1] = a; e.pose[2] = p; e.pose[3] = fl & 3;
    if ((e.burnT = fl & 4)) fx.burn(e); else if (e.burnFx) e.burnFx.t = Math.max(e.burnFx.t, e.burnFx.dur - 0.2); // who is alight (Flashpoint)
  }
  const list = enemies.list();
  for (let i = list.length - 1; i >= 0; i--) if (list[i].tag !== tag) { M.map.delete(list[i].nid); list[i] = list[list.length - 1]; list.pop(); }
  projectiles.show(s.pr);
  decoys.show(s.dc ?? []);
  for (const [owner, , k, ...a] of s.ev) if (owner !== net.you) { if (k === "snd") audio.play(a[0]); else if (k === "toast") ui.toast(a[0]); else if (RELAY.includes(k)) fx[k](...a); }
  if (s.me.pv !== M.econ.pv) hero.setStats(computeStats(s.me.pk, M.boons, hero.kind));
  const shopStale = s.me.m !== M.econ.m || String(s.me.o) !== String(M.econ.o); // a reroll or a refilled slot
  M.econ = s.me;
  if (shopStale) M.shopRender?.();
  M.cleared = s.cl;
  M.bk = s.bk ?? 0;
}
// A guest's frame: its own hero predicted, the rest eased toward the last snapshot; input to the host at 20 Hz.
function guestFrame(s, dt) {
  const M = mirror, inp = paused ? IDLE : s;
  if (!paused) {
    if (s.pressed.has("shop")) openShop();
    if (s.pressed.has("camera")) cam.cycle();
    if (s.pressed.has("lock")) setSetting("shiftLock", !save.settings.shiftLock);
    if (s.pressed.has("target")) hero.pressTarget(enemies.list());
    cam.apply(s.lookDelta, s.pinch, save.settings.sens);
  }
  lockCamera(dt);
  const f = feel.update(dt);
  enemies.showBars = hero.stats.healthBars;
  enemies.by = hero; // the guest's own hits draw their feedback at once
  hero.update(dt * f.simScale, inp, cam, M.room, enemies, fx);
  enemies.by = null;
  const k = 1 - Math.exp(-25 * dt); // eased toward the host's 30 Hz snapshots
  for (const e of enemies.list()) {
    e.x += (e.tx - e.x) * k; e.y += (e.ty - e.y) * k; e.z += (e.tz - e.z) * k;
    e.facing += Math.atan2(Math.sin(e.tf - e.facing), Math.cos(e.tf - e.facing)) * k;
  }
  updateRemotes(dt);
  mapDots(M.dot);
  showRing(net.you, hero.x, hero.z, hero.dead, M.myRev);
  decoys.update(dt);
  M.heroes.length = 1; // the guest, and teammates in this room only (rooms share coordinates)
  for (const q of remotes.values()) if (q.room === M.roomId) M.heroes.push(q);
  enemies.update(dt, M.heroes, M.room, projectiles, fx, decoys);
  projectiles.step(dt, ENEMIES.archer.arrowSpeed);
  fx.update(dt, enemies, dt);
  moveFx();
  shake = f;
  for (const key of inp.pressed) M.pressed.add(key);
  M.sendT -= dt;
  if (M.sendT <= 0) {
    M.sendT = 0.05;
    net.link.send("host", { t: "i", mx: r2(inp.move.x), my: r2(inp.move.y), h: [...inp.held], p: [...M.pressed], y: r2(cam.yaw), fp: cam.firstPerson || hero.shiftLock ? 1 : 0, tg: hero.target?.nid ?? null });
    M.pressed.clear();
  }
  const e = M.econ;
  ui.updateHud({ hero, keys: save.settings.keys, motes: e.m, perks: e.pk, perksRev: e.pv, shopOk: true, note: worldNote() });
}
// Endless: the world the players are in (1: the first), kept as the save's best if it is; null in a normal run.
const worldNo = () => (mirror ? mirror.endless && mirror.w + 1 : run?.endless && run.worldIndex + 1) || 0;
const worldNote = () => (worldNo() ? `World ${worldNo()}` : "");
function bankEndless() {
  const world = worldNo();
  save.endless = Math.max(save.endless, world);
  return world ? { world, best: save.endless } : null;
}
// A boss's reward, for the host or a guest: a free perk, then one to favor. owned() -> perk counts, once the pick is in.
async function bossReward(choices, favor, owned, onPick, onFavor) {
  input.setPointerLock(false);
  const id = await ui.showReward(choices);
  if (id) { // null: something else closed it
    onPick(id);
    const has = owned(), f = await ui.showFavor(perksFor(hero.kind).filter((q) => !(q.unique && (has[q.id] > 0 || q.id === id))), favor);
    if (f) onFavor(f);
  }
  input.setPointerLock(hero.shiftLock && state === "run" && !ui.menuOpen() && !ui.dialogOpen());
}
function guestEnd(m) {
  if (!mirror || state !== "run") return;
  fx.update(0, enemies, 0); // drop the last frame's arena marks before the guest display freezes
  save.tokens += m.tokens.total;
  save.runs++;
  if (m.won) { save.wins++; hero.setVictory(true); }
  const endless = bankEndless();
  persist();
  state = "end";
  ui.showEnd({ won: m.won, motesEarned: mirror.econ.m, tokens: m.tokens, win: def.win, endless }).then(() => { if (state === "end" && mirror) goHub(); });
}
// The host closed the game: a run in progress is banked as a loss.
function hostLeft() {
  if (mirror && state === "run") {
    save.tokens += runTokensChain({ rooms: mirror.cleared, bosses: mirror.bk ?? 0, won: false }).total; // as the host would have paid
    save.runs++;
    bankEndless();
    persist();
  }
  net = null;
  ui.toast("The host left");
  if (mirror) goHub();
  refreshLobby();
}
function guestQuit() { // a guest's Abandon: leave the game, banked as a loss
  const link = net?.link;
  hostLeft();
  link?.close();
}

// On-screen buttons, CSS px from the canvas's bottom-right corner: [id, right, bottom, radius].
const BUTTONS = [["attack", 92, 84, 38], ["dash", 200, 56, 34], ["skill", 72, 196, 34], ["skill2", 150, 160, 30], ["skill3", 146, 238, 30], ["camera", 72, 266, 22],
  ["lock", 262, 118, 26], ["target", 278, 196, 28], ["jump", 292, 46, 30]];
const router = createTouchRouter();
const input = createInput(canvas, router);
const btnEls = ui.makeButtons(BUTTONS);
const layoutButtons = (w, h) => {
  const b = BUTTONS.map(([id, right, bottom, rad]) => ({ id, x: w - right, y: h - bottom, r: rad }));
  b.forEach((q, i) => {
    btnEls[i].style.left = `${q.x}px`; btnEls[i].style.top = `${q.y}px`;
  });
  btnEls[BUTTONS.findIndex(([id]) => id === "lock")].classList.toggle("on", !!save.settings.shiftLock);
  const has = b.filter(({ id }) => !/^skill\d/.test(id) || hero.kit.extra.length > id[5] - 2); // no touch area for a skill this hero lacks
  input.setButtons(has);
  return has;
};
let buttons = [], relayout = true;

const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 80);
const cam = createCamera(camera);
cam.preset("third");
const hub = createHub();

// States: "title" -> "hub" -> "run" -> "end" (the end dialog over the run) -> "hub".
let state = "title", paused = false, run = null, shopOpen = false;
ui.makeHub({ onMenu: openMenu, onEnter: () => enterRift(), onEndless: () => enterRift(true), onPerks: openPerks, onShop: openShop, onBoons: openBoons, onCoop: openCoop, onBestiary: openBestiary, onHeroes: openHeroes, onName: openName });
ui.setMode("title");
ui.setBoonsReady(false);
applySettings();

function adopt(s) {
  save = s;
  if (state === "title" || state === "hub") swapHero(save.hero); // the cloud save's hero
  applySettings();
  ui.updateHub(save);
  sendBoons(); // a guest's host learns the loaded hero, boons and name
}

function applySettings() {
  const s = save.settings, q = s.quality ?? quality;
  audio.setEnabled(s.sound);
  audio.setMusic(s.music);
  feel.setEnabled(s.shake ?? shakeDefault);
  perfEl.hidden = !s.perf;
  hero.shiftLock = !!s.shiftLock;
  input.setKeys(s.keys);
  const mode = s.targeting ?? "auto";
  if (mode !== hero.targetMode) { hero.target = null; hero.lockOn = false; } // a mode switch starts unlocked
  hero.targetMode = mode;
  input.setPointerLock(hero.shiftLock && state === "run" && !ui.menuOpen());
  relayout = true; // Lock lights up with shift lock
  if (q !== dynQ) { dynQ = q; dyn = createDynRes(DYN[q]); }
  r.setQuality(q);
  for (const k of kits) k.enemies.realShadows(r.dynamicShadows);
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
  const keys = matchMedia("(pointer: fine)").matches ? { // a mouse: show the key rebinding rows
    get: () => save.settings.keys,
    capture: (action, done) => input.captureKey((code) => { setSetting("keys", rebind(save.settings.keys, action, code)); done(); }),
    reset: () => setSetting("keys", { ...DEFAULT_KEYS }),
  } : null;
  ui.showMenu({ ...save.settings, quality: save.settings.quality ?? quality, shake: save.settings.shake ?? shakeDefault }, { inRun, onChange: setSetting, keys, fullscreen: { on: fsOn, toggle: toggleFullscreen } }).then((v) => {
    input.cancelCapture();
    paused = shopOpen; // a shop opened under the menu (hidden tab) stays paused
    if (v === "perks" && !shopOpen) { ui.closeIntro(); openPerks(); }
    else if (v === "abandon" && state === "run") { if (mirror) guestQuit(); else run.abandon(); } // ends the run as a loss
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
    sendBoons();
  });
}
function openHeroes() {
  if (state !== "hub" || ui.menuOpen()) return;
  ui.showHeroes(save.hero, (id) => {
    save = switchHero(save, id); // the old hero's own boons are paid back
    persist(); swapHero(id); ui.updateHub(save); sendBoons();
  }, save.colors, (id, i) => {
    save.colors[id] = i;
    persist(); swapHero(save.hero); sendBoons();
  });
}
function openName() {
  if (state !== "hub" || ui.menuOpen()) return;
  ui.showName(save.name).then((v) => {
    if (v === null) return;
    save.name = cleanName(v);
    persist();
    ui.updateHub(save);
    sendBoons();
    if (net?.role === "host") lobbyChanged();
  });
}
function openBestiary() {
  if (state !== "hub" || ui.menuOpen()) return;
  ui.showBestiary(save.bestiary, (id) => ui.showMobSheet(id, save.bestiary[id], false, hero.kit).then((v) => { if (v === "back") openBestiary(); }));
}
// Mob Info sheets: every defeat counts in the Bestiary (co-op: the party's defeats, each player's own book). A new
// kind gets an "added to Bestiary" toast now and its sheet once the room is clear (or back in the hub), never over another dialog.
const newMobs = [];
function noteKill(kind) {
  if (test && params.get("sheets") === "0") return; // e2e: a first defeat's sheet would pause the run under the test
  if (!recordKill(save.bestiary, kind)) return; // repeat counts are saved with the run's end
  newMobs.push(kind);
  ui.toast(`${MOBS[kind].name} added to Bestiary`);
  persist();
}
function showNewMobs() {
  if (!newMobs.length || ui.dialogOpen() || ui.menuOpen() || shopOpen) return;
  if (state !== "hub" && !(state === "run" && enemies.list().length === 0 && !enemies.clouds.length)) return;
  const kind = newMobs.shift(), inRun = state === "run";
  if (inRun) { paused = true; input.setPointerLock(false); }
  ui.showMobSheet(kind, save.bestiary[kind], true, hero.kit).then(() => {
    if (!inRun || state !== "run" || ui.menuOpen() || shopOpen) return;
    paused = false;
    input.setPointerLock(hero.shiftLock);
  });
}
function openShop() {
  if (mirror) return openGuestShop();
  if (state !== "run" || shopOpen || ui.menuOpen() || ui.dialogOpen() || !run.shopOpenable()) return; // never over a boss reward or altar: it would close it unanswered
  pauseFor(ui.showRunShop({
    motes: () => run.motesEarned, offers: () => run.offers, price: (id) => perkPrice(id, run.perksBought, copiesOf(run.offers, id)),
    rerollCost: () => rerollCost(run.rerollsThisVisit, run.boons.includes("lucky_coin")), owned: (id) => run.perks[id] ?? 0,
    onBuy: (slot) => run.buy(slot), onReroll: () => run.reroll(),
  }));
}
// The run waits while a shop or the perk list is open (a guest's pause only stops its own input).
function pauseFor(dialog) {
  shopOpen = true;
  paused = true;
  input.setPointerLock(false);
  return dialog.then(() => {
    shopOpen = false;
    if (state !== "run") return; // the run ended meanwhile: its dialog owns what follows
    if (!ui.menuOpen()) paused = false;
    input.setPointerLock(hero.shiftLock && !ui.menuOpen());
  });
}
function openPerks() {
  if (state !== "run" || shopOpen || ui.menuOpen() || ui.dialogOpen()) return;
  pauseFor(ui.showPerks(mirror ? { perks: mirror.econ.pk, boons: mirror.boons, favor: mirror.favor } : { perks: run.perks, boons: run.boons, favor: run.player("host").favor }));
}
// A guest's shop: its wallet as the host last sent it; a purchase is a request the host checks, shown at once here.
function openGuestShop() {
  if (state !== "run" || shopOpen || ui.menuOpen() || ui.dialogOpen()) return;
  const E = () => mirror.econ, lucky = mirror.boons.includes("lucky_coin");
  pauseFor(ui.showRunShop({
    motes: () => E().m, offers: () => E().o, price: (id) => perkPrice(id, E().pb, copiesOf(E().o, id)), rerollCost: () => rerollCost(E().rr, lucky), owned: (id) => E().pk[id] ?? 0,
    onBuy: (slot) => {
      const e = E(), id = e.o[slot], price = id && perkPrice(id, e.pb, copiesOf(e.o, id));
      if (!id || e.m < price) return false;
      net.link.send("host", { t: "buy", slot, id });
      e.m -= price; e.pb++; e.pk = { ...e.pk, [id]: (e.pk[id] ?? 0) + 1 }; e.o = e.o.map((x, i) => (i === slot ? null : x));
      return true;
    },
    onReroll: () => {
      const e = E(), cost = rerollCost(e.rr, lucky);
      if (e.m < cost) return false;
      net.link.send("host", { t: "reroll" });
      e.m -= cost; e.rr++;
      return true;
    },
    bind: (fn) => { mirror.shopRender = fn; },
  })).then(() => { if (mirror) mirror.shopRender = null; });
}
// Fullscreen where the browser allows it (PC, Android, iPad). iPhone Safari has none for pages: there a home-screen
// app (manifest + apple tags in index.html) opens without browser bars, so the button explains how.
const fsOn = () => !!(document.fullscreenElement || document.webkitFullscreenElement) || matchMedia("(display-mode: fullscreen), (display-mode: standalone)").matches || navigator.standalone === true;
const fsCan = () => !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
function toggleFullscreen() {
  if (!fsCan()) return void ui.toast("On iPhone: tap Share, then Add to Home Screen, and play from there for fullscreen.");
  const el = document.documentElement;
  try {
    if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen ?? document.webkitExitFullscreen).call(document)?.catch?.(() => {});
    else (el.requestFullscreen ?? el.webkitRequestFullscreen).call(el)?.catch?.(() => {});
  } catch { /* refused: the page stays as it is */ }
}
const pause = () => { if (state === "run") openMenu(); };
window.addEventListener("keydown", (e) => { if (e.key === "Escape" && !ui.menuOpen()) pause(); }); // PC: Esc opens the menu
document.addEventListener("visibilitychange", () => {
  audio.sleep(document.hidden);
  if (document.hidden) pause();
  else drawnPaused = false; // the paused backdrop may be gone after a tab switch: draw it again
});

function goHub() {
  run?.dispose();
  run = null;
  if (mirror) {
    guestRift.removeFromParent();
    mirror.room?.group.removeFromParent();
    mirror.room?.dispose();
    mirror = null;
    enemies.clear(); projectiles.clear(); fx.clear(); decoys.clear();
  }
  useKit(kits[0]);
  hero.projectiles = projectiles;
  relays.clear();
  enemies.puppet = false;
  for (const id of [...remotes.keys()]) dropRemote(id);
  for (const m of rings.values()) m.visible = false;
  events.length = 0;
  swapHero(save.hero); // a cloud save adopted mid-run may have picked another
  sendBoons();
  state = "hub";
  audio.music("hub");
  paused = false;
  ui.setMode("hub");
  ui.updateHub(save);
  hero.reset({ facing: -0.4 });
}

function enterRift(endless = false) {
  if (state !== "hub") return;
  if (net?.role === "guest") return void ui.toast("Only the host can enter the rift.");
  if (net?.role === "host" && net.peers.size) return startCoop(endless);
  const boons = save.boons;
  save.boons = []; // used up now, so a death, abandon or win can't reuse them
  persist();
  startRun(seedOf(), boons, [], endless);
}

function startRun(seed, boons = [], guests = [], endless = false) {
  run?.dispose();
  ui.closeDialog();
  hero.setStats(computeStats({}, boons, hero.kind)); // before reset, so Iron Coat and Twin Step start full
  hero.reset();
  dashGhosts = 0; // no afterimage left over from a dash the last run ended in
  cam.preset("third"); // a new run starts behind the hero, whatever view the last one ended in
  cam.yaw = hero.facing + Math.PI;
  const coop = guests.length > 0;
  // Every run goes Keep, Hollow Deep, Verdant Ruin, Neon Sprawl, in WORLD_IDS order (the player's rule).
  // Test-only: ?world= leads the order instead, ?worlds=n stops the run after n worlds (single-floor scenarios).
  const order = worldOrder(WORLD_IDS, test && params.get("world")).slice(0, (test && Number(params.get("worlds"))) || WORLD_IDS.length);
  applyWorld(WORLDS[order[0]]);
  while (kits.length <= guests.length) makeKit(); // one per player: everyone may be in a room of their own
  const me = createRun({ seed, worlds: order.map((id) => WORLDS[id]), hero, kits: kits.slice(0, guests.length + 1), quality, boons, guests, endless, fxFor: coop ? relayFx : undefined });
  run = me;
  const showRoom = () => { fx.trail.end(); useKit(run.kit); r.renderShadows(); }; // the kit of the host's room, its static shadows
  showRoom();
  run.on("room", () => { showRoom(); cam.yaw = hero.facing + Math.PI; cam.snap(); dashGhosts = 0; }); // look into the new room
  run.on("sound", (n, room) => { if (room === run.roomId) audio.play(n); queueEvent("host", room, "snd", n); });
  run.on("kill", noteKill);
  run.on("elite", (text, room) => { if (room === run.roomId) ui.toast(text); queueEvent("host", room, "toast", text); });
  run.on("cache", (n) => queueEvent("host", -1, "toast", `Mote cache +${n}`));
  run.on("reward", ({ player, choices }) => { // each player's own boss reward screen, at once
    if (player !== "host") return void net?.link.send(player, { t: "reward", choices });
    const p = me.player("host");
    bossReward(choices, p.favor, () => p.perks, (id) => run === me && me.pickReward(p, id), (id) => run === me && me.favor(p, id));
  });
  run.on("lucky", ({ player }) => { // Lucky Coin's free perk
    const text = "Lucky Coin: that one was free!";
    if (player !== "host") return void net?.link.send(player, { t: "toast", text });
    audio.play("coin"); ui.toast(text);
  });
  run.on("world", ({ def: d, index }) => { enterWorld(d, index); warm(); }); // across a rift
  run.on("altar", (id) => { // co-op: whoever walks into the shrine room gets its offer
    if (id !== "host") return void net?.link.send(id, { t: "altar" });
    ui.showAltar({ can: hero.hp > ALTAR.hp }).then((v) => { if (v === "pay" && run === me) run.altarPay(run.player("host")); });
  });
  run.on("waiting", (id, away) => { // someone stands in the rift: it opens once every living player is in the boss room
    const text = `Waiting for ${away.map((q) => (q === "host" ? nameOr(save.name, 0) : remotes.get(q)?.name ?? "a teammate")).join(", ")}`;
    if (id !== "host") return void net?.link.send(id, { t: "toast", text });
    ui.toast(text);
  });
  run.on("end", (res) => {
    if (me.coop) { sendSnapshots(1); net?.link.broadcast({ t: "end", won: res.won, tokens: res.tokens }); }
    save.tokens += res.tokens.total;
    save.runs++;
    if (res.won) { save.wins++; hero.setVictory(true); }
    const endless = bankEndless();
    persist();
    state = "end";
    ui.showEnd({ ...res, win: def.win, endless }).then(() => { if (run === me) goHub(); });
  });
  state = "run";
  paused = false;
  ui.setMode("run");
  cam.snap();
  cam.update(hero.obj.position, run.room().walls, 0);
  warm();
  if (!skipToRun) ui.showIntro(def.intro, def.name);
}

// A run arrives in a world (across a rift): its look, its intro (its programs are compiled behind it), a fresh camera.
function enterWorld(d, index) {
  applyWorld(d);
  cam.yaw = hero.facing + Math.PI;
  cam.snap();
  dashGhosts = 0;
  ui.showIntro(d.intro, worldNo() ? `World ${index + 1}: ${d.name}` : d.name);
}

// Compiles every program a fight in this world can need (its enemies' crowds and outlines, swing arcs) before the first room
// is shown, and draws one styled frame, so nothing compiles mid-fight.
function warm() {
  const kinds = [...def.enemies, def.boss, BOSSES[def.boss].summonKind];
  for (const k of kits) { k.group.visible = k.heroGroup.visible = true; k.enemies.warm(true, kinds); } // every co-op kit too

  fx.slash(0, 0, 0, 1, 360, "#5ff4ff", 0.01); // the skill's full ring; the swing arc is built with the fx
  fx.warm(); // the blade trail and a dash afterimage
  projectiles.fire({ x: 0, z: 0, dx: 1, dz: 0, speed: 0, dmg: 0, from: "enemy" });
  projectiles.fire({ x: 0, z: 0, dx: 1, dz: 0, speed: 0, dmg: 0, from: "enemy", kind: "bolt" }); // the Archer's arrows
  const wings = hero.obj.userData.wings.group;
  wings.visible = true; // three compiles visible objects only: warm the Rift Wings shader now, not mid-jump
  r.compileAll([world, heroScene], camera);
  wings.visible = false;
  r.render(world, heroScene, camera, def.style, 0);
  for (const k of kits) k.enemies.warm(false, kinds);
  fx.clear();
  projectiles.clear();
  useKit(curKit);
}

// Hub taps on the 3D portal (the DOM button does the same).
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
canvas.addEventListener("pointerup", (e) => {
  if (state !== "hub" || !w) return;
  ndc.set((e.clientX / w) * 2 - 1, -(e.clientY / h) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = hub.pick(ray);
  if (ray.intersectObject(hero.obj.userData.body, true).length) openHeroes(); // tap the hero to pick another
  else if (hit === "portal") enterRift();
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
  if (portrait) pause(); // nothing draws behind the rotate screen
  if (portrait && !run?.coop) return; // ... and solo, nothing simulates; a co-op host keeps the shared world going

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
  showNewMobs();
  if (run) {
    const live = !paused || run.coop; // co-op: one player's menu or shop never stops the shared world
    if (live) {
      if (!paused) {
        if (s.pressed.has("shop")) openShop();
        if (s.pressed.has("camera")) cam.cycle();
        if (s.pressed.has("lock")) setSetting("shiftLock", !save.settings.shiftLock);
        if (s.pressed.has("target")) hero.pressTarget(enemies.list());
        cam.apply(s.lookDelta, s.pinch, save.settings.sens);
      }
      lockCamera(dt);
      const f = feel.update(dt); // real dt: the freeze counts down in wall time
      enemies.showBars = hero.stats.healthBars; // Seer's Lens
      if (run.coop) idleStale();
      run.update(run.coop ? dt : dt * f.simScale, paused ? IDLE : s, cam, dt); // co-op: one hit-stop never freezes everyone
      if (run.coop) {
        for (const p of run.players) if (p.id !== "host") p.input?.pressed.clear(); // a guest's presses act once
        updateRemotes(dt);
        showRing("host", hero.x, hero.z, hero.dead, run.reviveProgress(run.players[0]));
        sendSnapshots(dt);
      }
      mapDots(0);
      moveFx();
      shake = f;
      if (hold?.()) { hold = null; paused = true; }
      ui.updateHud({ hero, keys: save.settings.keys, motes: run.motesEarned, perks: run.perks, perksRev: run.perksRev, shopOk: run.shopOpenable(), note: worldNote() });
    }
    // Paused: draw once (the frame behind the menu), then stop rendering to save battery.
    if (!portrait && (live || !drawnPaused)) drawRun(run.room(), paused ? 0 : dt, t);
    drawnPaused = !live;
  } else if (mirror) {
    if (mirror.room) { // until the first snapshot names the room
      if (state === "run") guestFrame(s, dt);
      else hero.animate(dt);
      drawRun(mirror.room, dt, t);
    }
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
      if (fsCan() && !fsOn()) toggleFullscreen(); // the first tap is a gesture the browser accepts
      goHub();
    });
    if (test) window.__game = testHooks();
  }
});

function drawRun(rm, dt, t) {
  cam.update(hero.obj.position, rm.walls, dt);
  if (dt) cam.shakeOffset(shake.x, shake.y);
  poseHero(hero.obj, camera, cam.firstPerson);
  if (!cam.firstPerson && camera.position.distanceTo(tipW.set(hero.x, hero.y + 1.2, hero.z)) < 1.1) hero.obj.userData.body.visible = false; // back to a wall, the camera would be inside the coat
  const cp = camera.position;
  rm.ceiling.visible = cp.y < CEILING_Y - 0.25; // open from above (top-down view)
  rm.passages.visible = Math.abs(cp.x) < 9 && Math.abs(cp.z) < 6; // a camera behind a doorway would look into one
  placeMarker(hero.target);
  heroShadow.sync();
  rm.flicker(t / 1000);
  r.render(world, heroScene, camera, def.style, t / 1000);
}

const soundLog = []; // test-only: the names of sounds played (testHooks wraps audio.play)
function testHooks() {
  const play = audio.play;
  audio.play = (n, who) => { if (soundLog.push(n) > 200) soundLog.shift(); play(n, who); };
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
    // Room fingerprints (solids, meshes, triangles) for each room type of a world: the room-builder regression guard.
    world: () => def.id,
    fogHex: () => "#" + world.fog.color.getHexString(),
    runWorld: () => run?.def.id,
    programs: () => r.three.info.programs.length,
    // The current room's point lights, tall solids (no h, not walls) and low solids' heights.
    roomKinds() {
      const rm = run.room();
      return { lights: rm.lights.length, tall: rm.solids.filter((s) => !s.wall && s.h === undefined).length, low: rm.solids.filter((s) => s.h !== undefined).map((s) => s.h) };
    },
    roomPrints(worldId) {
      const types = ["start", "combat", "treasure", "shrine", "boss"], out = {};
      types.forEach((type, i) => {
        const rm = buildRoom({ id: 200 + i, gx: 0, gy: 0, type, doors: { n: 0, e: 0 } }, worldId ? WORLDS[worldId] : def, createRng(31 + i));
        let meshes = 0, tris = 0;
        rm.group.traverse((m) => { if (m.isMesh) { meshes++; tris += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3; } });
        out[type] = [rm.solids.length, meshes, Math.round(tris)];
        rm.dispose();
      });
      return out;
    },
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
    // An idle enemy held in one pose (photos): act an ACTIONS name, null for its own again.
    poseEnemy(kind, act, p) { const e = enemies.list().find((q) => q.kind === kind); if (e) e.pose = act ? [0.6, ACTIONS[act], p, 0] : null; },
    setEnemyHp(kind, hp) { const e = enemies.list().find((q) => q.kind === kind && q.alive); if (e) e.hp = hp; },
    shield: () => hero.bulwarkReady,
    heroGlow: () => hero.obj.userData.glow,
    enemyImmune: (kind) => enemies.list().find((q) => q.kind === kind)?.immune ?? null,
    sounds: () => soundLog.slice(),
    music: audio.track, // whose track is on
    setStat(k, v) { hero.stats = { ...hero.stats, [k]: v }; },
    // Guest: damage numbers drawn by a puppet hit with no hero behind it (other) and with this hero's (own).
    puppetHits() {
      const e = enemies.list().find((q) => q.alive), n = () => fx.numbersActive;
      if (!e) return null;
      let a = n(); enemies.damage(e, 1); const other = n() - a;
      enemies.by = hero; a = n(); enemies.damage(e, 1); const own = n() - a; enemies.by = null;
      return { other, own };
    },
    decoys: () => decoys.list().map((d) => [d.x, d.z, d.t]),
    wake() { for (const e of enemies.list()) e.idle = false; },
    prime(kind) { for (const e of enemies.list()) if (e.kind === kind) e.cd = 0; }, // its next attack now
    enemyBurning: (kind) => enemies.list().some((q) => q.kind === kind && q.burnT > 0),
    enemyProgress: (kind) => enemies.list().find((q) => q.kind === kind)?.actP ?? 0,
    // Live enemies with AI at the room's spawn points.
    spawn(kind, n = 1) {
      const pts = run.room().spawnPoints;
      for (let i = 0; i < n; i++) {
        const p = pts[(enemies.list().length + i) % pts.length];
        enemies.spawnSlot(kind, p.x, p.z);
      }
    },
    giveItem(id, n = 1) { run.grant(id, n); },
    giveTokens(n) { save.tokens += n; persist(); ui.updateHub(save); },
    giveMotes(n) { run.motesEarned += n; },
    startRunWith(boons) { startRun(seedOf(), boons); ui.closeDialog(); }, // a fresh run with these boons, past the hub and the intro
    anchor: () => hero.anchor,
    // An idle enemy at an exact spot, for aiming checks.
    addBlock(x, z, w, h, d) { run.room().solids.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, wall: false, h }); }, // collision only
    spawnAt(kind, x, z, elite = null, hp = 1) { const e = enemies.spawn(kind, x, z, elite); e.idle = true; e.hp *= hp; if (e.flying) e.y = kind === "bat" ? 1.35 : kind === "drone" ? 1.7 : 0.9; }, // fliers at their hover height (enemies.js)
    setSetting,
    aim: () => ({ shiftLock: hero.shiftLock, mode: hero.targetMode, lockOn: hero.locking, target: hero.target ? [hero.target.x, hero.target.z] : null, marker: marker.visible,
      camOff: hero.target ? Math.abs(Math.atan2(Math.sin(Math.atan2(hero.x - hero.target.x, hero.z - hero.target.z) - cam.yaw), Math.cos(Math.atan2(hero.x - hero.target.x, hero.z - hero.target.z) - cam.yaw))) : null }),
    killNear(x, z) {
      const e = enemies.list().filter((q) => q.alive).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
      if (e) enemies.damage(e, e.hp);
    },
    killAll() { for (const e of enemies.list()) enemies.kill(e); }, // include any halves added while killing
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
    hero: Object.assign(() => ({ x: hero.x, y: hero.y, z: hero.z, hp: hero.hp, dead: hero.dead, facing: hero.facing, skillCd: hero.skillCooldown }), { anim: hero.anim }),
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
    handSpread() { // the left fist's distance from the right forearm (elbow to fist): small reads as clutching the arm
      const { joints: j, lHand } = hero.obj.userData, v = (o, y = 0) => o.localToWorld(new THREE.Vector3(0, y, 0));
      const a = v(j.rFore), b = v(j.rFore, -0.29), p = v(lHand), ab = b.clone().sub(a);
      const t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / ab.lengthSq()));
      return p.distanceTo(a.addScaledVector(ab, t));
    },
    wings() { const w = hero.obj.userData.wings; return { visible: w.group.visible, opacity: w.mats[0].opacity }; },
    swapHero,
    gripGap() { const { grip, lHand } = hero.obj.userData; return grip.getWorldPosition(new THREE.Vector3()).distanceTo(lHand.getWorldPosition(new THREE.Vector3())); },
    heroTris() {
      let n = 0;
      hero.obj.traverseVisible((m) => { if (m.isMesh) n += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3; });
      return n;
    },
    // Runs the simulation at k x speed and pauses (no menu) on the first frame where pred() is true; release() undoes both.
    holdWhen(pred, k = 0.1) { hold = pred; timeScale = k; },
    release() { hold = null; timeScale = 1; paused = false; },
    enemies: () => enemies.list().filter((e) => e.alive).map((e) => ({ kind: e.kind, x: e.x, z: e.z, hp: e.hp, maxHp: e.maxHp, facing: e.facing })),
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
      perksBought: () => run.perksBought,
      riftOpen: () => run.riftOpen,
      worldIndex: () => run.worldIndex,
      offers: () => [...run.offers],
      favor: (id = "host") => ({ ...run.player(id).favor }),
      setOffers: (o) => { run.offers = [...o]; }, // test-only: a chosen roll
      buy: (slot) => run.buy(slot),
      reroll: () => run.reroll(),
    },
    projectilesActive: () => projectiles.active,
    fireArrow: (x, z, dx, dz) => projectiles.fire({ x, z, dx, dz, speed: ENEMIES.archer.arrowSpeed, dmg: ENEMIES.archer.dmg, from: "enemy" }),
    fxActive: () => ({ effects: fx.active, numbers: fx.numbersActive }),
    barsVisible: () => enemies.barCount(),
    barFills: () => enemies.barFills(),
    fxCount: () => fx.active, // pooled effects (capped by CAPS); the trail and 3 ghosts are fixed meshes outside it
    fxCap: () => caps.effects,
    moveFx: () => ({ trail: fx.trail.visible, ghosts: fx.ghostsVisible, ghostSpread: fx.ghostSpread() }),
    coop: {
      host: () => hostGame(),
      join: (code) => joinGame(code),
      net: () => net && { role: net.role, code: net.code, you: net.you, players: net.role === "host" ? net.peers.size + 1 : net.count },
      status: () => lobbyStatus,
      // Host: every player's hero; guest: its own (from its prediction) and the room it shows.
      players: () => (run ? run.players.map((p) => ({ id: p.id, x: p.hero.x, z: p.hero.z, hp: p.hero.hp, dead: p.hero.dead, motes: p.motesEarned, perks: { ...p.perks } })) : null),
      mirror: () => mirror && { w: mirror.w, rift: !!guestRift.parent, room: mirror.roomId, motes: mirror.econ.m, remotes: remotes.size, hp: hero.hp, dead: hero.dead },
      mates: () => [...remotes.values()].map((m) => ({ action: m.anim.action, p: m.anim.p, speed: m.anim.speed, deathP: m.anim.deathP, thigh: m.body.obj.userData.joints.lThigh.rotation.x })), // teammates as this page draws them
      hurt: (id, n) => run.player(id)?.hero.hit(n),
      enterDoor: (id, d) => run.enterDoor(d, run.player(id)), // a guest's hero through a door of its own room
      pay: () => net?.link.send("host", { t: "pay" }), // a guest's altar payment, sent again by hand
      fillRage: () => { for (const p of run.players) p.hero.rage = 100; },
      setStat: (id, k, v) => { const h = run.player(id)?.hero; if (h) h.stats = { ...h.stats, [k]: v }; },
    },
  };
}
