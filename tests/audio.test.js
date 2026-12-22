import { test } from "node:test";
import assert from "node:assert/strict";
import { createAudio, MUSIC } from "../src/audio.js";
import { readFileSync } from "node:fs";
const WORLD_IDS = readFileSync(new URL("../src/world/worlds.js", import.meta.url), "utf8").match(/WORLDS = \{(.*?)\}/)[1].match(/\w+(?=:)/g); // the scenes themselves need a browser

test("the lobby and every world have a track of their own, with a loop inside it", () => {
  assert.deepEqual(Object.keys(MUSIC), ["hub", ...WORLD_IDS]);
  assert.equal(new Set(Object.values(MUSIC).map((m) => m[0])).size, 1 + WORLD_IDS.length);
  for (const [, a, b] of Object.values(MUSIC)) assert.ok(a > 1 && b - a > 15 && b < 43);
});

test("one track at a time: a change of place, a slow download, the Music switch", async () => {
  const on = [], waits = [];
  const param = () => ({ value: 0, setTargetAtTime(v) { this.value = v; } });
  globalThis.window = { AudioContext: class {
    state = "running"; sampleRate = 100; currentTime = 0; destination = {};
    createBuffer() { return { getChannelData: () => new Float32Array(100) }; }
    createGain() { return { gain: param(), connect: (o) => o }; }
    createBufferSource() { const s = { connect: (o) => o, start: () => on.push(s), stop: () => on.splice(on.indexOf(s), 1) }; return s; }
    decodeAudioData(slug, ok) { ok({ slug, sampleRate: 100, numberOfChannels: 1, getChannelData: () => new Float32Array(4500) }); }
  } };
  globalThis.fetch = (url) => (url.includes("/music/") ? new Promise((ok) => waits.push(() => ok({ ok: true, arrayBuffer: async () => url.match(/([^/]+)\.mp3/)[1] }))) : Promise.reject());
  const settle = async () => { while (waits.length) waits.shift()(); await new Promise((r) => setTimeout(r, 5)); };
  const now = () => on.map((s) => s.buffer.slug), a = createAudio();
  a.music("hub");
  assert.equal(waits.length, 0, "nothing before the first tap");
  a.unlock(); a.unlock();
  assert.equal(waits.length, 1);
  await settle();
  assert.deepEqual(now(), [MUSIC.hub[0]]);
  a.music("medieval"); a.music("hub"); a.music("neon"); a.music("hub"); // each still downloading when the next one is asked for
  await settle();
  assert.deepEqual(now(), [MUSIC.hub[0]]);
  a.setMusic(false);
  assert.deepEqual(now(), []);
  a.music("caves"); await settle();
  assert.deepEqual(now(), []);
  a.setMusic(true); await settle();
  assert.deepEqual(now(), [MUSIC.caves[0]]);
});
