import { makeRemoteHero } from "../world/models.js";

const LIFE = 2; // seconds a ghost lasts

// Echo Step ghosts: a fading copy of the Wanderer where a dash began. Enemies go after a live ghost (enemies.js).
// A fixed pool of meshes, made once; the oldest ghost gives way past the cap.
// Records are { x, z, f, t, dead: false, decoy: true, hit() } so enemy AI can treat one as a target.
export function createDecoys(scene, cap = 4) {
  const list = [], pool = [];
  for (let i = 0; i < cap; i++) {
    const m = makeRemoteHero("#5ff4ff");
    m.material.transparent = true;
    m.material.depthWrite = false;
    m.visible = false;
    scene.add(m);
    pool.push(m);
  }
  const hit = () => {}; // a ghost takes no damage
  const draw = () => {
    for (let i = 0; i < cap; i++) {
      const d = list[i], m = pool[i];
      m.visible = !!d;
      if (!d) continue;
      m.position.set(d.x, 0, d.z);
      m.rotation.y = d.f;
      m.material.opacity = 0.6 * Math.max(0, d.t / LIFE);
    }
  };
  return {
    list: () => list,
    spawn(x, z, f) {
      if (list.length >= cap) list.shift();
      list.push({ x, z, f, t: LIFE, dead: false, decoy: true, hit });
      draw();
    },
    update(dt) {
      for (let i = list.length - 1; i >= 0; i--) if ((list[i].t -= dt) <= 0) list.splice(i, 1);
      draw();
    },
    clear() { list.length = 0; draw(); },
    // A guest shows the host's ghosts: [[x, z, f, t], ...]; update() keeps fading them between snapshots.
    show(arr) {
      list.length = 0;
      for (const [x, z, f, t] of arr.slice(0, cap)) list.push({ x, z, f, t, dead: false, decoy: true, hit });
      draw();
    },
  };
}
