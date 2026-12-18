// Run: tools/serve.sh & node tests/e2e/probe.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright"); // global install, resolved via NODE_PATH
const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const p = await (await b.newContext({ viewport: { width: 896, height: 414 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true })).newPage();
const errs = [];
p.on("console", m => m.type() === "error" && errs.push(m.text()));
p.on("pageerror", e => errs.push(String(e)));
await p.goto("http://localhost:8080/probe.html");
await p.waitForFunction(() => [...document.querySelectorAll("#rows div")].some(d => d.textContent.includes("Three.js")), null, { timeout: 20000 });
const rows = await p.$$eval("#rows div", ds => ds.map(d => d.textContent));
console.log(rows.join("\n"));
await b.close();
const bad = (n) => !rows.some(r => r.startsWith("✓") && r.includes(n));
if (errs.length || bad("WebGL2") || bad("Three.js")) { console.error("FAIL", errs); process.exit(1); }
console.log("PASS");
