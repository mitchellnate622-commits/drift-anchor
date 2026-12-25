import { HEART, heartHalves, heartText } from "./core/hearts.js";
import { BINDABLE, keyLabel } from "./core/keys.js";
import { PERKS } from "./core/loot.js";
import { BOONS, MAX_BOONS, FAVOR, boonsFor } from "./core/meta.js";
import { MOBS, MOB_IDS, mobHp, mobHits } from "./core/bestiary.js";
import { spin, thumb } from "./render/preview.js";
import { KITS, KIT_IDS } from "./core/combat.js";
import { COLORS } from "./core/colors.js";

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
const hpBar = el("div", "hearts"); // filled by halves (core/hearts.js)
hpBar.setAttribute("role", "img");
const motesEl = el("div", "motes"), itemsEl = el("div", "items");
const meterEl = el("div", "meter"), meterFill = el("i"); // the Werewolf's Rage
meterEl.append(meterFill, el("span", "", "Rage"));
meterEl.hidden = true;
corner.append(hpBar, meterEl, motesEl, itemsEl);
const map = el("div", "minimap run-only");
const toastEl = el("div", "toast");
toastEl.hidden = true;
hud.append(corner, map);
document.body.append(toastEl); // outside #hud, so a toast also shows above the menu
// Mouse and keyboard: the dash and skills by name, each with its key and the seconds left (index.html shows it
// only where the round touch buttons are hidden).
const bar = el("div", "cd-bar run-only"), slots = ["dash", "skill", "skill2", "skill3"].map((id) => {
  const s = el("div", "cd-slot"), key = el("kbd"), name = el("span"), left = el("b");
  s.dataset.id = id;
  s.append(key, name, left);
  bar.append(s);
  return { id, s, key, name, left };
});
hud.append(bar);
itemsEl.setAttribute("role", "button");
itemsEl.setAttribute("aria-label", "Your perks");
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

