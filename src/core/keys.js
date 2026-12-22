// PC key bindings, pure. A binding is a KeyboardEvent.key in lower case (" " is Space) or "mouse0".."mouse2".

export const BINDABLE = [
  ["attack", "Attack"], ["skill", "Skill"], ["skill2", "Skill 2"], ["skill3", "Skill 3"], ["guard", "Counter"], ["dash", "Dash"], ["jump", "Jump"],
  ["lock", "Shift lock"], ["target", "Target"], ["camera", "Camera view"], ["shop", "Shop"],
];
export const DEFAULT_KEYS = { attack: "mouse0", skill: "mouse2", skill2: "r", skill3: "t", guard: "e", dash: "q", jump: " ", lock: "shift", target: "control", camera: "f1", shop: "b" };
const MOUSE = ["M1", "M3", "M2"]; // event.button 0 left, 1 middle, 2 right
const RESERVED = new Set(["w", "a", "s", "d", "escape"]); // movement and the menu

export function keyLabel(code) {
  if (code.startsWith("mouse")) return MOUSE[+code.slice(5)] ?? code;
  if (code === " ") return "Space";
  if (code === "control") return "Ctrl";
  return code.length === 1 ? code.toUpperCase() : code[0].toUpperCase() + code.slice(1);
}

// Binds action to code. An action that had code takes the old key of this one, so no key ever does two things.
// Movement keys and Escape can't be bound: returns keys unchanged.
export function rebind(keys, action, code) {
  if (RESERVED.has(code) || !(action in DEFAULT_KEYS)) return keys;
  const out = { ...keys };
  const other = Object.keys(out).find((a) => out[a] === code);
  if (other) out[other] = out[action];
  out[action] = code;
  return out;
}

// Saved bindings checked: every action present, one key each, no reserved key; otherwise the defaults.
export function cleanKeys(raw) {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_KEYS };
  const out = { ...DEFAULT_KEYS };
  for (const a of Object.keys(DEFAULT_KEYS)) if (typeof raw[a] === "string" && raw[a] && !RESERVED.has(raw[a])) out[a] = raw[a];
  for (const id of ["guard", "skill2", "skill3"]) if (!raw[id]) // saved before it existed, on a key they use: the next free one
    out[id] = [DEFAULT_KEYS[id], "f", "c", "v", "g", "x", "z"].find((k) => !Object.keys(out).some((a) => a !== id && out[a] === k)) ?? out[id];
  return new Set(Object.values(out)).size === Object.keys(out).length ? out : { ...DEFAULT_KEYS };
}
