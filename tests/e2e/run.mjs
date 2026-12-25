// Run: node tests/e2e/run.mjs [scenario]   (starts its own server on :8080, or $PORT to run several at once)
import { createRequire } from "node:module";
import { execSync, spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(execSync("npm root -g").toString().trim() + "/playwright"); }
const { chromium } = pw;
const root = fileURLToPath(new URL("../..", import.meta.url));
const assert = (ok, msg) => { if (!ok) throw new Error("Assertion failed: " + msg); };

// Points the stick (touch id 1, started at 150,300) at the nearest live enemy, camera-relative, at strength k.
const steerAtNearest = (page, k = 1) => page.evaluate((k) => {
  const g = window.__game, me = g.hero(), yaw = g.camera.yaw;
  const near = g.enemies().sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
  if (!near) return;
  const dx = near.x - me.x, dz = near.z - me.z, l = Math.hypot(dx, dz) || 1, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  g.simulateTouch("move", 1, 150 + ((dx * -fz + dz * fx) / l) * 60 * k, 300 - ((dx * fx + dz * fz) / l) * 60 * k);
}, k);

// Spawns a mixed group and holds Attack for 8 s in the given view, the stick kept pointed at the nearest enemy.
async function fight(page, h, view) {
  await h.waitReady();
  await page.evaluate((view) => {
    const g = window.__game;
    g.godMode(true); // this is about hitting them
    g.spawn("knight", 3); g.spawn("gargoyle", 2); g.spawn("archer", 2);
    // The given view, turned toward the enemies' centroid so "stick up" points at them.
    const es = g.enemies(), me = g.hero();
    const cx = es.reduce((s, e) => s + e.x, 0) / es.length, cz = es.reduce((s, e) => s + e.z, 0) / es.length;
    g.camera.preset(view);
    g.camera.yaw = Math.atan2(-(cx - me.x), -(cz - me.z));
  }, view);
  const atk = await page.evaluate(() => window.__game.buttons().find((b) => b.id === "attack"));
  await page.evaluate(([ax, ay]) => {
    const g = window.__game;
    g.simulateTouch("start", 1, 150, 300);
    g.simulateTouch("move", 1, 150, 270); // half stick: walk in, not through them
    g.simulateTouch("start", 2, ax, ay);
  }, [atk.x, atk.y]);
  let max = 0;
  for (let i = 0; i < 16 || (i < 50 && !(await page.evaluate(() => window.__game.kills()))); i++) { // 8 s, or until the first kill on a slow machine
    await steerAtNearest(page, 0.5); // half stick: walk in, not through them
    await page.waitForTimeout(500);
    const i2 = await h.info();
    max = Math.max(max, i2.calls);
    if (i === 3 || i === 5) await h.shot(`${view === "top" ? "combat" : "combat-third"}-${i}`);
  }
  await page.evaluate(() => { window.__game.simulateTouch("end", 1); window.__game.simulateTouch("end", 2); });
  const r = await page.evaluate(() => ({ kills: window.__game.kills(), hero: window.__game.hero(), left: window.__game.enemies().length }));
  console.log(`combat (${view})`, JSON.stringify(r), "max calls", max);
  assert(r.kills > 0, `kills ${r.kills} > 0`);
  assert(max <= 150, `calls ${max} <= 150`);
}

// Shortest door path between two rooms (ids), as directions; the boss room is only ever a destination.
function path(rooms, from, to, bossId) {
  const prev = new Map([[from, null]]);
  for (const id of prev.keys()) {
    if (id === to) break;
    if (id === bossId) continue;
    for (const [d, n] of Object.entries(rooms[id].doors)) if (!prev.has(n)) prev.set(n, [id, d]);
  }
  const dirs = [];
  for (let id = to; prev.get(id); id = prev.get(id)[0]) dirs.unshift(prev.get(id)[1]);
  return dirs;
}

// Seed 7: visit every room in BFS order (clearing fights, leaving the Blood altar), then the boss.
async function walkFloor(page, h, shots = true, freePerks = true) {
  const run = () => page.evaluate(() => ({ state: window.__game.run.state(), id: window.__game.run.roomId() }));
  const rooms = await page.evaluate(() => { window.__game.godMode(true); return window.__game.run.rooms(); });
  const boss = rooms.find((r) => r.type === "boss").id;
  const order = [0];
  for (const id of order) for (const n of Object.values(rooms[id].doors)) if (!order.includes(n) && n !== boss) order.push(n);
  order.push(boss);
  let here = 0, altarShot = !shots;
  const settle = async () => {
    let s = await run();
    if (s.state === "boss") {
      await page.waitForTimeout(1500);
      if (shots) await h.shot("floor-boss");
      await page.evaluate(() => window.__game.killAll());
      await page.waitForFunction(() => window.__game.run.state() === "victory", null, { timeout: 5000 });
      return;
    }
    if (s.state === "fight") {
      await page.evaluate(() => window.__game.killAll());
      await page.waitForFunction(() => window.__game.run.state() === "clear", null, { timeout: 5000 });
      assert(!(await page.isVisible("#overlay .dialog")), "no dialog after a cleared room");
    }
    if (s.state === "choose") {
      assert(await page.getAttribute("#overlay .dialog", "data-kind") === "altar", "only the Blood altar pauses a room");
      await page.waitForTimeout(300);
      if (!altarShot) { await h.shot("floor-altar"); altarShot = true; }
      await page.click("#overlay .card >> nth=-1"); // leave
      await page.waitForFunction(() => window.__game.run.state() === "clear", null, { timeout: 5000 });
    }
  };
  for (const target of order.slice(1)) {
    for (const d of path(rooms, here, target, boss)) {
      const ok = await page.evaluate((d) => window.__game.run.enterDoor(d), d);
      assert(ok, `door ${d} from room ${here} is open`);
      here = rooms[here].doors[d];
      await page.waitForTimeout(150);
      await settle();
    }
  }
  const end = await page.evaluate(() => ({ state: window.__game.run.state(), motes: window.__game.run.motes(), perks: window.__game.run.perks() }));
  console.log("floor", JSON.stringify({ rooms: rooms.length, ...end }));
  assert(altarShot, "the Blood altar was shown");
  assert(end.state === "victory", `state ${end.state} is victory`);
  assert(end.motes > 0 && (!freePerks || Object.values(end.perks).reduce((a, b) => a + b, 0) === 0), `Motes earned, and no free perks (the last boss ends the run, no reward screen): ${JSON.stringify(end.perks)}`);
  return end;
}

// Title -> hub, through the real DOM taps.
async function toHub(page, h, shot) {
  await h.waitReady();
  assert(await page.evaluate(() => window.__game.state()) === "title", "boots to the title");
  await page.waitForTimeout(400);
  if (shot) await h.shot("title");
  await page.click("#overlay");
  await page.waitForFunction(() => window.__game.state() === "hub");
  await page.waitForTimeout(600);
}
const hubRuns = async (page) => Number((await page.textContent(".hub-stats")).match(/Runs (\d+)/)[1]);

async function enterRun(page) {
  await page.click(".hub-btn.enter");
  await page.waitForFunction(() => window.__game.state() === "run");
  await page.waitForSelector("#overlay .dialog[data-kind=intro]");
  // A tap dismisses the world intro; on a slow (software GL, High) frame it may close itself first (3.5 s).
  await page.click("#overlay", { timeout: 5000 }).catch(() => {});
  await page.waitForSelector("#overlay", { state: "hidden" });
}

// Wins every fight on the way to this floor's boss room and walks in.
async function walkToBoss(page) {
  const g = (f, a) => page.evaluate(f, a);
  const rooms = await g(() => window.__game.run.rooms()), boss = rooms.find((r) => r.type === "boss").id;
  let here = await g(() => window.__game.run.roomId());
  for (const d of path(rooms, here, boss, -1)) {
    if ((await g(() => window.__game.run.state())) === "fight") { await g(() => window.__game.killAll()); await page.waitForFunction(() => window.__game.run.state() === "clear", null, { timeout: 5000 }); }
    if ((await g(() => window.__game.run.state())) === "choose") await page.click("#overlay .card >> nth=-1");
    await page.evaluate(() => document.querySelector("#overlay .dialog[data-kind=intro]") && document.querySelector("#overlay").click());
    assert(await g((dd) => window.__game.run.enterDoor(dd), d), `door ${d} from ${here}`);
    here = rooms[here].doors[d];
    await page.waitForTimeout(120);
  }
  await page.waitForFunction(() => window.__game.run.state() === "boss", null, { timeout: 5000 });
}

