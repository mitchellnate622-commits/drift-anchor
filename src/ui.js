import { ECHOES, ITEMS } from "./core/loot.js";
import { UNLOCKS } from "./core/meta.js";

// DOM HUD and dialogs. Every string from game data goes in through textContent.
const el = (tag, cls = "", text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
// Writes only on change, so a per-frame HUD update does not touch the DOM.
const set = (e, t) => { if (e._t !== t) { e._t = t; e.textContent = t; } };

const hud = document.getElementById("hud");
const overlay = document.getElementById("overlay");
const menuEl = document.getElementById("menu");
const corner = el("div", "hud-tl run-only");
const hpBar = el("div", "hp"), hpFill = el("div", "hp-fill"), hpText = el("span", "hp-text");
hpBar.append(hpFill, hpText);
const motesEl = el("div", "motes"), itemsEl = el("div", "items");
corner.append(hpBar, motesEl, itemsEl);
const map = el("div", "minimap run-only");
const toastEl = el("div", "toast");
toastEl.hidden = true;
hud.append(corner, map);
document.body.append(toastEl); // outside #hud, so a toast also shows above the menu
const btns = {};
let shownItems = null, shownRev = -1, toastTimer = 0;

// defs: [id, right, bottom, radius]. Returns the button elements (main.js positions them).
export function makeButtons(defs) {
  return defs.map(([id, , , rad]) => {
    const b = el("div", "btn run-only"), sub = el("small");
    b.style.cssText = `width:${rad * 2}px;height:${rad * 2}px;margin:-${rad}px 0 0 -${rad}px`;
    b.append(el("span", "", id === "camera" ? "\u25ce" : id[0].toUpperCase() + id.slice(1)), sub);
    hud.append(b);
    btns[id] = { b, sub };
    return b;
  });
}

export function updateHud({ hp, maxHp, motes, skillCd, dash, items, itemsRev }) {
  set(hpText, `${Math.ceil(hp)} / ${maxHp}`);
  const f = Math.round(Math.max(0, Math.min(1, hp / maxHp)) * 1000) / 1000; // compared before building a string
  if (hpFill._f !== f) { hpFill._f = f; hpFill.style.transform = `scaleX(${f})`; } // a transform: no layout per frame
  set(motesEl, `Motes ${motes}`);
  if (btns.dash) {
    set(btns.dash.sub, `\u00d7${dash}`);
    btns.dash.b.classList.toggle("off", dash < 1);
  }
  if (btns.skill) {
    set(btns.skill.sub, skillCd > 0 ? skillCd.toFixed(1) : "");
    btns.skill.b.classList.toggle("off", skillCd > 0);
  }
  if (items === shownItems && itemsRev === shownRev) return; // a new run brings a new items object
  shownItems = items; shownRev = itemsRev;
  itemsEl.replaceChildren(...ITEMS.filter((i) => items[i.id] > 0).map((i) => {
    const s = el("span", "", i.name.split(" ").map((w) => w[0]).join("") + (items[i.id] > 1 ? `\u00d7${items[i.id]}` : ""));
    s.title = i.name;
    return s;
  }));
}

export function toast(text) {
  toastEl.textContent = text;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2800);
}

// Visited rooms solid, the current one highlighted, unvisited neighbours as faint outlines.
// The boss room shows its icon as soon as it is drawn (seen from a neighbour).
const CW = 18, CH = 13, GAP = 5;
export function drawMinimap(rooms, currentId, visited) {
  const shown = rooms.filter((r) => visited.has(r.id) || Object.values(r.doors).some((n) => visited.has(n)));
  const x0 = Math.min(...shown.map((r) => r.gx)), y0 = Math.min(...shown.map((r) => r.gy));
  const px = (r) => (r.gx - x0) * (CW + GAP), py = (r) => (r.gy - y0) * (CH + GAP);
  const parts = [];
  for (const r of shown) {
    if (!visited.has(r.id)) continue;
    for (const [d, n] of Object.entries(r.doors)) {
      const link = el("div", "link");
      const horiz = d === "e" || d === "w";
      const sx = d === "e" ? 1 : d === "w" ? -1 : 0, sy = d === "s" ? 1 : d === "n" ? -1 : 0;
      link.style.cssText = horiz
        ? `left:${px(r) + (sx > 0 ? CW : -GAP)}px;top:${py(r) + CH / 2 - 1.5}px;width:${GAP}px;height:3px`
        : `left:${px(r) + CW / 2 - 1.5}px;top:${py(r) + (sy > 0 ? CH : -GAP)}px;width:3px;height:${GAP}px`;
      if (shown.includes(rooms[n])) parts.push(link);
    }
  }
  for (const r of shown) {
    const c = el("div", `cell ${visited.has(r.id) ? "seen" : "ghost"}${r.id === currentId ? " cur" : ""}`, r.type === "boss" ? "\u265b" : "");
    c.style.left = `${px(r)}px`;
    c.style.top = `${py(r)}px`;
    parts.push(c);
  }
  map.style.width = `${Math.max(...shown.map(px)) + CW}px`;
  map.style.height = `${Math.max(...shown.map(py)) + CH}px`;
  map.replaceChildren(...parts);
}

