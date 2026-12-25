import * as THREE from "three";
import { STYLES } from "./styles.js";
import { heroUniforms } from "./toon.js";
import { cardTime } from "./cards.js";

const FULL_VERT = "varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const STYLE_FRAG = `
  uniform sampler2D tDiffuse, tBloom;
  uniform vec3 grade, shade;
  uniform float grain, vignette, posterize, bloom, pop;
  varying vec2 vUv;
  void main() {
    vec3 c = linearToOutputTexel(texture2D(tDiffuse, vUv)).rgb * grade;
    // A soft S-curve on the brightness alone (hues stay put), then the shadows lean toward the world's own shade colour.
    float l = clamp(dot(c, vec3(0.3, 0.59, 0.11)), 0.0, 1.0);
    c = c * mix(1.0, l * (3.0 - 2.0 * l), pop) + shade * (1.0 - smoothstep(0.0, 0.5, l));
    c = floor(clamp(c, 0.0, 1.0) * posterize + 0.5) / posterize;
    c += bloom * texture2D(tBloom, vUv).rgb * (1.0 - 0.5 * c); // light spilling off flames, crystals and the sky
    // Vignette and grain after posterize so they stay soft instead of banding.
    vec2 d = vUv - 0.5;
    c *= 1.0 - vignette * smoothstep(0.1, 0.5, dot(d, d));
    c += (fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * grain;
    gl_FragColor = vec4(c, 1.0);
  }`;

// Bloom: the bright parts at a quarter of the size (step 0), then blurred along dir twice (nine taps in five reads).
const BLOOM_FRAG = `
  uniform sampler2D src;
  uniform vec2 dir;
  uniform float cut;
  varying vec2 vUv;
  void main() {
    if (cut > 0.0) {
      vec3 c = 0.25 * (texture2D(src, vUv + dir).rgb + texture2D(src, vUv - dir).rgb + texture2D(src, vUv + vec2(dir.x, -dir.y)).rgb + texture2D(src, vUv + vec2(-dir.x, dir.y)).rgb);
      float b = max(c.r, max(c.g, c.b));
      gl_FragColor = vec4(c * smoothstep(cut, 1.0, b), 1.0);
      return;
    }
    vec3 c = texture2D(src, vUv).rgb * 0.227;
    c += (texture2D(src, vUv + dir * 1.385).rgb + texture2D(src, vUv - dir * 1.385).rgb) * 0.316;
    c += (texture2D(src, vUv + dir * 3.231).rgb + texture2D(src, vUv - dir * 3.231).rgb) * 0.0703;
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
    tDiffuse: { value: rt.texture }, grade: { value: new THREE.Vector3() }, shade: { value: new THREE.Vector3() }, tBloom: { value: null }, bloom: { value: 0 }, pop: { value: 0 },
    grain: { value: 0 }, vignette: { value: 0 }, posterize: { value: 6 },
  };
  const tri = new THREE.BufferGeometry();
  tri.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const post = new THREE.Mesh(tri, new THREE.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false,
    vertexShader: FULL_VERT, fragmentShader: STYLE_FRAG,
  }));
  post.frustumCulled = false;
  const postScene = new THREE.Scene().add(post);
  const postCam = new THREE.Camera();
  const small = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }));
  uniforms.tBloom.value = small[0].texture;
  const bu = { src: { value: null }, dir: { value: new THREE.Vector2() }, cut: { value: 0 } };
  const bloomQuad = new THREE.Mesh(tri, new THREE.ShaderMaterial({ uniforms: bu, depthTest: false, depthWrite: false, vertexShader: FULL_VERT, fragmentShader: BLOOM_FRAG }));
  bloomQuad.frustumCulled = false;
  const bloomScene = new THREE.Scene().add(bloomQuad);
  const pass = (from, to, x, y, cut = 0) => {
    bu.src.value = from.texture; bu.dir.value.set(x / from.width, y / from.height); bu.cut.value = cut;
    three.setRenderTarget(to);
    three.render(bloomScene, postCam);
  };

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
      for (const q of small) q.setSize(Math.max(1, buf.x >> 2), Math.max(1, buf.y >> 2));
      heroUniforms.resolution.value.copy(buf);
    },
    renderShadows() { three.shadowMap.needsUpdate = true; },
    // time (s) drives the flames; the grain is deliberately static.
    render(world, hero, camera, style = "medieval", time = 0) {
      const s = STYLES[style];
      cardTime.value = time % 1000;
      uniforms.grade.value.fromArray(s.grade);
      uniforms.grain.value = s.grain;
      uniforms.vignette.value = s.vignette;
      uniforms.posterize.value = s.posterize;
      three.info.reset();
      three.autoClear = true;
      three.setRenderTarget(rt);
      three.render(world, camera);
      uniforms.shade.value.fromArray(s.shade);
      uniforms.pop.value = s.pop;
      uniforms.bloom.value = self.dynamicShadows ? s.bloom : 0; // Low quality skips the glow
      if (uniforms.bloom.value > 0) {
        pass(rt, small[0], 1, 1, s.cut);
        for (const w of [1, 2]) { pass(small[0], small[1], w, 0); pass(small[1], small[0], 0, w); }
      }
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
