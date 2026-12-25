// Real sounds (SOUNDS.md) stream from SFXMint once the player has tapped; until one has arrived, or offline, its
// synthesized stand-in plays. FILES: name, or name:hero for a hero's own -> [slug, gain, ms of lead-in to skip].
const FILES = {
  "swing:wanderer": ["impact-sword-09", 0.35, 25], "swing:archer": ["impact-bow-08", 0.6, 45], "swing:rogue": ["axe-swing-10", 0.45, 5], "swing:spear": ["spear-throw-02", 0.5, 0],
  "swing:monk": ["throw-whoosh-04", 0.6, 65], "swing:marksman": ["magic-scifi-laser-64", 0.35, 15], "swing:samurai": ["katana-07", 0.5, 10], "swing:mage": ["magic-wand-08", 0.4, 0], "swing:cyborg": ["blade-shing-07", 0.35, 0], "swing:wolf": ["impact-sword-08", 0.3, 30],
  "swing:parasite": ["growth-e3b059d440f277e0c18f0ba0-part-1-v2", 1.2, 50], "swing:arsonist": ["flamethrower-01", 0.35, 5], "swing:bomber": ["throw-whoosh-05", 0.45, 45],
  "skill:parasite": ["monster-bite-03", 0.4, 45], "skill:arsonist": ["glass-shatter-47", 0.7, 50], "skill:bomber": ["fire-electric-fuse-17", 0.6, 25],
  "skill:wanderer": ["energy-burst-02", 0.5, 0], "skill:archer": ["bow-draw-10", 0.6, 60], "skill:rogue": ["cartoon-poof-05", 0.6, 130], "skill:spear": ["transition-whoosh-80", 0.5, 10],
  "skill:monk": ["impact-punch-77", 0.7, 15], "skill:samurai": ["impact-sword-draw-02", 0.5, 0], "skill:mage": ["magic-debuff-09", 0.45, 5], "skill:cyborg": ["energy-sword-09", 0.6, 10], "skill:wolf": ["horror-growl-17", 0.55, 30],
  beam: ["magic-scifi-laser-38", 0.6, 0], howl: ["werewolf-howl-11", 0.7, 0],
  "skill:marksman": ["rocket-launcher-02", 0.6, 5], boom: ["impact-explosion-08", 0.8, 0], parry: ["katana-01", 0.8, 5], block: ["shield-block-09", 0.6, 20], clash: ["sword-clash-02", 0.7, 5],
  hit: ["impact-sword-23", 0.3, 0], dash: ["spin-03", 0.4, 20], hurt: ["character-emote-17", 0.5, 60], kill: ["rock-crumbling-04", 0.4, 20], door: ["door-open-56", 0.5, 45],
  pickup: ["magic-sparkle-04", 0.45, 0], coin: ["retro-game-coin-52", 0.4, 0], boss: ["monster-roar-13", 0.8, 10], rumble: ["earth-spell-07", 0.8, 0],
};
// Background music by place (the lobby, then each world's id), streamed the same way: [track, loop from, loop to (s)].
// A track plays from its start, then goes round between two points that sound alike, blended over SEAM s.
export const MUSIC = {
  hub: ["mountain-shrine-celesta-aurora", 12.37, 39.17], medieval: ["dark-dungeon-strings-ostinato", 11.91, 31.89], caves: ["ancient-dungeon-dusk", 18.66, 40],
  ruin: ["enchanted-forest-travel", 19.68, 39.68], neon: ["chrome-alley-alpha", 19.29, 42.15], apocalypse: ["autumn-memory-intimate", 9.1, 34.355],
};
const MUSIC_GAIN = 0.3, SEAM = 0.4, FADE = 0.4; // under the sound effects; FADE: time constant (s) of a change of track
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
  let musicOn = true, place = null, playing = null, voice = null, turn = 0; // place: where the player is; playing: whose track is on, or loading
  const lastAt = {}, buffers = {};
  const load = () => {
    for (const [name, [slug]] of Object.entries(FILES)) fetch(`https://sfxmint.com/dl/${slug}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
      .then((b) => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no))).then((b) => { buffers[name] = b; }).catch(() => {}); // offline: the synthesized one stays
  };
  // Fades to the track this place should have (none with Music off, or before the first tap).
  async function tune() {
    const name = ctx && files && musicOn ? place : null, mine = turn + 1;
    if (name === playing) return;
    turn = mine; playing = name;
    if (voice) { voice.g.gain.setTargetAtTime(0, ctx.currentTime, FADE); voice.src.stop(ctx.currentTime + FADE * 6); voice = null; }
    if (!MUSIC[name]) return;
    const [slug, from, to] = MUSIC[name];
    try {
      const r = await fetch(`https://sfxmint.com/dl/music/mp3/${slug}.mp3`);
      if (!r.ok) return;
      const bytes = await r.arrayBuffer(), buf = await new Promise((ok, no) => ctx.decodeAudioData(bytes, ok, no));
      if (turn !== mine) return; // somewhere else by now
      const n = Math.floor(SEAM * buf.sampleRate), a = Math.floor(from * buf.sampleRate) - n, b = Math.floor(to * buf.sampleRate) - n;
      for (let c = 0; c < buf.numberOfChannels; c++) { // the loop's last moment turns into the one before its start
        const d = buf.getChannelData(c);
        for (let i = 0; i < n; i++) { const k = (i / n) * (Math.PI / 2); d[b + i] = d[b + i] * Math.cos(k) + d[a + i] * Math.sin(k); }
      }
      const src = ctx.createBufferSource(), g = ctx.createGain();
      Object.assign(src, { buffer: buf, loop: true, loopStart: from, loopEnd: to });
      g.gain.value = 0;
      g.gain.setTargetAtTime(MUSIC_GAIN, ctx.currentTime, FADE);
      src.connect(g).connect(ctx.destination);
      src.start();
      voice = { src, g };
    } catch (e) { /* offline: this place stays quiet */ }
  }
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
        tune();
      } catch (e) { ctx = null; } // no sound is better than no game
    },
    setEnabled(on) { enabled = on; },
    setMusic(on) { musicOn = on; tune(); },
    music(name) { place = name; tune(); }, // the player is now in: "hub" or a world's id
    track: () => (musicOn ? place : null), // tests
    sleep(on) { if (ctx) (on ? ctx.suspend() : ctx.resume()).catch(() => {}); }, // in the background: no music (a tap also wakes it)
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
