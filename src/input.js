// Thin DOM wrapper: touch -> router, plus keyboard/mouse for desktop.
export function createInput(canvas, router) {
  const keys = new Set();
  const kbPressed = new Set(), mouseLook = { x: 0, y: 0 };
  let wheel = 0, dragging = false, usedTouch = false;
  const KEYMAP = { j: "attack", k: "dash", l: "skill", c: "camera" };
  const rect = () => canvas.getBoundingClientRect();

  const touchEvt = (fn) => (e) => {
    e.preventDefault();
    usedTouch = true;
    const r = rect();
    for (const t of e.changedTouches) fn(t.identifier, t.clientX - r.left, t.clientY - r.top, r.width, r.height);
  };
  const opts = { passive: false };
  canvas.addEventListener("touchstart", touchEvt((id, x, y, w, h) => router.start(id, x, y, w, h)), opts);
  canvas.addEventListener("touchmove", touchEvt((id, x, y) => router.move(id, x, y)), opts);
  const endEvt = touchEvt((id) => router.end(id));
  canvas.addEventListener("touchend", endEvt, opts);
  canvas.addEventListener("touchcancel", (e) => { e.preventDefault(); router.cancelAll(); }, opts);
  window.addEventListener("blur", () => { router.cancelAll(); keys.clear(); dragging = false; });

  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (!e.repeat && KEYMAP[k]) kbPressed.add(KEYMAP[k]);
    keys.add(k);
  });
  window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));

  canvas.addEventListener("mousedown", (e) => { if (e.button === 0 && !usedTouch) dragging = true; });
  window.addEventListener("mouseup", () => { dragging = false; });
  window.addEventListener("mousemove", (e) => { if (dragging) { mouseLook.x += e.movementX; mouseLook.y += e.movementY; } });
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); wheel += e.deltaY * -0.5; }, opts);

  return {
    setButtons: (b) => router.setButtons(b),
    poll() {
      const s = router.state();
      if (!s.move.x && !s.move.y) {
        let x = (keys.has("d") ? 1 : 0) - (keys.has("a") ? 1 : 0);
        let y = (keys.has("w") ? 1 : 0) - (keys.has("s") ? 1 : 0);
        const len = Math.hypot(x, y);
        if (len > 1) { x /= len; y /= len; }
        s.move.x = x; s.move.y = y;
      }
      for (const [k, id] of Object.entries(KEYMAP)) if (id !== "camera" && keys.has(k)) s.held.add(id);
      for (const id of kbPressed) { s.pressed.add(id); if (id === "attack") s.held.add(id); }
      s.lookDelta.x += mouseLook.x; s.lookDelta.y += mouseLook.y;
      s.pinch += wheel;
      kbPressed.clear(); mouseLook.x = mouseLook.y = wheel = 0;
      return s; // the router's reused state object: valid until the next poll()
    },
  };
}
