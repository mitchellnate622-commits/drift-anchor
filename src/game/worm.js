import * as THREE from "three";
import { toonMaterial } from "../render/toon.js";
import { ACTIONS } from "../core/enemyPose.js";
import { BOSSES } from "../core/combat.js";
import { enemyMesh } from "../world/enemyMeshes.js";

const N = 12, SPACING = 0.95, CAP = 160, HEAD_Y = 1.2; // segments, metres apart; trail samples; head centre above e.y
const M = BOSSES.deep_maw;

// The Deep Maw's body and its dive shockwave. The head is an ordinary crowd enemy (enemies.js); the body follows the
// path the head took (a trail of its positions), so it rises out of the eruption hole, arcs through a dive and sinks
// after it. Segments below the floor are hidden. The shockwave ring is read from the head's pose (sweep, progress =
// ring radius / max), so a co-op guest drawing a puppet head gets it too. Two body draws (hide and ink) and one ring.
export function createWormBody(scene) {
  const geo = enemyMesh("maw_segment"), hide = toonMaterial({ color: "#ffffff" }).clone();
  hide.vertexColors = true;
  hide.onBeforeCompile = (s) => { // its spines glow like the head's (part ids from GLOW_PART up)
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float aPart;\nvarying float vGlow;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvGlow = step(15.5, aPart);");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vGlow;").replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vGlow;");
  };
  const body = new THREE.InstancedMesh(geo, hide, N);
  const ink = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: "#08060c", side: THREE.BackSide }), N);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#ffb070", transparent: true, depthWrite: false }));
  for (const m of [body, ink]) { m.frustumCulled = false; m.count = N; m.visible = false; scene.add(m); }
  ring.visible = false;
  ring.renderOrder = 1;
  scene.add(ring);
  const trail = new Float32Array(CAP * 3), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), ahead = new THREE.Vector3(), turn = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
  let n = 0, head = 0, sinkY = 0; // samples held; index of the newest; the body's depth while the head is under
  const at = (k) => ((head - k + CAP) % CAP) * 3; // the k-th newest sample
  const self = {
    body,
    reset() { n = 0; body.visible = ink.visible = ring.visible = false; },
    // e: the Maw's enemy record (or null when there is none); dt keeps the body sliding into the hole while it's under.
    update(e, dt) {
      if (!e) return self.reset();
      let y = e.y + HEAD_Y;
      if (y < 0) { sinkY = Math.min(sinkY, y) - 12 * dt; y = sinkY; } else sinkY = 0; // under: the body keeps diving (gone in about a second)
      const x = e.x, z = e.z;
      if (!n || Math.hypot(trail[at(0)] - x, trail[at(0) + 1] - y, trail[at(0) + 2] - z) > 0.25) {
        head = (head + 1) % CAP; trail[head * 3] = x; trail[head * 3 + 1] = y; trail[head * 3 + 2] = z; n = Math.min(CAP, n + 1);
      }
      // Walk back along the trail, placing a segment every SPACING metres.
      let k = 0, px = x, py = y, pz = z, carry = 0;
      ahead.set(x, y, z);
      for (let i = 0; i < N; i++) {
        let want = SPACING - carry, sx = px, sy = py, sz = pz;
        while (k < n - 1) {
          const o = at(k + 1), dx = trail[o] - px, dy = trail[o + 1] - py, dz = trail[o + 2] - pz, d = Math.hypot(dx, dy, dz);
          if (d >= want) { const f = want / d; sx = px + dx * f; sy = py + dy * f; sz = pz + dz * f; px = sx; py = sy; pz = sz; carry = 0; break; }
          want -= d; px = trail[o]; py = trail[o + 1]; pz = trail[o + 2]; k++;
        }
        if (k >= n - 1) { sy = py - (i + 1) * SPACING; sx = px; sz = pz; } // past the trail's end: straight down the hole
        const r = 0.85 * (1 - i / (N * 1.35)) * (e.alive ? 1 : 0), shown = sy > -r * 0.5 ? r : 0;
        q.setFromRotationMatrix(turn.lookAt(ahead, pos.set(sx, sy, sz), UP)); // each faces the one before it
        ahead.copy(pos);
        body.setMatrixAt(i, m4.compose(pos, q, scl.set(shown, shown * 0.9, shown)));
        ink.setMatrixAt(i, m4.compose(pos, q, scl.multiplyScalar(1.07)));
      }
      body.instanceMatrix.needsUpdate = ink.instanceMatrix.needsUpdate = true;
      body.visible = ink.visible = true;
      const wave = e.act === ACTIONS.sweep;
      ring.visible = wave;
      if (wave) {
        ring.position.set(x, 0.06, z);
        ring.scale.setScalar(Math.max(0.05, e.actP * M.dive.ring));
        ring.material.opacity = 1 - e.actP * 0.6;
      }
    },
  };
  return self;
}
