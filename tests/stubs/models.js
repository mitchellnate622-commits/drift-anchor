// A stand-in for world/models.js (three.js) so tests can run game/hero.js in node: a body with no meshes.
const v = () => ({ x: 0, y: 0, z: 0, set() {}, setScalar() {} });
export function makeHero(kind) {
  return { kind, position: v(), rotation: v(), traverse() {}, userData: { body: { traverse() {} }, gear: {}, halo: { material: {}, scale: v() }, glow: "#ffffff", ghost: { dispose() {} } } };
}
export function applyHeroPose() {}
export function poseWings() {}
// For game/enemies.js: a template with no mesh, a blob shadow layer that draws nothing.
export const enemyTemplate = () => ({ geometry: { setAttribute() {}, computeBoundingBox() {}, boundingBox: { max: { y: 1 } } }, scale: 1, blobR: 0.5 });
export const createBlobs = () => ({ mesh: {}, begin() {}, add() {}, end() {} });
export const createActorMaterial = () => ({}), createActorOutline = () => ({}), createActorDepthMaterial = () => ({});
export const createWormBody = () => ({ body: {}, update() {}, reset() {} });
