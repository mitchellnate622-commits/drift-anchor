// Real sounds (SOUNDS.md) stream from SFXMint once the player has tapped; until one has arrived, or offline, its
// synthesized stand-in plays. FILES: name, or name:hero for a hero's own -> [slug, gain, ms of lead-in to skip].
const FILES = {
  "swing:wanderer": ["impact-sword-09", 0.35, 25], "swing:archer": ["impact-bow-08", 0.6, 45], "swing:rogue": ["axe-swing-10", 0.45, 5], "swing:spear": ["spear-throw-02", 0.5, 0],
  "swing:monk": ["throw-whoosh-04", 0.6, 65], "swing:marksman": ["magic-scifi-laser-64", 0.35, 15], "swing:samurai": ["katana-07", 0.5, 10], "swing:mage": ["magic-wand-08", 0.4, 0], "swing:cyborg": ["blade-shing-07", 0.35, 0], "swing:wolf": ["impact-sword-08", 0.3, 30],
  "skill:wanderer": ["energy-burst-02", 0.5, 0], "skill:archer": ["bow-draw-10", 0.6, 60], "skill:rogue": ["cartoon-poof-05", 0.6, 130], "skill:spear": ["transition-whoosh-80", 0.5, 10],
  "skill:monk": ["impact-punch-77", 0.7, 15], "skill:samurai": ["impact-sword-draw-02", 0.5, 0], "skill:mage": ["magic-debuff-09", 0.45, 5], "skill:cyborg": ["energy-sword-09", 0.6, 10], "skill:wolf": ["horror-growl-17", 0.55, 30],
  beam: ["magic-scifi-laser-38", 0.6, 0], howl: ["werewolf-howl-11", 0.7, 0],
  rocket: ["rocket-launcher-02", 0.7, 5], boom: ["impact-explosion-08", 0.8, 0], parry: ["katana-01", 0.8, 5], block: ["shield-block-09", 0.6, 20], clash: ["sword-clash-02", 0.7, 5],
  hit: ["impact-sword-23", 0.3, 0], dash: ["spin-03", 0.4, 20], hurt: ["character-emote-17", 0.5, 60], kill: ["rock-crumbling-04", 0.4, 20], door: ["door-open-56", 0.5, 45],
  pickup: ["magic-sparkle-04", 0.45, 0], coin: ["retro-game-coin-52", 0.4, 0], boss: ["monster-roar-13", 0.8, 10], rumble: ["earth-spell-07", 0.8, 0],
};
// Synthesized sounds: one oscillator or a band-passed noise burst per sound, with a pitch sweep and a fast decay.
// [source, start Hz, end Hz, seconds, gain]; source is an oscillator type or "noise".
const SOUNDS = {
  swing: ["noise", 2400, 700, 0.12, 0.35],
  hit: ["square", 260, 80, 0.07, 0.12],
  dash: ["noise", 600, 3200, 0.16, 0.3],
  hurt: ["sawtooth", 180, 60, 0.22, 0.18],
  kill: ["triangle", 440, 1100, 0.18, 0.22],
  door: ["noise", 300, 90, 0.35, 0.45],
  pickup: ["sine", 660, 1500, 0.28, 0.25],
  coin: ["triangle", 1760, 2640, 0.22, 0.22], // Lucky Coin: a free perk
  skill: ["noise", 600, 3200, 0.16, 0.3],
  rocket: ["noise", 900, 200, 0.4, 0.5],
  boom: ["noise", 220, 40, 0.6, 0.7],
  beam: ["sawtooth", 1400, 90, 0.45, 0.2],
  howl: ["sawtooth", 240, 420, 0.9, 0.14],
  parry: ["square", 1300, 700, 0.14, 0.14],
  block: ["square", 300, 140, 0.1, 0.14],
  clash: ["square", 900, 500, 0.18, 0.14],
  boss: ["sawtooth", 70, 38, 1.1, 0.22],
  rumble: ["noise", 160, 40, 0.6, 0.6], // the Hollow Deep: something bursting up through the rock
};
const GAP = 0.04; // the same sound at most once per 40 ms, so a storm of hits stays one click

// files: false plays the synthesized sounds only (tests).
export function createAudio({ files = true } = {}) {
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null, noise = null, enabled = true;
  const lastAt = {}, buffers = {};
  const load = () => {
    for (const [name, [slug]] of Object.entries(FILES)) fetch(`https://sfxmint.com/dl/${slug}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
      .then((b) => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no))).then((b) => { buffers[name] = b; }).catch(() => {}); // offline: the synthesized one stays
  };
  return {
    // Call from a tap: iOS only starts (or resumes after an interruption) audio inside a user gesture.
    unlock() {
      try {
        if (!ctx && AC) {
          ctx = new AC();
          noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
          const d = noise.getChannelData(0);
          for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
          if (files) load();
        }
        if (ctx && ctx.state !== "running") ctx.resume().catch(() => {});
      } catch (e) { ctx = null; } // no sound is better than no game
    },
    setEnabled(on) { enabled = on; },
    loaded: () => Object.keys(buffers).length,
    play(name, who = "wanderer") {
      const s = SOUNDS[name], own = `${name}:${who}` in FILES ? `${name}:${who}` : name;
      if (!enabled || !s || !ctx || ctx.state !== "running") return;
      const t = ctx.currentTime;
      if (t - (lastAt[name] ?? -1) < GAP) return;
      lastAt[name] = t;
      if (buffers[own]) {
        const src = ctx.createBufferSource(), g = ctx.createGain(), [, gain, skip] = FILES[own];
        src.buffer = buffers[own];
        src.playbackRate.value = 0.94 + Math.random() * 0.12; // never quite the same twice
        g.gain.value = gain;
        src.connect(g).connect(ctx.destination);
        return src.start(t, skip / 1000);
      }
      const [type, f0, f1, dur, gain] = s;
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      g.connect(ctx.destination);
      let src, freq;
      if (type === "noise") {
        src = ctx.createBufferSource();
        src.buffer = noise;
        const f = ctx.createBiquadFilter();
        f.type = "bandpass";
        f.Q.value = 1.2;
        freq = f.frequency;
        src.connect(f).connect(g);
      } else {
        src = ctx.createOscillator();
        src.type = type;
        freq = src.frequency;
        src.connect(g);
      }
      freq.setValueAtTime(f0, t);
      freq.exponentialRampToValueAtTime(f1, t + dur);
      src.start(t);
      src.stop(t + dur);
    },
  };
}
