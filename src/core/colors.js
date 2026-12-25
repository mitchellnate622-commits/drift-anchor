// Hero colours, pure data: each hero's palettes, the first its own look. swatch: the picker's dot; glow: the hero's light
// (weapon, gear, swing trail); map: a body colour in world/models.js -> its colour in this palette.
export const COLORS = {
  wanderer: [
    { name: "Rift", swatch: "#2e3a4c", glow: "#5ff4ff" },
    { name: "Ember", swatch: "#7a3a30", glow: "#ffa04a", map: { "#2e3a4c": "#6b2f29", "#222a38": "#47201f", "#c9d0da": "#e8c9a0" } },
    { name: "Moss", swatch: "#4b6640", glow: "#b6ff6a", map: { "#2e3a4c": "#41593a", "#222a38": "#2c3f27", "#c9d0da": "#d8d2b0" } },
    { name: "Ghost", swatch: "#c9ced8", glow: "#c9a0ff", map: { "#2e3a4c": "#c0c6d2", "#222a38": "#8e97a8", "#c9d0da": "#4a5468", "#1b1a22": "#5a6172" } },
  ],
  archer: [
    { name: "Forest", swatch: "#4d5a4a", glow: "#ffb347" },
    { name: "Autumn", swatch: "#a5582c", glow: "#ff7a5a", map: { "#4d5a4a": "#8f4b26", "#3a463b": "#6e3720", "#7a7d68": "#b58f5c" } },
    { name: "Frost", swatch: "#8fb0cc", glow: "#7fe0ff", map: { "#4d5a4a": "#7d9ab5", "#3a463b": "#5a7694", "#7a7d68": "#c4d3df" } },
    { name: "Night", swatch: "#3a3860", glow: "#c9a0ff", map: { "#4d5a4a": "#35335a", "#3a463b": "#25243f", "#7a7d68": "#62628a" } },
  ],
  rogue: [
    { name: "Plum", swatch: "#5e3864", glow: "#c77dff" },
    { name: "Crimson", swatch: "#8a2634", glow: "#ff5a6e", map: { "#4a2c4f": "#7a2230", "#2e1d33": "#4a1620" } },
    { name: "Viper", swatch: "#2c6b4b", glow: "#7dff8a", map: { "#4a2c4f": "#285a41", "#2e1d33": "#18392a" } },
    { name: "Ash", swatch: "#7d828d", glow: "#e6f0ff", map: { "#4a2c4f": "#6f7480", "#2e1d33": "#484c55" } },
  ],
  spear: [
    { name: "Steel", swatch: "#8d97a8", glow: "#ffd25f" },
    { name: "Gilded", swatch: "#d0a24a", glow: "#fff0a0", map: { "#8d97a8": "#c79a45", "#6b7486": "#94702f", "#9b2d34": "#2c3f7a" } },
    { name: "Black Iron", swatch: "#434854", glow: "#c77dff", map: { "#8d97a8": "#434854", "#6b7486": "#30343e", "#9b2d34": "#7a2aa0" } },
    { name: "Jade", swatch: "#6fa08c", glow: "#7dffc8", map: { "#8d97a8": "#6fa08c", "#6b7486": "#4c7666", "#9b2d34": "#e0d6b8" } },
  ],
  monk: [
    { name: "Dojo", swatch: "#4a4258", glow: "#7dffb2" },
    { name: "Thunder", swatch: "#e0b030", glow: "#ffe14d", map: { "#3b3346": "#23232c", "#4a4258": "#33333f", "#2f7a5a": "#d9a520" } },
    { name: "Flame", swatch: "#8f2c1e", glow: "#ff8a3d", map: { "#3b3346": "#7f281c", "#4a4258": "#432b27", "#2f7a5a": "#e8912e" } },
    { name: "Snow", swatch: "#d8dde6", glow: "#8ad0ff", map: { "#3b3346": "#d2d8e2", "#4a4258": "#a2acbd", "#2f7a5a": "#3a64b0" } },
  ],
  marksman: [
    { name: "Frontier", swatch: "#6b543c", glow: "#ff7a4d" },
    { name: "Sheriff", swatch: "#3a4e7a", glow: "#ffd25f", map: { "#5a4632": "#34466f", "#463627": "#263453", "#2e2620": "#222c43" } },
    { name: "Dust", swatch: "#b59a6a", glow: "#5ff4ff", map: { "#5a4632": "#ae9365", "#463627": "#89734c", "#2e2620": "#7a5f3a" } },
    { name: "Outlaw", swatch: "#2f2a2e", glow: "#ff4a5a", map: { "#5a4632": "#322d31", "#463627": "#221e22", "#2e2620": "#1a171a", "#3d2c1f": "#7a2028" } },
  ],
  samurai: [
    { name: "Lacquer", swatch: "#a3262f", glow: "#ff6f91" },
    { name: "Midnight", swatch: "#2f478a", glow: "#6fb4ff", map: { "#2c3560": "#23232f", "#a3262f": "#2f478a", "#7a1b26": "#203161" } },
    { name: "Bamboo", swatch: "#3f754d", glow: "#a8ff7a", map: { "#2c3560": "#d8cfb4", "#a3262f": "#3f754d", "#7a1b26": "#2b5236" } },
    { name: "Wisteria", swatch: "#7a45ad", glow: "#d08aff", map: { "#2c3560": "#3a2148", "#a3262f": "#7340a5", "#7a1b26": "#4f2b77" } },
  ],
  mage: [
    { name: "Star", swatch: "#2b2f6b", glow: "#6fb4ff" },
    { name: "Ember", swatch: "#8a3022", glow: "#ff8a4d", map: { "#2b2f6b": "#7f2c20", "#1f2150": "#5a1e18", "#d8b860": "#f0c060" } },
    { name: "Grove", swatch: "#2f6340", glow: "#8dff8a", map: { "#2b2f6b": "#2d5d3c", "#1f2150": "#1f432b", "#d8b860": "#d8cf90" } },
    { name: "Dusk", swatch: "#60397d", glow: "#e08aff", map: { "#2b2f6b": "#593576", "#1f2150": "#3f2553", "#d8b860": "#c9ccd8" } },
  ],
  cyborg: [
    { name: "Vice", swatch: "#c92e76", glow: "#4dfff0" },
    { name: "Acid", swatch: "#b7cf1e", glow: "#d8ff3a", map: { "#c92e76": "#a9bf1c", "#8a1f55": "#6c7a14", "#2fb6d8": "#ff5ad0" } },
    { name: "Arctic", swatch: "#dfe8f0", glow: "#7fd4ff", map: { "#c92e76": "#dbe4ec", "#8a1f55": "#9fb0c0", "#2fb6d8": "#ff8a3d" } },
    { name: "Redline", swatch: "#b3201f", glow: "#ff5a2e", map: { "#c92e76": "#a81f1f", "#8a1f55": "#6f1416", "#2fb6d8": "#e8c21e" } },
  ],
  wolf: [
    { name: "Ash", swatch: "#6f6a68", glow: "#ff4034" },
    { name: "Winter", swatch: "#dfe6ee", glow: "#6fd0ff", map: { "#6a6462": "#d5dde6", "#4b4645": "#a7b4c2", "#8f8783": "#f4f7fa", "#5b2f2a": "#2f4a6a" } },
    { name: "Midnight", swatch: "#2b2a35", glow: "#b77dff", map: { "#6a6462": "#33323f", "#4b4645": "#201f29", "#8f8783": "#565468", "#5b2f2a": "#3a2a5a" } },
    { name: "Tawny", swatch: "#a8703a", glow: "#ffc23d", map: { "#6a6462": "#9c6a3a", "#4b4645": "#6d4524", "#8f8783": "#d6ac74", "#5b2f2a": "#33502f" } },
  ],
  parasite: [
    { name: "Host", swatch: "#2b2d36", glow: "#ff3d4f" },
    { name: "Bile", swatch: "#54602c", glow: "#c6ff4a", map: { "#2b2d36": "#3c4427", "#3d404c": "#525c35", "#7d2430": "#5d6b1c", "#b8454a": "#9bb03a" } },
    { name: "Deep Sea", swatch: "#1f4a63", glow: "#4ae0ff", map: { "#2b2d36": "#1d3344", "#3d404c": "#2c4a5e", "#7d2430": "#1b5a72", "#b8454a": "#3a9ab0" } },
    { name: "Violet", swatch: "#d8d4e2", glow: "#c06aff", map: { "#2b2d36": "#cbc6d8", "#3d404c": "#a39cb8", "#7d2430": "#4a2470", "#b8454a": "#8a4fc0" } },
  ],
  arsonist: [
    { name: "Furnace", swatch: "#8a4a22", glow: "#ff8a2a" },
    { name: "Blue Flame", swatch: "#2f4a78", glow: "#5ab4ff", map: { "#8a4a22": "#2f4a78", "#5d3218": "#1f3252", "#d9a441": "#c9d4e2" } },
    { name: "Hazard", swatch: "#d8b31e", glow: "#ffe04a", map: { "#8a4a22": "#c9a51c", "#5d3218": "#33322c", "#d9a441": "#e8e2d0" } },
    { name: "Cinder", swatch: "#3a3a40", glow: "#ff4a2a", map: { "#8a4a22": "#3a3a40", "#5d3218": "#242428", "#d9a441": "#b03a22" } },
  ],
  bomber: [
    { name: "Dynamite", swatch: "#b3372c", glow: "#ffc23d" },
    { name: "Navy", swatch: "#2c4a80", glow: "#7fd0ff", map: { "#b3372c": "#2c4a80", "#7a231d": "#1d3258", "#8c9fa8": "#dfe6ee" } },
    { name: "Bubblegum", swatch: "#e07ab0", glow: "#ff9ae0", map: { "#b3372c": "#d86aa2", "#7a231d": "#8f3f6c", "#8c9fa8": "#fff0f6" } },
    { name: "Jungle", swatch: "#4f6b34", glow: "#c8ff5a", map: { "#b3372c": "#4f6b34", "#7a231d": "#33471f", "#8c9fa8": "#c9b88a" } },
  ],
};
// A colour index from a save or a co-op message: 0 (the hero's own look) unless it names one of the hero's palettes.
export const cleanColor = (kind, i) => (Number.isInteger(i) && COLORS[kind]?.[i] ? i : 0);
