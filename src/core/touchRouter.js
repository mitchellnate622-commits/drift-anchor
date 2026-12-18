// Pure multi-touch role router: no DOM. Coordinates are CSS px relative to the canvas.
const STICK_R = 60;

export function createTouchRouter({ buttons = [] } = {}) {
  let btns = buttons;
  const touches = new Map(); // id -> { role, x, y, ox, oy, btn }
  const look = { x: 0, y: 0 }, pressed = new Set();
  let pinch = 0;
  // Reused by every state() call (no per-frame garbage): valid until the next call.
  const out = { move: { x: 0, y: 0 }, lookDelta: { x: 0, y: 0 }, pinch: 0, held: new Set(), pressed: new Set() };

  const looks = () => [...touches.values()].filter((t) => t.role === "look");
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  return {
    setButtons(b) { btns = b; },
    start(id, x, y, w, h) {
      const b = btns.find((q) => Math.hypot(x - q.x, y - q.y) <= q.r);
      let role;
      if (b) { role = "btn"; pressed.add(b.id); }
      else if (x < w / 2 && ![...touches.values()].some((t) => t.role === "stick")) role = "stick";
      else role = "look";
      touches.set(id, { role, x, y, ox: x, oy: y, btn: b?.id });
      return role === "btn" ? `btn:${b.id}` : role;
    },
    move(id, x, y) {
      const t = touches.get(id);
      if (!t) return;
      const dx = x - t.x, dy = y - t.y;
      if (t.role === "look") {
        const ls = looks();
        if (ls.length >= 2) {
          const [a, b] = ls;
          const before = dist(a, b);
          t.x = x; t.y = y;
          pinch += dist(a, b) - before;
          return;
        }
        look.x += dx; look.y += dy;
      } else if (t.role === "btn" && t.btn === "attack") { look.x += dx; look.y += dy; }
      t.x = x; t.y = y;
    },
    end(id) { touches.delete(id); },
    cancelAll() { touches.clear(); },
    state() {
      let mx = 0, my = 0;
      for (const t of touches.values()) if (t.role === "stick") { mx = (t.x - t.ox) / STICK_R; my = (t.oy - t.y) / STICK_R; }
      const len = Math.hypot(mx, my);
      if (len > 1) { mx /= len; my /= len; }
      out.move.x = mx; out.move.y = my;
      out.lookDelta.x = look.x; out.lookDelta.y = look.y;
      out.pinch = pinch;
      out.held.clear();
      for (const t of touches.values()) if (t.role === "btn") out.held.add(t.btn);
      out.pressed.clear();
      for (const id of pressed) out.pressed.add(id);
      look.x = look.y = pinch = 0; pressed.clear();
      return out;
    },
  };
}
