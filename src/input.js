import { DEFAULT_KEYS } from "./core/keys.js";

// Thin DOM wrapper: touch -> router, plus keyboard/mouse for desktop with rebindable keys (core/keys.js).
// WASD moves. Attack and Guard are held; every other action is a press. Right-drag (or the mouse under shift lock) turns the
// camera, so an action on M2 fires on a click without a drag.
export function createInput(canvas, router) {
  const keys = new Set();
  const kbPressed = new Set(), mouseLook = { x: 0, y: 0 };
  let wheel = 0, dragging = false, dragPx = 0, usedTouch = false;
  const held = new Map(); // "attack" and "guard" -> the key or button holding it
  let KEYMAP = {}; // key or "mouseN" -> action
  const bind = (k) => { KEYMAP = Object.fromEntries(Object.entries(k).map(([a, code]) => [code, a])); };
  bind(DEFAULT_KEYS);
  let capture = null; // a rebind waiting for its key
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
  window.addEventListener("blur", () => { router.cancelAll(); keys.clear(); dragging = false; held.clear(); });

  const release = (code) => { for (const [id, c] of held) if (c === code) held.delete(id); };
  const press = (code) => {
    const id = KEYMAP[code];
    if (!id) return;
    kbPressed.add(id);
    if (id === "attack" || id === "guard") held.set(id, code);
  };
  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (capture) { e.preventDefault(); const f = capture; capture = null; return void f(k); }
    if (e.target.closest?.("input, textarea")) return; // typing (the co-op code): every key is a letter, not a game key
    if (KEYMAP[k] || k === "tab") e.preventDefault(); // F1 help, Ctrl shortcuts, Space scrolling
    if (!e.repeat) press(k);
    keys.add(k);
  });
  window.addEventListener("keyup", (e) => { const k = e.key.toLowerCase(); keys.delete(k); release(k); });

  // Mouse: left button (M1) attacks; right-drag turns the camera, or plain movement while shift lock holds the pointer.
  const locked = () => document.pointerLockElement === canvas;
  window.addEventListener("mousedown", (e) => {
    if (capture && !e.target.closest?.(".keybind")) { e.preventDefault(); const f = capture; capture = null; return void f("mouse" + e.button); }
  }, true);
  canvas.addEventListener("mousedown", (e) => {
    if (usedTouch) return;
    if (e.button === 2) { dragging = true; dragPx = 0; } // its action waits for the click (mouseup without a drag)
    else press("mouse" + e.button);
  });
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  window.addEventListener("mouseup", (e) => {
    release("mouse" + e.button);
    if (e.button === 2 && dragging) { dragging = false; if (dragPx < 6 || locked()) press("mouse2"); }
  });
  window.addEventListener("mousemove", (e) => {
    if (dragging) dragPx += Math.abs(e.movementX) + Math.abs(e.movementY);
    if (dragging || locked()) { mouseLook.x += e.movementX; mouseLook.y += e.movementY; }
  });
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); wheel += e.deltaY * -0.5; }, opts);

  return {
    setButtons: (b) => router.setButtons(b),
    setKeys: bind,
    // The next key or mouse button goes to fn (code as in core/keys.js) instead of the game: a rebind.
    captureKey(fn) { capture = fn; },
    cancelCapture() { capture = null; },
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
      for (const id of held.keys()) s.held.add(id);
      for (const id of kbPressed) { s.pressed.add(id); if (id === "attack" || id === "guard") s.held.add(id); }
      s.lookDelta.x += mouseLook.x; s.lookDelta.y += mouseLook.y;
      s.pinch += wheel;
      kbPressed.clear(); mouseLook.x = mouseLook.y = wheel = 0;
      return s; // the router's reused state object: valid until the next poll()
    },
  };
}
