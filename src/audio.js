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
  boss: ["sawtooth", 70, 38, 1.1, 0.22],
  rumble: ["noise", 160, 40, 0.6, 0.6], // the Hollow Deep: something bursting up through the rock
};
const GAP = 0.04; // the same sound at most once per 40 ms, so a storm of hits stays one click

export function createAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null, noise = null, enabled = true;
  const lastAt = {};
  return {
    // Call from a tap: iOS only starts (or resumes after an interruption) audio inside a user gesture.
    unlock() {
      try {
        if (!ctx && AC) {
          ctx = new AC();
          noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
          const d = noise.getChannelData(0);
          for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        }
        if (ctx && ctx.state !== "running") ctx.resume().catch(() => {});
      } catch (e) { ctx = null; } // no sound is better than no game
    },
    setEnabled(on) { enabled = on; },
    play(name) {
      const s = SOUNDS[name];
      if (!enabled || !s || !ctx || ctx.state !== "running") return;
      const t = ctx.currentTime;
      if (t - (lastAt[name] ?? -1) < GAP) return;
      lastAt[name] = t;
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
