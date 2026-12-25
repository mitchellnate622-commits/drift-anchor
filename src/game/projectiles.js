import * as THREE from "three";
import { createPool } from "../core/pool.js";
import { SHOT_Y, inBody } from "../core/combat.js";
import { mergeGeometries, place } from "../world/merge.js";
import { toonMaterial } from "../render/toon.js";

// An arrow along +z: a wooden shaft, an iron head at the tip and two crossed fletchings at the tail: pale, the hero's gold.
function arrowGeometry(feather = "#e6dcc8") {
  const gs = [
    place(new THREE.CylinderGeometry(0.016, 0.016, 0.72, 5), 0, 0, 0, Math.PI / 2),
    place(new THREE.ConeGeometry(0.045, 0.13, 6), 0, 0, 0.42, Math.PI / 2),
    place(new THREE.BoxGeometry(0.11, 0.004, 0.16), 0, 0, -0.29),
    place(new THREE.BoxGeometry(0.004, 0.11, 0.16), 0, 0, -0.29),
  ];
  const cs = ["#7a5230", "#3b3a42", feather, feather].map((c) => new THREE.Color(c));
  const g = mergeGeometries(gs, cs);
  for (const x of gs) x.dispose();
  return g;
}

// The Spear's own spear along +z, thrown (spear) or standing in the floor (stuck).
function spearGeometry() {
  const gs = [
    place(new THREE.CylinderGeometry(0.03, 0.03, 2.0, 6), 0, 0, -0.1, Math.PI / 2), place(new THREE.CylinderGeometry(0.045, 0.045, 0.1, 6), 0, 0, 0.88, Math.PI / 2),
    place(new THREE.ConeGeometry(0.085, 0.42, 4), 0, 0, 1.12, Math.PI / 2), place(new THREE.BoxGeometry(0.016, 0.26, 0.34), 0, -0.15, 0.7),
  ];
  const g = mergeGeometries(gs, ["#8a5a34", "#ffd25f", "#ffe9a8", "#9b2d34"].map((c) => new THREE.Color(c)));
  for (const x of gs) x.dispose();
  return g;
}

// The Bomber's round bomb with its burning fuse, the Satchel Charge, a mine and the Arsonist's bottle.
const merged = (gs, cs) => { const g = mergeGeometries(gs, cs.map((c) => new THREE.Color(c))); for (const x of gs) x.dispose(); return g; };
const THROWN = {
  bombs: () => merged([new THREE.SphereGeometry(0.17, 12, 9), place(new THREE.CylinderGeometry(0.06, 0.07, 0.07, 8), 0, 0.17, 0), place(new THREE.CylinderGeometry(0.014, 0.014, 0.12, 5), 0.02, 0.25, 0, 0, 0, -0.4), place(new THREE.OctahedronGeometry(0.06, 0), 0.05, 0.32, 0), new THREE.TorusGeometry(0.172, 0.014, 5, 16).rotateX(Math.PI / 2)],
    ["#23242c", "#565b68", "#d9c9a0", "#ffb63a", "#d8432f"]),
  satchel: () => merged([...[-0.09, 0, 0.09].map((x) => place(new THREE.CylinderGeometry(0.05, 0.05, 0.32, 8), x, 0, 0, Math.PI / 2)), place(new THREE.BoxGeometry(0.31, 0.11, 0.06), 0, 0, 0), place(new THREE.BoxGeometry(0.13, 0.06, 0.14), 0, 0.07, 0), place(new THREE.OctahedronGeometry(0.035, 0), 0, 0.12, 0)],
    ["#c23a2c", "#d8483a", "#c23a2c", "#2a2b33", "#3d424e", "#ff4a3a"]),
  mine: () => merged([new THREE.CylinderGeometry(0.2, 0.24, 0.1, 12), place(new THREE.CylinderGeometry(0.1, 0.12, 0.06, 10), 0, 0.07, 0), place(new THREE.OctahedronGeometry(0.05, 0), 0, 0.13, 0), ...[0, 1, 2, 3].map((i) => place(new THREE.BoxGeometry(0.07, 0.05, 0.07), Math.sin(i * 1.571) * 0.23, -0.01, Math.cos(i * 1.571) * 0.23, 0, i * 1.571))],
    ["#4b5140", "#33372d", "#ff5a3a", "#2a2b33", "#2a2b33", "#2a2b33", "#2a2b33"]),
  bottle: () => merged([new THREE.CylinderGeometry(0.075, 0.075, 0.2, 9), place(new THREE.CylinderGeometry(0.028, 0.07, 0.08, 9), 0, 0.14, 0), place(new THREE.CylinderGeometry(0.028, 0.028, 0.08, 7), 0, 0.21, 0), place(new THREE.ConeGeometry(0.055, 0.2, 6), 0, 0.33, 0), place(new THREE.CylinderGeometry(0.078, 0.078, 0.09, 9), 0, -0.02, 0)],
    ["#3f7a4a", "#3f7a4a", "#4f8f5a", "#ff9a2a", "#e6d8b0"]),
};
const HIT_R = 0.45, LIFE = 3, KINDS = ["arrow", "shard", "bolt", "orb", "rock", "fire", "frost", "spark", "ball", "spear", "stuck", "bomb", "slug", "sac", "bombs", "satchel", "mine", "big", "bottle"];
const SPEED = { bolt: 26, orb: 0, rock: 0, bomb: 0, sac: 0, bombs: 0, satchel: 0, mine: 0, big: 0, bottle: 0, ball: 2.6, spear: 26, stuck: 0, slug: 13, fire: 16, frost: 16, spark: 16 }; // a guest flies the heroes' shots at their own speed
const SPELL = { fire: new THREE.Color("#ff8a3a"), frost: new THREE.Color("#8fe4ff"), spark: new THREE.Color("#d9a6ff"), ball: new THREE.Color("#c9b4ff"), bomb: new THREE.Color("#ff7a3a"), slug: new THREE.Color("#ff4fa8") };

