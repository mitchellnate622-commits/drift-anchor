// A stand-in for three.js so tests can build game/enemies.js in node: every class, call and property is a no-op
// object (numbers read as 0).
const any = new Proxy(function () {}, {
  get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === "then" ? undefined : any),
  set: () => true,
  apply: () => any,
  construct: () => any,
});
export const BufferGeometry = any, InstancedBufferAttribute = any, InstancedMesh = any, ShaderMaterial = any, PlaneGeometry = any, DynamicDrawUsage = 0;
