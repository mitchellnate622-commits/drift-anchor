// Per-world look. grade multiplies sRGB color; grain/vignette are strengths; posterize is levels per channel.
const style = (grade, grain, vignette, posterize, outline, fog, sun, ambient) =>
  ({ grade, grain, vignette, posterize, outline, fog, light: { sun, ambient } });

export const STYLES = {
  medieval: style([1.08, 1.0, 0.84], 0.02, 0.3, 16, "#2a1a12", "#c8b48e", "#ffe0b0", "#6d5f78"),
  // The Hollow Deep: a darker, cooler grade with a heavy vignette; crystal light carries the scene.
  caves: style([0.86, 0.94, 1.12], 0.025, 0.55, 16, "#07060d", "#0d0b16", "#a8c4ff", "#3a3a6a"),
  // The Drift (hub): the post pass is a plain copy, so the hub keeps the hero's own look.
  hub: style([1, 1, 1], 0, 0, 255, "#120e16", "#0a0912", "#e8e0ff", "#2a2034"),
  // Placeholders for later worlds (unused in the slice).
  scifi: style([0.9, 1.0, 1.1], 0.02, 0.3, 8, "#0a1420", "#1c2a3a", "#cfe8ff", "#304060"),
  postapoc: style([1.05, 0.98, 0.85], 0.08, 0.45, 6, "#1e1a14", "#9a8a6a", "#ffd9a0", "#5a5040"),
  // The Verdant Ruin: a soft green-gold grade under open sky, hazy blue in the distance.
  overgrown: style([0.98, 1.04, 0.94], 0.02, 0.3, 16, "#10200f", "#b0d0d8", "#fff2c0", "#5a7a58"),
  core: style([1.0, 0.95, 1.1], 0.03, 0.5, 5, "#000000", "#120e16", "#e0d0ff", "#302040"),
};
