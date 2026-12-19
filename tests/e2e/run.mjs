// Run: node tests/e2e/run.mjs [scenario]   (starts its own server on :8080)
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
  for (let i = 0; i < 16; i++) {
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

// Seed 7: visit every room in BFS order (clearing fights, taking the first Echo, leaving the shrine), then the boss.
async function walkFloor(page, h, shots = true) {
  const run = () => page.evaluate(() => ({ state: window.__game.run.state(), id: window.__game.run.roomId() }));
  const rooms = await page.evaluate(() => { window.__game.godMode(true); return window.__game.run.rooms(); });
  const boss = rooms.find((r) => r.type === "boss").id;
  const order = [0];
  for (const id of order) for (const n of Object.values(rooms[id].doors)) if (!order.includes(n) && n !== boss) order.push(n);
  order.push(boss);
  let here = 0, echoShot = !shots, picks = 0;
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
      await page.waitForFunction(() => window.__game.run.state() === "choose", null, { timeout: 5000 });
      s = await run();
    }
    if (s.state === "choose") {
      const kind = await page.getAttribute("#overlay .dialog", "data-kind");
      if (kind === "echo") {
        await page.waitForTimeout(300);
        if (!echoShot) { await h.shot("floor-echo"); echoShot = true; }
        picks++;
        await page.click("#overlay .card >> nth=0");
      } else await page.click("#overlay .card >> nth=-1"); // shrine: leave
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
  const end = await page.evaluate(() => ({ state: window.__game.run.state(), motes: window.__game.run.motes(), items: window.__game.run.items(), echoes: window.__game.run.echoes() }));
  console.log("floor", JSON.stringify({ rooms: rooms.length, picks, ...end }));
  assert(picks >= 1 && (echoShot || !shots), "an Echo choice was shown");
  assert(end.state === "victory", `state ${end.state} is victory`);
  assert(Object.keys(end.items).length >= 1, "the treasure room gave an item");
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
const hubMotes = async (page) => Number((await page.textContent(".hub-stats")).match(/Motes (\d+)/)[1]);
const vitalityRow = ".shop-row[data-id=vitality] .buy";

async function enterRun(page) {
  await page.click(".hub-btn.enter");
  await page.waitForFunction(() => window.__game.state() === "run");
  await page.waitForSelector("#overlay .dialog[data-kind=intro]");
  await page.click("#overlay"); // a tap dismisses the world intro
  await page.waitForSelector("#overlay", { state: "hidden" });
}

const scenarios = {
  // Shift lock: the hero faces where the camera looks. Target: the camera locks on to an enemy and the hero
  // faces and swings at it; auto picks and re-picks the nearest, manual steps through them with Tab/Target.
  aim: async (page, h) => {
    const g = (f, ...a) => page.evaluate(f, ...a);
    const off = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    const swing = async () => { await page.keyboard.down("j"); await page.waitForTimeout(250); await page.keyboard.up("j"); await page.waitForTimeout(400); };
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
    await page.keyboard.press("Tab");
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
    await page.keyboard.press("Tab"); await page.waitForTimeout(100);
    a = await g(() => window.__game.aim());
    assert(!a.lockOn && !a.target, "Tab turns auto lock-on off: " + JSON.stringify(a));
    await g(() => window.__game.killAll());
    // Manual: Tab steps nearest-first, swings go to the lock, past the last it lets go; a dead lock lets go.
    await g(() => { const G = window.__game; G.setSetting("targeting", "manual"); G.spawnAt("knight", 0, 3); G.spawnAt("knight", 4, 0); });
    await page.waitForTimeout(300);
    await page.keyboard.press("Tab"); await page.waitForTimeout(100);
    await page.keyboard.press("Tab"); await page.waitForTimeout(900);
    a = await g(() => window.__game.aim());
    assert(a.target && Math.abs(a.target[0] - 4) < 1 && a.camOff < 0.15, "second Tab locks the second-nearest and turns the camera: " + JSON.stringify(a));
    await swing();
    f = await g(() => window.__game.hero().facing);
    assert(off(f, Math.PI / 2) < 0.3, "manual swing faces the lock: " + f);
    await page.keyboard.press("Tab"); await page.waitForTimeout(100);
    a = await g(() => window.__game.aim());
    assert(!a.target, "Tab past the last lets go");
    await page.keyboard.press("Tab"); await page.waitForTimeout(100);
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
        await page.keyboard.press("Tab");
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
    assert(await hubMotes(page) === 0, "a fresh save has 0 Motes");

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
    assert(banked.motes > 0 && banked.runs === 1 && banked.wins === 1, "the run was banked");

    // Reload: the local fallback keeps the Motes.
    await page.reload();
    await toHub(page, h);
    const motes = await hubMotes(page);
    assert(motes === banked.motes, `hub shows ${motes} Motes after reload (want ${banked.motes})`);

    // Buy Vitality at the keeper, reload, still owned.
    await page.click(".hub-btn.keeper");
    await page.waitForSelector("#overlay .dialog[data-kind=shop]");
    await page.click(vitalityRow);
    assert((await page.textContent(vitalityRow)) === "Owned", "vitality shows Owned after buying");
    await h.shot("shop");
    await page.click("#overlay .back");
    await page.reload();
    await toHub(page, h);
    await page.click(".hub-btn.keeper");
    assert((await page.textContent(vitalityRow)) === "Owned", "vitality is still owned after reload");
    await page.click("#overlay .back");

    // Rotate to portrait mid-fight: paused behind #rotate; back to landscape, the hero is still in the room.
    await enterRun(page);
    const maxHp = await page.evaluate(() => window.__game.stats().maxHp);
    assert(maxHp === 115, `vitality gives max health ${maxHp} = 115`);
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

    // Abandon (from the auto-pause menu, over an open Echo choice) banks the run like a death.
    await page.evaluate(() => window.__game.killAll());
    await page.waitForSelector("#overlay .dialog[data-kind=echo]");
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
  },
  // A cloud save that answers late: the keeper's Buy stays disabled until load() settles, and a purchase
  // made after that is neither reverted by the merge nor lost on the db.
  slowsave: async (page, h) => {
    await page.addInitScript(() => {
      const held = new Promise((r) => { window.__releaseDb = r; });
      const doc = {
        get: () => held.then(() => ({ exists: !!window.__dbData, data: () => window.__dbData })),
        set: async (o) => { window.__dbData = o; },
      };
      window.__dbData = { version: 1, rev: 5, motes: 100, unlocks: [], runs: 3, wins: 1 };
      window.claude = { use: async (n) => (n === "db" ? { doc: () => doc } : n === "user" ? { id: async () => "u1" } : null) };
    });
    await page.evaluate(() => localStorage.setItem("drift-anchor-save", JSON.stringify({ version: 1, rev: 5, motes: 100, unlocks: [], runs: 3, wins: 1 })));
    const t0 = Date.now();
    await page.reload();
    await h.waitReady();
    await page.click("#overlay");
    await page.waitForFunction(() => window.__game.state() === "hub");
    await page.click(".hub-btn.keeper");
    console.log("shop open after", Date.now() - t0, "ms; loaded:", await page.evaluate(() => window.__game.saveLoaded()));
    assert(!(await page.evaluate(() => window.__game.saveLoaded())), "the save is still loading");
    assert(await page.isDisabled(vitalityRow), "Buy is disabled while the save loads");
    assert((await page.textContent(vitalityRow)) === "Loading save\u2026", "Buy says the save is loading");
    await h.shot("shop-loading");
    await page.evaluate(() => window.__releaseDb());
    await page.waitForFunction((sel) => !document.querySelector(sel).disabled, vitalityRow);
    await page.click(vitalityRow);
    await page.waitForTimeout(500);
    const r = await page.evaluate(() => ({ save: window.__game.save(), db: window.__dbData }));
    console.log("after buy", JSON.stringify(r));
    assert(r.save.unlocks.includes("vitality") && r.save.motes === 70 && r.save.rev === 6, "the purchase stands in memory");
    assert(r.db.unlocks.includes("vitality") && r.db.rev === 6, "the purchase reached the db");
    assert((await page.textContent(vitalityRow)) === "Owned", "vitality shows Owned");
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
    const tris = await page.evaluate(() => window.__game.modelTris());
    console.log("model tris", JSON.stringify(tris));
    for (const [k, n] of Object.entries(tris)) assert(n <= (k === "hollow_regent" || k === "hero" ? 2000 : 300), `${k} has ${n} triangles`);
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
        assert(Math.abs(x) <= 8.75 && Math.abs(z) <= 5.75 && y <= 4.35, `third: camera stays inside the room ${[x, y, z].map((v) => v.toFixed(2))}`);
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
      assert(i.calls < 140, `crowd ${view}: calls ${i.calls} < 140 (instanced crowds)`);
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
    await page.evaluate(() => { window.__game.simulateTouch("end", 1); window.__game.camera.dist = 3.5; }); // closer, so props stay behind the camera
    await page.waitForTimeout(400);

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
    console.log("hero", JSON.stringify({ calls, tris, ghost }));
    assert(calls <= 150, `calls ${calls} <= 150`);
    assert(tris > 0 && tris <= 2000, `hero triangles ${tris} <= 2000`);
    assert(ghost <= 800, `ghost triangles ${ghost} <= 800`);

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
    // Clear this room, take its Echo, step back to the start, then finish the floor as `floor` does.
    await page.evaluate(() => window.__game.killAll());
    await page.waitForFunction(() => window.__game.run.state() === "choose", null, { timeout: 5000 });
    await page.waitForTimeout(300);
    await page.click("#overlay .card >> nth=0");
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
    assert(maxP <= 60, `projectiles ${maxP} <= 60 (low cap)`);
    assert(maxFx <= 40 && maxNum <= 20, `effects ${maxFx} <= 40, numbers ${maxNum} <= 20`);
    assert(maxCalls <= 150, `calls ${maxCalls} <= 150`);
  },
};

const name = process.argv[2] ?? "smoke";
if (!scenarios[name]) { console.error(`Unknown scenario "${name}". Known: ${Object.keys(scenarios).join(", ")}`); process.exit(2); }

const server = spawn("python3", ["-m", "http.server", "8080"], { cwd: root, stdio: "ignore" });
let browser, failed = false;
try {
  for (let i = 0; ; i++) {
    if (server.exitCode !== null) throw new Error("http.server exited (is port 8080 already in use?)");
    try { if ((await fetch("http://localhost:8080/")).ok) break; } catch {}
    if (i > 50) throw new Error("http.server did not answer");
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const ctx = await browser.newContext({ viewport: { width: 896, height: 414 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on("console", (m) => m.type() === "error" && errs.push("console: " + m.text()));
  page.on("pageerror", (e) => errs.push("pageerror: " + e));
  mkdirSync(`${root}/test-results`, { recursive: true });
  const h = {
    shot: (n) => page.screenshot({ path: `${root}/test-results/${n}.png` }),
    info: () => page.evaluate(() => window.__game.info()),
    waitReady: () => page.waitForFunction(() => window.__game?.ready, null, { timeout: 30000 }),
  };
  // Every scenario but "full" boots straight into a run, past the title and hub.
  await page.goto(`http://localhost:8080/?test=1${name === "full" || name === "slowsave" ? "" : "&skip=run"}${["floor", "full", "door-walk", "moves", "anim", "aim"].includes(name) ? "&seed=7" : ""}`);
  await scenarios[name](page, h);
  console.log(JSON.stringify(await h.info()));
  if (errs.length) { failed = true; console.error(errs.join("\n")); }
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser?.close();
  server.kill();
}
console.log(failed ? `FAIL ${name}` : `PASS ${name}`);
process.exit(failed ? 1 : 0);
