// Per-world look. grade multiplies sRGB color; grain/vignette are strengths; posterize is levels per channel.
// shade is added to the darkest parts; bloom is how strongly what is brighter than cut (0..1, linear) glows; pop is
// contrast (0: as drawn).
const style = (grade, grain, vignette, posterize, outline, fog, sun, ambient, shade = [0, 0, 0], bloom = 0, cut = 0.6, pop = 0) =>
  ({ grade, grain, vignette, posterize, outline, fog, light: { sun, ambient }, shade, bloom, cut, pop });

export const STYLES = {
  medieval: style([1.08, 1.0, 0.84], 0.02, 0.3, 32, "#2a1a12", "#c8b48e", "#ffe0b0", "#6d5f78", [0.02, 0.0, 0.05], 0.75, 0.55, 0.4),
  // The Hollow Deep: a darker, cooler grade with a heavy vignette; crystal light carries the scene.
  caves: style([0.86, 0.94, 1.12], 0.025, 0.5, 32, "#07060d", "#0d0b16", "#a8c4ff", "#3a3a6a", [0.008, 0.008, 0.03], 1.0, 0.4, 0.15),
  // The Drift (hub): the post pass is a plain copy, so the hub keeps the hero's own look.
  hub: style([1, 1, 1], 0, 0, 255, "#120e16", "#0a0912", "#e8e0ff", "#2a2034"),
  // The Neon Sprawl: a violet night, its signs glowing hard.
  scifi: style([1.02, 0.98, 1.08], 0.02, 0.36, 32, "#0a0814", "#1c1033", "#9fc4ff", "#4a3a7a", [0.012, 0.004, 0.035], 0.9, 0.5, 0.25),
  // Apocalypse: a green city in late sun and pollen.
  postapoc: style([1.06, 1.01, 0.96], 0.02, 0.32, 32, "#20241a", "#c9d2b4", "#ffe6b4", "#7a8060", [0.012, 0.02, 0.0], 0.5, 0.62, 0.42),
  // The Verdant Ruin: an autumn birch wood in lavender mist, a warm rose grade.
  overgrown: style([1.05, 0.96, 1.04], 0.02, 0.34, 32, "#2a1422", "#b9a0c6", "#ffd9d0", "#7a5a80", [0.03, 0.0, 0.05], 0.4, 0.6, 0.4),
  core: style([1.0, 0.95, 1.1], 0.03, 0.5, 5, "#000000", "#120e16", "#e0d0ff", "#302040"),
};
