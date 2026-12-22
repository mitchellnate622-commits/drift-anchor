import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_KEYS, keyLabel, rebind, cleanKeys } from "../src/core/keys.js";

test("defaults: M1 attack, M2 skill, R and T more skills, Q dash, Shift lock, Ctrl target, F1 view, Space jump", () => {
  assert.deepEqual(
    Object.fromEntries(Object.entries(DEFAULT_KEYS).map(([a, k]) => [a, keyLabel(k)])),
    { attack: "M1", skill: "M2", skill2: "R", skill3: "T", dash: "Q", jump: "Space", lock: "Shift", target: "Ctrl", camera: "F1", shop: "B" },
  );
});

test("rebinding a taken key swaps the two actions", () => {
  const k = rebind(DEFAULT_KEYS, "dash", "f1");
  assert.equal(k.dash, "f1");
  assert.equal(k.camera, "q");
  assert.equal(DEFAULT_KEYS.dash, "q", "the input is not changed");
});

test("movement keys and Escape can't be bound", () => {
  assert.equal(rebind(DEFAULT_KEYS, "dash", "w"), DEFAULT_KEYS);
  assert.equal(rebind(DEFAULT_KEYS, "dash", "escape"), DEFAULT_KEYS);
});

test("saved bindings are checked", () => {
  assert.deepEqual(cleanKeys(null), DEFAULT_KEYS);
  assert.deepEqual(cleanKeys({ dash: "r", guard: "e" }), { ...DEFAULT_KEYS, dash: "r", skill2: "f" }, "saved before the second skill: it takes a free key; the old Counter's is dropped");
  assert.deepEqual(cleanKeys({ dash: "b" }), DEFAULT_KEYS, "two actions on one key: back to the defaults");
  assert.deepEqual(cleanKeys({ dash: "a", skill: 5 }), DEFAULT_KEYS);
});