const scenarios = {
  // Fullscreen: a menu button enters it where the browser allows (or explains Add to Home Screen where it doesn't, as
  // on iPhone); the page carries what a home-screen app needs to open without browser bars.
  async fullscreen(page, h) {
    await h.waitReady();
    await page.click(".menu-btn");
    await page.click("#menu button[data-fs]");
    await page.waitForTimeout(400);
    const st = await page.evaluate(() => ({ fs: !!document.fullscreenElement, toast: document.querySelector(".toast")?.textContent ?? "" }));
    console.log("fullscreen", JSON.stringify(st));
    assert(st.fs || /Home Screen/.test(st.toast), "the button enters fullscreen or explains how");
    const app = await page.evaluate(async () => {
      const link = document.querySelector("link[rel=manifest]"), m = link && await (await fetch(link.href)).json();
      const icons = m ? await Promise.all(m.icons.map(async (i) => (await fetch(new URL(i.src, link.href))).status)) : [];
      const touch = document.querySelector("link[rel=apple-touch-icon]");
      return { display: m?.display, orientation: m?.orientation, icons, apple: document.querySelector("meta[name=apple-mobile-web-app-capable]")?.content,
        touch: touch ? (await fetch(touch.href)).status : 0 };
    });
    console.log("app", JSON.stringify(app));
    assert(app.display === "fullscreen" && app.orientation === "landscape" && app.icons.length >= 2 && app.icons.every((c) => c === 200), "a fullscreen landscape app with icons");
    assert(app.apple === "yes" && app.touch === 200, "iPhone home-screen app tags and icon");
  },
  // Archers and gargoyles reach a hero in the air: the archer aims at it mid-jump, the gargoyle swoops to its height.
  async airborne(page, h) {
    await h.waitReady();
    const g = (f, a) => page.evaluate(f, a);
    // Double jump, then release the attacker; the first hit must land while the hero is well off the floor.
    const hitInAir = async (kind, x, z) => {
      await g(([k, xx, zz]) => { const G = window.__game; G.clearAll(); G.placeHero(0, 0, 0); G.spawnAt(k, xx, zz); }, [kind, x, z]);
      await page.waitForTimeout(1300); // past any hurt i-frames
      const hp0 = (await g(() => window.__game.hero())).hp;
      await page.keyboard.press("Space");
      await page.waitForFunction(() => window.__game.hero.anim.vy < 0.3 && window.__game.hero().y > 1, null, { timeout: 5000 });
      await page.keyboard.press("Space"); // Rift Wings: up again
      await page.waitForFunction(() => window.__game.hero().y > 1.6, null, { timeout: 5000 });
      await g((k) => { window.__game.wake(); window.__game.prime(k); }, kind);
      for (let i = 0; i < 80; i++) {
        const me = await g(() => window.__game.hero());
        if (me.hp < hp0) return me.y;
        if (me.y === 0) break;
        await page.waitForTimeout(15);
      }
      return null;
    };
    await g(() => { const G = window.__game; G.startRunWith(["rift_wings"]); G.godMode(false); });
    await page.waitForTimeout(400);
    const ya = await hitInAir("archer", 0, 3.5);
    console.log("archer hit at", ya);
    assert(ya !== null && ya > 1.2, `an archer's arrow hits the hero mid-air (at ${ya})`);
    await page.waitForFunction(() => window.__game.hero().y === 0, null, { timeout: 5000 });
    const yg = await hitInAir("gargoyle", 0, 2.5);
    console.log("gargoyle hit at", yg);
    assert(yg !== null && yg > 1.0, `a gargoyle's swoop hits the hero mid-air (at ${yg})`);
  },
  // The Deep Maw: safe while burrowed; erupts under the hero after a ring (hits a standing hero); hittable while up;
  // dives and sends a shockwave ring along the floor; calls bats at half health; its death opens the rift.
  async maw(page, h) {
    await h.waitReady();
    const g = (f, a) => page.evaluate(f, a);
    const maw = () => g(() => window.__game.enemies().find((e) => e.kind === "deep_maw"));
    const st = (s, t = 12000) => page.waitForFunction((x) => window.__game.enemyState("deep_maw") === x, s, { timeout: t });
    await g(() => { const G = window.__game; G.clearAll(); G.placeHero(0, 0, 0); G.godMode(false); G.spawn("deep_maw", 1); });
    const m0 = await maw();
    assert(m0 && m0.hp === m0.maxHp && m0.maxHp >= 450, `the Maw spawns (${JSON.stringify(m0)})`);
    // Burrowed: a swing over it does nothing.
    await g(([x, z]) => window.__game.placeHero(x, z - 1.5, 0), [m0.x, m0.z]);
    await page.mouse.move(448, 120); await page.mouse.down(); await page.waitForTimeout(150); await page.mouse.up(); await page.waitForTimeout(400);
    assert((await maw()).hp === m0.maxHp, "untouchable while burrowed");
    await g(() => window.__game.placeHero(0, 0, 0));
    const hp0 = (await g(() => window.__game.hero())).hp;
    await st("windup");
    await h.shot("maw-warn");
    await st("draw", 4000); // up, rearing back to spit
    const hp1 = (await g(() => window.__game.hero())).hp;
    assert(hp1 < hp0, `the eruption hits a standing hero (${hp0} -> ${hp1})`);
    // At range it rears back, then spits its crown's 5 gems (twice while up, so count the first fan).
    await g(([x, z]) => window.__game.placeHero(x, z - 5, 0), [(await maw()).x, (await maw()).z]);
    await page.waitForTimeout(300);
    await h.shot("maw-up");
    const shards = await (await page.waitForFunction(() => window.__game.projectilesActive() || null, null, { timeout: 5000 })).jsonValue(); // counted as they leave
    assert(shards === 5, `the Maw spits 5 gems (${shards})`);
    const up = await maw();
    await g(([x, z]) => window.__game.placeHero(x, z - 1.8, 0), [up.x, up.z]);
    await page.mouse.down(); await page.waitForTimeout(150); await page.mouse.up(); await page.waitForTimeout(400);
    assert((await maw()).hp < up.hp, "hittable while up (its crown turns most of it)");
    await g(() => window.__game.godMode(true)); // it bites whoever stays this close
    await page.waitForTimeout(1200); // hurt i-frames over
    const hpD = (await g(() => window.__game.hero())).hp;
    await st("swoop", 8000);
    await g(() => window.__game.godMode(false));
    await h.shot("maw-dive");
    await st("sweep", 5000);
    await page.waitForTimeout(250);
    await h.shot("maw-ring");
    assert((await g(() => window.__game.hero())).hp < hpD, "the dive's shockwave hits a standing hero");
    // Then it's stuck, head in the floor: a window to punish it.
    await st("recover", 6000);
    const stuck = await maw();
    await g(([x, z]) => window.__game.placeHero(x, z - 1.8, 0), [stuck.x, stuck.z]);
    await page.mouse.down(); await page.waitForTimeout(150); await page.mouse.up(); await page.waitForTimeout(400);
    assert((await maw()).hp < stuck.hp, "hittable while stuck after the dive");
    await st("move", 6000);
    console.log("calls", (await h.info()).calls);
    assert((await h.info()).calls <= 150, "within the draw budget");
    // Half health: bats.
    await g(() => { const G = window.__game; G.godMode(true); const m = G.enemies().find((e) => e.kind === "deep_maw"); G.setEnemyHp("deep_maw", Math.floor(m.maxHp / 2) + 2); });
    await st("recover", 15000);
    const u2 = await maw();
    await g(([x, z]) => window.__game.placeHero(x, z - 1.8, 0), [u2.x, u2.z]);
    await page.mouse.down(); await page.waitForTimeout(150); await page.mouse.up();
    await page.waitForFunction(() => window.__game.enemies().filter((e) => e.kind === "bat").length >= 3, null, { timeout: 4000 });
    // In its face it doesn't spit at all: going in to hit it is safe from shards.
    await page.waitForTimeout(1200);
    assert((await g(() => window.__game.projectilesActive())) === 0, "no spit at point blank");
    // Its death: the rift (the Hollow Deep is the first world here).
    await g(() => window.__game.killAll());
    await page.waitForFunction(() => window.__game.run.riftOpen(), null, { timeout: 5000 });
  },
  // The newer perks and boons in play, and the Rift Wings: Leech Thread feeds on the defeated, Iron Skin takes the
  // first hit of a room, Spite and Meteor Fall burst around the hero, Reaper chains a kill, Overcharge holds a second charge.
  async perks2(page, h) {
    await h.waitReady();
    const g = (f, a) => page.evaluate(f, a), me = () => g(() => window.__game.hero());
    const hpOf = () => g(() => window.__game.enemies().filter((e) => e.hp > 0).map((e) => e.hp));
    const base = { leechKills: 0, ironSkin: false, spiteDmg: 0, meteorDmg: 0, reaperDmg: 0, overcharge: false, jumps: 1 };
    const fresh = (stats) => g((st) => { const G = window.__game; G.clearAll(); G.godMode(false); for (const [k, v] of Object.entries(st)) G.setStat(k, v); G.placeHero(0, 0, 0); }, { ...base, ...stats });
    const swing = async () => { await page.mouse.down(); await page.waitForTimeout(120); await page.mouse.up(); await page.waitForTimeout(450); };
    await page.mouse.move(448, 120);

    // Leech Thread: every 3rd enemy defeated here gives back half a heart.
    await fresh({ leechKills: 3 });
    await g(() => { const G = window.__game; G.hurt(30); for (const x of [-0.7, 0, 0.7]) G.spawnAt("knight", x, 1.2, null, 0.1); });
    const hp0 = (await me()).hp;
    await swing();
    await page.waitForTimeout(200);
    const hp1 = (await me()).hp;
    assert(hp1 === hp0 + 10, `Leech Thread gives half a heart back (${hp0} -> ${hp1})`);
    await h.shot("perks-leech");
    await page.waitForTimeout(800); // the last hit's mercy

    // Iron Skin: the first hit in a room does nothing, the second lands; a new room brings it back.
    await fresh({ ironSkin: true });
    const i0 = (await me()).hp;
    await g(() => window.__game.hurt(10));
    const i1 = (await me()).hp;
    await g(() => window.__game.hurt(10));
    const i2 = (await me()).hp;
    await page.waitForTimeout(800);
    await g(() => { window.__game.placeHero(0, 0, 0); window.__game.hurt(10); });
    const i3 = (await me()).hp;
    assert(i1 === i0 && i2 === i0 - 10 && i3 === i2, `Iron Skin once per room (${i0} ${i1} ${i2} ${i3})`);

    // Spite: getting hit bursts 15 into a knight 2 m away.
    await fresh({ spiteDmg: 15 });
    await g(() => { window.__game.spawnAt("knight", 0, 2); window.__game.hurt(5); });
    await page.waitForTimeout(200);
    assert((await hpOf())[0] === 25, `Spite hits nearby enemies (${await hpOf()})`);

    // Meteor Fall: landing from a jump deals 20 to a knight 1.5 m away, and nothing to a gargoyle in the air.
    await fresh({ meteorDmg: 20 });
    await g(() => { window.__game.spawnAt("knight", 1.5, 0); window.__game.spawnAt("gargoyle", -1.5, 0); });
    await page.keyboard.press("Space");
    await page.waitForFunction(() => window.__game.hero().y > 0.6, null, { timeout: 5000 });
    await page.waitForFunction(() => window.__game.hero().y === 0, null, { timeout: 5000 });
    await page.waitForTimeout(150);
    assert((await hpOf()).join() === "20,25", `Meteor Fall hits the knight on landing, not the flier (${await hpOf()})`);

    // Reaper: a kill bursts 10 into a knight 1.9 m behind it, out of the swing's reach.
    await fresh({ reaperDmg: 10 });
    await g(() => { const G = window.__game; G.spawnAt("knight", 0, 1.2); G.spawnAt("knight", 0, 3.1); G.setEnemyHp("knight", 5); });
    await swing();
    const left = await hpOf();
    assert(left.length === 1 && left[0] === 30, `Reaper's burst hits the next knight (${left})`);

    // Overcharge: a second charge, for no health.
    await fresh({ overcharge: true });
    const o0 = (await me()).hp;
    const press = async () => { await page.mouse.down({ button: "right" }); await page.waitForTimeout(80); await page.mouse.up({ button: "right" }); await page.waitForTimeout(900); };
    await press();
    assert((await me()).skillCd === 0, "one charge left");
    await press();
    assert((await me()).skillCd > 2 && (await me()).hp === o0, `both spent, no health lost: ${JSON.stringify(await me())}`);
    await fresh({ overcharge: false });

    // Fliers: a hovering gargoyle is above a ground slash; a jump's air slash reaches it.
    await fresh({});
    await g(() => window.__game.spawnAt("gargoyle", 0, 1.3));
    await swing();
    assert((await hpOf())[0] === 25, `a ground slash passes under a hovering gargoyle (${await hpOf()})`);
    await page.keyboard.press("Space");
    await page.waitForFunction(() => window.__game.hero().y > 0.7, null, { timeout: 5000 });
    await swing();
    assert((await hpOf())[0] < 25, `an air slash hits it (${await hpOf()})`);
    await page.waitForFunction(() => window.__game.hero().y === 0, null, { timeout: 5000 });

    // Rift Wings: no wings on the first jump; they unfold on the mid-air jump and are gone after landing.
    await fresh({ jumps: 2 });
    await page.keyboard.press("Space");
    await page.waitForFunction(() => window.__game.hero().y > 0.6, null, { timeout: 5000 });
    assert(!(await g(() => window.__game.wings().visible)), "no wings on the first jump");
    await page.keyboard.press("Space");
    await page.waitForFunction(() => window.__game.wings().visible, null, { timeout: 1000 });
    await page.waitForTimeout(60);
    await h.shot("rift-wings");
    await page.waitForFunction(() => window.__game.hero().y === 0, null, { timeout: 5000 });
    assert(!(await g(() => window.__game.wings().visible)), "the wings are gone after landing");
  },
  // The Hollow Deep's enemies: a Burrower is safe underground, warns with a ring, erupts (a jump clears it) and can
  // be hit only while up; a Shardling throws 3 shards; one bat slot is 3 bats; a full crowd stays in budget.
  async "caves-enemies"(page, h) {
    await h.waitReady();
    const g = (f, a) => page.evaluate(f, a);
    const one = (kind) => g((k) => window.__game.enemies().find((e) => e.kind === k), kind);
    await g(() => { const G = window.__game; G.clearAll(); G.placeHero(0, 0, 0); G.godMode(false); });
    await page.waitForTimeout(300);
    // Underground: a swing right over it does nothing.
    await g(() => window.__game.spawnAt("burrower", 0, 1.3));
    await page.mouse.move(448, 120); await page.mouse.down(); await page.waitForTimeout(150); await page.mouse.up(); await page.waitForTimeout(500);
    const b0 = await one("burrower");
    assert(b0.hp === b0.maxHp, `untouchable underground (${b0.hp}/${b0.maxHp})`);
    // Live: it warns (windup) under the hero, erupts, hits a standing hero.
    await g(() => { const G = window.__game; G.clearAll(); G.placeHero(0, 0, 0); G.spawn("burrower", 1); });
    const hp0 = (await g(() => window.__game.hero())).hp;
    await page.waitForFunction(() => window.__game.enemyState("burrower") === "windup", null, { timeout: 8000 });
    await h.shot("burrower-warn");
    await page.waitForFunction(() => window.__game.enemyState("burrower") === "recover", null, { timeout: 4000 });
    const hp1 = (await g(() => window.__game.hero())).hp;
    assert(hp1 < hp0, `the eruption hits a standing hero (${hp0} -> ${hp1})`);
    assert((await g(() => window.__game.sounds())).includes("rumble"), "the eruption rumbles (the cave's own sound)");
    // Up: now it can be hit.
    const bu = await one("burrower");
    await g(([x, z]) => window.__game.placeHero(x, z - 1.2, 0), [bu.x, bu.z]);
    await page.mouse.down(); await page.waitForTimeout(150); await page.mouse.up(); await page.waitForTimeout(400);
    assert((await one("burrower"))?.hp < bu.maxHp ?? true, "hit while up");
    // A jump over the next eruption.
    await page.waitForTimeout(1300); // past the hurt i-frames
    await page.waitForFunction(() => window.__game.enemyState("burrower") === "windup", null, { timeout: 8000 });
    const hp2 = (await g(() => window.__game.hero())).hp;
    await page.waitForFunction(() => window.__game.enemyProgress("burrower") > 0.55, null, { timeout: 4000 });
    await page.keyboard.press("Space");
    await page.waitForFunction(() => window.__game.enemyState("burrower") === "recover", null, { timeout: 4000 });
    assert((await g(() => window.__game.hero())).hp === hp2, "a jump clears the eruption");
    // Shardling: a volley of 3.
    await g(() => { const G = window.__game; G.clearAll(); G.godMode(true); G.placeHero(0, 0, 0); G.spawn("shardling", 1); });
    await page.waitForFunction(() => window.__game.projectilesActive() >= 3, null, { timeout: 8000 });
    await h.shot("shardling-volley");
    // Bats: one slot is three.
    await g(() => { const G = window.__game; G.clearAll(); G.spawn("bat", 1); });
    assert((await g(() => window.__game.enemies().filter((e) => e.kind === "bat").length)) === 3, "one bat slot makes 3 bats");
    await page.waitForTimeout(600);
    await h.shot("bats");
    // Budget: six slots of each.
    await g(() => { const G = window.__game; G.clearAll(); G.spawnTest("burrower", 6); G.spawnTest("shardling", 6); G.spawnTest("bat", 18); });
    await page.waitForTimeout(500);
    const calls = (await h.info()).calls;
    assert(calls <= 150, `calls ${calls} <= 150`);
  },
  // A chained run: Medieval's boss opens a rift; crossing heals, keeps perks, Motes and the price climb,
  // rolls new offers and makes the Hollow Deep harder; its boss wins the run and pays tokens for both worlds.
  // Then a new run leaves no trace of the cave (fog, programs).
  async chain(page, h) {
    await h.waitReady();
    const g = (f, a) => page.evaluate(f, a);
    await g(() => window.__game.godMode(true));
    const toBoss = () => walkToBoss(page);
    assert((await g(() => window.__game.world())) === "medieval", "?world=medieval leads");
    await toBoss();
    await g(() => { const G = window.__game; G.giveMotes(40); G.run.buy(0); });
    const before = await g(() => ({ perks: window.__game.run.perks(), bought: window.__game.run.perksBought(), offers: window.__game.run.offers() }));
    await g(() => window.__game.placeHero(0, 0, 0)); // standing where the rift will open
    await g(() => window.__game.killAll());
    await page.waitForFunction(() => window.__game.run.riftOpen(), null, { timeout: 5000 });
    assert((await g(() => window.__game.run.state())) !== "victory", "not the last world: no win yet");
    // The boss's reward: a screen with 3 free perks pops up at once; the pick is granted.
    const count = (pk) => Object.values(pk).reduce((a, b) => a + b, 0);
    await page.waitForSelector("#overlay .dialog[data-kind=reward] .card", { timeout: 5000 });
    const cards = await g(() => [...document.querySelectorAll("#overlay .dialog[data-kind=reward] .card strong")].map((c) => c.textContent));
    assert(cards.length === 3 && new Set(cards).size === 3, `3 different perks to choose from: ${cards}`);
    await h.shot("boss-reward");
    await page.click("#overlay .dialog[data-kind=reward] .card >> nth=1");
    const rewarded = await g(() => window.__game.run.perks());
    assert(count(rewarded) === count(before.perks) + 1, `the picked perk is granted: ${JSON.stringify({ before: before.perks, rewarded })}`);
    before.perks = rewarded; // the crossing keeps what the boss gave
    // Then a perk to favor, out of all this hero can be offered.
    await page.waitForSelector("#overlay .dialog[data-kind=favor] button[data-id=ward]", { timeout: 5000 });
    await h.shot("boss-favor");
    const fit = await g(() => { const r = document.querySelector("#overlay .dialog[data-kind=favor]").getBoundingClientRect(); return [r.top, r.bottom, innerHeight]; });
    assert(fit[0] >= 0 && fit[1] <= fit[2], `the favor screen fits: ${fit}`);
    await page.click("#overlay .dialog[data-kind=favor] button[data-id=ward]");
    assert(JSON.stringify(await g(() => window.__game.run.favor())) === '{"ward":1}', "the perk is favored");
    const motes0 = await g(() => window.__game.run.motes());
    assert(motes0 > 0, "Motes to carry");
    await g(() => { const G = window.__game; G.godMode(false); G.hurt(30); G.godMode(true); });
    await page.waitForTimeout(500);
    assert((await g(() => window.__game.world())) === "medieval", "standing in the rift as it opens doesn't cross: walk in");
    await h.shot("chain-rift");
    await g(() => window.__game.placeHero(5, 0, 0));
    await page.waitForTimeout(300);
    await g(() => window.__game.placeHero(0, 0.4, 0));
    await page.waitForFunction(() => window.__game.world() === "caves", null, { timeout: 5000 }).catch(async (e) => {
      console.log("DEBUG", JSON.stringify(await g(() => ({ world: window.__game.world(), runWorld: window.__game.runWorld(), paused: window.__game.paused(), hero: window.__game.hero(), rift: window.__game.run.riftOpen(), state: window.__game.run.state(), w: window.__game.run.worldIndex(), dlg: document.querySelector("#overlay .dialog")?.dataset.kind }))));
      throw e;
    });
    const after = await g(() => ({ hero: window.__game.hero(), max: window.__game.stats().maxHp, motes: window.__game.run.motes(), perks: window.__game.run.perks(),
      bought: window.__game.run.perksBought(), offers: window.__game.run.offers(), w: window.__game.run.worldIndex(), intro: !!document.querySelector("#overlay .dialog[data-kind=intro]") }));
    console.log("crossed", JSON.stringify({ before, after }));
    assert(after.w === 1 && after.intro, "world 2 with its intro");
    assert(after.hero.hp === after.max, "fully healed");
    assert(after.motes === motes0, `the wallet crosses too: ${before.motes} -> ${after.motes}`);
    assert(JSON.stringify(after.perks) === JSON.stringify(before.perks) && after.bought === before.bought, "perks and the price climb kept");
    const fight = await g(async () => { // the first fight of world 2
      const G = window.__game, R = G.run, { ENEMIES } = await import("/src/core/combat.js"), rooms = R.rooms();
      const [d] = Object.entries(rooms[R.roomId()].doors).find(([, n]) => rooms[n].type === "combat");
      document.querySelector("#overlay .dialog[data-kind=intro]") && document.querySelector("#overlay").click();
      return { entered: R.enterDoor(d), hp: G.enemies().map((e) => [e.maxHp, Math.round(ENEMIES[e.kind].hp * 1.25)]) };
    });
    assert(fight.entered && fight.hp.length > 0 && fight.hp.every(([got, want]) => got === want || Math.abs(got - want * 1.7) <= 1), `world 2 enemies have 1.25x health (an elite 1.7x that): ${JSON.stringify(fight)}`);
    const tokens0 = await g(() => window.__game.save().tokens);
    for (const next of [2, 3, 4]) { // the second to fourth bosses, a rift each, then the fifth world's
      await toBoss();
      await g(() => { window.__game.placeHero(0, -3, 0); window.__game.killAll(); });
      await page.waitForFunction(() => window.__game.run.riftOpen(), null, { timeout: 5000 });
      await page.click("#overlay .dialog[data-kind=reward] .card >> nth=0");
      await page.click("#overlay .dialog[data-kind=favor] .back"); // skipped
      await page.waitForTimeout(300);
      await g(() => window.__game.placeHero(0, 0.4, 0));
      await page.waitForFunction((n) => window.__game.run.worldIndex() === n, next, { timeout: 5000 });
    }
    assert((await g(() => window.__game.world())) === "apocalypse", "Apocalypse is the last world");
    assert((await g(() => window.__game.music())) === "apocalypse", "each world has its own music");
    await toBoss();
    await g(() => window.__game.killAll());
    await page.waitForFunction(() => window.__game.run.state() === "victory", null, { timeout: 5000 });
    await page.waitForSelector("#overlay .dialog[data-kind=end]");
    const cleared = await g(() => window.__game.run.cleared()), tokens1 = await g(() => window.__game.save().tokens);
    assert(tokens1 - tokens0 === cleared + 25 + 3, `tokens ${tokens1 - tokens0} = rooms ${cleared} + 5 bosses + win`);
    await page.click("#overlay .card");
    await page.waitForFunction(() => window.__game.state() === "hub");
    assert((await g(() => window.__game.music())) === "hub", "and so does the lobby");
    const progs = [];
    for (let k = 0; k < 2; k++) {
      await g(() => window.__game.startRunWith([]));
      await page.waitForTimeout(500);
      progs.push(await g(() => window.__game.programs()));
      assert((await g(() => window.__game.world())) === "medieval" && (await g(() => window.__game.fogHex())) === (await g(async () => (await import("/src/render/styles.js")).STYLES.medieval.fog)), "a new run is back in the keep's fog");
    }
    assert(progs[1] === progs[0], `programs stable across runs: ${progs}`);
  },
  // The Hollow Deep looks like its own place: cave style and light, 2 point lights per room, tall stalagmites
  // (no jumping over) and low boulders (stand on them), within the draw budget.
  async "caves-look"(page, h) {
    await h.waitReady();
    const g = (f, a) => page.evaluate(f, a);
    assert((await g(() => window.__game.world())) === "caves", "the run starts in the Hollow Deep");
    await page.waitForTimeout(600);
    await h.shot("caves-start");
    const k = await g(() => window.__game.roomKinds());
    console.log("caves start", JSON.stringify(k));
    assert(k.lights === 2, `2 point lights (${k.lights})`);
    const dir = await g(() => { const q = window.__game; return Object.keys(q.run.rooms()[q.run.roomId()].doors)[0]; });
    await g((d) => window.__game.run.enterDoor(d), dir);
    await page.waitForTimeout(600);
    const c = await g(() => window.__game.roomKinds());
    console.log("caves next room", JSON.stringify(c));
    assert(c.lights === 2 && c.tall > 0 && c.low.length > 0 && c.low.every((x) => x > 0.3 && x <= 1.1), `stalagmites and boulders: ${JSON.stringify(c)}`);
    await h.shot("caves-room");
    await g(() => window.__game.camera.preset("top"));
    await page.waitForTimeout(500);
    await h.shot("caves-top");
    const calls = (await h.info()).calls;
    assert(calls <= 150, `calls ${calls} <= 150`);
  },
  // Seeded rooms of every world: the Keep's keep their layout (as many solids as ever), and none is too heavy for a phone.
  async worlds(page, h) {
    await h.waitReady();
    const prints = await page.evaluate(() => Object.fromEntries(["medieval", "caves", "ruin", "neon", "apocalypse"].map((w) => [w, window.__game.roomPrints(w)])));
    console.log("room prints", JSON.stringify(prints));
    assert(JSON.stringify(Object.values(prints.medieval).map(([n]) => n)) === "[12,20,17,17,20]", `Medieval layouts unchanged: ${JSON.stringify(prints.medieval)}`);
    for (const [w, rooms] of Object.entries(prints)) for (const [type, [, , tris]] of Object.entries(rooms)) assert(tris > 0 && tris <= 120000, `${w} ${type}: ${tris} triangles`);
  },
  // Bulwark blocks one hit and comes back after 10 s; Echo Step's ghost draws enemies for 2 s, and a room change clears it.
  async guard(page, h) {
    await h.waitReady();
    const g = (f, a) => page.evaluate(f, a);
    await g(() => { const G = window.__game; G.startRunWith(["bulwark", "echo_step"]); G.clearAll(); G.placeHero(0, 0, 0); });
    await page.waitForTimeout(300);
    const hp0 = (await g(() => window.__game.hero())).hp;
    assert(await g(() => window.__game.shield()), "the shield starts ready");
    await g(() => window.__game.hurt(30));
    assert((await g(() => window.__game.hero())).hp === hp0 && !(await g(() => window.__game.shield())), "the shimmer took the hit");
    await page.waitForTimeout(1200); // past the hurt i-frames
    await g(() => window.__game.hurt(30));
    assert((await g(() => window.__game.hero())).hp === hp0 - 30, "the next hit lands");
    await g(() => window.__game.holdWhen(() => false, 8)); // fast-forward the 10 s recharge
    await page.waitForFunction(() => window.__game.shield(), null, { timeout: 15000 });
    await g(() => window.__game.release());

    await g(() => { const G = window.__game; G.godMode(true); G.clearAll(); G.placeHero(0, 0, Math.PI / 2); G.camera.yaw = 0; G.spawnAt("knight", 5, 3); });
    await g(() => { const e = window.__game.enemies()[0]; return e; });
    await g(() => window.__game.wake()); // the test knight gets its AI back
    await page.keyboard.down("d"); await page.keyboard.press("q"); await page.waitForTimeout(250); await page.keyboard.up("d");
    const d = await g(() => window.__game.decoys());
    assert(d.length === 1 && Math.hypot(d[0][0], d[0][1]) < 0.5, `a ghost at the dash start: ${JSON.stringify(d)}`);
    await page.waitForTimeout(400);
    const k = await g(() => { const G = window.__game, e = G.enemies()[0], me = G.hero(); return { e, me }; });
    const toGhost = Math.atan2(d[0][0] - k.e.x, d[0][1] - k.e.z), toHero = Math.atan2(k.me.x - k.e.x, k.me.z - k.e.z);
    const off = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    console.log("echo", JSON.stringify({ ghost: d[0], knight: k.e, hero: k.me, offGhost: off(k.e.facing, toGhost), offHero: off(k.e.facing, toHero) }));
    assert(off(k.e.facing, toGhost) < 0.35 && off(k.e.facing, toGhost) < off(k.e.facing, toHero), "the knight goes after the ghost");
    await h.shot("echo");
    await page.waitForFunction(() => window.__game.decoys().length === 0, null, { timeout: 10000 }); // gone after 2 s of game time
    await page.waitForTimeout(800); // the 2 s dash charge refills (Echo Step alone: one charge)
    await page.keyboard.down("a"); await page.keyboard.press("q");
    await page.waitForFunction(() => window.__game.decoys().length === 1, null, { timeout: 3000 }); // a new ghost
    await page.keyboard.up("a");
    const dir = await g(() => { const q = window.__game; return Object.keys(q.run.rooms()[q.run.roomId()].doors)[0]; });
    await g((dd) => { window.__game.killAll(); return window.__game.run.enterDoor(dd); }, dir);
    assert((await g(() => window.__game.decoys())).length === 0, "a room change clears ghosts");
  },
  // Seer's Lens: no bars without it; with it, one bar per living enemy (fill = health), inside the draw budget.
  async bars(page, h) {
    await h.waitReady();
    const g = (f, a) => page.evaluate(f, a);
    await g(() => { const G = window.__game; G.godMode(true); G.clearAll(); G.spawnTest("knight", 3); });
    await page.waitForTimeout(300);
    assert((await g(() => window.__game.barsVisible())) === 0, "no lens: no bars");
    await g(() => window.__game.giveItem("seer"));
    await page.waitForTimeout(300);
    assert((await g(() => window.__game.barsVisible())) === 3, "a bar per knight");
    await g(() => window.__game.spawnTest("archer", 30));
    await page.waitForTimeout(400);
    const n = await g(() => window.__game.barsVisible()), calls = (await h.info()).calls;
    console.log("bars", JSON.stringify({ n, calls }));
    assert(n === 33 && calls <= 150, `33 bars (${n}) within 150 calls (${calls})`);
    await g(() => window.__game.setEnemyHp("knight", window.__game.enemies().find((e) => e.kind === "knight").hp / 2));
    await page.waitForTimeout(200);
    const fills = await g(() => window.__game.barFills());
    assert(fills.some((f) => Math.abs(f - 0.5) < 0.02), `a half-health knight shows a half bar: ${fills.slice(0, 4)}`);
    await h.shot("bars");
    await g(() => window.__game.killAll());
    await page.waitForTimeout(800);
    assert((await g(() => window.__game.barsVisible())) === 0, "no enemies: no bars");
  },
  // Jump (Space), over a low block that stops a walk, the air slash (hits a knight ahead), and a rebound jump key.
  async jump(page, h) {
    await h.waitReady();
    const g = (f, a) => page.evaluate(f, a), hero = () => g(() => window.__game.hero());
    const reset = () => g(() => { const G = window.__game; G.placeHero(0, 0, Math.PI); G.camera.yaw = 0; });
    await g(() => { const G = window.__game; G.godMode(true); G.clearAll(); G.addBlock(0, -1.6, 3, 1, 0.6); });
    await reset();
    await page.waitForTimeout(300);
    const air = () => page.waitForFunction(() => window.__game.hero().y > 0.6, null, { timeout: 5000 });
    const landed = () => page.waitForFunction(() => window.__game.hero().y === 0, null, { timeout: 5000 });
    await page.keyboard.press("Space");
    await air();
    await landed(); // up past 0.6 m and back down
    await page.keyboard.down("w"); await page.waitForTimeout(900); await page.keyboard.up("w");
    const walked = await hero();
    assert(walked.z > -1.3, `walking, the block stops the hero (z ${walked.z})`);
    await reset();
    await page.waitForTimeout(100);
    await page.keyboard.down("w"); await page.keyboard.press("Space");
    await page.waitForFunction(() => window.__game.hero().z < -2.3, null, { timeout: 5000 }).catch(() => {});
    await page.keyboard.up("w");
    await landed();
    const over = await hero();
    console.log("over", JSON.stringify({ walked, over }));
    assert(over.z < -2.3 && over.y === 0, `jumping, the hero clears it (z ${over.z})`);

    // Onto the block: standing there is not "in the air", a jump from it works, and walking off drops to the floor.
    await g(() => { const G = window.__game; G.placeHero(0, -0.5, Math.PI); G.camera.yaw = 0; });
    await page.waitForTimeout(100);
    await page.keyboard.down("w"); await page.keyboard.press("Space");
    await page.waitForFunction(() => window.__game.hero().z < -1.45, null, { timeout: 5000 }); // over the block
    await page.keyboard.up("w");
    await page.waitForFunction(() => window.__game.hero().y === 1 && window.__game.hero.anim.air < 0.05, null, { timeout: 5000 });
    await page.waitForTimeout(200);
    await h.shot("jump-on-block");
    const top = await hero();
    console.log("on block", JSON.stringify({ y: top.y, z: top.z, air: await g(() => window.__game.hero.anim.air) }));
    // An archer's arrow reaches a hero standing on the block (it flies over the block, not into it).
    const hpTop = top.hp;
    await g((tz) => { const G = window.__game; G.godMode(false); G.spawnAt("archer", 5.5, tz); G.wake(); G.prime("archer"); }, top.z); // along the block: the arrow must cross over it
    await page.waitForFunction((h0) => window.__game.hero().hp < h0, hpTop, { timeout: 4000 }).catch(() => {});
    const hpHit = (await hero()).hp;
    await g(() => { const G = window.__game; G.godMode(true); G.killAll(); });
    assert(hpHit < hpTop, `an arrow hits a hero standing on a block (${hpTop} -> ${hpHit})`);
    await page.waitForFunction(() => window.__game.hero().y === 1, null, { timeout: 3000 });
    await page.keyboard.press("Space");
    await page.waitForFunction(() => window.__game.hero().y > 1.6, null, { timeout: 5000 }); // a jump from the top
    await page.waitForFunction(() => window.__game.hero().y === 1, null, { timeout: 5000 });
    await page.keyboard.down("w");
    await page.waitForFunction(() => window.__game.hero().z < -2.6, null, { timeout: 5000 });
    await page.keyboard.up("w");
    await landed(); // stepped off the far side

    await g(() => { const G = window.__game; G.placeHero(0, 0, 0); G.spawnAt("knight", 0, 2.2); }); // facing +z, away from the block
    const hp0 = (await g(() => window.__game.enemies()))[0].hp;
    await page.mouse.move(448, 120);
    await page.keyboard.press("Space");
    await air();
    await page.mouse.down(); await page.waitForTimeout(80); await page.mouse.up();
    await page.waitForFunction(() => window.__game.hero.anim.action === "airslash", null, { timeout: 3000 });
    await page.waitForFunction(() => window.__game.hero.anim.p > 0.45, null, { timeout: 3000 });
    await h.shot("jump-attack");
    await landed();
    await page.waitForTimeout(300);
    const hp1 = (await g(() => window.__game.enemies()))[0]?.hp ?? 0;
    console.log("air slash", JSON.stringify({ hp0, hp1 }));
    assert(hp0 - hp1 >= 20, `the air slash hits (${hp0} -> ${hp1})`);

    // An arrow hits a hero on the floor, and flies under one whose feet are above it mid-jump (fired from +z: the block is at -z).
    await g(() => { const G = window.__game; G.killAll(); G.godMode(false); G.placeHero(0, 0, 0); });
    await page.waitForTimeout(800);
    const hpA = (await hero()).hp;
    await g(() => window.__game.fireArrow(0, 3, 0, -1));
    await page.waitForFunction(() => window.__game.projectilesActive() === 0, null, { timeout: 5000 });
    const hpB = (await hero()).hp;
    assert(hpB < hpA, `a grounded hero is hit (${hpA} -> ${hpB})`);
    await page.waitForTimeout(1200); // past the hurt i-frames
    await page.keyboard.press("Space");
    await page.waitForFunction(() => window.__game.hero().y > 1.3, null, { timeout: 5000 });
    await g(() => window.__game.fireArrow(0, 1.8, 0, -1));
    await page.waitForFunction(() => window.__game.projectilesActive() === 0, null, { timeout: 5000 });
    assert((await hero()).hp === hpB, "the arrow flew under the jump");
    await g(() => window.__game.godMode(true));

    await g(async () => { const { DEFAULT_KEYS } = await import("/src/core/keys.js"); window.__game.setSetting("keys", { ...DEFAULT_KEYS, jump: "e", shop: " " }); });
    await reset();
    await page.waitForTimeout(100);
    await page.keyboard.press("e");
    await air(); // the rebound key jumps
  },
  // Co-op over BroadcastChannel: a host page and a guest page in one browser. Lobby through the real UI, then a
  // shared run: health scaling, the guest's own movement, downed and revive, a door, and the host leaving.
  async coop(page, h) {
    const g = await page.context().newPage(), gErrs = [];
    g.on("pageerror", (e) => gErrs.push("guest pageerror: " + e));
    g.on("console", (m) => m.type() === "error" && gErrs.push("guest console: " + m.text()));
    await g.goto(page.url());
    for (const p of [page, g]) {
      await p.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 });
      await p.click("#overlay");
      await p.waitForFunction(() => window.__game.state() === "hub");
    }
    await page.click(".hub-btn.coop");
    await page.click("#overlay button:has-text(\"Create a game\")");
    await page.waitForFunction(() => window.__game.coop.net()?.code);
    const code = await page.evaluate(() => window.__game.coop.net().code);
    await g.click(".hub-btn.coop");
    // Typed with real key presses: B, Q and Space are game keys on PC, but not while typing a code.
    await g.click(".code-in");
    await g.keyboard.type("bq q");
    assert((await g.inputValue(".code-in")) === "bq q", `the code box takes every key: "${await g.inputValue(".code-in")}"`);
    await g.fill(".code-in", "zz9q"); // no such game
    await g.click("#overlay button:has-text(\"Join\")");
    await g.waitForFunction(() => window.__game.coop.status() === "No game with that code.", null, { timeout: 5000 });
    await g.fill(".code-in", code.toLowerCase()); // typed in lower case
    await g.click("#overlay button:has-text(\"Join\")");
    await page.waitForFunction(() => window.__game.coop.net().players === 2);
    await g.waitForFunction(() => window.__game.coop.net()?.players === 2);
    await h.shot("coop-lobby");
    for (const p of [page, g]) await p.click("#overlay button:has-text(\"Done\")");
    await g.click(".hub-btn.enter");
    assert(await g.evaluate(() => window.__game.state()) === "hub", "only the host can enter the rift");
    const hubRow = await page.evaluate(() => [...document.querySelectorAll(".hub-btn:not(.name):not(.endless)")].map((b) => b.getBoundingClientRect()).sort((a, b) => a.left - b.left).map((r) => [r.left, r.right]));
    assert(hubRow.every(([l], i) => !i || l >= hubRow[i - 1][1]), `the base's buttons don't overlap: ${JSON.stringify(hubRow)}`);
    await g.click(".hub-btn.keeper"); // the guest is still picking boons when the host starts

    await page.click(".hub-btn.enter");
    await page.waitForFunction(() => window.__game.state() === "run");
    await g.waitForFunction(() => window.__game.coop.mirror()?.room >= 0, null, { timeout: 10000 });
    assert((await g.evaluate(() => document.getElementById("hud").dataset.mode)) === "run", "the guest's base menu is gone once the run starts");
    const gid = await g.evaluate(() => window.__game.coop.net().you);
    // Enemies the host spawns show up for the guest (health per player in the room: tests/coopRooms.test.js).
    await page.evaluate(() => window.__game.spawn("knight", 2));
    await g.waitForFunction(() => window.__game.enemies().length === 2, null, { timeout: 5000 });
    await page.evaluate(() => window.__game.killAll());
    await g.waitForFunction(() => window.__game.enemies().length === 0, null, { timeout: 5000 });

    // The guest's stick moves its hero at once, and the host's copy follows.
    const p0 = await page.evaluate((id) => window.__game.coop.players().find((p) => p.id === id), gid);
    await g.evaluate(() => { const q = window.__game; q.simulateTouch("start", 1, 150, 300); q.simulateTouch("move", 1, 150, 240); });
    await g.waitForTimeout(900);
    await g.evaluate(() => window.__game.simulateTouch("end", 1));
    await g.waitForTimeout(500);
    const p1 = await page.evaluate((id) => window.__game.coop.players().find((p) => p.id === id), gid);
    const mine = await g.evaluate(() => window.__game.hero());
    console.log("guest moved", JSON.stringify({ p0, p1, mine }));
    assert(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 1, "the host saw the guest move");
    assert(Math.hypot(p1.x - mine.x, p1.z - mine.z) < 0.8, "guest and host agree where the guest is");
    // Each sees the other's hero run and swing, not glide in one pose.
    const mate = (pg) => pg.evaluate(() => window.__game.coop.mates()[0]);
    const seen = async (pg, want, what) => pg.waitForFunction((w) => { const q = window.__game.coop.mates()[0]; return q && (w === "run" ? q.speed > 0.4 && Math.abs(q.thigh) > 0.15 : q.action === w && q.p > 0.1); }, want, { timeout: 4000, polling: 16 })
      .catch(async () => assert(false, `${what} (${JSON.stringify(await mate(pg))})`));
    await Promise.all([seen(page, "run", "the host sees the guest run"), g.evaluate(async () => { const q = window.__game; q.simulateTouch("start", 1, 150, 300); q.simulateTouch("move", 1, 150, 360); await new Promise((r) => setTimeout(r, 900)); q.simulateTouch("end", 1); })]);
    const attack = (pg, on) => pg.evaluate((on) => { const q = window.__game, b = q.buttons().find((x) => x.id === "attack"); q.simulateTouch(on ? "start" : "end", 2, b.x, b.y); }, on);
    await attack(g, true);
    await seen(page, "swing", "the host sees the guest swing");
    await attack(g, false);
    await attack(page, true);
    await seen(g, "swing", "the guest sees the host swing");
    await attack(page, false);
    // The host walks too: the stale-guest check must leave its own stick and keys alone.
    const hw0 = await page.evaluate(() => window.__game.hero());
    await page.bringToFront();
    await page.keyboard.down("d"); await page.waitForTimeout(500);
    const hw1 = await page.evaluate(() => window.__game.hero());
    await page.keyboard.up("d");
    assert(Math.hypot(hw1.x - hw0.x, hw1.z - hw0.z) > 0.8, `the host can move in co-op (${JSON.stringify([hw0, hw1])})`);
    await h.shot("coop-host");
    await g.screenshot({ path: "test-results/coop-guest.png" });
    const calls = (await h.info()).calls;
    assert(calls <= 150, `host calls ${calls} <= 150`);

    // Downed: a teammate standing close for 2 s revives them.
    await page.evaluate((id) => window.__game.coop.hurt(id, 9999), gid);
    await g.waitForFunction(() => window.__game.coop.mirror().dead, null, { timeout: 5000 });
    await g.screenshot({ path: "test-results/coop-downed.png" });
    await page.waitForFunction(() => window.__game.coop.mates()[0].deathP === 1, null, { timeout: 5000 }); // the host sees the guest collapse
    await page.evaluate((id) => { const p = window.__game.coop.players().find((q) => q.id === id); window.__game.placeHero(p.x + 0.9, p.z); }, gid);
    await page.waitForFunction((id) => !window.__game.coop.players().find((p) => p.id === id).dead, gid, { timeout: 10000 });
    await g.waitForFunction(() => !window.__game.coop.mirror().dead, null, { timeout: 5000 });

    // Through a door: only the host moves; the guest stays until it walks through too (into the fight, shut in).
    const startRoom = await page.evaluate(() => window.__game.run.roomId());
    const dir = await page.evaluate(() => { const q = window.__game; return Object.keys(q.run.rooms()[q.run.roomId()].doors)[0]; });
    assert(await page.evaluate((d) => window.__game.run.enterDoor(d), dir), "the start room's door opens");
    const roomId = await page.evaluate(() => window.__game.run.roomId());
    await page.waitForTimeout(400);
    assert((await g.evaluate(() => window.__game.coop.mirror().room)) === startRoom, "the guest is not pulled along");
    assert(await page.evaluate(([id, d]) => window.__game.coop.enterDoor(id, d), [gid, dir]), "the guest follows through the same door");
    await g.waitForFunction((r) => window.__game.coop.mirror().room === r, roomId, { timeout: 5000 });
    await page.waitForTimeout(600);
    const [nh, ng] = [await page.evaluate(() => window.__game.enemies().length), await g.evaluate(() => window.__game.enemies().length)];
    console.log("next room", JSON.stringify({ roomId, host: nh, guest: ng }));
    assert(nh === ng, `guest shows the host's ${nh} enemies (${ng})`);

    // A guest's own hit shows its damage number at once (from the guest's swing; the host's copy is skipped).
    const me1 = await g.evaluate(() => window.__game.hero());
    await page.evaluate(() => window.__game.killAll());
    await page.waitForFunction(() => window.__game.run.state() !== "fight", null, { timeout: 5000 });
    await page.evaluate(([x, z, f]) => window.__game.spawnAt("knight", x + Math.sin(f) * 1.3, z + Math.cos(f) * 1.3), [me1.x, me1.z, me1.facing]);
    // Wait until the guest's copy of the knight has eased into place beside it, so the swing can't miss.
    await g.waitForFunction((d) => { const q = window.__game, e = q.enemies()[0], me = q.hero(); return e && Math.abs(Math.hypot(e.x - me.x, e.z - me.z) - d) < 0.15; }, 1.3, { timeout: 5000 });
    await g.mouse.move(448, 120); await g.mouse.down(); await g.waitForTimeout(120); await g.mouse.up();
    await g.waitForFunction(() => window.__game.fxActive().numbers > 0, null, { timeout: 1500 });
    // Only the guest's own hits draw local feedback: a hit with no hero behind it (a fire strip, a burn) is the host's to show.
    // A burrower above ground is a target on a guest too (its immunity follows the host's, from the snapshot).
    await page.evaluate(() => window.__game.spawnAt("burrower", 3, 0));
    await g.waitForFunction(() => window.__game.enemies().some((e) => e.kind === "burrower"), null, { timeout: 5000 });
    await g.waitForTimeout(300);
    assert((await g.evaluate(() => window.__game.enemyImmune("burrower"))) === false, "a surfaced burrower is targetable on a guest");
    await page.evaluate(() => window.__game.killAll());
    await g.waitForFunction(() => !window.__game.enemies().some((e) => e.kind === "burrower"), null, { timeout: 5000 });
    await page.evaluate(([x, z, f]) => window.__game.spawnAt("knight", x + Math.sin(f) * 1.3, z + Math.cos(f) * 1.3), [me1.x, me1.z, me1.facing]);
    await g.waitForFunction(() => window.__game.enemies().length === 1, null, { timeout: 5000 });
    const local = await g.evaluate(() => window.__game.puppetHits());
    assert(local.own > 0 && local.other === 0, `local feedback only for the guest's own hits: ${JSON.stringify(local)}`);
    await page.evaluate(() => window.__game.killAll());

    // Bulwark on a guest: the host absorbs the hit, and the guest's own shimmer breaks too.
    await page.evaluate((id) => window.__game.coop.setStat(id, "bulwark", true), gid);
    await g.evaluate(() => window.__game.setStat("bulwark", true));
    await g.waitForTimeout(300);
    assert(await g.evaluate(() => window.__game.shield()), "the guest's shimmer is up");
    const hpB = await page.evaluate((id) => window.__game.coop.players().find((p) => p.id === id).hp, gid);
    await page.evaluate((id) => window.__game.coop.hurt(id, 30), gid);
    assert((await page.evaluate((id) => window.__game.coop.players().find((p) => p.id === id).hp, gid)) === hpB, "the host's Bulwark absorbed it");
    await g.waitForFunction(() => !window.__game.shield(), null, { timeout: 3000 });

    // The team walks to the shrine: each player gets their own altar, the world doesn't pause, a guest pays once.
    const rooms = await page.evaluate(() => window.__game.run.rooms()), bossId = rooms.find((r) => r.type === "boss").id;
    const walkTo = async (type) => {
      const target = rooms.find((r) => r.type === type).id;
      let here = await page.evaluate(() => window.__game.run.roomId());
      for (const d of path(rooms, here, target, bossId)) {
        if ((await page.evaluate(() => window.__game.run.state())) === "fight") {
          await page.evaluate(() => window.__game.killAll());
          await page.waitForFunction(() => window.__game.run.state() === "clear", null, { timeout: 5000 });
        }
        await page.evaluate(() => document.querySelector("#overlay .dialog[data-kind=altar] .card:last-child")?.click()); // the host leaves its own altar
        assert(await page.evaluate((dd) => window.__game.run.enterDoor(dd), d), `door ${d} from ${here}`);
        assert(await page.evaluate(([id, dd]) => window.__game.coop.enterDoor(id, dd), [gid, d]), `the guest follows: door ${d} from ${here}`);
        here = rooms[here].doors[d];
        await page.waitForTimeout(200);
      }
    };
    await walkTo("shrine");
    await page.waitForSelector("#overlay .dialog[data-kind=altar]");
    assert((await page.evaluate(() => window.__game.run.state())) !== "choose", "co-op: the altar doesn't pause the run");
    await g.waitForSelector("#overlay .dialog[data-kind=altar]", { timeout: 5000 });
    const before = await page.evaluate((id) => window.__game.coop.players().find((p) => p.id === id), gid);
    await g.click("#overlay .dialog[data-kind=altar] .card >> nth=0");
    await page.waitForFunction(([id, hp]) => window.__game.coop.players().find((p) => p.id === id).hp === hp - 20, [gid, before.hp], { timeout: 5000 });
    const after = await page.evaluate((id) => window.__game.coop.players().find((p) => p.id === id), gid);
    assert(after.motes === before.motes + 15, `the guest got 15 Motes (${before.motes} -> ${after.motes})`);
    await g.evaluate(() => window.__game.coop.pay()); // again, by hand
    await g.waitForFunction(() => /The altar refuses/.test(document.querySelector(".toast")?.textContent ?? ""), null, { timeout: 5000 });
    assert((await page.evaluate((id) => window.__game.coop.players().find((p) => p.id === id).hp, gid)) === after.hp, "a second payment is refused");
    await walkTo("treasure");
    await g.waitForFunction(() => /Mote cache \+\d+/.test(document.querySelector(".toast")?.textContent ?? ""), null, { timeout: 5000 });

    // The boss falls: the guest sees the rift; a downed, hurt guest crosses with the host and arrives healed, wallet kept.
    await walkTo("boss");
    await page.waitForFunction(() => window.__game.run.state() === "boss", null, { timeout: 5000 });
    await page.evaluate(() => window.__game.placeHero(0, -3, 0));
    await page.evaluate(() => window.__game.killAll());
    await page.waitForFunction(() => window.__game.run.riftOpen(), null, { timeout: 5000 });
    await g.waitForFunction(() => window.__game.coop.mirror().rift, null, { timeout: 5000 });
    // The guest gets its own reward screen; its pick is granted on the host.
    await g.waitForSelector("#overlay .dialog[data-kind=reward] .card", { timeout: 5000 });
    const gp0 = await page.evaluate((id) => Object.values(window.__game.coop.players().find((p) => p.id === id).perks).reduce((a, b) => a + b, 0), gid);
    await g.click("#overlay .dialog[data-kind=reward] .card >> nth=0");
    await page.waitForFunction(([id, n]) => Object.values(window.__game.coop.players().find((p) => p.id === id).perks).reduce((a, b) => a + b, 0) === n + 1, [gid, gp0], { timeout: 5000 });
    await g.click("#overlay .dialog[data-kind=favor] button[data-id=coil]");
    await page.waitForFunction((id) => window.__game.run.favor(id).coil === 1, gid, { timeout: 5000 });
    await page.evaluate(() => document.querySelector("#overlay .dialog[data-kind=reward] .card")?.click()); // the host picks too
    await page.evaluate(() => new Promise((ok) => setTimeout(() => { document.querySelector("#overlay .dialog[data-kind=favor] .back")?.click(); ok(); }, 50)));
    await page.evaluate((id) => window.__game.coop.hurt(id, 9999), gid);
    await g.waitForFunction(() => window.__game.coop.mirror().dead, null, { timeout: 5000 });
    assert((await g.evaluate(() => window.__game.coop.mirror().motes)) > 0, "the guest has Motes to carry");
    await page.waitForTimeout(300);
    await page.evaluate(() => window.__game.placeHero(0, 0.3, 0)); // walk in
    await g.waitForFunction(() => window.__game.coop.mirror().w === 1, null, { timeout: 5000 });
    await g.waitForFunction(() => window.__game.world() !== "medieval" || window.__game.coop.mirror().w === 1, null, { timeout: 5000 });
    const gm = await g.evaluate(() => ({ ...window.__game.coop.mirror(), world: window.__game.world(), max: window.__game.stats().maxHp }));
    const hw = await page.evaluate(() => window.__game.world());
    console.log("co-op crossed", JSON.stringify({ gm, hw }));
    const progs = [await page.evaluate(() => window.__game.programs()), await g.evaluate(() => window.__game.programs())];
    assert(progs[1] <= progs[0] + 25, `the guest compiles its programs once, not again for other lights: host, guest ${progs}`);
    assert((await g.evaluate(() => window.__game.music())) === hw, "the guest hears the new world's music");
    assert(gm.world === hw && !gm.dead && gm.hp === gm.max && gm.motes > 0 && !gm.rift, `the guest crossed healed, up, wallet kept: ${JSON.stringify(gm)}`);
    await g.screenshot({ path: "test-results/coop-world2.png" });

    // The host leaves: the guest is told and returns to the hub with the run banked as a loss.
    const runs0 = await g.evaluate(() => window.__game.save().runs);
    await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    await g.waitForFunction(() => window.__game.state() === "hub", null, { timeout: 5000 });
    assert(await g.evaluate(() => window.__game.save().runs) === runs0 + 1, "the guest's run was banked");
    assert(!gErrs.length, gErrs.join("\n"));
  },
  // Endless from the hub: the world's number shows, the worlds go round past the last one, and falling keeps the record.
  async endless(page, h) {
    await h.waitReady();
    const g = (fn, a) => page.evaluate(fn, a);
    await page.click("#overlay");
    await page.waitForFunction(() => window.__game.state() === "hub");
    await page.waitForTimeout(400);
    await h.shot("hub-endless");
    const apart = await g(() => { const r = [...document.querySelectorAll(".hub-btn")].filter((b) => b.offsetParent).map((b) => b.getBoundingClientRect()); return r.every((a, i) => r.every((b, j) => i >= j || a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)); });
    assert(apart, "no hub button covers another");
    await page.click(".hub-btn.endless");
    await page.waitForFunction(() => window.__game.state() === "run");
    for (let w = 1; w <= 2; w++) { // ?worlds=1: the same world again and again
      await g(() => { const G = window.__game; document.querySelector("#overlay .dialog[data-kind=intro]") && document.querySelector("#overlay").click(); G.godMode(true); });
      await page.waitForFunction((w) => new RegExp(`World ${w}$`).test(document.querySelector(".motes").textContent), w, { timeout: 5000 });
      await walkToBoss(page);
      await g(() => { window.__game.placeHero(0, -3, 0); window.__game.killAll(); });
      await page.waitForFunction(() => window.__game.run.riftOpen(), null, { timeout: 5000 });
      await page.click("#overlay .dialog[data-kind=reward] .card >> nth=0");
      await page.click("#overlay .dialog[data-kind=favor] .back");
      await page.waitForTimeout(300);
      await g(() => window.__game.placeHero(0, 0.4, 0));
      await page.waitForFunction((w) => window.__game.run.worldIndex() === w, w, { timeout: 5000 });
    }
    assert(/World 3/.test(await g(() => document.querySelector("#overlay .dialog[data-kind=intro] h2").textContent)), "the intro names the world's number");
    await g(() => { document.querySelector("#overlay").click(); window.__game.godMode(false); window.__game.hurt(9999); });
    await page.waitForSelector("#overlay .dialog[data-kind=end]", { timeout: 8000 });
    await h.shot("endless-end");
    const end = await g(() => ({ text: document.querySelector("#overlay .dialog").textContent, best: window.__game.save().endless, wins: window.__game.save().wins }));
    console.log("end", JSON.stringify(end));
    assert(/reached world 3/.test(end.text) && /best yet/.test(end.text) && end.best === 3 && end.wins === 0, "fell in world 3: the record");
    await page.click("#overlay .dialog[data-kind=end] .card");
    await page.waitForFunction(() => window.__game.state() === "hub");
    assert(/Endless: world 3/.test(await g(() => document.querySelector(".hub-stats").textContent)), "the hub shows the record");
  },
  // Colours: every palette of every hero in the picker, kept in the save, worn in the hub and in a run.
  async colors(page, h) {
    await h.waitReady();
    const g = (fn, a) => page.evaluate(fn, a);
    await page.click("#overlay");
    await page.waitForFunction(() => window.__game.state() === "hub");
    await page.click(".hub-btn.heroes");
    const glow0 = await g(() => window.__game.heroGlow());
    await page.click(".swatch >> nth=1");
    const now = await g(() => ({ glow: window.__game.heroGlow(), save: window.__game.save().colors, on: [...document.querySelectorAll(".swatch")].findIndex((b) => b.classList.contains("on")) }));
    assert(now.glow !== glow0 && now.save.wanderer === 1 && now.on === 1, `the picked hero changes at once: ${JSON.stringify({ glow0, now })}`);
    await page.click('.hero-card:has-text("Samurai")');
    await page.click(".swatch >> nth=2");
    assert((await g(() => window.__game.heroGlow())) === now.glow, "colouring another hero leaves yours alone");
    await h.shot("heroes-colors");
    await page.click('.hero-body .buy:has-text("Play as")');
    await page.click(".hero-body .back");
    const sam = await g(() => window.__game.heroGlow());
    assert(sam === "#a8ff7a", `the Samurai comes in its own palette: ${sam}`);
    await page.click(".hub-btn.enter");
    await page.waitForFunction(() => window.__game.state() === "run");
    assert((await g(() => window.__game.heroGlow())) === sam, "and wears it in the run");
    await page.reload();
    await h.waitReady();
    assert((await g(() => window.__game.heroGlow())) === sam, "and after a reload");
    const calls = await g(async () => { // the body stays one mesh per joint whatever the palette
      const M = await import("/src/world/models.js"), { COLORS } = await import("/src/core/colors.js"), out = [];
      for (const [id, l] of Object.entries(COLORS)) { const n = l.map((_, i) => { let k = 0; M.makeHero(id, i).traverse((o) => { if (o.isMesh) k++; }); return k; }); if (new Set(n).size > 1) out.push([id, n]); }
      return out;
    });
    assert(!calls.length, `same meshes in every palette: ${JSON.stringify(calls)}`);
  },
  // Your perks: what each does, from the menu and by tapping the HUD's own list; the run waits meanwhile.
  async perks(page, h) {
    await h.waitReady();
    await page.evaluate(() => { const G = window.__game; document.querySelector("#overlay .dialog") && document.querySelector("#overlay").click(); G.startRunWith(["bulwark"]); G.giveItem("coil", 3); G.giveItem("thick", 1); G.giveItem("wide_spin", 2); });
    await page.waitForTimeout(300);
    const read = () => page.evaluate(() => ({ cards: [...document.querySelectorAll("#overlay .dialog[data-kind=perks] .rs-card")].map((c) => c.textContent), paused: window.__game.paused() }));
    await page.tap(".items");
    const a = await read();
    console.log("perks", JSON.stringify(a));
    await h.shot("perks-list");
    assert(a.paused && a.cards.length === 4 && a.cards.some((t) => /Glass Coil ×3.*attack speed/.test(t)) && a.cards.some((t) => /Bulwark.*Rift Boon/.test(t)), "each perk and boon with its count and what it does");
    await page.click("#overlay .dialog[data-kind=perks] .back");
    await page.waitForFunction(() => !window.__game.paused());
    await page.click(".menu-btn");
    await page.click("#menu .card.perks");
    assert((await read()).cards.length === 4, "from the menu too");
    await page.click("#overlay .dialog[data-kind=perks] .back");
    await page.waitForFunction(() => !window.__game.paused());
  },
  // Mouse and keyboard: a row of cooldowns with keys in place of the round buttons.
  async "pc-hud"(page, h) {
    await h.waitReady();
    const read = () => page.evaluate(() => ({ bar: getComputedStyle(document.querySelector(".cd-bar")).display, btn: getComputedStyle(document.querySelector(".btn")).display,
      slots: [...document.querySelectorAll(".cd-slot")].filter((s) => !s.hidden).map((s) => [s.dataset.id, ...[...s.children].map((c) => c.textContent), s.classList.contains("off")]) }));
    await page.evaluate(() => window.__game.swapHero("mage"));
    await page.waitForTimeout(200);
    const a = await read();
    console.log("ready", JSON.stringify(a));
    assert(a.bar === "flex" && a.btn === "none", "the row, not the buttons");
    assert(a.slots.length === 4 && a.slots.every((s) => s[3] === "Ready" && !s[4]) && a.slots[0][2].startsWith("Dash") && a.slots[1][2] === "Gravity Well", "dash and three skills, all ready");
    await page.keyboard.press("t"); await page.keyboard.press("q");
    await page.waitForFunction(() => document.querySelector('.cd-slot[data-id=skill3]').classList.contains("off"), null, { timeout: 4000 });
    await page.waitForTimeout(500);
    const b = await read();
    console.log("used", JSON.stringify(b));
    await h.shot("pc-hud");
    const by = Object.fromEntries(b.slots.map((s) => [s[0], s]));
    assert(+by.skill3[3] > 1 && by.skill3[4] && +by.dash[3] > 0, "seconds left on what was used");
    await page.evaluate(() => window.__game.swapHero("wanderer"));
    await page.waitForTimeout(200);
    assert((await read()).slots.length === 3, "a hero with fewer skills has fewer slots");
  },
  // Shift lock: the hero faces where the camera looks. Target: the camera locks on to an enemy and the hero
  // faces and swings at it; auto picks and re-picks the nearest, manual steps through them with Tab/Target.
  aim: async (page, h) => {
    const g = (f, ...a) => page.evaluate(f, ...a);
    const off = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    await page.mouse.move(448, 120); // M1 attacks: press over the canvas, clear of the on-screen buttons
    const swing = async () => { await page.mouse.down(); await page.waitForTimeout(250); await page.mouse.up(); await page.waitForTimeout(400); };
    // No lock, no shift lock: the camera looks at -z, the hero faces +z; the swing does not turn to the camera.
    await g(() => { const G = window.__game; G.godMode(true); G.clearAll(); G.placeHero(0, 0, 0); G.camera.yaw = 0; G.spawnAt("knight", 3, -3); });
    await page.waitForTimeout(300);
    let a = await g(() => window.__game.aim());
    assert(a.mode === "auto" && !a.shiftLock && !a.target && !a.marker, "starts unlocked: " + JSON.stringify(a));
    assert(await g(() => window.__game.buttons().some((b) => b.id === "target")), "Target button shown");
    await swing();
    let f = await g(() => window.__game.hero().facing);
    assert(off(f, 0) < 0.3, "free swing keeps the hero's facing, not the camera's: " + f);
    // Shift lock: the hero turns with the camera and the swing stays on the camera's line.
    await page.keyboard.press("Shift");
    await page.waitForTimeout(300);
    f = await g(() => window.__game.hero().facing);
    assert(off(f, Math.PI) < 0.3, "shift lock faces the camera's way: " + f);
    assert(await g(() => window.__game.save().settings.shiftLock === true), "shift lock saved");
    await page.keyboard.press("Shift");
    // Auto lock-on: Tab locks the nearest, the camera swings round to it, the hero faces it.
    await g(() => { window.__game.camera.yaw = 0; window.__game.spawnAt("knight", 0, 6); });
    await page.keyboard.press("Control");
    await page.waitForTimeout(900);
    a = await g(() => window.__game.aim());
    assert(a.target && Math.abs(a.target[0] - 3) < 1 && a.marker, "auto locks the nearest: " + JSON.stringify(a));
    assert(a.camOff < 0.15, "the camera turns to the target: " + a.camOff);
    f = await g(() => window.__game.hero().facing);
    assert(off(f, Math.atan2(3, -3)) < 0.3, "the hero faces the target: " + f);
    await h.shot("aim-lock");
    // Auto re-picks when the target dies, and lets go when none are left.
    await g(() => window.__game.killNear(3, -3));
    await page.waitForTimeout(800);
    a = await g(() => window.__game.aim());
    assert(a.target && Math.abs(a.target[0]) < 1 && a.target[1] > 4, "auto moves to the next enemy: " + JSON.stringify(a));
    await g(() => window.__game.killAll());
    await page.waitForTimeout(800);
    a = await g(() => window.__game.aim());
    assert(a.lockOn && !a.target && !a.marker, "auto lock-on stays on with no enemies left: " + JSON.stringify(a));
    await g(() => window.__game.spawnAt("knight", -4, 2));
    await page.waitForTimeout(500);
    a = await g(() => window.__game.aim());
    assert(a.target && Math.abs(a.target[0] + 4) < 1, "auto lock-on grabs the next enemy that shows up: " + JSON.stringify(a));
    await page.keyboard.press("Control"); await page.waitForTimeout(100);
    a = await g(() => window.__game.aim());
    assert(!a.lockOn && !a.target, "Tab turns auto lock-on off: " + JSON.stringify(a));
    await g(() => window.__game.killAll());
    // Manual: Tab steps nearest-first, swings go to the lock, past the last it lets go; a dead lock lets go.
    await g(() => { const G = window.__game; G.setSetting("targeting", "manual"); G.spawnAt("knight", 0, 3); G.spawnAt("knight", 4, 0); });
    await page.waitForTimeout(300);
    await page.keyboard.press("Control"); await page.waitForTimeout(100);
    await page.keyboard.press("Control"); await page.waitForTimeout(900);
    a = await g(() => window.__game.aim());
    assert(a.target && Math.abs(a.target[0] - 4) < 1 && a.camOff < 0.15, "second Tab locks the second-nearest and turns the camera: " + JSON.stringify(a));
    await swing();
    f = await g(() => window.__game.hero().facing);
    assert(off(f, Math.PI / 2) < 0.3, "manual swing faces the lock: " + f);
    await page.keyboard.press("Control"); await page.waitForTimeout(100);
    a = await g(() => window.__game.aim());
    assert(!a.target, "Tab past the last lets go");
    await page.keyboard.press("Control"); await page.waitForTimeout(100);
    await g(() => window.__game.killNear(0, 3));
    await page.waitForTimeout(300);
    a = await g(() => window.__game.aim());
    assert(!a.target, "manual lock lets go when its enemy dies (no auto re-pick)");
    // The pause menu carries both settings and still fits a landscape phone.
    await page.click(".menu-btn");
    await page.click("#menu .toggle[data-key=shiftLock]");
    await page.click("#menu .seg [data-targeting=auto]");
    const box = await g(() => { const r = document.querySelector("#menu .dialog").getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: innerHeight }; });
    await h.shot("menu-aim");
    assert(box.top >= 0 && box.bottom <= box.h, "menu fits the screen: " + JSON.stringify(box));
    a = await g(() => window.__game.aim());
    assert(a.shiftLock && a.mode === "auto", "menu toggles applied: " + JSON.stringify(a));
    await page.click("#menu .resume");
    await g(() => window.__game.clearAll());
    // Auto lock-on carries into the next room: turn it on in the start room, walk into a combat room.
    {
      const next = await g(() => { const rs = window.__game.run.rooms(), d = Object.entries(rs[0].doors).find(([, id]) => rs.find((r) => r.id === id).type === "combat"); return d ? d[0] : null; });
      if (next) {
        await g(() => window.__game.godMode(true));
        await page.keyboard.press("Control");
        await g((d) => window.__game.run.enterDoor(d), next);
        await page.waitForTimeout(1200);
        const r = await g(() => window.__game.aim());
        assert(r.lockOn && r.target, "auto lock-on carries into the next room: " + JSON.stringify(r));
      } else console.log("aim: no combat room next to the start room; room carry-over not checked");
    }
  },
  full: async (page, h) => {
    await toHub(page, h, true);
    const hi = await h.info();
    console.log("hub", JSON.stringify(hi));
    assert(hi.calls > 0 && hi.calls <= 150, `hub calls ${hi.calls} in (0, 150]`);
    await h.shot("hub");
    assert(await hubRuns(page) === 0, "a fresh save has 0 runs");
    assert((await page.textContent(".hub-btn.keeper")) === "Rift Boons", "the Rift Boons button is on the hub");
    assert(/Rift Tokens 0/.test(await page.textContent(".hub-stats")), "the hub shows the tokens");

    // Settings from the hub, then a run: the pause menu stops the simulation.
    await enterRun(page);
    await page.click(".menu-btn");
    await page.waitForSelector("#menu .dialog");
    assert(await page.evaluate(() => window.__game.paused()), "the menu pauses the run");
    await h.shot("pause");
    await page.click("#menu .seg [data-q=high]");
    await page.click("#menu .toggle[data-key=perf]");
    await page.click("#menu .resume");
    assert(!(await page.evaluate(() => window.__game.paused())), "resume unpauses");
    await page.waitForFunction(() => /FPS .* calls .* tris/.test(document.getElementById("perf").textContent));
    const set = await page.evaluate(() => window.__game.save().settings);
    assert(set.quality === "high" && set.perf === true, `settings saved: ${JSON.stringify(set)}`);

    await walkFloor(page, h, false);
    await page.waitForSelector("#overlay .dialog[data-kind=end]");
    await page.waitForTimeout(300);
    await h.shot("victory");
    await page.click("#overlay .card");
    await page.waitForFunction(() => window.__game.state() === "hub");
    const banked = await page.evaluate(() => window.__game.save());
    console.log("after victory", JSON.stringify(banked));
    assert(banked.runs === 1 && banked.wins === 1 && !("motes" in banked), "the run was counted");
    assert(banked.tokens >= 8, `a win banks tokens (${banked.tokens} >= rooms + 5 + 3)`);

    // Reload: the local fallback keeps the runs.
    await page.reload();
    await toHub(page, h);
    const runs = await hubRuns(page);
    assert(runs === banked.runs, `hub shows ${runs} runs after reload (want ${banked.runs})`);
    assert((await page.evaluate(() => window.__game.save().tokens)) === banked.tokens, "the tokens survive a reload");

    // Rotate to portrait mid-fight: paused behind #rotate; back to landscape, the hero is still in the room.
    await enterRun(page);
    const maxHp = await page.evaluate(() => window.__game.stats().maxHp);
    assert(maxHp === 100, `base max health ${maxHp} = 100`);
    const dir = await page.evaluate(() => {
      const rs = window.__game.run.rooms();
      window.__game.godMode(true);
      return Object.entries(rs[0].doors).find(([, n]) => rs[n].type === "combat")?.[0];
    });
    assert(dir, "seed 7 has a combat room next to the start");
    await page.evaluate((d) => window.__game.run.enterDoor(d), dir);
    assert(await page.evaluate(() => window.__game.run.state()) === "fight", "the combat room starts a fight");
    await page.waitForTimeout(800);
    await page.evaluate(() => document.fullscreenElement && document.exitFullscreen()); // the title tap went fullscreen
    await page.waitForTimeout(200);
    const portrait = async () => {
      await page.setViewportSize({ width: 414, height: 896 });
      await page.waitForTimeout(300);
      assert(await page.isVisible("#rotate"), "#rotate shows in portrait");
      assert(await page.evaluate(() => window.__game.paused()), "portrait pauses the run");
    };
    const landscape = async () => {
      await page.setViewportSize({ width: 896, height: 414 });
      await page.waitForTimeout(300);
      assert(!(await page.isVisible("#rotate")), "#rotate hides in landscape");
      assert(await page.isVisible("#menu .dialog"), "the pause menu waits for the player");
    };
    await portrait();
    await h.shot("rotate");
    const before = await page.evaluate(() => window.__game.enemies());
    await page.waitForTimeout(600);
    const after = await page.evaluate(() => window.__game.enemies());
    assert(JSON.stringify(before) === JSON.stringify(after), "nothing moves while paused");
    await landscape();
    await page.click("#menu .resume");
    await page.waitForTimeout(800);
    const me = await page.evaluate(() => window.__game.hero());
    console.log("hero after rotate", JSON.stringify(me));
    assert(Math.abs(me.x) <= 9 && Math.abs(me.z) <= 6, `hero at ${me.x}, ${me.z} is inside the room`);

    // Abandon (from the auto-pause menu, mid-fight) counts the run like a death.
    await portrait();
    await landscape();
    await page.click("#menu .abandon");
    await page.waitForSelector("#overlay .dialog[data-kind=end]");
    await page.waitForTimeout(200);
    assert(await page.evaluate(() => window.__game.run.state()) === "dead", "the abandoned run stays ended");
    await page.click("#overlay .card");
    await page.waitForFunction(() => window.__game.state() === "hub");
    const s2 = await page.evaluate(() => window.__game.save());
    assert(s2.runs === 2 && s2.wins === 1, `abandon counts as a run (${s2.runs} runs, ${s2.wins} wins)`);
    assert(s2.tokens >= banked.tokens, "an abandoned run keeps the banked tokens");
  },
  // A cloud save that answers late: a settings change made while it loads is neither reverted by the merge
  // nor lost on the db.
  slowsave: async (page, h) => {
    await page.addInitScript(() => {
      const held = new Promise((r) => { window.__releaseDb = r; });
      const doc = {
        get: () => held.then(() => ({ exists: !!window.__dbData, data: () => window.__dbData })),
        set: async (o) => { window.__dbData = o; },
      };
      window.__dbData = { version: 2, rev: 5, tokens: 7, boons: [], runs: 3, wins: 1 };
      window.claude = { use: async (n) => (n === "db" ? { doc: () => doc } : n === "user" ? { id: async () => "u1" } : null) };
    });
    await page.evaluate(() => localStorage.setItem("drift-anchor-save", JSON.stringify({ version: 2, rev: 5, tokens: 7, boons: [], runs: 3, wins: 1 })));
    const t0 = Date.now();
    await page.reload();
    await h.waitReady();
    await page.click("#overlay");
    await page.waitForFunction(() => window.__game.state() === "hub");
    assert(!(await page.evaluate(() => window.__game.saveLoaded())), "the save is still loading");
    assert(await hubRuns(page) === 3, "the hub shows the local runs while the db is slow");
    console.log("hub up after", Date.now() - t0, "ms");
    await page.click(".menu-btn");
    await page.waitForSelector("#menu .dialog");
    await page.click("#menu .toggle[data-key=perf]");
    await page.click("#menu .resume");
    await page.evaluate(() => window.__releaseDb());
    await page.waitForFunction(() => window.__game.saveLoaded());
    await page.waitForTimeout(500);
    const r = await page.evaluate(() => ({ save: window.__game.save(), db: window.__dbData }));
    console.log("after change", JSON.stringify(r));
    assert(r.save.settings.perf === true && r.save.rev === 6 && r.save.runs === 3, "the change stands in memory");
    assert(r.db.settings?.perf === true && r.db.rev === 6 && r.db.tokens === 7, "the change reached the db");
    // The boons screen waits for the save; after it settles a pick survives a reload.
    await page.reload();
    await h.waitReady();
    await page.click("#overlay");
    await page.waitForFunction(() => window.__game.state() === "hub");
    assert((await page.textContent(".hub-btn.keeper")).startsWith("Loading") && await page.isDisabled(".hub-btn.keeper"), "Rift Boons is disabled while the save loads");
    await page.evaluate(() => window.__releaseDb());
    await page.waitForFunction(() => window.__game.saveLoaded());
    await page.waitForFunction(() => !document.querySelector(".hub-btn.keeper").disabled);
    await page.evaluate(() => window.__game.giveTokens(3)); // 7 + 3: enough for one 10-token boon
    await page.click(".hub-btn.keeper");
    await page.click(".bn-card .buy[data-id=twin_step]");
    await page.waitForTimeout(300);
    await page.reload();
    await h.waitReady();
    await page.click("#overlay");
    await page.waitForFunction(() => window.__game.state() === "hub");
    assert(/Next run: Twin Step/.test(await page.textContent(".hub-next")) && (await page.evaluate(() => window.__game.save().tokens)) === 0, "the pick survives a reload");
  },
  // Seed 7's start room: from 0.75 m off a door's centre (inside the 2.4 m gap, outside the old 0.9 m circle),
  // pushing the stick outward walks through within 2 s. Then door swaps after warm-up link no shader programs.
  "door-walk": async (page, h) => {
    await page.addInitScript(() => {
      window.__gl = { link: 0, del: 0 };
      const P = WebGL2RenderingContext.prototype, link = P.linkProgram, del = P.deleteProgram;
      P.linkProgram = function (p) { window.__gl.link++; return link.call(this, p); };
      P.deleteProgram = function (p) { window.__gl.del++; return del.call(this, p); };
    });
    await page.reload();
    await h.waitReady();
    const OUT = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
    const { dir, from } = await page.evaluate(() => {
      const rs = window.__game.run.rooms(), ds = Object.keys(rs[0].doors);
      return { dir: ds.includes("n") ? "n" : ds[0], from: window.__game.run.roomId() };
    });
    const [ox, oz] = OUT[dir];
    // 1 m inside the wall line, 0.75 m along the wall from the door's centre.
    const x = ox ? ox * 8 : 0.75, z = oz ? oz * 5 : 0.75;
    await page.evaluate(([x, z, ox, oz]) => {
      const g = window.__game, yaw = g.camera.yaw, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      g.placeHero(x, z);
      g.simulateTouch("start", 1, 150, 300);
      g.simulateTouch("move", 1, 150 + (ox * -fz + oz * fx) * 60, 300 - (ox * fx + oz * fz) * 60);
    }, [x, z, ox, oz]);
    let to = from, last;
    for (let t = 0; t < 2000 && to === from; t += 100) {
      await page.waitForTimeout(100);
      ({ to, last } = await page.evaluate(() => ({ to: window.__game.run.roomId(), last: window.__game.hero() })));
    }
    await page.evaluate(() => window.__game.simulateTouch("end", 1));
    console.log("door-walk", JSON.stringify({ dir, from, to, start: { x, z } }));
    assert(to !== from, `walking out through door ${dir} from 0.75 m off centre changed the room (still ${to}, hero ${JSON.stringify(last)})`);

    // Back and forth through the same door: once warm, a room change must not delete or relink programs.
    const back = { n: "s", s: "n", e: "w", w: "e" }[dir];
    await page.evaluate(() => { window.__game.godMode(true); window.__game.killAll(); });
    const swap = async (n) => {
      for (let i = 0; i < n; i++) {
        await page.waitForFunction(() => window.__game.run.state() !== "fight", null, { timeout: 5000 });
        if (await page.evaluate(() => window.__game.run.state()) === "choose") await page.click("#overlay .card >> nth=-1");
        await page.waitForFunction(() => window.__game.run.state() === "clear", null, { timeout: 5000 });
        assert(await page.evaluate((d) => window.__game.run.enterDoor(d), i % 2 ? dir : back), "door swap");
        await page.waitForTimeout(150);
        await page.evaluate(() => window.__game.killAll());
      }
    };
    await swap(2); // warm-up: both rooms built and drawn
    const before = await page.evaluate(() => ({ ...window.__gl }));
    await swap(4);
    const after = await page.evaluate(() => ({ ...window.__gl }));
    console.log("programs", JSON.stringify({ before, after }));
    assert(after.link === before.link && after.del === before.del, `door swaps linked ${after.link - before.link} and deleted ${after.del - before.del} programs`);
  },
  floor: async (page, h) => {
    await h.waitReady();
    await walkFloor(page, h);
    const i = await h.info();
    assert(i.calls <= 150, `calls ${i.calls} <= 150`);
  },
  smoke: async (page, h) => {
    await h.waitReady();
    await page.waitForTimeout(500);
    const i = await h.info();
    assert(i.calls > 0 && i.calls <= 150, `calls ${i.calls} in (0, 150]`);
    assert(i.triangles <= 150000, `triangles ${i.triangles} <= 150000`);
    await h.shot("smoke");
  },
  views: async (page, h) => {
    await h.waitReady();
    const KBOSS = ["hollow_regent", "deep_maw", "goblin_king", "zero_day", "first_host"];
    const tris = await page.evaluate(() => window.__game.modelTris());
    console.log("model tris", JSON.stringify(tris));
    for (const [k, n] of Object.entries(tris)) assert(n <= (k === "hero" ? 11000 : KBOSS.includes(k) ? 7500 : 4500), `${k} has ${n} triangles`);
    // Third person last, with the hero near the south wall so that wall sits between camera and hero.
    for (const [view, x, z] of [["top", 0, 0], ["first", 0, 0], ["third", -2, 4.4]]) {
      await page.evaluate(([v, x, z]) => { window.__game.placeHero(x, z); window.__game.camera.preset(v); }, [view, x, z]);
      await page.waitForTimeout(2500);
      const i = await h.info();
      console.log(view, JSON.stringify(i));
      assert(i.calls > 0 && i.calls <= 150, `${view}: calls ${i.calls} in (0, 150]`);
      assert(i.triangles <= 150000, `${view}: triangles ${i.triangles} <= 150000`);
      if (view === "third") {
        // The hero stands by the south wall: the camera pulls in instead of going through it.
        const [x, y, z] = await page.evaluate(() => window.__game.camPos());
        assert(Math.abs(x) <= 8.75 && Math.abs(z) <= 5.75 && y <= 5.75, `third: camera stays inside the room ${[x, y, z].map((v) => v.toFixed(2))}`);
      }
      await h.shot(`view-${view}`);
    }
    // Crowd budget: 30 more archers must still fit 150 draw calls (third person, then top-down sees the whole room).
    await page.evaluate(() => window.__game.spawnTest("archer", 30));
    for (const view of ["third", "top"]) {
      await page.evaluate((v) => window.__game.camera.preset(v), view);
      await page.waitForTimeout(2500);
      const i = await h.info();
      console.log(`crowd ${view}`, JSON.stringify(i));
      assert(i.calls < 140, `crowd ${view}: calls ${i.calls} < 140 (instanced crowds, shadow pass included)`);
      await h.shot(`view-crowd-${view}`);
    }
    // Room swaps must not leak GPU geometries.
    const mem = await page.evaluate(() => window.__game.cycleRooms(20));
    console.log("cycleRooms", JSON.stringify(mem));
    assert(mem.last - mem.first <= 2, `geometries grew from ${mem.first} to ${mem.last} over 20 rooms`);
  },
  // Top-down: attacks auto-aim (pickTarget).
  combat: (page, h) => fight(page, h, "top"),
  // Third person: camera assist, then stick direction with melee magnetism.
  "combat-third": (page, h) => fight(page, h, "third"),
  // Every hero's weapon does what the move says: it points at the enemy when it strikes or shoots, both hands are on a
  // two-handed one, and the Archer's hand is on a bent string with an arrow on it.
  async heroes(page, h) {
    await h.waitReady();
    const m = await page.evaluate(async () => {
      const THREE = await import("three"), M = await import("/src/world/models.js"), P = await import("/src/core/heroPose.js"), { KITS } = await import("/src/core/combat.js");
      const out = {}, v = () => new THREE.Vector3();
      for (const kit of Object.keys(KITS)) {
        const hero = M.makeHero(kit), pose = P.createPose(), u = hero.userData, shot = !!KITS[kit].shot, h = shot ? 0.3 : 0.4;
        const at = (o) => {
          P.heroPose({ kit, t: 0, phase: 0, speed: 0, turn: 0, action: "none", combo: 0, p: 0, hitFrac: h, hurtT: Infinity, deathP: -1, victoryP: -1, dashP: -1, ...o }, pose);
          M.applyHeroPose(hero, pose);
          hero.updateMatrixWorld(true);
          const tip = u.bladeTip.getWorldPosition(v()), hand = u.bladeTip.parent.getWorldPosition(v()), d = tip.clone().sub(hand).normalize();
          const r = { off: +(Math.acos(Math.min(1, d.z)) * 180 / Math.PI).toFixed(1), tipY: +tip.y.toFixed(2), tipZ: +tip.z.toFixed(2) }; // off: degrees between the weapon and straight ahead
          if (u.grip) r.gap = +u.grip.getWorldPosition(v()).distanceTo(u.lHand.getWorldPosition(v())).toFixed(3);
          if (u.bow) { r.string = +u.bow.nock.getWorldPosition(v()).distanceTo(u.joints.rFore.localToWorld(v().set(0, -0.29, 0))).toFixed(3); r.pull = +u.bow.pull.toFixed(2); r.arrow = u.bow.arrow.visible; }
          return r;
        };
        const peak = h + 0.1;
        out[kit] = { idle: at({}), run: at({ speed: 1, phase: 1.2 }), hit: at({ action: "swing", p: shot ? h - 0.01 : peak, ready: kit === "spear" ? 0 : 1 }), hit2: at({ action: "swing", combo: 1, p: peak }), skill: at({ action: "skill", p: 0.5 }), dash: at({ action: "dash", p: 0.5 }), between: at({ ready: 1 }), strike: at({ action: "swing", p: h }) };
      }
      return out;
    });
    for (const [k, r] of Object.entries(m)) console.log(k, JSON.stringify(r));
    for (const [n, r] of [["thrust", m.spear.hit], ["second thrust", m.spear.hit2], ["shot", m.marksman.hit], ["aim between shots", m.marksman.between]])
      assert(r.off < 12 && r.gap < 0.06, `${n}: the weapon points ahead, both hands on it: ${JSON.stringify(r)}`);
    assert(m.samurai.hit.gap < 0.06 && m.samurai.hit2.gap < 0.06 && m.samurai.between.gap < 0.06, `both hands on the drawn katana: ${JSON.stringify(m.samurai)}`);
    assert(m.mage.hit2.off < 15 && m.mage.idle.off > 60, `the staff is upright at rest and points ahead for a spell: ${JSON.stringify(m.mage)}`);
    for (const k of ["spear", "marksman"]) for (const n of ["idle", "run", "dash"]) assert(m[k][n].gap < 0.06, `${k} ${n}: both hands on the weapon (${m[k][n].gap} m off)`);
    assert(m.spear.idle.off < 40 && m.spear.run.off < 40, `the spear is carried point forward (${m.spear.idle.off}, ${m.spear.run.off} deg)`);
    assert(m.archer.hit.string < 0.06 && m.archer.hit.pull > 0.25 && m.archer.hit.arrow, `the Archer draws the string with an arrow on it: ${JSON.stringify(m.archer.hit)}`);
    assert(m.arsonist.hit.off < 12 && ["idle", "run", "hit", "between"].every((n) => m.arsonist[n].gap < 0.06), `the flamethrower points ahead, both hands on it: ${JSON.stringify(m.arsonist)}`);
    assert(!m.archer.idle.arrow && m.archer.idle.pull < 0.02, "at rest the string is straight and empty");
    // A teammate's body (one skinned mesh) is where the real hero's is, in every move.
    const co = await page.evaluate(async () => {
      const THREE = await import("three"), M = await import("/src/world/models.js"), P = await import("/src/core/heroPose.js"), C = await import("/src/core/coop.js"), { KITS } = await import("/src/core/combat.js");
      const out = {}, v = new THREE.Vector3(), cam = new THREE.PerspectiveCamera(60, 2, 0.05, 50);
      for (const kit of Object.keys(KITS)) {
        const hero = M.makeHero(kit), pose = P.createPose(), mate = M.makeRemoteHero("#ffffff", kit), cloth = P.createSway(), h = KITS[kit].shot ? 0.3 : 0.4;
        let worst = 0;
        for (const o of [{}, { speed: 1, phase: 1.2 }, { action: "swing", p: h - 0.01, ready: 1 }, { action: "swing", combo: 1, p: h + 0.1 }, { action: "skill", p: 0.5 }, { deathP: 1 }]) {
          const a = { ...C.newAnim(kit), hitFrac: h, ...o };
          P.heroPose(a, pose); M.applyHeroPose(hero, P.sway(pose, cloth, 1, a.turn)); hero.updateMatrixWorld(true);
          mate.pose(a, 1); mate.obj.updateMatrixWorld(true);
          const box = (each) => { const b = new THREE.Box3(); each((q) => b.expandByPoint(q)); return b; };
          const want = box((add) => hero.userData.body.traverse((q) => { if (q.isMesh && q.material.side !== THREE.BackSide && !q.userData.fx) { const n = q.geometry.attributes.position; for (let i = 0; i < n.count; i++) add(v.fromBufferAttribute(n, i).applyMatrix4(q.matrixWorld)); } }));
          const got = box((add) => { const n = mate.mesh.geometry.attributes.position; for (let i = 0; i < n.count; i++) if (!mate.isArrow(i)) add(mate.mesh.getVertexPosition(i, v).applyMatrix4(mate.mesh.matrixWorld)); });
          worst = Math.max(worst, want.min.distanceTo(got.min), want.max.distanceTo(got.max));
        }
        out[kit] = { worst: +worst.toFixed(4), draws: 0 };
        mate.obj.traverseVisible((q) => { if ((q.isMesh || q.isSprite) && q.layers.mask) out[kit].draws++; });
        // First person: the hero's own arms and weapon, in front of the eye. seen: how many pieces' middles are in the picture.
        const at = (o) => { P.heroPose({ ...C.newAnim(kit), hitFrac: h, ...o }, pose); M.applyHeroPose(hero, pose); M.poseHero(hero, cam, true); hero.updateMatrixWorld(true);
          const mid = (c) => (c.geometry.computeBoundingBox(), c.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(c.matrixWorld).project(cam));
          return { seen: hero.userData.hand.children.filter((c) => { if (!c.visible || c.userData.side) return false; const q = mid(c); return Math.abs(q.x) < 1 && Math.abs(q.y) < 1 && q.z < 1; }).length, arrow: !!hero.userData.bow?.arrow.visible }; };
        cam.updateMatrixWorld();
        out[kit].fp = [at({}), at({ action: "swing", p: h, ready: 1 }), at({ action: "swing", combo: 1, p: h + 0.05, ready: 1 }), at({ action: "swing", p: h - 0.01, ready: 1 })];
        out[kit].body = hero.userData.body.visible;
        M.poseHero(hero, cam, false);
        out[kit].back = hero.userData.body.visible && !hero.userData.hand.visible;
      }
      return out;
    });
    console.log("teammates", JSON.stringify(co));
    for (const k of Object.keys(m)) assert(co[k].worst < 0.01 && co[k].draws === 1, `the ${k} teammate moves like the hero, in one draw: ${JSON.stringify(co[k])}`);
    for (const k of Object.keys(m)) assert(!co[k].body && co[k].back && co[k].fp.some((q) => q.seen >= 1), `first person shows the ${k}'s own arms: ${JSON.stringify(co[k])}`);
    assert(!co.archer.fp[0].arrow && co.archer.fp[3].arrow, "and the arrow on the Archer's string as it draws");
    assert(m.rogue.strike.tipZ > m.rogue.idle.tipZ + 0.1, `the Rogue's dagger reaches out as it lands (${m.rogue.strike.tipZ} vs ${m.rogue.idle.tipZ})`);
  },
  // The Rogue, Marksman, Samurai, Mage and the three newest in the real game: skill and attack each land, and are drawn in the budget.
  skills: async (page, h) => {
    await h.waitReady();
    const press = (id, on, n) => page.evaluate(([id, on, n]) => { const g = window.__game, b = g.buttons().find((x) => x.id === id); g.simulateTouch(on ? "start" : "end", n, b.x, b.y); }, [id, on, n]);
    const hp = () => page.evaluate(() => window.__game.enemies().map((e) => e.hp));
    const setUp = async (kind) => {
      await page.evaluate((k) => { const g = window.__game; g.killAll(); g.swapHero(k); g.godMode(true); g.placeHero(0, 3.5); }, kind);
      await page.waitForTimeout(900); // the last ones fade out
      await page.evaluate(() => { const g = window.__game; for (const [x, z] of [[0, 0.5], [1.6, 0], [-1.6, 0]]) g.spawnAt("knight", x, z); });
      await page.waitForTimeout(100);
    };
    const waits = { rogue: 250, marksman: 330, samurai: 450, mage: 700, parasite: 500, arsonist: 900, bomber: 500 }; // when the photo is taken
    const hurt = (from) => page.waitForFunction((n) => window.__game.enemies().reduce((q, e) => q + e.hp, 0) < n, from, { timeout: 8000 }).then(() => true, () => false); // game time runs slower than the clock here
    for (const [kind, mid] of Object.entries(waits)) {
      await setUp(kind);
      if (kind === "samurai") await page.evaluate(() => window.__game.placeHero(0, 2));
      const was = await hp();
      await press("skill", true, 2); await page.waitForTimeout(mid);
      await h.shot(`skill-${kind}`);
      const calls = (await h.info()).calls;
      await press("skill", false, 2);
      if (kind === "bomber") { await page.waitForFunction(() => !window.__game.hero().cooldowns?.[0], null, { timeout: 5000 }).catch(() => {}); await page.waitForTimeout(500); await press("skill", true, 5); await page.waitForTimeout(120); await press("skill", false, 5); } // the satchel waits for a second press
      const landed = await hurt(was.reduce((n, v) => n + v, 0)), now = await hp();
      console.log(kind, "skill", JSON.stringify({ was, now, calls }));
      assert(landed, `${kind}: the skill hurts`);
      assert(calls <= 150, `${kind}: ${calls} draw calls`);
      await setUp(kind);
      if (kind === "samurai" || kind === "rogue") await page.evaluate(() => window.__game.placeHero(0, 2));
      await press("target", true, 4); await press("target", false, 4); // locked on, so it faces them
      const a = (await hp()).reduce((n, v) => n + v, 0);
      await press("attack", true, 3); await page.waitForTimeout(700);
      await h.shot(`attack-${kind}`);
      const hit = await hurt(a);
      await press("attack", false, 3);
      assert(hit, `${kind}: the attack hurts`);
    }
  },
  // Every hero's other skills (combat.js extra) through their own buttons, and no such button for a hero without one.
  extras: async (page, h) => {
    await h.waitReady();
    const press = (id, on, n) => page.evaluate(([id, on, n]) => { const g = window.__game, b = g.buttons().find((x) => x.id === id); g.simulateTouch(on ? "start" : "end", n, b.x, b.y); }, [id, on, n]);
    const total = () => page.evaluate(() => window.__game.enemies().reduce((n, e) => n + e.hp, 0));
    const kits = await page.evaluate(async () => Object.values((await import("./src/core/combat.js")).KITS).map((k) => [k.id, k.extra.map((x) => [x.kind, x.label])]));
    for (const [kind, extra] of kits) {
      await page.evaluate((k) => window.__game.swapHero(k), kind);
      await page.waitForTimeout(300);
      const shown = await page.evaluate(() => [window.__game.buttons().filter((b) => /^skill\d/.test(b.id)).length, [...document.querySelectorAll(".btn")].filter((b) => !b.hidden).map((b) => b.firstChild.textContent)]);
      assert(shown[0] === extra.length && extra.every(([, label]) => shown[1].includes(label)), `${kind}: its buttons ${JSON.stringify(shown)}`);
      for (let i = 0; i < extra.length; i++) {
        const [skill] = extra[i], id = `skill${i + 2}`;
        await page.evaluate(() => { const g = window.__game; g.killAll(); g.godMode(true); g.placeHero(0, 2.6, Math.PI); });
        await page.waitForTimeout(900);
        await page.evaluate((near) => { const g = window.__game; for (const [x, z] of [[0, 1.2], [1.2, 0.6], [-1.2, 0.6]]) g.spawnAt("golem", x, z - (near ? 0 : 1.5)); }, skill !== "leap" && skill !== "deadeye");
        await page.waitForTimeout(150);
        if (skill === "ignite") { await press("attack", true, 3); await page.waitForFunction(() => window.__game.enemyBurning("golem"), null, { timeout: 8000 }); await press("attack", false, 3); } // it needs someone alight
        const was = await total();
        await page.evaluate(() => window.__game.coop.fillRage());
        await press(id, true, 2); await page.waitForTimeout(250); await h.shot(`extra-${kind}-${skill}`); await press(id, false, 2);
        const calls = (await h.info()).calls;
        const hurt = await page.waitForFunction((n) => window.__game.enemies().reduce((q, e) => q + e.hp, 0) < n, was, { timeout: 9000 }).then(() => true, () => false);
        console.log(kind, skill, JSON.stringify({ was, now: await total(), calls }));
        assert(hurt, `${kind}: ${skill} hurts`);
        assert(calls <= 150, `${kind}: ${calls} draw calls`);
      }
    }
  },
  // Co-op with the new heroes: a guest's skills and shots, flown by the host, seen by both.
  "coop-heroes": async (page, h) => {
    const g = await page.context().newPage(), gErrs = [];
    g.on("pageerror", (e) => gErrs.push(String(e)));
    await g.goto(page.url());
    for (const p of [page, g]) { await p.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 }); await p.click("#overlay"); await p.waitForFunction(() => window.__game.state() === "hub"); }
    const pick = async (p, name) => { await p.click(".hub-btn.heroes"); await p.click(`.hero-card:has-text("${name}")`); await p.click(".dialog.heroes .buy:not(.back)"); await p.click(".dialog.heroes .buy.back"); };
    await pick(page, "Samurai");
    const kind = process.env.GUEST ?? "Bomber";
    await pick(g, kind);
    await page.click(".hub-btn.coop"); await page.click("#overlay button:has-text(\"Create a game\")");
    await page.waitForFunction(() => window.__game.coop.net()?.code);
    await g.click(".hub-btn.coop"); await g.fill(".code-in", await page.evaluate(() => window.__game.coop.net().code)); await g.click("#overlay button:has-text(\"Join\")");
    await page.waitForFunction(() => window.__game.coop.net().players === 2);
    for (const p of [page, g]) await p.click("#overlay button:has-text(\"Done\")");
    await page.click(".hub-btn.enter");
    await g.waitForFunction(() => window.__game.coop.mirror()?.room >= 0, null, { timeout: 10000 });
    const me = await g.evaluate(() => window.__game.hero());
    await page.evaluate(([x, z]) => window.__game.spawnAt("knight", x, z), [me.x, me.z - (["Samurai", "Cyborg"].includes(kind) ? 2.4 : 4)]); // Still Water reaches 3 m
    await g.waitForFunction(() => window.__game.enemies().length === 1, null, { timeout: 5000 });
    const press = (p, id, on, n) => p.evaluate(([id, on, n]) => { const q = window.__game, b = q.buttons().find((x) => x.id === id); q.simulateTouch(on ? "start" : "end", n, b.x, b.y); }, [id, on, n]);
    await press(g, "target", true, 4); await press(g, "target", false, 4);
    await g.waitForTimeout(200);
    const seen = g.evaluate(() => new Promise((res) => { const t = performance.now(), k = new Set(), f = () => { for (const s of window.__game.sounds()) k.add(s); performance.now() - t < 1800 ? requestAnimationFrame(f) : res([...k]); }; f(); }));
    await press(g, "skill", true, 2);
    await g.waitForTimeout(350);
    await page.screenshot({ path: "test-results/coop-heroes-host.png" }); await g.screenshot({ path: "test-results/coop-heroes-guest.png" });
    await press(g, "skill", false, 2);
    if (kind === "Bomber") { await g.waitForTimeout(700); await press(g, "skill", true, 6); await g.waitForTimeout(200); await press(g, "skill", false, 6); } // the satchel goes off
    const heard = await seen, left = await page.evaluate(() => window.__game.enemies().reduce((n, e) => n + e.hp, 0));
    console.log("guest", kind, JSON.stringify({ heard, left }));
    assert(left < 40, "the guest's skill lands on the host");
    if (kind === "Bomber") assert(heard.includes("boom"), "the guest hears the satchel go off");
    // Its other skills land on the host too, each through its own button.
    for (const b of await g.evaluate(() => window.__game.buttons().map((q) => q.id).filter((q) => /^skill\d/.test(q)))) {
      await page.evaluate(() => window.__game.killAll());
      await g.waitForFunction(() => !window.__game.enemies().length, null, { timeout: 8000 });
      await page.evaluate(([x, z, d]) => window.__game.spawnAt("golem", x, z + (z > 0 ? -d : d)), [...await g.evaluate(() => { const m = window.__game.hero(); return [m.x, m.z]; }), 2]);
      await g.waitForFunction(() => window.__game.enemies().some((e) => e.kind === "golem"), null, { timeout: 5000 });
      await page.evaluate(() => window.__game.coop.fillRage()); await g.waitForTimeout(200); // Blood Moon needs it
      if (kind === "Arsonist") { await press(g, "attack", true, 8); await page.waitForFunction(() => window.__game.enemyBurning("golem"), null, { timeout: 8000 }); await press(g, "attack", false, 8); } // Flashpoint needs someone alight
      await press(g, b, true, 7); await g.waitForTimeout(200); await press(g, b, false, 7);
      const ok = await page.waitForFunction(() => { const e = window.__game.enemies().find((q) => q.kind === "golem"); return !e || e.hp < e.maxHp; }, null, { timeout: 9000 }).then(() => true, () => false);
      console.log("guest", kind, b, ok);
      assert(ok, `a guest's ${b} lands on the host`);
    }
    assert(!gErrs.length, `guest errors: ${gErrs}`);
  },
  // The jointed Wanderer: run, the three combo strikes, a view cycle mid-attack, death, then idle in a new run.
  "hero-anim": async (page, h) => {
    await h.waitReady();
    const atk = await page.evaluate(() => window.__game.buttons().find((b) => b.id === "attack"));
    // From the south of the start room, 1 s north (5 m) ends near its centre, clear of the doors and walls.
    await page.evaluate(() => {
      const g = window.__game;
      g.godMode(true);
      g.placeHero(0, 4);
      g.simulateTouch("start", 1, 150, 300);
      g.simulateTouch("move", 1, 150, 240);
    });
    await page.waitForTimeout(1000);
    await h.shot("hero-run");
    let a = await page.evaluate(() => ({ ...window.__game.hero.anim }));
    console.log("run anim", JSON.stringify(a));
    assert(a.speed > 0.8, `running speed ${a.speed} > 0.8`);
    // Both hands on the sword: the left fist sits on the grip under the right one.
    const gap = () => page.evaluate(() => window.__game.gripGap());
    let gp = await gap();
    assert(gp < 0.04, `left hand on the grip while running (${gp} m off)`);
    await page.evaluate(() => { window.__game.simulateTouch("end", 1); window.__game.camera.dist = 3.5; }); // closer, so props stay behind the camera
    await page.waitForTimeout(400);
    gp = await gap();
    assert(gp < 0.04, `left hand on the grip at idle (${gp} m off)`);
    const spread = await page.evaluate(() => window.__game.handSpread());
    assert(spread > 0.15, `the left fist is on the hilt, clear of the right forearm (${spread} m)`);

    // Hold Attack; pause in slow motion on each combo's strike frame (the first with p >= hitFrac, so within +0.05).
    // That frame is drawn from the hero's right, a little in front (the camera turns after the hero's update); release turns it back.
    await page.evaluate(([x, y]) => window.__game.simulateTouch("start", 2, x, y), [atk.x, atk.y]);
    for (const c of [0, 1, 2]) {
      await page.evaluate((c) => window.__game.holdWhen(() => {
        const a = window.__game.hero.anim;
        const hit = a.action === "swing" && a.combo === c && a.p >= a.hitFrac;
        if (hit) window.__game.camera.yaw += 1.9;
        return hit;
      }), c);
      await page.waitForFunction(() => window.__game.paused(), null, { timeout: 15000 });
      a = await page.evaluate(() => ({ ...window.__game.hero.anim }));
      assert(a.combo === c && Math.abs(a.p - a.hitFrac) <= 0.05, `combo ${c} held at p ${a.p} (hitFrac ${a.hitFrac})`);
      gp = await gap();
      assert(gp < 0.04, `left hand on the grip in combo ${c} (${gp} m off)`);
      await page.waitForTimeout(150);
      await h.shot(`hero-swing-${c + 1}`);
      await page.evaluate(() => { window.__game.camera.yaw -= 1.9; window.__game.release(); });
    }

    // Cycle third -> top -> first -> third during the held attack: the combo keeps going in every view.
    await page.evaluate(() => {
      const seen = (window.__combos = []);
      window.__comboTimer = setInterval(() => seen.push(window.__game.hero.anim.combo), 30);
    });
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => window.__game.camera.cycle());
      await page.waitForTimeout(900);
      if (i === 1) assert(await page.evaluate(() => window.__game.camera.firstPerson), "first person");
    }
    const combos = await page.evaluate(() => { clearInterval(window.__comboTimer); return window.__combos; });
    const steps = combos.filter((c, i) => i && c !== combos[i - 1]).length;
    console.log("combo steps over the view cycle", steps);
    assert(steps >= 3, `combo advanced ${steps} times`);
    await page.evaluate(() => window.__game.simulateTouch("end", 2));

    const calls = (await h.info()).calls, tris = await page.evaluate(() => window.__game.heroTris());
    const ghost = await page.evaluate(async () => (await import("/src/world/models.js")).makeHero().userData.ghost.index.count / 3);
    // Building him logs nothing (three warns, not errors, about material options it ignores).
    const warns = await page.evaluate(async () => {
      const w = [], warn = console.warn; console.warn = (...a) => w.push(a.join(" "));
      try { (await import("/src/world/models.js")).makeHero(); } finally { console.warn = warn; }
      return w;
    });
    assert(warns.length === 0, `makeHero warns: ${warns[0]}`);
    console.log("hero", JSON.stringify({ calls, tris, ghost }));
    assert(calls <= 150, `calls ${calls} <= 150`);
    assert(tris > 0 && tris <= 22000, `hero triangles, ink line and all, ${tris} <= 22000`);
    assert(ghost <= 9000, `ghost triangles ${ghost} <= 9000`);

    await page.evaluate(() => { window.__game.godMode(false); window.__game.hurt(999); });
    await page.waitForFunction(() => window.__game.hero.anim.deathP === 1, null, { timeout: 10000 }); // the 0.9 s collapse is done
    await page.evaluate(() => { document.getElementById("overlay").style.visibility = "hidden"; }); // see the body behind the end dialog
    await h.shot("hero-death");
    await page.evaluate(() => { document.getElementById("overlay").style.visibility = ""; });

    await page.click("#overlay .card");
    await page.waitForFunction(() => window.__game.state() === "hub");
    await page.click(".hub-btn.enter");
    await page.waitForFunction(() => window.__game.state() === "run");
    await page.waitForTimeout(600);
    a = await page.evaluate(() => ({ ...window.__game.hero.anim }));
    assert(a.deathP === -1 && a.victoryP === -1 && a.action === "none", `new run is idle: ${JSON.stringify(a)}`);
    await h.shot("hero-idle");

    // The boss dies to a real swing: the hero leaves the swing for the victory pose, the trail ends, victoryP reaches 1.
    await page.evaluate(() => {
      const g = window.__game;
      g.clearAll(); g.godMode(true); g.spawn("hollow_regent"); g.setEnemyHp("hollow_regent", 1);
      const b = g.enemies().find((q) => q.kind === "hollow_regent");
      g.placeHero(b.x - 1.2, b.z, Math.PI / 2); // facing +x, at the boss: without shift lock, swings follow the hero's facing
      g.camera.yaw = -Math.PI / 2;
    });
    await page.evaluate(([x, y]) => window.__game.simulateTouch("start", 2, x, y), await page.evaluate(() => { const b = window.__game.buttons().find((q) => q.id === "attack"); return [b.x, b.y]; }));
    await page.waitForFunction(() => window.__game.hero.anim.victoryP >= 0, null, { timeout: 10000 });
    await page.evaluate(() => window.__game.simulateTouch("end", 2));
    await page.waitForFunction(() => window.__game.hero.anim.victoryP === 1, null, { timeout: 1500 });
    const v = await page.evaluate(() => ({ action: window.__game.hero.anim.action, trail: window.__game.moveFx().trail }));
    assert(v.action !== "swing" && !v.trail, `victory ends the swing and its trail: ${JSON.stringify(v)}`);
  },
  // Each kind alone, the hero untouchable: pause on each telegraphed attack (moving the hero aside so the camera
  // sees the enemy side-on), then all four together for the death crumble and the Mote bursts.
  "enemy-anim": async (page, h) => {
    await h.waitReady();
    await page.evaluate(() => { window.__game.godMode(true); window.__game.camera.preset("third"); });
    const shots = [["knight", "windup", 0.8], ["knight", "strike", 0.5], ["archer", "draw", 0.9], ["hollow_regent", "slam", 0.7],
      ["hollow_regent", "sweep", 0.6], ["gargoyle", "swoop", 0.4]];
    for (const [kind, act, p] of shots) {
      await page.evaluate((kind) => {
        const g = window.__game;
        if (!g.enemyState(kind)) { g.clearAll(); g.placeHero(0, 0); g.spawn(kind); }
      }, kind);
      await page.evaluate(([kind, act, p]) => window.__game.holdWhen(() => {
        const g = window.__game, e = g.enemies().find((q) => q.kind === kind);
        if (!e || g.enemyState(kind) !== act || g.enemyProgress(kind) < p) return false;
        // Side-on: step the hero out perpendicular to the enemy's facing, on the side toward the room's centre.
        const f = e.facing, d = kind === "hollow_regent" ? 4.5 : 2.2, sd = Math.cos(f) * -e.x - Math.sin(f) * -e.z > 0 ? 1 : -1;
        const x = e.x + Math.cos(f) * d * sd + Math.sin(f) * 0.6, z = e.z - Math.sin(f) * d * sd + Math.cos(f) * 0.6;
        g.placeHero(x, z);
        g.camera.yaw = Math.atan2(-(e.x - x), -(e.z - z)) + 0.6; // the enemy beside the hero, not behind it
        g.camera.dist = 2.4;
        g.camera.pitch = kind === "hollow_regent" ? 0 : 0.2;
        g.camera.snap();
        return true;
      }, 0.5), [kind, act, p]);
      await page.waitForFunction(() => window.__game.paused(), null, { timeout: 30000 });
      await page.waitForTimeout(150);
      await h.shot(`enemy-${kind}-${act}`);
      await page.evaluate(() => window.__game.release());
    }
    await page.evaluate(() => {
      const g = window.__game;
      g.clearAll(); g.placeHero(0, 3);
      for (const k of ["knight", "gargoyle", "archer", "hollow_regent"]) g.spawn(k);
      g.camera.preset("third");
      g.camera.dist = 9;
      g.camera.pitch = 0.75;
    });
    await page.waitForTimeout(1500);
    // Kill them all; pause mid-crumble, then a few frames into the bursts.
    await page.evaluate(() => {
      const g = window.__game;
      g.killAll();
      g.holdWhen(() => g.enemyProgress("knight") >= 0.6, 0.3); // die progress
    });
    await page.waitForFunction(() => window.__game.paused(), null, { timeout: 10000 });
    await page.waitForTimeout(150);
    await page.evaluate(() => { document.getElementById("overlay").style.visibility = "hidden"; });
    await h.shot("enemy-crumble");
    await page.evaluate(() => {
      const g = window.__game;
      let n = 0;
      g.release();
      g.holdWhen(() => ["knight", "gargoyle", "archer", "hollow_regent"].every((k) => !g.enemyState(k)) && ++n > 6, 0.3);
    });
    await page.waitForFunction(() => window.__game.paused(), null, { timeout: 10000 });
    await page.waitForTimeout(150);
    await page.evaluate(() => { document.getElementById("overlay").style.visibility = "hidden"; }); // the boss's death ends the run
    const fx = await page.evaluate(() => window.__game.fxActive());
    const i = await h.info();
    console.log("burst", JSON.stringify({ fx, i }));
    assert(fx.effects > 0 && fx.effects <= 40, `burst effects ${fx.effects} in (0, 40]`);
    assert(i.calls <= 150, `calls ${i.calls} <= 150`);
    await h.shot("enemy-burst");
    await page.evaluate(() => window.__game.release());
  },
  // Move and skill effects (seed 7, untouchable hero): the combo-3 trail, dash afterimages, the Spin burst and the
  // enemy telegraphs; plus fire-strip damage pausing in a freeze-frame.
  moves: async (page, h) => {
    await h.waitReady();
    // Strip damage runs on sim time: a fresh fx, a strip under one enemy, 50 frozen frames (sim dt 0) then 50 running.
    const strip = await page.evaluate(async () => {
      const THREE = await import("three"), { createFx, CAPS } = await import("/src/game/fx.js");
      const fx = createFx(new THREE.Scene(), CAPS.low), e = { alive: true, flying: false, x: 0, z: 0, radius: 0.4, stripAcc: 0 };
      let dealt = 0;
      const enemies = { list: () => [e], damage: (_, n) => { dealt += n; } };
      fx.fireStrip(-2, 0, 2, 0);
      for (let i = 0; i < 150; i++) fx.update(1 / 60, enemies, 0); // 2.5 s frozen: longer than the strip's 2 s life
      const frozen = dealt;
      for (let i = 0; i < 50; i++) fx.update(1 / 60, enemies, 1 / 60);
      return { frozen, running: dealt };
    });
    const ring = await page.evaluate(async () => {
      const THREE = await import("three"), { createFx, CAPS } = await import("/src/game/fx.js");
      const fx = createFx(new THREE.Scene(), CAPS.low), enemies = { list: () => [], damage() {} };
      fx.ring(0, 0, 3, 0.8);
      for (let i = 0; i < 100; i++) fx.update(1 / 60, enemies, 0); // 1.7 s frozen: longer than the 0.8 s telegraph
      const frozen = fx.active;
      for (let i = 0; i < 60; i++) fx.update(1 / 60, enemies, 1 / 60);
      return { frozen, running: fx.active };
    });
    console.log("ring", JSON.stringify(ring));
    assert(ring.frozen === 1 && ring.running === 0, `a telegraph ring outlives a freeze (${ring.frozen}) and ends once running (${ring.running})`);
    console.log("strip", JSON.stringify(strip));
    assert(strip.frozen === 0 && strip.running >= 4, `strip lives and deals nothing while frozen (${strip.frozen}), some running (${strip.running})`);

    // Low quality's pool full of sparks and footsteps: a warning still shows and a strip still burns. Then every effect, at
    // zero length, writes no bad number, and a pool full of explosions fits the cards.
    const crowd = await page.evaluate(async () => {
      const THREE = await import("three"), { createFx, CAPS } = await import("/src/game/fx.js"), n = CAPS.low.effects, none = { list: () => [], damage() {} };
      const scene = new THREE.Scene(), fx = createFx(scene, CAPS.low), { geometry: g } = scene.children.find((o) => o.geometry?.isInstancedBufferGeometry), bad = [];
      const foe = { alive: true, flying: false, x: 0, y: 0, z: 0, radius: 0.4, stripAcc: 0 };
      let dealt = 0;
      for (let i = 0; i < n; i++) i % 2 ? fx.step(3, 3) : fx.hitSpark(3, 3);
      fx.fireStrip(-1, 0, 1, 0); fx.ring(0, 0, 2, 0.8);
      for (let i = 0; i < 40; i++) fx.update(1 / 60, { list: () => [foe], damage: (_, d) => { dealt += d; } });
      const left = fx.active;
      const calls = { hitSpark: [0, 0], tracer: [0, 0, 0, 0], beam: [0, 0, 0, 0, "#ffffff"], backstab: [0, 0], punch: [0, 0], volley: [0, 0, 1, 0.5], smoke: [0, 0], boom: [0, 0, 2], frost: [0, 0], well: [0, 0, 2, 1], flame: [0, 0, 1], dust: [0, 0], step: [0, 0], arrive: [0, 0, 0.5], spinBurst: [0, 0, 2], zap: [0, 0, 2], moteBurst: [0, 0, 5], burn: [foe], arc: [foe, foe], fireStrip: [0, 0, 0, 0] };
      for (const [k, a] of Object.entries(calls)) {
        fx.clear(); fx[k](...a);
        for (let i = 0; i < 20; i++) { fx.update(1 / 60, none); for (const q of ["a", "b", "tint", "seed"]) if (!g.attributes[q].array.subarray(0, g.instanceCount * g.attributes[q].itemSize).every(Number.isFinite)) bad.push(k); }
      }
      fx.clear();
      for (let i = 0; i < n; i++) fx.boom(0, 0, 2); // each brings its own dust: half the pool, 20 cards and 5
      fx.update(1 / 60, none);
      return { left, dealt, bad, cards: g.instanceCount, n };
    });
    console.log("crowded effects", JSON.stringify(crowd));
    assert(crowd.left === 2 && crowd.dealt >= 4 && !crowd.bad.length && crowd.cards === (crowd.n / 2) * 25, `warnings outlive sparkles, every card fits: ${JSON.stringify(crowd)}`);

    let maxCalls = 0, maxFx = 0;
    const cap = await page.evaluate(() => window.__game.fxCap());
    const sample = async () => {
      const s = await page.evaluate(() => ({ fx: window.__game.fxCount(), i: window.__game.info() }));
      maxCalls = Math.max(maxCalls, s.i.calls); maxFx = Math.max(maxFx, s.fx);
    };
    const btn = await page.evaluate(() => Object.fromEntries(window.__game.buttons().map((b) => [b.id, b])));
    const tap = (id) => page.evaluate(([x, y]) => { window.__game.simulateTouch("start", 3, x, y); setTimeout(() => window.__game.simulateTouch("end", 3), 80); }, [btn[id].x, btn[id].y]);
    const pausedNow = () => page.waitForFunction(() => window.__game.paused(), null, { timeout: 20000 });
    await page.evaluate(() => {
      const g = window.__game;
      g.godMode(true);
      g.placeHero(0, 0);
      g.spawn("knight", 3); g.spawn("archer", 2);
      const es = g.enemies(), cx = es.reduce((s, e) => s + e.x, 0) / es.length, cz = es.reduce((s, e) => s + e.z, 0) / es.length;
      g.camera.preset("third");
      g.camera.yaw = Math.atan2(-cx, -cz); // behind the hero, looking at the group
    });

    // Hold Attack; pause in slow motion late in the third combo hit, the trail drawn from the hero's side.
    await page.evaluate(([x, y]) => window.__game.simulateTouch("start", 2, x, y), [btn.attack.x, btn.attack.y]);
    await page.evaluate(() => window.__game.holdWhen(() => {
      const g = window.__game, a = g.hero.anim, hit = a.action === "swing" && a.combo === 2 && a.p >= 0.55;
      if (hit) { g.camera.yaw = g.hero().facing + Math.PI + 1.9; g.camera.dist = 3.5; g.camera.pitch = 0.2; g.camera.snap(); }
      return hit;
    }, 0.3));
    await pausedNow();
    await page.evaluate(() => window.__game.simulateTouch("end", 2));
    await page.waitForTimeout(150);
    await sample();
    let m = await page.evaluate(() => window.__game.moveFx());
    assert(m.trail, "the combo-3 trail is drawn");
    await h.shot("trail-3");
    await page.evaluate(() => window.__game.release());

    // Dash from the room's centre, seen side-on; pause 0.1 s in (the dash is 0.2 s).
    await page.evaluate(() => {
      const g = window.__game;
      g.clearAll(); g.placeHero(0, 0);
      g.camera.yaw = g.hero().facing + Math.PI / 2; g.camera.dist = 5; g.camera.snap();
    });
    await page.waitForTimeout(300);
    await page.evaluate(() => window.__game.holdWhen(() => window.__game.hero.anim.action !== "dash" && window.__game.moveFx().ghosts >= 2, 1));
    await tap("dash");
    await pausedNow();
    await page.waitForTimeout(150);
    await sample();
    m = await page.evaluate(() => window.__game.moveFx());
    assert(m.ghosts >= 2, `dash afterimages ${m.ghosts} >= 2`);
    await h.shot("dash-ghosts");
    await page.evaluate(() => window.__game.release());

    // Dash with Attack held: the swing owns the pose, yet the three afterimages still spread along the dash.
    await page.evaluate(([x, y]) => { const g = window.__game; g.clearAll(); g.placeHero(0, 0); g.spawn("knight", 2); g.godMode(true); g.simulateTouch("start", 2, x, y); }, [btn.attack.x, btn.attack.y]);
    await page.waitForTimeout(2300); // dash charges back (2 s cooldown)
    await tap("dash");
    const spread = await page.evaluate(() => new Promise((res) => {
      let best = 0, n = 0, over = false;
      const f = () => { const a = window.__game.hero.anim; if (a.dashP >= 0 && a.action === "swing") over = true; best = Math.max(best, window.__game.moveFx().ghostSpread); ++n < 40 ? requestAnimationFrame(f) : res(over ? best : -1); };
      f();
    }));
    await page.evaluate(() => { window.__game.simulateTouch("end", 2); window.__game.release(); });
    assert(spread >= 0, "the swing overlapped the dash");
    assert(spread >= 2, `afterimages spread ${spread.toFixed(2)} m >= 2 with a swing under the dash`);

    // The Spin slash among knights, from above.
    await page.evaluate(() => {
      const g = window.__game;
      g.placeHero(0, 0); g.spawnTest("knight", 3);
      g.camera.preset("third"); g.camera.dist = 7; g.camera.pitch = 0.9; g.camera.snap();
    });
    await page.waitForTimeout(300);
    await page.evaluate(() => window.__game.holdWhen(() => window.__game.hero.anim.action === "skill" && window.__game.hero.anim.p >= 0.6, 0.3));
    await tap("skill");
    await pausedNow();
    await page.waitForTimeout(150);
    await sample();
    await h.shot("spin");
    await page.evaluate(() => window.__game.release());

    // Telegraphs: a knight's wind-up glint, then an archer's bow line, each side-on as in enemy-anim.
    for (const [kind, act, p] of [["knight", "windup", 0.25], ["archer", "draw", 0.8]]) {
      await page.evaluate((kind) => { const g = window.__game; g.clearAll(); g.placeHero(0, 0); g.spawn(kind); }, kind);
      await page.evaluate(([kind, act, p]) => window.__game.holdWhen(() => {
        const g = window.__game, e = g.enemies().find((q) => q.kind === kind);
        if (!e || g.enemyState(kind) !== act || g.enemyProgress(kind) < p) return false;
        const me = g.hero(), dx = e.x - me.x, dz = e.z - me.z, l = Math.hypot(dx, dz) || 1;
        g.camera.yaw = Math.atan2(-dx, -dz) + (kind === "knight" ? 0.9 : 0.5); // the enemy ahead and to one side
        g.camera.dist = kind === "knight" ? 2.6 : 3.5; g.camera.pitch = 0.25;
        g.camera.snap();
        return true;
      }, 0.3), [kind, act, p]);
      await pausedNow();
      await page.waitForTimeout(150);
      await sample();
      await h.shot(kind === "knight" ? "glint" : "bow");
      await page.evaluate(() => window.__game.release());
    }
    console.log("moves", JSON.stringify({ maxCalls, maxFx, cap }));
    assert(maxCalls <= 150, `calls ${maxCalls} <= 150`);
    assert(maxFx <= cap, `effects ${maxFx} <= ${cap}`);
  },
  // The whole feature in one run: pause mid-swing (the hero's box is pixel-identical), finish the floor, the Screen shake setting survives a reload.
  anim: async (page, h) => {
    await h.waitReady();
    let maxCalls = 0;
    const sample = async () => { maxCalls = Math.max(maxCalls, (await h.info()).calls); };
    const dir = await page.evaluate(() => {
      const rs = window.__game.run.rooms();
      window.__game.godMode(true);
      return Object.entries(rs[0].doors).find(([, n]) => rs[n].type === "combat")?.[0];
    });
    assert(dir, "seed 7 has a combat room next to the start");
    await page.evaluate((d) => window.__game.run.enterDoor(d), dir);
    assert(await page.evaluate(() => window.__game.run.state()) === "fight", "the combat room starts a fight");
    const atk = await page.evaluate(() => window.__game.buttons().find((b) => b.id === "attack"));
    await page.evaluate(([x, y]) => window.__game.simulateTouch("start", 2, x, y), [atk.x, atk.y]);
    await page.waitForFunction(() => window.__game.hero.anim.action === "swing", null, { timeout: 10000 });
    await page.click(".menu-btn");
    await page.waitForSelector("#menu .dialog");
    assert(await page.evaluate(() => window.__game.paused()), "the menu pauses the run");
    const pose = () => page.evaluate(() => { const { t, p, phase, action } = window.__game.hero.anim; return { t, p, phase, action }; });
    const s0 = await pose();
    assert(s0.action === "swing", `paused mid-swing (${s0.action})`);
    await page.waitForTimeout(300); // the one paused frame is drawn
    const rect = await page.evaluate(() => window.__game.heroScreenRect());
    assert(rect.w > 5 && rect.h > 5, `hero box ${JSON.stringify(rect)} is on screen`);
    const clip = { x: rect.x, y: rect.y, width: rect.w, height: rect.h };
    const a = await page.screenshot({ clip });
    await page.waitForTimeout(500);
    const b = await page.screenshot({ clip });
    assert(JSON.stringify(await pose()) === JSON.stringify(s0), "the pose clock (t, p, phase) is frozen while paused");
    assert(a.equals(b), "the paused hero's box is pixel-identical 0.5 s apart");
    await sample();
    // Screen shake: off in the menu, saved, still off after a reload.
    const was = await page.evaluate(() => window.__game.feel().enabled);
    assert(was, "Screen shake starts on");
    await page.click("#menu .toggle[data-key=shake]");
    assert(!(await page.evaluate(() => window.__game.feel().enabled)), "the toggle turns Screen shake off");
    await page.click("#menu .resume");
    await page.evaluate(() => window.__game.simulateTouch("end", 2));
    // Clear this room, step back to the start, then finish the floor as `floor` does.
    await page.evaluate(() => window.__game.killAll());
    await page.waitForFunction(() => window.__game.run.state() === "clear", null, { timeout: 5000 });
    assert(await page.evaluate((d) => window.__game.run.enterDoor(d), { n: "s", s: "n", e: "w", w: "e" }[dir]), "the door back is open");
    await page.waitForTimeout(150);
    await walkFloor(page, h, false);
    await sample();
    assert(await page.evaluate(() => window.__game.save().settings.shake) === false, "Screen shake off is saved");
    await page.reload();
    await h.waitReady();
    assert(await page.evaluate(() => window.__game.save().settings.shake) === false, "Screen shake is still off after a reload");
    assert(!(await page.evaluate(() => window.__game.feel().enabled)), "feel is disabled after a reload");
    await page.click(".menu-btn");
    await page.waitForSelector("#menu .dialog");
    assert(!(await page.evaluate(() => document.querySelector("#menu .toggle[data-key=shake]").classList.contains("on"))), "the menu shows Screen shake off");
    console.log("anim", JSON.stringify({ maxCalls }));
    assert(maxCalls <= 150, `calls ${maxCalls} <= 150`);
  },
  // The run shop: button and B key, buying at exactly the price, disabled Buy, reroll costs, pausing, and refusal after death.
  shop: async (page, h) => {
    await h.waitReady();
    const g = (f, ...a) => page.evaluate(f, ...a);
    const label = () => g(() => document.querySelector(".shop-btn small").textContent);
    await g(() => window.__game.giveMotes(40));
    await page.waitForFunction(() => document.querySelector(".shop-btn small").textContent === "40");
    const box = await g(() => { const r = document.querySelector(".shop-btn").getBoundingClientRect(); return [r.width, r.height]; });
    assert(box[0] >= 44 && box[1] >= 44, `shop button ${box} is at least 44px`);
    await page.click(".shop-btn");
    await page.waitForSelector(".runshop .rs-card");
    assert(await g(() => window.__game.paused()), "the shop pauses the simulation");
    const t0 = await g(() => window.__game.hero.anim.t);
    await page.waitForTimeout(500);
    assert((await g(() => window.__game.hero.anim.t)) === t0, "hero anim.t is unchanged while the shop is open");
    const cards = await g(() => document.querySelectorAll(".rs-card").length);
    assert(cards === 3, `3 offers shown, got ${cards}`);
    await h.shot("shop");
    const fit = await g(() => { const r = document.querySelector(".runshop").getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; });
    assert(fit[0] >= 0 && fit[1] >= 0 && fit[2] <= 896 && fit[3] <= 414, `the dialog fits 896x414: ${fit}`);
    // Buy the first card with exactly its price.
    const id = (await g(() => window.__game.run.offers()))[0];
    const price = await g(() => +document.querySelector(".rs-card .buy").textContent.split("\u00b7")[1]);
    await g((d) => window.__game.giveMotes(d), price - (await g(() => window.__game.run.motes())));
    await page.click(".rs-card .buy");
    assert((await g(() => window.__game.run.motes())) === 0, "buying at exactly the price leaves 0 Motes");
    assert((await g((i) => window.__game.run.perks()[i], id)) === 1, "the perk count is +1");
    const offers = await g(() => window.__game.run.offers());
    assert(offers.length === 3 && offers.every(Boolean), "the slot refilled");
    assert(await g(() => [...document.querySelectorAll(".rs-card .buy")].every((b) => b.disabled)), "Buy is disabled when short");
    await g(() => document.querySelector(".rs-card .buy").click()); // a tap on a disabled button
    assert((await g((i) => window.__game.run.perks()[i], id)) === 1 && (await g(() => window.__game.run.motes())) === 0, "a second tap does not buy");
    assert((await g(() => document.querySelector(".rs-card small").textContent)).startsWith("Owned"), "owned count shown");
    // Three of one perk: each shows its bargain, and the shown price is what a buy charges, copy after copy.
    await g(() => { window.__game.run.setOffers(["whetstone", "whetstone", "whetstone"]); document.querySelector(".rs-foot .back").click(); });
    await page.click(".shop-btn");
    await page.waitForSelector(".runshop .rs-card");
    assert((await g(() => document.querySelector(".rs-deal")?.textContent)) === "3 on offer: -50%", "the bargain is shown on the card");
    const paid = [];
    for (let k = 0; k < 3; k++) {
      const slot = await g(() => window.__game.run.offers().indexOf("whetstone"));
      if (slot < 0) break;
      const shown = await g((i) => +document.querySelectorAll(".rs-card .buy")[i].textContent.split("\u00b7")[1], slot);
      await g((d) => window.__game.giveMotes(d), shown - (await g(() => window.__game.run.motes())));
      await g(() => document.querySelector(".rs-foot .back").click()); // reopen: the cards redraw with the new Motes
      await page.click(".shop-btn");
      await page.waitForSelector(".runshop .rs-card");
      assert((await g((i) => +document.querySelectorAll(".rs-card .buy")[i].textContent.split("\u00b7")[1], slot)) === shown, "same price after reopening");
      await g((i) => document.querySelectorAll(".rs-card .buy")[i].click(), slot);
      assert((await g(() => window.__game.run.motes())) === 0, `copy ${k + 1}: charged exactly the shown ${shown}`);
      paid.push(shown);
    }
    console.log("bargain buys", JSON.stringify(paid));
    assert(paid.length >= 2 && paid[0] < paid[1] + 1, `three copies bought at the shown prices: ${paid}`);
    // Reroll: 3 then 5, still 5 on reopening, and 3 again in the next room.
    await page.click(".back"); // the dialog does not watch hook-given Motes: reopen it (the B key) with some
    await page.waitForFunction(() => !document.querySelector(".runshop"));
    await g(() => window.__game.giveMotes(20));
    await page.keyboard.press("b");
    await page.waitForSelector(".runshop");
    const rr = () => g(() => document.querySelector(".rs-foot .buy").textContent);
    assert((await rr()).endsWith("3"), `first reroll costs 3: ${await rr()}`);
    await page.click(".rs-foot .buy");
    assert((await rr()).endsWith("5"), `second reroll costs 5: ${await rr()}`);
    await page.click(".back");
    await page.waitForFunction(() => !document.querySelector(".runshop"));
    assert(!(await g(() => window.__game.paused())), "closing resumes");
    await page.waitForFunction(() => document.querySelector(".shop-btn small").textContent === "17"); // the count follows once the run resumes
    await page.keyboard.press("b");
    await page.waitForSelector(".runshop");
    assert((await rr()).endsWith("5"), "reopening the shop keeps the reroll cost");
    await page.click(".back");
    await page.waitForFunction(() => !document.querySelector(".runshop"));
    // a combat room: a shrine opens its altar choice, where the shop is not openable
    const door = await g(() => { const rs = window.__game.run.rooms(); return Object.entries(rs[window.__game.run.roomId()].doors).find(([, n]) => rs[n].type === "combat")?.[0]; });
    assert(await g((d) => window.__game.run.enterDoor(d), door), "walk into another room");
    await page.keyboard.press("b");
    await page.waitForSelector(".runshop");
    assert((await rr()).endsWith("3"), "the reroll cost resets in the next room");
    await page.click(".back");
    await page.waitForFunction(() => !document.querySelector(".runshop"));
    // Not while dead: the B key does nothing under the end dialog.
    await g(() => window.__game.hurt(9999));
    await page.waitForSelector("#overlay .dialog");
    await page.keyboard.press("b");
    await page.waitForTimeout(300);
    assert(await g(() => !document.querySelector(".runshop")), "B does not open the shop after death");
    assert((await g(() => window.__game.run.state())) === "dead", "the run is still over");
    console.log("shop ok");
  },
  // Rift Boons: pick limits and refunds, then a run uses them up exactly once.
  boons: async (page, h) => {
    await toHub(page, h);
    const g = (f, ...a) => page.evaluate(f, ...a);
    await page.waitForFunction(() => window.__game.saveLoaded() && !document.querySelector(".hub-btn.keeper").disabled);
    await g(() => window.__game.giveTokens(25));
    await page.click(".hub-btn.keeper");
    await page.waitForSelector(".boons .bn-card");
    await h.shot("boons");
    const fit = await g(() => { const r = document.querySelector(".boons").getBoundingClientRect(); return [r.top, r.bottom, r.left, r.right]; });
    assert(fit[0] >= 0 && fit[1] <= 414 && fit[2] >= 0 && fit[3] <= 896, `boons screen fits: ${fit}`);
    const sizes = await g(() => [...document.querySelectorAll(".boons .buy")].map((b) => b.getBoundingClientRect().height));
    assert(sizes.every((v) => v >= 44), `boon buttons >= 44px: ${sizes}`);
    const pick = (id) => page.click(`.boons .buy[data-id=${id}]`);
    const sv = () => g(() => window.__game.save());
    await pick("twin_step"); await pick("rift_wings");
    let s = await sv();
    assert(s.boons.length === 2 && s.tokens === 25 - 10 - 10, `two picks at 10 each: ${JSON.stringify(s)}`);
    assert(await g(() => document.querySelector(".boons .bn-count").textContent) === "Picked 2/2", "Picked 2/2");
    assert(await g(() => document.querySelector(".boons .buy[data-id=bulwark]").disabled), "a third pick is disabled");
    await g(() => document.querySelector(".boons .buy[data-id=bulwark]").click()); // even forced
    assert((await sv()).boons.length === 2, "a third pick is refused");
    await pick("rift_wings");
    s = await sv();
    assert(s.boons.join() === "twin_step" && s.tokens === 15, `unpick refunds: ${JSON.stringify(s)}`);
    await pick("rift_wings");
    await page.click(".boons .back");
    await page.waitForFunction(() => !document.querySelector(".boons"));
    assert(/Next run: Twin Step, Rift Wings/.test(await page.textContent(".hub-next")), "the hub lists the picked boons");
    await enterRun(page);
    s = await sv();
    assert(s.boons.length === 0, "the boons are used up when the run starts");
    assert((await g(() => window.__game.stats().dashCharges)) === 2, "twin step: 2 dash charges");
    assert((await g(() => window.__game.stats().jumps)) === 2, "rift wings: 2 jumps");
    await page.click(".menu-btn");
    await page.click("#menu .abandon");
    await page.waitForSelector("#overlay .dialog[data-kind=end]");
    assert(/\+\d+ Rift Tokens \(rooms/.test(await page.textContent("#overlay .dialog")), "the end dialog shows the token line");
    await page.click("#overlay .card");
    await page.waitForFunction(() => window.__game.state() === "hub");
    assert(!(await page.textContent(".hub-next")), "no boons listed after the run");
    await h.shot("hub-after");
    // In play: Rift Wings jumps again in mid-air (higher than one jump); Ember Blade sets a struck knight burning.
    await g(() => { const G = window.__game; G.startRunWith(["rift_wings", "ember_blade"]); G.godMode(true); G.clearAll(); G.placeHero(0, 0, 0); });
    await page.waitForTimeout(400);
    let peak1 = 0, peak2 = 0;
    await page.keyboard.press("Space");
    for (let i = 0; i < 40; i++) { peak1 = Math.max(peak1, (await g(() => window.__game.hero().y))); await page.waitForTimeout(25); }
    await page.waitForFunction(() => window.__game.hero().y === 0, null, { timeout: 5000 });
    await page.keyboard.press("Space");
    await page.waitForFunction(() => window.__game.hero.anim.vy < 0.2, null, { timeout: 5000 }); // near the top
    await page.keyboard.press("Space");
    for (let i = 0; i < 50; i++) { peak2 = Math.max(peak2, (await g(() => window.__game.hero().y))); await page.waitForTimeout(25); }
    console.log("wings", JSON.stringify({ peak1, peak2 }));
    assert(peak2 > peak1 + 0.5, `a second jump in the air goes higher (${peak1} -> ${peak2})`);
    await page.waitForFunction(() => window.__game.hero().y === 0, null, { timeout: 5000 });
    await g(() => { const G = window.__game; G.placeHero(0, 0, 0); G.spawnAt("knight", 0, 1.6); });
    await page.mouse.move(448, 120);
    await page.mouse.down(); await page.waitForTimeout(150); await page.mouse.up();
    await page.waitForFunction(() => window.__game.enemyBurning("knight"), null, { timeout: 3000 });
    assert((await g(() => window.__game.stats().emberBlade)) === true, "ember blade on");
    console.log("boons ok");
  },
  // Seed 7: Motes from kills and room clears, the Mote cache, the Blood altar, and each boon in play.
  // Mob Info sheets: a new kind's "added to Bestiary" toast, its sheet once the room is clear (the run paused under it), then the hub's
  // Bestiary with the met kind by name and the rest as silhouettes.
  bestiary: async (page, h) => {
    await toHub(page, h);
    const g = (f, ...a) => page.evaluate(f, ...a);
    const fits = (sel) => g((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return r.top >= 0 && r.bottom <= 414 && r.left >= 0 && r.right <= 896; }, sel);
    const MOB_N = await g(async () => Object.keys((await import("/src/core/bestiary.js")).MOBS).length);
    await page.waitForFunction(() => window.__game.saveLoaded());
    await page.click(".hub-btn.bestiary");
    await page.waitForSelector(".bestiary .bt-card");
    assert(await g(() => document.querySelectorAll(".bestiary .bt-card.unknown").length) === MOB_N, `all ${MOB_N} start as silhouettes`);
    assert(await fits(".bestiary"), "the Bestiary fits the screen");
    await h.shot("bestiary-empty");
    await page.click(".bestiary .back");
    await enterRun(page);
    await page.waitForFunction(() => !document.querySelector("#overlay .dialog[data-kind=intro]"), null, { timeout: 8000 });
    await g(() => { const G = window.__game; G.clearAll(); G.spawn("knight", 1); G.killAll(); });
    await page.waitForFunction(() => /Knight added to Bestiary/.test(document.querySelector(".toast").textContent));
    await page.waitForSelector("#overlay .dialog.mob", { timeout: 5000 });
    assert(await g(() => window.__game.paused()), "the run waits under the sheet");
    assert(await fits(".dialog.mob"), "the sheet fits the screen");
    assert(/Health40: about 4 hits/.test(await page.textContent(".mob .stat")), "health in plain numbers");
    await page.waitForTimeout(400);
    await h.shot("mob-sheet");
    await page.click(".mob .back");
    await page.waitForFunction(() => !document.querySelector(".dialog.mob") && !window.__game.paused());
    assert((await g(() => window.__game.save())).bestiary.knight === 1, "one knight defeated, saved");
    await page.click(".menu-btn");
    await page.click("#menu .abandon");
    await page.waitForSelector("#overlay .dialog[data-kind=end]");
    await page.click("#overlay .card");
    await page.waitForFunction(() => window.__game.state() === "hub");
    await page.click(".hub-btn.bestiary");
    await page.waitForSelector(".bestiary .bt-card");
    assert((await page.textContent(".bestiary .bn-count")).includes(`Found 1/${MOB_N}`), `Found 1/${MOB_N}`);
    await h.shot("bestiary-one");
    await page.click(".bestiary .bt-card:not(.unknown)");
    await page.waitForSelector(".dialog.mob");
    await page.click(".mob .back");
    await page.waitForSelector(".bestiary .bt-card"); // back to the Bestiary
  },
  economy: async (page, h) => {
    await h.waitReady();
    const g = (f, ...a) => page.evaluate(f, ...a);
    const DROPS = { knight: 3, gargoyle: 2, archer: 2 };
    const rooms = await g(() => { window.__game.godMode(true); return window.__game.run.rooms(); });
    const boss = rooms.find((r) => r.type === "boss").id, depth = new Map([[0, 0]]);
    for (const id of depth.keys()) for (const n of Object.values(rooms[id].doors)) if (!depth.has(n)) depth.set(n, depth.get(id) + 1);
    let here = 0, cache = null;
    // Walks to a room; fights on the way are cleared, an altar on the way is left. Checks the Mote cache when it is passed.
    const go = async (to, settleLast = true) => {
      const dirs = path(rooms, here, to, boss);
      for (let i = 0; i < dirs.length; i++) {
        const before = await g(() => window.__game.run.motes());
        assert(await g((d) => window.__game.run.enterDoor(d), dirs[i]), `door ${dirs[i]} from ${here}`);
        here = rooms[here].doors[dirs[i]];
        const gain = (await g(() => window.__game.run.motes())) - before;
        if (rooms[here].type === "treasure") {
          const want = cache === null ? 10 + 3 * depth.get(here) : 0;
          assert(gain === want, `treasure room ${here} (depth ${depth.get(here)}) paid ${gain}, want ${want}`);
          cache = gain || cache;
        }
        if (i === dirs.length - 1 && !settleLast) break;
        await page.waitForTimeout(150);
        const st = await g(() => window.__game.run.state());
        if (st === "fight") { await g(() => window.__game.killAll()); await page.waitForFunction(() => window.__game.run.state() === "clear", null, { timeout: 5000 }); }
        if (st === "choose") { await page.click("#overlay .card >> nth=-1"); await page.waitForFunction(() => window.__game.run.state() === "clear", null, { timeout: 5000 }); }
      }
    };
    // A combat room: every kill's drop plus 4 for the clear, and no dialog after it.
    const combat = Object.entries(rooms[0].doors).find(([, n]) => rooms[n].type === "combat");
    await go(combat[1], false);
    const kinds = await g(() => window.__game.enemies().map((e) => e.kind));
    await g(() => window.__game.killAll());
    await page.waitForFunction(() => window.__game.run.state() === "clear", null, { timeout: 5000 });
    let m = await g(() => window.__game.run.motes());
    const want = kinds.reduce((s, k) => s + DROPS[k], 0) + 4;
    console.log("combat room", JSON.stringify({ kinds, motes: m, want }));
    assert(m === want, `clearing ${kinds.join(",")} gave ${m} Motes, want ${want}`);
    assert(!(await page.isVisible("#overlay .dialog")), "no Echo pick after a cleared room");
    // The Mote cache pays once: first entry, then again after leaving.
    const treasure = rooms.find((r) => r.type === "treasure").id, shrine = rooms.find((r) => r.type === "shrine").id;
    await go(treasure);
    assert(cache > 0, "the Mote cache paid");
    await go(rooms[treasure].doors[Object.keys(rooms[treasure].doors)[0]]);
    await go(treasure); // the second visit pays 0 (checked in go)
    // The Blood altar: 20 health for 15 Motes, once.
    await go(shrine, false);
    await page.waitForSelector("#overlay .dialog[data-kind=altar]");
    let st = await g(() => ({ hp: window.__game.hero().hp, motes: window.__game.run.motes(), state: window.__game.run.state() }));
    assert(st.state === "choose" && !(await page.isDisabled("#overlay .card >> nth=0")), "the altar offer is open at full health");
    await h.shot("altar");
    await page.click("#overlay .card >> nth=0");
    await page.waitForFunction(() => window.__game.run.state() === "clear", null, { timeout: 5000 });
    let after = await g(() => ({ hp: window.__game.hero().hp, motes: window.__game.run.motes() }));
    assert(after.hp === st.hp - 20 && after.motes === st.motes + 15, `the altar took 20 health for 15 Motes: ${JSON.stringify({ st, after })}`);
    // A fresh run at 20 health: the altar shows, its offer disabled.
    await g(() => { const G = window.__game; G.startRunWith([]); G.godMode(false); G.hurt(80); G.godMode(true); });
    here = 0; cache = null;
    await go(shrine, false);
    await page.waitForSelector("#overlay .dialog[data-kind=altar]");
    st = await g(() => ({ hp: window.__game.hero().hp, motes: window.__game.run.motes() }));
    assert(st.hp === 20 && await page.isDisabled("#overlay .card >> nth=0"), `the altar offer is disabled at ${st.hp} health`);
    assert((await page.textContent("#overlay .dialog")).includes("You need more than one heart."), "the altar says why");
    await page.click("#overlay .card >> nth=0", { force: true }); // a tap on the disabled offer does nothing
    assert(await g(() => window.__game.run.state()) === "choose", "the disabled offer does not close the altar");
    await page.click("#overlay .card >> nth=-1");
    await page.waitForFunction(() => window.__game.run.state() === "clear", null, { timeout: 5000 });
    after = await g(() => ({ hp: window.__game.hero().hp, motes: window.__game.run.motes() }));
    assert(after.hp === 20 && after.motes === st.motes, "leaving the altar costs nothing");

    // Second Anchor: blocked damage never spends it; one 999 hit leaves 50%, the next one kills.
    await g(() => { const G = window.__game; G.startRunWith(["second_anchor"]); G.clearAll(); G.godMode(true); G.hurt(999); });
    let a = await g(() => ({ anchor: window.__game.anchor(), ...window.__game.hero() }));
    assert(a.anchor === 1 && a.hp === 100, `god mode keeps the anchor: ${JSON.stringify(a)}`);
    await g(() => { window.__game.godMode(false); window.__game.hurt(999); });
    a = await g(() => ({ anchor: window.__game.anchor(), ...window.__game.hero() }));
    assert(a.anchor === 0 && a.hp === 50 && !a.dead, `the anchor saved at 50%: ${JSON.stringify(a)}`);
    await g(() => window.__game.hurt(999));
    assert((await g(() => window.__game.hero())).hp === 50, "1 s of i-frames after the save");
    await page.waitForTimeout(1300);
    await g(() => window.__game.hurt(999));
    a = await g(() => ({ anchor: window.__game.anchor(), ...window.__game.hero() }));
    assert(a.dead && a.hp === 0, `the next killing blow kills: ${JSON.stringify(a)}`);

    // Thunder Rite: the hero's own skill, and lightning on the 3 nearest of 4 for 20.
    await g(() => { const G = window.__game; G.startRunWith(["thunder_rite"]); G.godMode(true); G.clearAll(); G.placeHero(0, 0);
      G.spawnAt("knight", 2, 0); G.spawnAt("knight", 0, 4.5); G.spawnAt("knight", -5, 0); G.spawnAt("knight", 7, 4); });
    await page.waitForTimeout(200);
    await page.mouse.click(448, 120, { button: "right" }); // M2: the skill
    await page.waitForTimeout(700);
    const es = await g(() => window.__game.enemies().map((e) => e.hp).sort((a, b) => a - b));
    console.log("thunder", JSON.stringify(es));
    assert(es.join() === "20,20,40", `the spin (25) and the lightning (20) fell the near one, two more took 20: ${es}`);
    assert((await g(() => window.__game.hero())).skillCd > 4, "the skill is on cooldown");

    // Lucky Coin: 3 offers, the first reroll of a visit free, then 5 (25 Motes given to test it).
    await g(() => { window.__game.startRunWith(["lucky_coin"]); window.__game.giveMotes(25); });
    let o = await g(() => ({ motes: window.__game.run.motes(), offers: window.__game.run.offers() }));
    assert(o.motes === 25 && o.offers.length === 3 && o.offers.every(Boolean), `lucky coin: ${JSON.stringify(o)}`);
    assert(await g(() => window.__game.run.reroll()) && await g(() => window.__game.run.motes()) === 25, "the first reroll is free");
    assert(await g(() => window.__game.run.reroll()) && await g(() => window.__game.run.motes()) === 20, "the second reroll costs 5");
    // A buy pays the price, grants one stack and refills only that slot.
    o = await g(() => window.__game.run.offers());
    await g(() => window.__game.giveMotes(100));
    assert(await g(() => window.__game.run.buy(0)), "buy succeeds");
    const o2 = await g(() => window.__game.run.offers()), perks = await g(() => window.__game.run.perks());
    assert(perks[o[0]] === 1 && o2[0] !== o[0] && o2.slice(1).join() === o.slice(1).join(), `bought ${o[0]}: ${JSON.stringify({ o, o2, perks })}`);
    const left = await g(() => { const r = window.__game.run; for (let i = 0; i < 50 && r.buy(1); i++); return r.motes(); });
    assert(left >= 0 && !(await g(() => window.__game.run.buy(1))), `buying stops when the Motes run out, never below 0 (${left} left)`);
    // Lucky Coin's coin flip: about 1 in 3 buys cost nothing.
    const flips = await g(() => {
      const G = window.__game, r = G.run; G.giveMotes(5000); let free = 0, paid = 0;
      for (let i = 0; i < 30; i++) { const m = r.motes(); if (!r.buy(i % 3)) continue; if (r.motes() === m) free++; else paid++; }
      return { free, paid };
    });
    assert(flips.free >= 4 && flips.paid >= 10, `about a third of the buys are free: ${JSON.stringify(flips)}`);
  },
  // Whole economy: a v1 save converts to tokens, a boon and a shop buy in one run, a win pays out exactly.
  "economy-run": async (page, h) => {
    await h.waitReady();
    const g = (f, ...a) => page.evaluate(f, ...a);
    await g(() => localStorage.setItem("drift-anchor-save", JSON.stringify({ version: 1, motes: 95, unlocks: ["second_dash"] })));
    await page.reload();
    await toHub(page, h);
    await page.waitForFunction(() => window.__game.saveLoaded() && !document.querySelector(".hub-btn.keeper").disabled);
    assert((await g(() => window.__game.save())).tokens === 15, "v1 save: 9 + 6 = 15 tokens");
    assert(/Rift Tokens 15/.test(await page.textContent(".hub-stats")), "the hub shows 15 tokens");
    await page.click(".hub-btn.keeper");
    await page.click(".bn-card .buy[data-id=lucky_coin]");
    await page.click(".boons .back");
    await page.waitForFunction(() => !document.querySelector(".boons"));
    await enterRun(page);
    assert((await g(() => window.__game.stats().dashCharges)) === 1, "the hero has 1 dash");
    assert((await g(() => window.__game.run.offers())).length === 3 && (await g(() => window.__game.run.motes())) === 0, "lucky coin: 3 offers, no starting Motes");
    const rooms = await g(() => { window.__game.godMode(true); return window.__game.run.rooms(); });
    const [dir, n] = Object.entries(rooms[0].doors).find(([, n]) => rooms[n].type === "combat");
    assert(await g((d) => window.__game.run.enterDoor(d), dir), "enter a combat room");
    await page.waitForTimeout(150);
    const kinds = await g(() => window.__game.enemies().map((e) => e.kind));
    await g(() => window.__game.killAll());
    await page.waitForFunction(() => window.__game.run.state() === "clear", null, { timeout: 5000 });
    const drops = { knight: 3, gargoyle: 2, archer: 2 };
    const want = kinds.reduce((s, k) => s + drops[k], 0) + 4;
    assert((await g(() => window.__game.run.motes())) === want, `Motes ${await g(() => window.__game.run.motes())} = ${want}`);
    // Buy through the real Shop button and card.
    await page.click(".shop-btn");
    await page.waitForSelector(".runshop .rs-card");
    const price = await g(() => +document.querySelector(".rs-card .buy").textContent.split("\u00b7")[1]);
    await page.click(".rs-card .buy");
    assert((await g(() => window.__game.run.motes())) === want - price, "the card paid its price");
    assert(Object.keys(await g(() => window.__game.run.perks())).length === 1, "one perk bought");
    assert((await h.info()).calls <= 150, "calls <= 150 with the shop open");
    await page.click(".runshop .back");
    await page.waitForFunction(() => !document.querySelector(".runshop"));
    // Back through the door, then the whole floor and the boss.
    const back = Object.entries(rooms[n].doors).find(([, t]) => t === 0)[0];
    assert(await g((d) => window.__game.run.enterDoor(d), back), "back to the start room");
    await walkFloor(page, h, false, false);
    const t = await g(() => ({ rooms: window.__game.run.cleared(), boss: window.__game.run.bossKilled() }));
    assert((await h.info()).calls <= 150, "calls <= 150 at the end");
    assert(t.boss && t.rooms >= 1, `the boss fell after ${t.rooms} cleared rooms`);
    await page.waitForSelector("#overlay .dialog[data-kind=end]");
    const earned = t.rooms + 5 + 3;
    assert(new RegExp(`\\+${earned} Rift Tokens`).test(await page.textContent("#overlay .dialog")), `the end dialog shows +${earned}`);
    await page.click("#overlay .card");
    await page.waitForFunction(() => window.__game.state() === "hub");
    await page.waitForTimeout(300);
    assert((await g(() => window.__game.save())).tokens === 15 - 10 + earned, `hub tokens ${(await g(() => window.__game.save())).tokens} = ${15 - 10 + earned}`);
    assert(new RegExp(`Rift Tokens ${15 - 10 + earned}\\b`).test(await page.textContent(".hub-stats")), "the hub shows the total");
    console.log("economy-run", JSON.stringify({ rooms: t.rooms, tokens: 15 - 10 + earned }));
  },
  // High on a phone (no saved quality): real shadows from the hero (drawn after the style pass, cast by its
  // world-scene proxy) and from a knight's bent limbs; then Low from the pause menu, at once and in the next room.
  shadows: async (page, h) => {
    await h.waitReady();
    const sh = () => page.evaluate(() => window.__game.shadows());
    let s = await sh();
    assert(s.dynamic && !s.blobs && s.hero && s.map === 2048, `phone default is High with real shadows: ${JSON.stringify(s)}`);
    // Side-lit views: the camera looks across the sun (from +x, +z), so shadows fall to the right of the screen.
    await page.evaluate(() => {
      const g = window.__game;
      g.godMode(true); g.placeHero(0, 1, 0); g.camera.preset("third");
      g.camera.yaw = Math.atan2(0.61, -0.79); g.camera.dist = 3; g.camera.pitch = 0.85; g.camera.snap();
    });
    await page.waitForTimeout(1500);
    await h.shot("shadow-hero");
    await page.evaluate(() => { const g = window.__game; g.clearAll(); g.placeHero(0, 0); g.spawnAt("knight", 3, -0.5); g.wake(); });
    await page.evaluate(() => {
      const g = window.__game;
      let placed = false;
      g.holdWhen(() => {
        const e = g.enemies().find((q) => q.kind === "knight");
        if (!e || g.enemyState("knight") !== "windup") return false;
        if (!placed) { // once, early in the windup: the knight turns to the hero before the blade is up
          placed = true;
          g.placeHero(e.x + 0.61 * 2.5, e.z - 0.79 * 2.5);
          g.camera.yaw = Math.atan2(0.61, -0.79); g.camera.dist = 3; g.camera.pitch = 0.85; g.camera.snap();
        }
        return g.enemyProgress("knight") >= 0.85;
      }, 0.3);
    });
    await page.waitForFunction(() => window.__game.paused(), null, { timeout: 30000 });
    await page.waitForTimeout(150);
    await h.shot("shadow-knight");
    await page.evaluate(() => window.__game.release());
    const calls = (await h.info()).calls;
    assert(calls <= 150, `calls ${calls} <= 150`);

    // Low through the pause menu: static map, blobs back, the hero proxy off. No errors (checked by the runner).
    await page.click(".menu-btn");
    await page.waitForSelector("#menu .dialog");
    await page.click("#menu .seg [data-q=low]");
    await page.click("#menu .resume");
    await page.waitForTimeout(500);
    s = await sh();
    assert(!s.dynamic && s.blobs && !s.hero, `Low at once: ${JSON.stringify(s)}`);
    const dir = await page.evaluate(() => { window.__game.clearAll(); return Object.keys(window.__game.run.rooms()[0].doors)[0]; });
    assert(await page.evaluate((d) => window.__game.run.enterDoor(d), dir), "next room");
    await page.evaluate(() => window.__game.spawn("knight", 2));
    await page.waitForTimeout(1500);
    s = await sh();
    assert(!s.dynamic && s.blobs && !s.hero, `Low in the next room: ${JSON.stringify(s)}`);
    await h.shot("shadow-low");
  },
  storm: async (page, h) => {
    await h.waitReady();
    await page.evaluate(() => {
      const g = window.__game;
      g.giveItem("chain", 20); g.giveItem("ember", 20); g.godMode(true); g.spawn("archer", 30);
      g.camera.preset("top");
      const b = g.buttons().find((q) => q.id === "attack");
      g.simulateTouch("start", 1, 150, 300);
      g.simulateTouch("start", 2, b.x, b.y);
    });
    let maxP = 0, maxCalls = 0, maxFx = 0, maxNum = 0;
    for (let i = 0; i < 20; i++) {
      await steerAtNearest(page); // so hits and item procs keep flowing
      await page.waitForTimeout(250);
      const s = await page.evaluate(() => ({ p: window.__game.projectilesActive(), fx: window.__game.fxActive(), i: window.__game.info() }));
      maxP = Math.max(maxP, s.p); maxCalls = Math.max(maxCalls, s.i.calls);
      maxFx = Math.max(maxFx, s.fx.effects); maxNum = Math.max(maxNum, s.fx.numbers);
      if (i === 6) await h.shot("storm");
    }
    await page.evaluate(() => window.__game.simulateTouch("cancel"));
    // Everything left dies at once: the crumbles and Mote bursts stay within the budget and the effect cap.
    await page.evaluate(() => window.__game.killAll());
    for (let i = 0; i < 8; i++) {
      await page.waitForTimeout(120);
      const s = await page.evaluate(() => ({ fx: window.__game.fxActive(), i: window.__game.info() }));
      maxCalls = Math.max(maxCalls, s.i.calls); maxFx = Math.max(maxFx, s.fx.effects);
      if (i === 3) await h.shot("storm-burst");
    }
    const kills = await page.evaluate(() => window.__game.kills());
    // A room change must drop every live effect, number and projectile.
    await page.evaluate(() => { window.__game.spawn("archer", 3); window.__game.clearAll(); });
    await page.waitForTimeout(300);
    const after = await page.evaluate(() => ({ fx: window.__game.fxActive(), p: window.__game.projectilesActive(), e: window.__game.enemies().length }));
    console.log("after clearAll", JSON.stringify(after));
    assert(after.fx.effects === 0 && after.fx.numbers === 0 && after.p === 0 && after.e === 0, "clearAll leaves nothing live");
    console.log("storm", JSON.stringify({ maxP, maxCalls, maxFx, maxNum, kills }));
    const cap = await page.evaluate(async () => { const { CAPS } = await import("/src/game/fx.js"); return Object.values(CAPS).find((c) => c.effects === window.__game.fxCap()); });
    assert(maxP <= cap.projectiles, `projectiles ${maxP} <= ${cap.projectiles}`);
    assert(maxFx <= cap.effects && maxNum <= cap.numbers, `effects ${maxFx} <= ${cap.effects}, numbers ${maxNum} <= ${cap.numbers}`);
    assert(maxCalls <= 150, `calls ${maxCalls} <= 150`);
  },
};

