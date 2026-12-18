import { ECHOES, ITEMS } from "./core/loot.js";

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
const corner = el("div", "hud-tl");
const hpBar = el("div", "hp"), hpFill = el("div", "hp-fill"), hpText = el("span", "hp-text");
hpBar.append(hpFill, hpText);
const motesEl = el("div", "motes"), itemsEl = el("div", "items");
corner.append(hpBar, motesEl, itemsEl);
const map = el("div", "minimap");
const toastEl = el("div", "toast");
toastEl.hidden = true;
hud.append(corner, map, toastEl);
const btns = {};
let itemsKey = "", toastTimer = 0;

// defs: [id, right, bottom, radius]. Returns the button elements (main.js positions them).
export function makeButtons(defs) {
  return defs.map(([id, , , rad]) => {
    const b = el("div", "btn"), sub = el("small");
    b.style.cssText = `width:${rad * 2}px;height:${rad * 2}px;margin:-${rad}px 0 0 -${rad}px`;
    b.append(el("span", "", id === "camera" ? "\u25ce" : id[0].toUpperCase() + id.slice(1)), sub);
    hud.append(b);
    btns[id] = { b, sub };
    return b;
  });
}

export function updateHud({ hp, maxHp, motes, skillCd, dash, items }) {
  set(hpText, `${Math.ceil(hp)} / ${maxHp}`);
  const w = `${Math.max(0, Math.min(100, (hp / maxHp) * 100))}%`;
  if (hpFill.style.width !== w) hpFill.style.width = w;
  set(motesEl, `Motes ${motes}`);
  if (btns.dash) {
    set(btns.dash.sub, `\u00d7${dash}`);
    btns.dash.b.classList.toggle("off", dash < 1);
  }
  if (btns.skill) {
    set(btns.skill.sub, skillCd > 0 ? skillCd.toFixed(1) : "");
    btns.skill.b.classList.toggle("off", skillCd > 0);
  }
  const key = Object.entries(items).join();
  if (key === itemsKey) return;
  itemsKey = key;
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

// One modal in #overlay: a title, lines of text and choice buttons. Resolves with the chosen value.
function dialog(kind, title, lines, choices) {
  return new Promise((resolve) => {
    const box = el("div", "dialog");
    box.dataset.kind = kind;
    if (title) box.append(el("h2", "", title));
    for (const l of lines) box.append(el("p", "", l));
    const row = el("div", "choices");
    for (const c of choices) {
      const b = el("button", "card");
      b.append(el("strong", "", c.label));
      if (c.text) b.append(el("span", "", c.text));
      b.addEventListener("click", () => {
        overlay.hidden = true;
        overlay.classList.remove("dim");
        overlay.replaceChildren();
        resolve(c.value);
      });
      row.append(b);
    }
    box.append(row);
    overlay.replaceChildren(box);
    overlay.classList.add("dim");
    overlay.hidden = false;
  });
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

export const showIntro = (lines, title = "") => dialog("intro", title, lines, [{ label: "Begin" }]);

export const showEnd = ({ won, motesEarned }) =>
  dialog("end", won ? "Victory" : "Fallen", [`Motes earned: ${motesEarned}`], [{ label: "Continue" }]);
