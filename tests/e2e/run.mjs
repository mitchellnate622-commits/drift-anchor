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

const scenarios = {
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
    for (const [k, n] of Object.entries(tris)) assert(n <= (k === "hollow_regent" ? 2000 : 300), `${k} has ${n} triangles`);
    // Third person last, with the hero near the south wall so that wall sits between camera and hero.
    for (const [view, x, z] of [["top", 0, 0], ["first", 0, 0], ["third", -2, 4.4]]) {
      await page.evaluate(([v, x, z]) => { window.__game.placeHero(x, z); window.__game.camera.preset(v); }, [view, x, z]);
      await page.waitForTimeout(2500);
      const i = await h.info();
      console.log(view, JSON.stringify(i));
      assert(i.calls > 0 && i.calls <= 150, `${view}: calls ${i.calls} in (0, 150]`);
      assert(i.triangles <= 150000, `${view}: triangles ${i.triangles} <= 150000`);
      if (view === "third") {
        const faded = await page.evaluate(() => window.__game.fadedWalls());
        assert(faded >= 1, `third: ${faded} faded walls >= 1`);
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
      assert(i.calls <= 150, `crowd ${view}: calls ${i.calls} <= 150`);
      await h.shot(`view-crowd-${view}`);
    }
    // Room swaps must not leak GPU geometries.
    const mem = await page.evaluate(() => window.__game.cycleRooms(20));
    console.log("cycleRooms", JSON.stringify(mem));
    assert(mem.last - mem.first <= 2, `geometries grew from ${mem.first} to ${mem.last} over 20 rooms`);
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
  await page.goto("http://localhost:8080/?test=1");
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