// "title" | "hub" | "run": which HUD parts show (CSS keys off data-mode).
export function setMode(mode) { hud.dataset.mode = mode; }

// The menu button (top-left, both in the hub and in a run) and the hub's own panel.
export function makeHub({ onMenu, onEnter, onKeeper }) {
  const menuBtn = el("button", "menu-btn", "\u2759\u2759");
  menuBtn.setAttribute("aria-label", "Menu");
  menuBtn.addEventListener("click", onMenu);
  const stats = el("div", "hub-stats hub-only");
  const keeper = el("button", "hub-btn keeper hub-only", "Keeper");
  const enter = el("button", "hub-btn enter hub-only", "Enter the rift");
  keeper.addEventListener("click", onKeeper);
  enter.addEventListener("click", onEnter);
  hud.append(menuBtn, stats, keeper, enter);
  hubStats = stats;
}
let hubStats = null;
export function updateHub({ motes, runs, wins }) {
  if (hubStats) set(hubStats, `Motes ${motes}  \u00b7  Runs ${runs}  \u00b7  Wins ${wins}`);
}

// One modal at a time in #overlay. close(value) resolves its promise; a new modal closes the old one with null.
let cur = null;
function openDialog(kind, box, { dim = true, autoMs = 0 } = {}) {
  closeDialog();
  return new Promise((resolve) => {
    box.dataset.kind = kind;
    const me = { box, close(v) {
      if (cur !== me) return;
      cur = null;
      clearTimeout(me.timer);
      overlay.hidden = true;
      overlay.className = "";
      overlay.replaceChildren();
      resolve(v);
    } };
    cur = me;
    if (autoMs) me.timer = setTimeout(() => me.close(null), autoMs);
    overlay.replaceChildren(box);
    overlay.className = dim ? "dim" : kind;
    overlay.hidden = false;
  });
}
// Resolves the open modal (Echo, shrine, shop...) with null and clears #overlay.
export function closeDialog() { cur?.close(null); }

const button = (cls, label, onClick) => {
  const b = el("button", cls, label);
  b.addEventListener("click", onClick);
  return b;
};

// A title, lines of text and choice cards. Resolves with the chosen card's value.
function dialog(kind, title, lines, choices, opts) {
  const box = el("div", "dialog");
  if (title) box.append(el("h2", "", title));
  for (const l of lines) box.append(el("p", "", l));
  const row = el("div", "choices");
  box.append(row);
  const p = openDialog(kind, box, opts);
  const me = cur;
  for (const c of choices) {
    const b = button("card", "", () => me.close(c.value));
    b.append(el("strong", "", c.label));
    if (c.text) b.append(el("span", "", c.text));
    row.append(b);
  }
  return p;
}

export const showEchoChoice = (ids) => dialog("echo", "Choose an Echo", [], ids.map((id) => {
  const e = ECHOES.find((q) => q.id === id);
  return { label: e.name, text: e.text, value: id };
}));

// opts: { hp, motes } say which offerings the hero can afford.
export const showShrine = ({ hp = false, motes = false } = {}) => dialog("shrine", "Shrine", ["Leave an offering and take a relic."], [
  hp && { label: "Offer 15 health", value: "hp" },
  motes && { label: "Offer 10 Motes", value: "motes" },
  { label: "Leave", value: null },
].filter(Boolean));

// Closes itself after 3.5 s, or on a tap anywhere.
export function showIntro(lines, title = "") {
  const p = dialog("intro", title, lines, [], { autoMs: 3500 });
  const me = cur;
  overlay.addEventListener("click", () => me.close(null), { once: true });
  return p;
}

export const showEnd = ({ won, motesEarned }) =>
  dialog("end", won ? "Victory" : "Fallen", [won ? "The keep falls quiet. The Anchor holds." : "The Drift pulls you home.", `Motes earned: ${motesEarned}`], [{ label: "Continue" }]);

// Title over the hub backdrop. Resolves on the first tap.
export function showTitle() {
  const box = el("div", "title-box");
  box.append(el("h1", "", "Drift Anchor"), el("p", "sub", "The universe is coming apart. You are not."), el("p", "tap", "Tap to begin"));
  const p = openDialog("title", box, { dim: false });
  const me = cur;
  overlay.addEventListener("click", () => me.close(true), { once: true });
  return p;
}

