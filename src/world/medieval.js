export const MEDIEVAL = {
  id: "medieval",
  name: "The Ashen Keep",
  style: "medieval",
  palette: {
    sky: "#1b1522",
    floor: "#8e6c56",
    mortar: "#553530",
    wall: "#b59f92",
    stone: "#cdbfa8",
    wood: "#7c5636",
    metal: "#3e3a42",
    gold: "#d0a548",
    fire: "#ff9a3c",
    banners: ["#8e2f3a", "#2f4a86", "#5d2f7e"],
  },
  ambient: { sky: "#d8c8d8", ground: "#4a3a52", intensity: 2.1 }, // cool shade under a warm sun
  sun: { color: "#ffcf8a", dir: [0.45, 1, 0.35], intensity: 1.4 },
  enemies: ["knight", "gargoyle", "archer"],
  boss: "hollow_regent",
  intro: [
    "A storybook keep, half burned, half remembered.",
    "Its armor still stands guard long after its people left.",
    "The Anchor hums. You do not belong here, and the keep knows it.",
  ],
};
