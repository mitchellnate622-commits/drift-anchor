import * as THREE from "three";
import { STYLES } from "./styles.js";
import { heroUniforms } from "./toon.js";

const STYLE_FRAG = `
  uniform sampler2D tDiffuse;
  uniform vec3 grade;
  uniform float grain, vignette, posterize;
  varying vec2 vUv;
  void main() {
    vec3 c = linearToOutputTexel(texture2D(tDiffuse, vUv)).rgb * grade;
    c = floor(clamp(c, 0.0, 1.0) * posterize + 0.5) / posterize;
    // Vignette and grain after posterize so they stay soft instead of banding.
    vec2 d = vUv - 0.5;
    c *= 1.0 - vignette * smoothstep(0.1, 0.5, dot(d, d));
    c += (fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * grain;
    gl_FragColor = vec4(c, 1.0);
  }`;

export function createRenderer(canvas, quality = "medium") {
  const three = new THREE.WebGLRenderer({ canvas, antialias: quality !== "low", powerPreference: "high-performance" });
  three.shadowMap.enabled = true;
  // PCFShadowMap: in three 0.187 it is the soft, radius-filtered one (PCFSoftShadowMap was removed and falls back to it).
  three.shadowMap.type = THREE.PCFShadowMap;
  three.info.autoReset = false;

  const rt = new THREE.WebGLRenderTarget(1, 1, { depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
  heroUniforms.worldDepth.value = rt.depthTexture;

  const uniforms = {
    tDiffuse: { value: rt.texture }, grade: { value: new THREE.Vector3() },
    grain: { value: 0 }, vignette: { value: 0 }, posterize: { value: 6 },
  };
  const tri = new THREE.BufferGeometry();
  tri.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const post = new THREE.Mesh(tri, new THREE.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false,
    vertexShader: "varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: STYLE_FRAG,
  }));
  post.frustumCulled = false;
  const postScene = new THREE.Scene().add(post);
  const postCam = new THREE.Camera();

  const buf = new THREE.Vector2();
  const self = {
    three,
    shadowSize: { low: 512, medium: 1024, high: 2048 }[quality] ?? 1024,
    dynamicShadows: false,
    // Medium/High: the shadow map is redrawn every frame (actors cast). Low: drawn once per room (renderShadows),
    // actors keep blob shadows. Applies at once; the map size stays until the next start.
    setQuality(q) {
      self.dynamicShadows = q !== "low";
      three.shadowMap.autoUpdate = self.dynamicShadows;
      three.shadowMap.needsUpdate = true; // back on Low: redraw the static map now, without the actors
    },
    setPixelRatio(r) {
      three.setPixelRatio(Math.min(2, Math.max(0.5, r)));
      self.resize();
    },
    resize() {
      three.setSize(canvas.clientWidth, canvas.clientHeight, false);
      three.getDrawingBufferSize(buf);
      rt.setSize(buf.x, buf.y);
      heroUniforms.resolution.value.copy(buf);
    },
    renderShadows() { three.shadowMap.needsUpdate = true; },
    // `time` is unused for now: the grain is deliberately static.
    render(world, hero, camera, style = "medieval", time = 0) {
      const s = STYLES[style];
      uniforms.grade.value.fromArray(s.grade);
      uniforms.grain.value = s.grain;
      uniforms.vignette.value = s.vignette;
      uniforms.posterize.value = s.posterize;
      three.info.reset();
      three.autoClear = true;
      three.setRenderTarget(rt);
      three.render(world, camera);
      three.setRenderTarget(null);
      three.render(postScene, postCam);
      three.autoClear = false;
      three.clearDepth();
      three.render(hero, camera);
    },
    info() {
      const { calls, triangles } = three.info.render;
      return { calls, triangles };
    },
    compileAll(scenes, camera) {
      for (const s of scenes) three.compile(s, camera);
    },
  };
  self.setQuality(quality);
  self.setPixelRatio(window.devicePixelRatio);
  return self;
}
