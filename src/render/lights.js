import * as THREE from "three";

// One builder for both scenes so the hero is lit exactly like the world. Only the world sun casts.
export function createLightRig(def, shadowSize) {
  const make = (cast) => {
    const hemi = new THREE.HemisphereLight(def.ambient.sky, def.ambient.ground, def.ambient.intensity);
    const sun = new THREE.DirectionalLight(def.sun.color, def.sun.intensity);
    sun.position.fromArray(def.sun.dir).normalize().multiplyScalar(20);
    if (cast) {
      sun.castShadow = true;
      sun.shadow.normalBias = 0.03;
      sun.shadow.mapSize.setScalar(shadowSize);
      Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 45 }).updateProjectionMatrix();
    }
    return [hemi, sun];
  };
  const world = make(true);
  return { world, hero: make(false), sun: world[1] };
}
