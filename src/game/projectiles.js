import * as THREE from "three";
import { createPool } from "../core/pool.js";

const Y = 1.2, HIT_R = 0.45, LIFE = 3;

// All projectiles in one instanced draw, capped by the quality preset.
export function createProjectiles(scene, cap) {
  const pool = createPool(cap, () => ({ x: 0, z: 0, dx: 0, dz: 0, speed: 0, dmg: 0, from: "enemy", t: 0 }));
  const live = [];
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.07, 0.07, 0.8),
    new THREE.MeshBasicMaterial({ color: "#ffc46b", blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }),
    cap,
  );
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);

  const kill = (i) => {
    pool.release(live[i]);
    live[i] = live[live.length - 1];
    live.pop();
  };
  const inSolid = (p, room) => {
    for (const s of room.solids) if (p.x > s.x0 && p.x < s.x1 && p.z > s.z0 && p.z < s.z1) return true;
    return Math.abs(p.x) > 9.3 || Math.abs(p.z) > 6.3;
  };

  return {
    get active() { return pool.active; },
    // Returns false when the cap refuses it.
    fire({ x, z, dx, dz, speed, dmg, from }) {
      const p = pool.acquire();
      if (!p) return false;
      const l = Math.hypot(dx, dz) || 1;
      Object.assign(p, { x, z, dx: dx / l, dz: dz / l, speed, dmg, from, t: 0 });
      live.push(p);
      return true;
    },
    update(dt, hero, enemies, room) {
      for (let i = live.length - 1; i >= 0; i--) {
        const p = live[i];
        p.t += dt;
        p.x += p.dx * p.speed * dt;
        p.z += p.dz * p.speed * dt;
        if (p.t > LIFE || inSolid(p, room)) { kill(i); continue; }
        if (p.from === "enemy") {
          if (!hero.dead && Math.hypot(hero.x - p.x, hero.z - p.z) < HIT_R) { hero.hit(p.dmg); kill(i); }
          continue;
        }
        const list = enemies.list();
        for (let j = 0; j < list.length; j++) {
          const e = list[j];
          if (e.alive && Math.hypot(e.x - p.x, e.z - p.z) < HIT_R + e.radius) { enemies.damage(e, p.dmg); kill(i); break; }
        }
      }
      for (let i = 0; i < live.length; i++) {
        const p = live[i];
        q.setFromAxisAngle(up, Math.atan2(p.dx, p.dz));
        mesh.setMatrixAt(i, m4.compose(pos.set(p.x, Y, p.z), q, one));
      }
      mesh.count = live.length;
      mesh.instanceMatrix.needsUpdate = true;
    },
    clear() { for (let i = live.length - 1; i >= 0; i--) kill(i); },
  };
}
