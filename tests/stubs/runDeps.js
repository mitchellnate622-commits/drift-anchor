// A stand-in for world/room.js, world/models.js and ui.js so tests can run game/run.js in node: rooms are bare
// boxes with doors and spawn points, the rift and the UI do nothing.
const group = () => ({ add(o) { o.parent = this; }, removeFromParent() {} });
const AT = { n: [0, -6], s: [0, 6], e: [9, 0], w: [-9, 0] };
export function buildRoom(cur) {
  const doors = Object.keys(cur.doors).map((dir) => ({ dir, x: AT[dir][0], z: AT[dir][1], isOpen: false, open() { this.isOpen = true; }, close() { this.isOpen = false; } })); // shut, as room.js builds them
  const spawnPoints = [[-6, -3], [6, -3], [-6, 3], [6, 3], [0, -4], [0, 4], [-3, 0], [3, 0]].map(([x, z]) => ({ x, z }));
  return { group: group(), doors, spawnPoints, solids: [], walls: [], dispose() {} };
}
export const makeRift = () => ({ parent: null, children: [{ geometry: { dispose() {} }, material: { dispose() {} } }], removeFromParent() { this.parent = null; } });
export const toast = () => {}, closeDialog = () => {}, drawMinimap = () => {}, showAltar = () => new Promise(() => {});
