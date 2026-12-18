// Hit feel: freeze-frames (sim dt scale 0) and camera shake. Pure: no DOM, no allocation per update.
const MAX_OFFSET = 0.12, TAU = 0.08; // metres at strength 1; decay time constant (s), under 5% after 0.25 s

export function createFeel({ enabled = true } = {}) {
  let on = enabled, freezeLeft = 0, mag = 0;
  const out = { simScale: 1, x: 0, y: 0 };
  const self = {
    get freezeLeft() { return freezeLeft; },
    get mag() { return mag; },
    get enabled() { return on; },
    freeze(ms) { if (on) freezeLeft = Math.max(freezeLeft, ms / 1000); },
    shake(strength) { if (on) mag = Math.max(mag, strength * MAX_OFFSET); },
    setEnabled(b) { on = !!b; if (!on) freezeLeft = mag = 0; },
    update(realDt) {
      out.simScale = freezeLeft > 0 ? 0 : 1;
      freezeLeft = Math.max(0, freezeLeft - realDt);
      mag *= Math.exp(-realDt / TAU);
      if (mag < 1e-4) mag = 0;
      const a = Math.random() * Math.PI * 2;
      out.x = mag ? Math.cos(a) * mag : 0;
      out.y = mag ? Math.sin(a) * mag : 0;
      return out;
    },
  };
  return self;
}
