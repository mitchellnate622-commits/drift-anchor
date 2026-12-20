import * as THREE from "three";

// One builder for both scenes so the hero is lit exactly like the world. Only the world sun casts.
export function createLightRig(def, shadowSize) {
  const make = (cast) => {
    const hemi = new THREE.HemisphereLight(def.ambient.sky, def.ambient.ground, def.ambient.intensity);
    const sun = new THREE.DirectionalLight(def.sun.color, def.sun.intensity);
    sun.position.fromArray(def.sun.dir).normalize().multiplyScalar(20);
    if (cast) {
      const s = sun.shadow;
      sun.castShadow = true;
      s.bias = -0.0004;
      s.normalBias = 0.02;
      s.radius = 2.5; // PCF taps spread over 2.5 texels: a soft edge (three 0.187's PCFShadowMap is the soft one)
      s.mapSize.setScalar(shadowSize);
      // Up = world -z keeps the 18 x 12 floor square to the map: it then fits -8.2..8.2 x -6.8..6.8 in light space
      // (with the default up the diagonal sun spreads it to +-10.3 x +-9.4, past these bounds).
      s.camera.up.set(0, 0, -1);
      Object.assign(s.camera, { left: -11, right: 11, top: 8, bottom: -8, near: 4, far: 32 }).updateProjectionMatrix();
      s.camera.layers.enable(1); // layer 1: shadow-only casters (the hero's proxy), never seen by the view camera
    }
    return [hemi, sun];
  };
  const world = make(true), hero = make(false);
  return {
    world, hero, sun: world[1],
    // A new world's light, on both rigs (the hero stays lit like the world it stands in).
    apply(d) {
      for (const [hemi, sun] of [world, hero]) {
        hemi.color.set(d.ambient.sky); hemi.groundColor.set(d.ambient.ground); hemi.intensity = d.ambient.intensity;
        sun.color.set(d.sun.color); sun.intensity = d.sun.intensity;
        sun.position.fromArray(d.sun.dir).normalize().multiplyScalar(20);
      }
    },
  };
}