// All projectiles (arrows) in one instanced draw, capped by the quality preset.
export function createProjectiles(scene, cap) {
  // y: height; slope: rise per metre flown (enemies aim it at the hero's chest, mid-air too).
  // Hero shots (the Archer's) carry hit(e), the hero's strike with its procs, and pierce: fly on, each enemy hit once.
  // A ruin mage's orb turns toward the nearest hero at home rad/s. A goblin king's bomb falls under gravity g, passes over
  // heroes and props, and calls land(p) where it meets the floor. life: s it flies; ghost: through walls.
  const pool = createPool(cap, () => ({ x: 0, y: SHOT_Y, z: 0, dx: 0, dz: 0, slope: 0, speed: 0, dmg: 0, from: "enemy", t: 0, kind: "arrow", hit: null, pierce: false, hits: [], home: 0, g: 0, land: null, ghost: false }));
  // Crystal shards (Shardlings): a glowing stretched crystal, their own instanced draw.
  const shards = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.09, 0).scale(0.8, 0.8, 3), toonMaterial({ color: "#7fe6ff", emissive: "#2a9fff" }), cap);
  shards.frustumCulled = false;
  shards.count = 0;
  scene.add(shards);
  const mat = toonMaterial({ color: "#ffffff" }).clone();
  mat.vertexColors = true;
  // Hero arrows (bolts), bigger: the camera sees them from behind, tail on. Their own instanced draw.
  const bolts = new THREE.InstancedMesh(arrowGeometry("#f0a92e").scale(2.2, 2.2, 1.6), mat, cap);
  bolts.frustumCulled = false;
  bolts.count = 0;
  scene.add(bolts);
  // The Mage's orbs (one draw, coloured by element).
  const spells = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.17, 0).scale(1, 1, 1.7), new THREE.MeshBasicMaterial({ color: "#ffffff" }), cap);
  spells.setColorAt(0, SPELL.fire); // makes the colour buffer before the shader is compiled
  const spears = new THREE.InstancedMesh(spearGeometry(), mat, cap);
  for (const m of [spells, spears]) { m.frustumCulled = false; m.count = 0; scene.add(m); }
  // Mage orbs (a glowing green ball) and thrown rocks, each their own instanced draw.
  const orbs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.2, 1), toonMaterial({ color: "#b8ff8a", emissive: "#3fbf3a" }), cap);
  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.45, 0), toonMaterial({ color: "#6f7466" }), cap);
  for (const m of [orbs, rocks]) { m.frustumCulled = false; m.count = 0; scene.add(m); }
  const thrown = {};
  for (const k in THROWN) { const m = (thrown[k] = new THREE.InstancedMesh(THROWN[k](), mat, cap)); m.frustumCulled = false; m.count = 0; scene.add(m); }
  thrown.big = thrown.bombs; // the same bomb, enormous
  const live = [];
  const mesh = new THREE.InstancedMesh(arrowGeometry(), mat, cap);
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  const eul = new THREE.Euler(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), big = new THREE.Vector3(2.4, 2.4, 1.5), up = new THREE.Vector3(0, 1, 0), huge = new THREE.Vector3(3.4, 3.4, 3.4);

  const kill = (i) => {
    live[i].hit = live[i].land = null; live[i].hits.length = 0; // no hero closure or enemy records held by a free slot
    pool.release(live[i]);
    live[i] = live[live.length - 1];
    live.pop();
  };
  const inSolid = (p, room) => {
    // A low block (h) stops only shots below its top: arrows fly over it, to a hero standing on it.
    for (const s of room.solids) if (p.x > s.x0 && p.x < s.x1 && p.z > s.z0 && p.z < s.z1 && !(s.h !== undefined && p.y >= s.h)) return true;
    return Math.abs(p.x) > 9.3 || Math.abs(p.z) > 6.3;
  };

  const self = {
    get active() { return pool.active; },
    // Returns the shot, or false when the cap refuses it.
    fire({ x, z, dx, dz, speed, dmg, from, kind = "arrow", y = SHOT_Y, slope = 0, hit = null, pierce = false, home = 0, g = 0, land = null, life = LIFE, ghost = false }) {
      const p = pool.acquire();
      if (!p) return false;
      const l = Math.hypot(dx, dz) || 1;
      Object.assign(p, { x, y, z, dx: dx / l, dz: dz / l, slope: g ? slope : Math.max(-1.5, Math.min(1.5, slope)), speed, dmg, from, t: LIFE - life, kind, hit, pierce, home, g, land, ghost });
      p.hits.length = 0;
      live.push(p);
      return p;
    },
    // hero: one hero or an array (co-op); an enemy arrow hits the first living one it touches.
    update(dt, hero, enemies, room) {
      const many = Array.isArray(hero);
      for (let i = live.length - 1; i >= 0; i--) {
        const p = live[i];
        p.t += dt;
        if (p.home) steer(p, hero, many, dt);
        p.x += p.dx * p.speed * dt;
        p.z += p.dz * p.speed * dt;
        p.y += p.slope * p.speed * dt;
        if (p.g) { // a bomb: falls, lands, no wall or body stops it
          p.slope -= (p.g * dt) / Math.max(0.1, p.speed);
          if (p.y <= 0.05) { p.land?.(p); kill(i); } else if (p.t > LIFE) kill(i);
          continue;
        }
        if (p.t > LIFE || (!p.ghost && inSolid(p, room)) || p.y < 0.05 || p.y > 6) { p.land?.(null, p); kill(i); continue; } // floor and ceiling too
        if (p.from === "enemy") {
          // A shot hits where it meets the body: aimed at a hero mid-air it hits; one loosed low passes under a jump.
          if (many) { for (const h of hero) if (!h.dead && inBody(h, p.y) && Math.hypot(h.x - p.x, h.z - p.z) < HIT_R) { if (!h.hit(p.dmg, p)) kill(i); break; } }
          else if (!hero.dead && inBody(hero, p.y) && Math.hypot(hero.x - p.x, hero.z - p.z) < HIT_R) { if (!hero.hit(p.dmg, p)) kill(i); }
          continue;
        }
        const list = enemies.list();
        for (let j = 0; j < list.length; j++) {
          const e = list[j];
          if (!e.alive || e.immune || p.hits.includes(e) || Math.hypot(e.x - p.x, e.z - p.z) >= HIT_R + e.radius) continue;
          if (p.hit) p.hit(e, p); else enemies.damage(e, p.dmg);
          if (!p.pierce) { kill(i); break; }
          p.hits.push(e);
        }
      }
      draw();
    },
    // Live projectiles as a flat [x, z, dx, dz, ...] array (host snapshots).
    pack(out) { out.length = 0; for (const p of live) out.push(+p.x.toFixed(2), +p.z.toFixed(2), +p.dx.toFixed(2), +p.dz.toFixed(2), Math.max(0, KINDS.indexOf(p.kind)), +p.y.toFixed(2), +p.slope.toFixed(3)); return out; },
    // A guest draws the host's projectiles from pack()'s array; they fly on between snapshots (step(dt)).
    show(a) {
      for (let i = live.length - 1; i >= 0; i--) kill(i);
      for (let i = 0; i + 6 < a.length; i += 7) {
        const p = pool.acquire();
        if (!p) break;
        Object.assign(p, { x: a[i], z: a[i + 1], dx: a[i + 2], dz: a[i + 3], speed: 0, from: "enemy", t: 0, kind: KINDS[a[i + 4]] ?? "arrow", y: a[i + 5], slope: a[i + 6], hit: null, pierce: false, home: 0, g: 0, land: null, ghost: false });
        live.push(p);
      }
      draw();
    },
    // shortcut: a guest holds orbs and bombs still between snapshots (they curve and fall on the host)
    step(dt, speed) { for (const p of live) { const v = SPEED[p.kind] ?? speed; p.x += p.dx * v * dt; p.z += p.dz * v * dt; p.y += p.slope * v * dt; } draw(); },
    clear() { for (let i = live.length - 1; i >= 0; i--) kill(i); },
  };
  return self;
  // Turns an orb's heading toward the nearest living hero, at most p.home rad/s.
  function steer(p, hero, many, dt) {
    let h = many ? null : hero.dead ? null : hero, bd = Infinity;
    if (many) for (const c of hero) { const d = c.dead ? Infinity : Math.hypot(c.x - p.x, c.z - p.z); if (d < bd) { bd = d; h = c; } }
    if (!h) return;
    const want = Math.atan2(h.x - p.x, h.z - p.z), cur = Math.atan2(p.dx, p.dz);
    let d = Math.atan2(Math.sin(want - cur), Math.cos(want - cur));
    d = Math.max(-p.home * dt, Math.min(p.home * dt, d));
    p.dx = Math.sin(cur + d); p.dz = Math.cos(cur + d);
  }
  function draw() {
    let na = 0, ns = 0, nb = 0, no = 0, nr = 0, ne = 0, np = 0;
    for (const k in THROWN) thrown[k].count = 0;
    for (let i = 0; i < live.length; i++) {
      const p = live[i], T = thrown[p.kind];
      if (T) { // tumbling through the air, upright on the floor
        q.setFromEuler(eul.set(p.g ? p.t * 9 : 0, Math.atan2(p.dx, p.dz), 0, "YXZ"));
        T.setMatrixAt(T.count++, m4.compose(pos.set(p.x, p.y + (p.kind === "big" && !p.g ? 0.5 : p.kind === "mine" ? -0.06 : 0), p.z), q, p.kind === "big" ? huge : one));
        T.instanceMatrix.needsUpdate = true;
        continue;
      }
      q.setFromEuler(eul.set(-Math.atan(p.slope), Math.atan2(p.dx, p.dz), 0, "YXZ")); // turned to its heading, tipped to its climb
      m4.compose(pos.set(p.x, p.y, p.z), q, p.kind === "ball" || p.kind === "bomb" || p.kind === "sac" ? big : one);
      if (p.kind === "shard") shards.setMatrixAt(ns++, m4); else if (p.kind === "bolt") bolts.setMatrixAt(nb++, m4);
      else if (p.kind === "orb" || p.kind === "sac") orbs.setMatrixAt(no++, m4); else if (p.kind === "rock") rocks.setMatrixAt(nr++, m4);
      else if (p.kind === "spear" || p.kind === "stuck") spears.setMatrixAt(np++, m4); else if (SPELL[p.kind]) { spells.setMatrixAt(ne, m4); spells.setColorAt(ne++, SPELL[p.kind]); } else mesh.setMatrixAt(na++, m4);
    }
    mesh.count = na; shards.count = ns; bolts.count = nb; orbs.count = no; rocks.count = nr; spears.count = np; spells.count = ne;
    spears.instanceMatrix.needsUpdate = spells.instanceMatrix.needsUpdate = spells.instanceColor.needsUpdate = true;
    mesh.instanceMatrix.needsUpdate = shards.instanceMatrix.needsUpdate = bolts.instanceMatrix.needsUpdate = orbs.instanceMatrix.needsUpdate = rocks.instanceMatrix.needsUpdate = true;
  }
}
