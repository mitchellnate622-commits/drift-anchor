import * as THREE from "three";

const toonCache = new Map();
// Five soft steps; LinearFilter blends between them so the bands read as a gentle gradient.
const RAMP = [0.35, 0.55, 0.72, 0.87, 1.0];
export function toonMaterial({ color, emissive } = {}) {
  const key = `${color}|${emissive}`;
  let m = toonCache.get(key);
  if (m) return m;
  const gradientMap = new THREE.DataTexture(Uint8Array.from(RAMP, (v) => Math.round(v * 255)), RAMP.length, 1, THREE.RedFormat);
  gradientMap.minFilter = gradientMap.magFilter = THREE.LinearFilter;
  gradientMap.needsUpdate = true;
  m = new THREE.MeshToonMaterial({ color, gradientMap });
  if (emissive !== undefined) m.emissive = new THREE.Color(emissive);
  toonCache.set(key, m);
  return m;
}

const outlineCache = new Map();
export function outlineFor(mesh, { thickness = 0.03, color = "#000000" } = {}) {
  const key = `${color}|${thickness}`;
  let m = outlineCache.get(key);
  if (!m) {
    m = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        color: { value: new THREE.Color(color) }, thickness: { value: thickness },
      }]),
      vertexShader: `
        #include <fog_pars_vertex>
        uniform float thickness;
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position + normal * thickness, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        #include <fog_pars_fragment>
        uniform vec3 color;
        void main() {
          gl_FragColor = vec4(color, 1.0);
          #include <fog_fragment>
        }`,
    });
    outlineCache.set(key, m);
  }
  return new THREE.Mesh(mesh.geometry, m); // add as a child of `mesh`
}

// Shared by every hero material; the renderer updates them each frame.
export const heroUniforms = {
  worldDepth: { value: null },
  resolution: { value: new THREE.Vector2(1, 1) },
};

// Patches a hero-scene material so it discards pixels behind the stored world depth.
export function withHeroDepth(m, key, patch = (f) => f) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, heroUniforms);
    s.fragmentShader = "uniform sampler2D worldDepth;\nuniform vec2 resolution;\n" + patch(s.fragmentShader)
      .replace("void main() {", `void main() {
        if (gl_FragCoord.z > texture2D(worldDepth, gl_FragCoord.xy / resolution).r + 1e-4) discard;`);
  };
  m.customProgramCacheKey = () => key;
  return m;
}

export function heroMaterial(color) {
  return withHeroDepth(new THREE.MeshStandardMaterial({ color, roughness: 0.5 }), "hero-v1", (f) => f
    .replace("#include <opaque_fragment>", `
        outgoingLight += vec3(0.35, 0.85, 1.0) * pow(1.0 - saturate(dot(normal, geometryViewDir)), 3.0);
        #include <opaque_fragment>`));
}