const name = process.argv[2] ?? "smoke";
if (!scenarios[name]) { console.error(`Unknown scenario "${name}". Known: ${Object.keys(scenarios).join(", ")}`); process.exit(2); }

const port = process.env.PORT ?? "8080";
const server = spawn("python3", ["-m", "http.server", port], { cwd: root, stdio: "ignore" });
let browser, failed = false;
const errs = [];
try {
  for (let i = 0; ; i++) {
    if (server.exitCode !== null) throw new Error("http.server exited (is its port already in use?)");
    try { if ((await fetch(`http://localhost:${port}/`)).ok) break; } catch {}
    if (i > 50) throw new Error("http.server did not answer");
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const ctx = await browser.newContext({ ...(name === "pc-hud" ? { viewport: { width: 1280, height: 720 } } : { viewport: { width: 896, height: 414 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }) });
  const page = await ctx.newPage();
  page.on("console", (m) => m.type() === "error" && errs.push("console: " + m.text()));
  page.on("pageerror", (e) => errs.push("pageerror: " + e));
  mkdirSync(`${root}/test-results`, { recursive: true });
  const h = {
    shot: (n) => page.screenshot({ path: `${root}/test-results/${n}.png` }),
    info: () => page.evaluate(() => window.__game.info()),
    waitReady: () => page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 }),
  };
  // Every scenario but "full" boots straight into a run, past the title and hub.
  // Phones start on High; these frame-timing scenarios start on Low (SwiftShader draws High at a few FPS).
  const low = ["endless", "pc-hud", "perks", "coop-heroes", "full", "hero-anim", "moves", "aim", "economy", "coop", "jump", "guard", "chain", "caves-enemies", "maw", "airborne", "perks2"].includes(name);
  // Every scenario starts in a known world (the order is random otherwise); single-floor ones stop after it (?worlds=1).
  const world = { "caves-look": "caves", "caves-enemies": "caves", maw: "caves" }[name] ?? "medieval";
  const oneWorld = ["full", "endless", "floor", "hero-anim", "anim", "economy-run"].includes(name);
  await page.goto(`http://localhost:${port}/?test=1&world=${world}${oneWorld ? "&worlds=1" : ""}${name.startsWith("coop") ? "&net=bc" : ""}${["full", "slowsave", "boons", "bestiary", "economy-run", "coop", "coop-heroes", "endless", "colors"].includes(name) ? "" : "&skip=run"}${["floor", "full", "door-walk", "moves", "anim", "aim", "economy", "economy-run", "shop", "chain", "coop", "endless"].includes(name) ? "&seed=7" : ""}${low ? "&quality=low" : ""}${name === "bestiary" ? "" : "&sheets=0"}`);
  await scenarios[name](page, h);
  console.log(JSON.stringify(await h.info()));
  if (errs.length) { failed = true; console.error(errs.join("\n")); }
} catch (e) {
  failed = true;
  console.error(e);
  if (errs.length) console.error(errs.join("\n")); // page errors explain most failures
} finally {
  await browser?.close();
  server.kill();
}
console.log(failed ? `FAIL ${name}` : `PASS ${name}`);
process.exit(failed ? 1 : 0);