const SHOP_TEXT = {
  vitality: "+15 max health.",
  second_dash: "Dash twice in a row.",
  deep_pool: "Adds Chain Spark and Leech Thread to the item pool.",
};
let shopRender = null;
// The keeper's unlock shop. onBuy(id) buys; Buy stays disabled until ready() (the save has loaded).
// Resolves when closed.
export function showShop(getSave, ready, onBuy) {
  const box = el("div", "dialog shop");
  const p = openDialog("shop", box);
  const me = cur;
  const render = () => {
    const save = getSave();
    const rows = UNLOCKS.map((u) => {
      const owned = save.unlocks.includes(u.id);
      const row = el("div", "shop-row");
      row.dataset.id = u.id;
      const info = el("div", "info");
      info.append(el("strong", "", u.name), el("span", "", SHOP_TEXT[u.id] ?? ""));
      const b = button("buy", owned ? "Owned" : !ready() ? "Loading save\u2026" : `Buy \u00b7 ${u.cost}`, () => { onBuy(u.id); render(); });
      b.disabled = owned || !ready() || save.motes < u.cost;
      row.append(info, b);
      return row;
    });
    box.replaceChildren(el("h2", "", "The Keeper"), el("p", "", `Motes ${save.motes}. What you buy here stays with you.`),
      ...rows, button("card back", "Back", () => me.close(null)));
  };
  render();
  shopRender = () => { if (cur === me) render(); };
  return p;
}
// Re-reads the save into an open shop (after the save loads or a cloud save arrives).
export const refreshShop = () => shopRender?.();

// Pause / settings menu in #menu, above any dialog. settings is read for the initial state;
// onChange(key, value) applies a change. Resolves "resume" or "abandon".
export const menuOpen = () => !menuEl.hidden;
export function showMenu(settings, { inRun, onChange }) {
  return new Promise((resolve) => {
    const box = el("div", "dialog menu");
    const close = (v) => { menuEl.hidden = true; menuEl.replaceChildren(); resolve(v); };
    const row = (label, ...ctl) => {
      const r = el("div", "row");
      r.append(el("span", "", label), ...ctl);
      return r;
    };
    const seg = el("div", "seg");
    const q = settings.quality;
    for (const [id, label] of [["low", "Low"], ["medium", "Medium"], ["high", "High"]]) {
      const b = button(id === q ? "on" : "", label, () => {
        for (const c of seg.children) c.className = c === b ? "on" : "";
        onChange("quality", id);
      });
      b.dataset.q = id;
      seg.append(b);
    }
    const aimSeg = el("div", "seg"); // Targeting: auto picks the enemy ahead; manual locks with the Target button
    for (const [id, label] of [["auto", "Auto"], ["manual", "Manual"]]) {
      const b = button(id === (settings.targeting ?? "auto") ? "on" : "", label, () => {
        for (const c of aimSeg.children) c.className = c === b ? "on" : "";
        onChange("targeting", id);
      });
      b.dataset.targeting = id;
      aimSeg.append(b);
    }
    const sens = el("input");
    Object.assign(sens, { type: "range", min: 0.25, max: 3, step: 0.05, value: settings.sens });
    const sensVal = el("b", "val", `${(+settings.sens).toFixed(2)}\u00d7`);
    sens.addEventListener("input", () => { sensVal.textContent = `${(+sens.value).toFixed(2)}\u00d7`; });
    sens.addEventListener("change", () => onChange("sens", +sens.value));
    const toggle = (key) => {
      const b = button("toggle", settings[key] ? "On" : "Off", () => {
        const on = b.textContent !== "On";
        b.textContent = on ? "On" : "Off";
        b.classList.toggle("on", on);
        onChange(key, on);
      });
      b.dataset.key = key;
      b.classList.toggle("on", settings[key]);
      return b;
    };
    const sensBox = el("div", "sens");
    sensBox.append(sens, sensVal);
    const actions = el("div", "choices");
    actions.append(button("card resume", inRun ? "Resume" : "Close", () => close("resume")));
    if (inRun) actions.append(button("card abandon", "Abandon run", () => close("abandon")));
    box.append(el("h2", "", inRun ? "Paused" : "Settings"), row("Quality", seg), row("Camera sensitivity", sensBox),
      row("Shift lock", toggle("shiftLock")), row("Targeting", aimSeg),
      row("Sound", toggle("sound")), row("Screen shake", toggle("shake")), row("Speed readout", toggle("perf")), actions);
    menuEl.replaceChildren(box);
    menuEl.hidden = false;
  });
}