// hero: what the HUD reads of it (game/hero.js); note: a word beside the Motes (Endless: the world's number).
export function updateHud({ hero, keys, motes, perks, perksRev, shopOk, note = "" }) {
  const { hp, cooldowns, kit: { extra }, dashCharges: dash, stats: { maxHp } } = hero;
  const hpI = Math.ceil(hp);
  if (hpBar._hp !== hpI || hpBar._max !== maxHp) { // only when health changes: no per-frame work
    hpBar._hp = hpI; hpBar._max = maxHp;
    const q = heartHalves(hpI, maxHp);
    while (hpBar.children.length < q.length) hpBar.append(el("span", "heart"));
    while (hpBar.children.length > q.length) hpBar.lastChild.remove();
    for (let i = 0; i < q.length; i++) if (hpBar.children[i].dataset.q !== String(q[i])) { const h = hpBar.children[i]; h.classList.toggle("lost", h.dataset.q > q[i]); h.dataset.q = q[i]; }
    hpBar.classList.toggle("last", hpI > 0 && hpI <= HEART);
    hpBar.setAttribute("aria-label", `${hpI > 0 ? heartText(hpI) : "No hearts"} of ${maxHp / HEART}`);
  }
  const m = hero.meter;
  if (meterEl.hidden !== !m) meterEl.hidden = !m;
  if (m) {
    const v = Math.floor(m.v), full = m.beast ? "beast" : m.rest ? "rest" : v >= 100 ? "full" : "";
    if (meterFill._v !== v) { meterFill._v = v; meterFill.style.width = `${v}%`; }
    if (meterEl._s !== full) { meterEl._s = full; meterEl.className = `meter ${full}`; set(meterEl.lastChild, { beast: "Blood Moon", full: "Rage full: Unleash!", rest: "Resting" }[full] ?? "Rage"); }
  }
  const waitText = (cd, K) => (K?.rage && !m?.beast && cd > 0 ? `${Math.floor(hero.rage)}%` : cd > 0 ? cd.toFixed(1) : ""); // s left, or how full the Rage is
  set(motesEl, `Motes ${motes}${note && ` \u00b7 ${note}`}`);
  set(shopMotes, `${motes}`);
  if (shopBtn._ok !== shopOk) { shopBtn._ok = shopOk; shopBtn.classList.toggle("off", !shopOk); }
  if (btns.dash) {
    set(btns.dash.sub, `\u00d7${dash}`);
    btns.dash.b.classList.toggle("off", dash < 1);
  }
  for (const { id, s, key, name, left } of slots) {
    const i = id === "skill" ? 0 : id[5] - 1, skill = i >= 0, cd = id === "dash" ? hero.dashWait : cooldowns[i];
    if (s.hidden !== (cd === undefined)) s.hidden = cd === undefined;
    if (cd === undefined) continue;
    set(key, keyLabel(keys[id]));
    set(name, !skill ? `Dash \u00d7${dash}` : i ? extra[i - 1].name : hero.kit.skill.name);
    set(left, waitText(cd, extra[i - 1]) || "Ready");
    const off = id === "dash" ? dash < 1 : cd > 0;
    if (s._off !== off) { s._off = off; s.classList.toggle("off", off); }
  }
  ["skill", "skill2", "skill3"].forEach((id, i) => { // the second and third only for a hero who has them (extra), by name
    const q = btns[id], cd = cooldowns[i];
    if (!q) return;
    if (i) { if (q.b.hidden !== (cd === undefined)) q.b.hidden = cd === undefined; if (cd === undefined) return; set(q.b.firstChild, extra[i - 1].label); }
    set(q.sub, waitText(cd, extra[i - 1]));
    const lit = !!extra[i - 1]?.rage && cd <= 0;
    if (q.b._lit !== lit) { q.b._lit = lit; q.b.classList.toggle("on", lit); }
    q.b.classList.toggle("off", cd > 0);
  });
  if (perks === shownItems && perksRev === shownRev) return; // a new run brings a new perks object
  shownItems = perks; shownRev = perksRev;
  itemsEl.replaceChildren(...PERKS.filter((i) => perks[i.id] > 0).map((i) => {
    const s = el("span", "", i.name.split(" ").map((w) => w[0]).join("") + (perks[i.id] > 1 ? `\u00d7${perks[i.id]}` : ""));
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
  cellAt = new Map(shown.map((r) => [r.id, [px(r), py(r)]]));
  map.replaceChildren(...parts, ...dotEls);
}
// Players on the map: [room, x, z, facing, colour index, own] each, placed inside their room's cell (a room is
// 18 x 12 m); colours[i] is a player's colour. Your own is an arrow pointing the way you face.
let cellAt = new Map();
const dotEls = [];
export function mapDots(dots, colours) {
  dots.forEach(([room, x, z, f, ci, own], i) => {
    const e = dotEls[i] ?? (dotEls[i] = map.appendChild(el("div")));
    const c = cellAt.get(room);
    e.hidden = !c;
    if (!c) return;
    const k = `${own ? "dot me" : "dot"} ${colours[ci % colours.length]}`;
    if (e._k !== k) { e._k = k; e.className = own ? "dot me" : "dot"; e.style.setProperty("--c", colours[ci % colours.length]); }
    const t = `translate(${(c[0] + ((x + 9) / 18) * CW).toFixed(1)}px,${(c[1] + ((z + 6) / 12) * CH).toFixed(1)}px)${own ? ` rotate(${(Math.PI - f).toFixed(2)}rad)` : ""}`;
    if (e._tf !== t) { e._tf = t; e.style.transform = t; }
  });
  for (let i = dots.length; i < dotEls.length; i++) dotEls[i].hidden = true;
}

// "title" | "hub" | "run": which HUD parts show (CSS keys off data-mode).
export function setMode(mode) { hud.dataset.mode = mode; }

// The menu button (top-left, both in the hub and in a run) and the hub's own panel.
export function makeHub({ onMenu, onEnter, onEndless, onPerks, onShop, onBoons, onCoop, onBestiary, onHeroes, onName }) {
  const menuBtn = el("button", "menu-btn", "\u2759\u2759");
  menuBtn.setAttribute("aria-label", "Menu");
  menuBtn.addEventListener("click", onMenu);
  const stats = el("div", "hub-stats hub-only");
  const enter = el("button", "hub-btn enter hub-only", "Enter the rift");
  enter.addEventListener("click", () => onEnter());
  const endless = el("button", "hub-btn endless hub-only", "Endless");
  endless.addEventListener("click", onEndless);
  itemsEl.addEventListener("click", onPerks); // tap your perks to read what they do
  boonsBtn = el("button", "hub-btn keeper hub-only");
  boonsBtn.addEventListener("click", onBoons);
  shopBtn.append(el("span", "", "Shop"), shopMotes);
  shopBtn.addEventListener("click", onShop);
  nextEl = el("div", "hub-next hub-only");
  coopBtn = el("button", "hub-btn coop hub-only", "Co-op");
  coopBtn.addEventListener("click", onCoop);
  const bestiaryBtn = el("button", "hub-btn bestiary hub-only", "Bestiary");
  bestiaryBtn.addEventListener("click", onBestiary);
  const heroesBtn = el("button", "hub-btn heroes hub-only", "Heroes");
  heroesBtn.addEventListener("click", onHeroes);
  nameBtn = el("button", "hub-btn name hub-only");
  nameBtn.addEventListener("click", onName);
  const row = el("div", "hub-row hub-only"); // side by side however long a label gets ("Co-op \u00b7 2")
  row.append(boonsBtn, coopBtn, bestiaryBtn, heroesBtn);
  hud.append(menuBtn, shopBtn, stats, nextEl, row, nameBtn, endless, enter);
  hubStats = stats;
}
const shopMotes = el("small");
const shopBtn = el("button", "menu-btn shop-btn run-only");
let hubStats = null, nextEl = null, boonsBtn = null, coopBtn = null, nameBtn = null;
export const setCoopLabel = (t) => set(coopBtn, t);
export function updateHub({ tokens, runs, wins, boons, name, endless }) {
  if (!hubStats) return;
  set(nameBtn, name ? `\u270e ${name}` : "\u270e Your name");
  set(hubStats, `Rift Tokens ${tokens}  \u00b7  Runs ${runs}  \u00b7  Wins ${wins}${endless ? `  \u00b7  Endless: world ${endless}` : ""}`);
  set(nextEl, boons.length ? `Next run: ${boons.map((id) => BOONS.find((b) => b.id === id)?.name ?? id).join(", ")}` : "");
}
// Enables the Rift Boons button once the save has loaded.
export function setBoonsReady(ready) {
  boonsBtn.disabled = !ready;
  set(boonsBtn, ready ? "Rift Boons" : "Loading save\u2026");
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
export const dialogOpen = () => cur !== null;
export const closeIntro = () => { if (cur?.box.dataset.kind === "intro") cur.close(null); };
// In the hub, its own HUD would show through the dim backdrop: hidden until no dialog is left open.
// hubHidden: a chain of dialogs (Bestiary, a mob's sheet, the Bestiary again) brings it back once the last one closes.
let hubHidden = false;
function hideHub(p) {
  if (hud.dataset.mode === "hub") { setMode("title"); hubHidden = true; }
  if (!hubHidden) return;
  p.then(() => { if (!cur && hubHidden) { hubHidden = false; if (hud.dataset.mode === "title") setMode("hub"); } });
}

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
    b.disabled = !!c.disabled;
    b.append(el("strong", "", c.label));
    if (c.text) b.append(el("span", "", c.text));
    row.append(b);
  }
  return p;
}

// The Blood altar. can: the hero has more than one heart; otherwise the offer shows disabled. Resolves "pay" or null.
export const showAltar = ({ can }) => dialog("altar", "Blood altar", ["Offer 1 heart for 15 Motes.", ...(can ? [] : ["You need more than one heart."])], [
  { label: "Offer 1 heart", text: "+15 Motes", value: "pay", disabled: !can },
  { label: "Leave", value: null },
]);

// The run shop. model: { motes(), offers(), price(id), rerollCost(), owned(id), onBuy(slot) => bool, onReroll() => bool }.
// price(id) already includes the repeat bargain; a card with repeats on offer says so.
// Re-renders after every action; resolves when "Back to the fight" is tapped.
export function showRunShop(model) {
  const box = el("div", "dialog runshop");
  const p = openDialog("shop", box);
  const me = cur;
  const render = () => {
    const m = model.motes(), cost = model.rerollCost();
    const head = el("div", "rs-head");
    head.append(el("h2", "", "Rift shop"), el("span", "rs-motes", `Motes ${m}`));
    const row = el("div", "rs-cards");
    model.offers().forEach((id, slot) => {
      const perk = PERKS.find((q) => q.id === id);
      if (!perk) return;
      const n = model.offers().filter((x) => x === id).length, price = model.price(id), c = el("div", `rs-card ${perk.rarity}`);
      const owned = model.owned(id), gone = perk.unique && owned > 0; // a once-only perk just bought
      const buy = button("buy", gone ? "Owned" : `Buy \u00b7 ${price}`, () => {
        const r = model.onBuy(slot);
        render();
        if (r === "free") box.querySelectorAll(".rs-card")[slot]?.classList.add("lucky"); // Lucky Coin: a gold flash
      });
      buy.disabled = gone || m < price;
      c.append(el("strong", "", perk.name), el("span", "rs-text", perk.text), el("small", "", `Owned ${owned}`));
      if (n > 1) c.append(el("small", "rs-deal", `${n} on offer: -${n >= 3 ? 50 : 25}%`));
      c.append(buy);
      row.append(c);
    });
    const foot = el("div", "rs-foot");
    const reroll = button("buy", cost ? `Reroll \u00b7 ${cost}` : "Reroll \u00b7 Free", () => { model.onReroll(); render(); });
    reroll.disabled = m < cost;
    foot.append(reroll, button("buy back", "Back to the fight", () => me.close(null)));
    box.replaceChildren(head, row, foot);
  };
  render();
  model.bind?.(render); // a guest's shop redraws when the host's numbers change
  return p;
}

// What this run has given the player: every perk with its count and what it does, then the boons brought along.
// favor: { perk id: times favored }.
export function showPerks({ perks, boons, favor }) {
  const box = el("div", "dialog boons perks");
  const p = openDialog("perks", box);
  const me = cur, grid = el("div", "bn-grid"), head = el("div", "rs-head"), foot = el("div", "rs-foot");
  const mine = PERKS.filter((q) => perks[q.id] > 0);
  head.append(el("h2", "", "Your perks"), el("span", "bn-count", `${mine.reduce((n, q) => n + perks[q.id], 0)} perk${mine.length === 1 && perks[mine[0].id] === 1 ? "" : "s"}${boons.length ? ` \u00b7 ${boons.length} boon${boons.length > 1 ? "s" : ""}` : ""}`));
  const card = (cls, name, text, note) => { const c = el("div", `rs-card bn-card ${cls}`); c.append(el("strong", "", name), el("span", "rs-text", text), el("small", "", note)); grid.append(c); };
  for (const q of mine) card(q.rarity, `${q.name}${perks[q.id] > 1 ? ` \u00d7${perks[q.id]}` : ""}`, q.text, favor[q.id] ? "Perk \u00b7 favored" : "Perk");
  for (const id of boons) { const b = BOONS.find((q) => q.id === id); if (b) card("own", b.name, b.text, "Rift Boon"); }
  foot.append(button("buy back", "Back to the fight", () => me.close(null)));
  box.append(head, grid.children.length ? grid : el("p", "", "Nothing yet. Buy perks in the Shop, or take one from a boss."), foot);
  return p;
}

// After a boss: pick one perk (list: the perks this hero can be offered) to turn up more often. Resolves its id, or null.
export function showFavor(list, favor) {
  const box = el("div", "dialog boons favor");
  const p = openDialog("favor", box);
  const me = cur, grid = el("div", "bn-grid"), head = el("div", "rs-head"), foot = el("div", "rs-foot");
  head.append(el("h2", "", "Favor a perk"), el("span", "bn-count", `It turns up about ${FAVOR} times as often for the rest of this run`));
  for (const q of list) {
    const c = button(`rs-card bn-card bt-card ${q.rarity}${favor[q.id] ? " picked" : ""}`, "", () => me.close(q.id));
    c.dataset.id = q.id;
    c.append(el("strong", "", q.name), el("span", "rs-text", q.text));
    if (favor[q.id]) c.append(el("small", "", `Favored \u00d7${favor[q.id]}`));
    grid.append(c);
  }
  foot.append(button("buy back", "Skip", () => me.close(null)));
  box.append(head, grid, foot);
  return p;
}

// Rift Boons: model getSave() -> save, onPick(id). Re-renders after each pick; resolves on "Back".
export function showBoons(getSave, onPick) {
  const box = el("div", "dialog boons");
  const p = openDialog("boons", box);
  const me = cur;
  hideHub(p); // never sets the hub back over a run the host started meanwhile
  const render = () => {
    const sv = getSave();
    const head = el("div", "rs-head");
    head.append(el("h2", "", "Rift Boons"), el("span", "rs-motes", `Rift Tokens ${sv.tokens}`), el("span", "bn-count", `Picked ${sv.boons.length}/${MAX_BOONS}`));
    const grid = el("div", "bn-grid");
    for (const b of boonsFor(sv.hero)) {
      const on = sv.boons.includes(b.id), c = el("div", `rs-card bn-card${on ? " picked" : ""}${b.kit ? " own" : ""}`); // own: this hero's
      const btn = button("buy", on ? "Picked" : `Pick \u00b7 ${b.cost}`, () => { onPick(b.id); render(); });
      btn.disabled = !on && (sv.boons.length >= MAX_BOONS || sv.tokens < b.cost);
      btn.dataset.id = b.id;
      c.append(el("strong", "", b.name), el("span", "rs-text", b.text), btn);
      grid.append(c);
    }
    const foot = el("div", "rs-foot");
    foot.append(button("buy back", "Back", () => me.close(null)));
    box.replaceChildren(head, grid, foot);
  };
  render();
  return p;
}

// A Mob Info sheet: the enemy turning, its health, damage and speed in plain words, lore and tips. Resolves "back".
export function showMobSheet(kind, count, isNew = false, kit = KITS.wanderer) {
  const m = MOBS[kind], box = el("div", "dialog mob");
  const p = openDialog("mob", box);
  const me = cur;
  hideHub(p);
  const info = el("div", "mob-info");
  info.append(el("small", "mob-tag", isNew ? `Added to Bestiary \u00b7 ${m.world}` : m.world), el("h2", "", m.name));
  const hits = mobHits(kind, kit), weapon = kit.weapon === "Rift Blade" ? "blade" : kit.weapon;
  for (const [label, v] of [["Health", `${mobHp(kind)}: about ${hits} ${hits === 1 ? "hit" : "hits"} of your ${weapon}`], ["Damage", m.dmg], ["Speed", m.spd]]) {
    const row = el("div", "stat");
    row.append(el("span", "", label), el("b", "", v));
    info.append(row);
  }
  info.append(el("p", "mob-lore", m.lore), ...m.tips.map((t) => el("p", "mob-tip", t)), el("small", "mob-count", `Defeated ${count}`),
    button("buy back", "Got it", () => me.close("back")));
  const art = el("div", "mob-art");
  art.append(spin(kind, 180, 180));
  box.append(art, info);
  return p;
}

// The hero picker: the heroes in a row, the shown one turning beside its health, speed, attack and skill.
// current: the picked id; onPick(id) when the player chooses one. colors: hero -> its palette (core/colors); onColor(id, i)
// when the player picks another. Resolves when closed.
const SPEED = (m) => (m >= 1.1 ? "Fast" : m > 1 ? "A little fast" : m < 1 ? "A little slow" : "Normal");
export function showHeroes(current, onPick, colors, onColor) {
  const box = el("div", "dialog heroes");
  const p = openDialog("heroes", box);
  const me = cur;
  hideHub(p);
  let shown = current;
  const row = el("div", "hero-row"), art = el("div", "mob-art"), info = el("div", "mob-info"), body = el("div", "hero-body");
  const cards = KIT_IDS.map((id) => {
    const c = button("rs-card hero-card", "", () => { shown = id; draw(); });
    c.append(el("strong", "", KITS[id].name.replace(/^The /, "")), el("small", "", KITS[id].role));
    row.append(c);
    return c;
  });
  function draw() {
    if (cur !== me) return;
    const k = KITS[shown];
    cards.forEach((c, i) => { c.classList.toggle("on", KIT_IDS[i] === shown); c.classList.toggle("rare", KIT_IDS[i] === current); });
    const dots = el("div", "swatches");
    COLORS[shown].forEach((c, i) => {
      const b = button(`swatch${i === (colors[shown] ?? 0) ? " on" : ""}`, "", () => { onColor(shown, i); draw(); });
      b.style.background = `linear-gradient(135deg, ${c.swatch} 55%, ${c.glow} 56%)`;
      b.title = c.name;
      b.setAttribute("aria-label", `Color: ${c.name}`);
      dots.append(b);
    });
    art.replaceChildren(spin(`hero:${shown}:${colors[shown] ?? 0}`, 150, 170), dots, el("small", "", COLORS[shown][colors[shown] ?? 0].name));
    info.replaceChildren(el("h2", "", k.name));
    for (const [label, v] of [["Hearts", String(k.hp / HEART)], ["Speed", SPEED(k.move)], ["Attack", k.text], ["Skill", k.skill.text], ...k.extra.map((s, i) => [`Skill ${i + 2}`, s.text])]) {
      const r = el("div", "stat");
      r.append(el("span", "", label), el("b", "", v));
      info.append(r);
    }
    info.append(shown === current ? el("small", "mob-count", "Your hero") : button("buy", `Play as ${k.name.replace(/^The /, "the ")}`, () => { current = shown; onPick(shown); draw(); }),
      button("buy back", "Back", () => me.close(null)));
  }
  body.append(art, info);
  box.append(row, body);
  draw();
  return p;
}

// The Bestiary: every enemy, met ones by name (tap for its sheet), the rest as dark silhouettes.
// book: { kind: times defeated }. onOpen(kind) for a met one; resolves on "Back".
export function showBestiary(book, onOpen) {
  const box = el("div", "dialog boons bestiary");
  const p = openDialog("bestiary", box);
  const me = cur;
  hideHub(p);
  const head = el("div", "rs-head"), grid = el("div", "bn-grid");
  head.append(el("h2", "", "Bestiary"), el("span", "bn-count", `Found ${MOB_IDS.filter((id) => book[id] > 0).length}/${MOB_IDS.length}`));
  for (const id of MOB_IDS) {
    const n = book[id] ?? 0, c = button(`rs-card bn-card bt-card${n ? "" : " unknown"}`, "", () => onOpen(id));
    const img = el("img");
    img.alt = "";
    img.src = thumb(id, !n);
    c.disabled = !n;
    c.append(img, el("strong", "", n ? MOBS[id].name : "???"), el("small", "", n ? `Defeated ${n}` : "Not met yet"));
    grid.append(c);
  }
  const foot = el("div", "rs-foot");
  foot.append(button("buy back", "Back", () => me.close(null)));
  box.append(head, grid, foot);
  return p;
}

// Closes itself after 3.5 s, or on a tap anywhere.
// Co-op lobby. model: { info() -> { role: null | "host" | "guest", code, players, status }, onCreate(), onJoin(code),
// onLeave() }. Returns { done (resolves when closed), refresh() } so joins and leaves show at once.
export function showLobby(model) {
  const box = el("div", "dialog lobby");
  const done = openDialog("lobby", box);
  const me = cur;
  const refresh = () => {
    if (cur !== me) return;
    const { role, code, players, status, names } = model.info();
    box.replaceChildren(el("h2", "", "Co-op"));
    if (!role) {
      const input = el("input", "code-in");
      Object.assign(input, { maxLength: 4, placeholder: "CODE", autocapitalize: "characters", autocomplete: "off", spellcheck: false });
      const row = el("div", "choices");
      row.append(button("card", "Create a game", model.onCreate), input, button("card", "Join", () => model.onJoin(input.value)));
      box.append(el("p", "", "Play with up to 3 friends. Create a game and share its code, or type a friend's code."), row);
    } else {
      box.append(el("p", "code", code), el("p", "", `${players} / 4 players \u00b7 ${role === "host" ? "you are the host: Enter the rift when ready" : "waiting for the host to enter the rift"}`));
      if (names.length) box.append(el("p", "names", names.join("  \u00b7  ")));
      const row = el("div", "choices");
      row.append(button("card", "Leave", model.onLeave), button("card", "Done", () => me.close(null)));
      box.append(row);
    }
    if (status) box.append(el("p", "status", status));
    if (!role) box.append(button("back card", "Back", () => me.close(null)));
  };
  refresh();
  return { done, refresh };
}

// The player's name: resolves with what was typed (Save) or null (Back).
export function showName(current) {
  const box = el("div", "dialog name");
  const done = openDialog("name", box);
  const me = cur;
  hideHub(done);
  const input = el("input", "name-in");
  Object.assign(input, { value: current, maxLength: 12, placeholder: "Name", autocomplete: "off", spellcheck: false });
  const row = el("div", "choices");
  row.append(button("card", "Save", () => me.close(input.value)), button("card", "Back", () => me.close(null)));
  box.append(el("h2", "", "Your name"), el("p", "", "Co-op teammates see it over your head and in the lobby. Up to 12 letters."), input, row);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") me.close(input.value); });
  return done;
}

// A boss's reward: 3 free perks; resolves with the picked id (null if it was closed by something else).
export const showReward = (ids) => dialog("reward", "Boss reward", ["The boss falls. Take one perk, free."],
  ids.map((id) => { const p = PERKS.find((q) => q.id === id); return { label: p.name, text: p.text, value: id }; }));

export function showIntro(lines, title = "") {
  const p = dialog("intro", title, lines, [], { autoMs: 3500 });
  const me = cur;
  overlay.addEventListener("click", () => me.close(null), { once: true });
  return p;
}

// win: the last world's own victory line. endless: { world: reached now, best } after an Endless run.
export const showEnd = ({ won, motesEarned, tokens: t, win = "The keep falls quiet. The Anchor holds.", endless = null }) =>
  dialog("end", won ? "Victory" : "Fallen", [won ? win : "The Drift pulls you home.",
    ...(endless ? [`Endless: you reached world ${endless.world}. ${endless.world >= endless.best ? "Your best yet!" : `Your best is world ${endless.best}.`}`] : []), `Motes left: ${motesEarned}`,
    `+${t.total} Rift Tokens (rooms ${t.rooms} \u00b7 boss ${t.boss} \u00b7 win ${t.win})`], [{ label: "Continue" }]);

// Title over the hub backdrop. Resolves on the first tap.
export function showTitle() {
  const box = el("div", "title-box");
  box.append(el("h1", "", "Drift Anchor"), el("p", "sub", "The universe is coming apart. You are not."), el("p", "tap", "Tap to begin"));
  const p = openDialog("title", box, { dim: false });
  const me = cur;
  overlay.addEventListener("click", () => me.close(true), { once: true });
  return p;
}

// Pause / settings menu in #menu, above any dialog. settings is read for the initial state;
// onChange(key, value) applies a change. Resolves "resume", "perks" or "abandon".
export const menuOpen = () => !menuEl.hidden;
// keys (PC only, else null): { get() -> bindings, capture(action, done), reset() } for the key rebinding rows.
// fullscreen: { on() -> bool, toggle() } for the Fullscreen row.
export function showMenu(settings, { inRun, onChange, keys = null, fullscreen = null }) {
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
    if (inRun) actions.append(button("card perks", "Your perks", () => close("perks")));
    if (inRun) actions.append(button("card abandon", "Abandon run", () => close("abandon")));
    box.append(el("h2", "", inRun ? "Paused" : "Settings"), row("Quality", seg), row("Camera sensitivity", sensBox),
      row("Shift lock", toggle("shiftLock")), row("Targeting", aimSeg),
      row("Sound", toggle("sound")), row("Music", toggle("music")), row("Screen shake", toggle("shake")), row("Speed readout", toggle("perf")));
    if (fullscreen) {
      const fs = button("toggle", "", () => { fullscreen.toggle(); setTimeout(show, 300); });
      const show = () => { const on = fullscreen.on(); set(fs, on ? "On" : "Off"); fs.classList.toggle("on", on); };
      fs.dataset.fs = "1";
      box.append(row("Fullscreen", fs));
      show();
    }
    if (keys) {
      const btns = [];
      const show = () => { const k = keys.get(); for (const [b, a] of btns) set(b, keyLabel(k[a])); };
      for (const [a, label] of BINDABLE) {
        const b = button("toggle keybind", "", () => {
          set(b, "Press a key\u2026");
          keys.capture(a, show);
        });
        b.dataset.action = a;
        btns.push([b, a]);
        box.append(row(label, b));
      }
      box.append(row("Keys", button("toggle keybind", "Reset", () => { keys.reset(); show(); })));
      show();
    }
    box.append(actions);
    menuEl.replaceChildren(box);
    menuEl.hidden = false;
  });
}
