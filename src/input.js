// Thin DOM wrapper: touch -> router, plus keyboard/mouse for desktop.
export function createInput(canvas, router) {
  const keys = new Set();
  const kbPressed = new Set(), mouseLook = { x: 0, y: 0 };
  let wheel = 0, dragging = false, usedTouch = false, mouseAttack = false;
  // Shift toggles shift lock, Tab cycles the manual target; both are presses only, never held.
  const KEYMAP = { j: "attack", k: "dash", l: "skill", c: "camera", shift: "lock", tab: "target", b: "shop" };
  const PRESS_ONLY = new Set(["camera", "lock", "target", "shop"]);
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
  window.addEventListener("blur", () => { router.cancelAll(); keys.clear(); dragging = mouseAttack = false; });

  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (k === "tab") e.preventDefault();
    if (!e.repeat && KEYMAP[k]) kbPressed.add(KEYMAP[k]);
    keys.add(k);
  });
  window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));

  // Mouse: left button (M1) attacks; right-drag turns the camera, or plain movement while shift lock holds the pointer.
  const locked = () => document.pointerLockElement === canvas;
  canvas.addEventListener("mousedown", (e) => {
    if (usedTouch) return;
    if (e.button === 0) { mouseAttack = true; kbPressed.add("attack"); }
    if (e.button === 2) dragging = true;
  });
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  window.addEventListener("mouseup", (e) => { if (e.button === 0) mouseAttack = false; if (e.button === 2) dragging = false; });
  window.addEventListener("mousemove", (e) => { if (dragging || locked()) { mouseLook.x += e.movementX; mouseLook.y += e.movementY; } });
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); wheel += e.deltaY * -0.5; }, opts);

  return {
    setButtons: (b) => router.setButtons(b),
    // Desktop shift lock holds the pointer so the mouse turns the camera; the frame may refuse (then right-drag still works).
    setPointerLock(on) {
      if (usedTouch) return;
      try {
        if (on && !locked()) canvas.requestPointerLock?.()?.catch?.(() => {});
        else if (!on && locked()) document.exitPointerLock?.();
      } catch { /* refused: right-drag still turns the camera */ }
    },
    poll() {
      const s = router.state();
      if (!s.move.x && !s.move.y) {
        let x = (keys.has("d") ? 1 : 0) - (keys.has("a") ? 1 : 0);
        let y = (keys.has("w") ? 1 : 0) - (keys.has("s") ? 1 : 0);
        const len = Math.hypot(x, y);
        if (len > 1) { x /= len; y /= len; }
        s.move.x = x; s.move.y = y;
      }
      for (const [k, id] of Object.entries(KEYMAP)) if (!PRESS_ONLY.has(id) && keys.has(k)) s.held.add(id);
      if (mouseAttack) s.held.add("attack");
      for (const id of kbPressed) { s.pressed.add(id); if (id === "attack") s.held.add(id); }
      s.lookDelta.x += mouseLook.x; s.lookDelta.y += mouseLook.y;
      s.pinch += wheel;
      kbPressed.clear(); mouseLook.x = mouseLook.y = wheel = 0;
      return s; // the router's reused state object: valid until the next poll()
    },
  };
}
