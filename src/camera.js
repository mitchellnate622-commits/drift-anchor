import * as THREE from "three";
import { ROOM_W, ROOM_D, CEILING_Y } from "./world/room.js";

// Below the top-down angle the camera stays inside the room (under the ceiling, in front of the walls):
// it pulls in along its line to the hero instead of looking out through a faded wall.
const TOP_DOWN = 55, MARGIN = 0.3;
// The share of the eye-to-camera line that stays inside |v| <= max (1 when it already does); no allocation.
const fit = (s, v, e, max) => (Math.abs(v) > max && Math.abs(v - e) > 1e-6 ? Math.min(s, (Math.sign(v) * max - e) / (v - e)) : s);
function keepInside(p, ex, ey, ez) {
  let s = fit(1, p.x, ex, ROOM_W - MARGIN);
  s = fit(s, p.z, ez, ROOM_D - MARGIN);
  if (p.y > CEILING_Y - MARGIN && p.y - ey > 1e-6) s = Math.min(s, (CEILING_Y - MARGIN - ey) / (p.y - ey));
  s = Math.max(0, s);
  p.set(ex + (p.x - ex) * s, ey + (p.y - ey) * s, ez + (p.z - ez) * s);
}

const RAD = Math.PI / 180, EYE = 1.6, AIM_Y = 1.0;
const PRESETS = { third: [6, 25], top: [14, 65], first: [0, 0] };
const ORDER = ["third", "top", "first"];
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function setFade(wall, on) {
  const m = wall.material;
  m.opacity = on ? 0.25 : 1; // walls are built transparent, so this needs no shader recompile
  m.depthWrite = !on; // a faded wall must not hide the hero through the depth texture
  wall.renderOrder = on ? 0 : -1; // opaque-looking walls draw before glows in the transparent list
  for (const c of wall.children) c.visible = !on; // the outline
  const b = wall.userData.bars; // door bars between two wall segments: faded while either one is
  if (b) {
    b.userData.fades = (b.userData.fades ?? 0) + (on ? 1 : -1);
    b.material.opacity = b.userData.fades > 0 ? 0.25 : 1;
    b.material.depthWrite = b.userData.fades <= 0;
  }
}

// Orbit camera: yaw 0 looks north (-z); positive pitch looks down. Distance 0 is first person.
export function createCamera(cam) {
  cam.rotation.order = "YXZ";
  const focus = new THREE.Vector3(), from = new THREE.Vector3(), look = new THREE.Vector3();
  const ray = new THREE.Raycaster(), hits = [], hitNow = new Set(), faded = new Set();
  let cur = 0, started = false, last = "third";
  const self = {
    yaw: 0, pitch: 25 * RAD, dist: 6, firstPerson: false, faded,
    preset(name) {
      const [d, p] = PRESETS[name];
      last = name;
      self.dist = d;
      self.pitch = p * RAD;
      self.firstPerson = d < 0.6;
    },
    snap() { started = false; }, // the next update jumps to the target (a room change)
    cycle() { self.preset(ORDER[(ORDER.indexOf(last) + 1) % ORDER.length]); },
    // look: drag in px, pinch: px of finger spread (positive zooms in), sens: user multiplier.
    apply(l, pinch = 0, sens = 1) {
      self.yaw -= l.x * 0.005 * sens;
      self.pitch = clamp(self.pitch + l.y * 0.005 * sens, -30 * RAD, 80 * RAD);
      self.dist = clamp(self.dist - pinch * 0.02, 0, 16);
      self.firstPerson = self.dist < 0.6;
    },
    update(target, walls, dt) {
      const k = started ? 1 - Math.exp(-10 * dt) : 1;
      started = true;
      focus.lerp(target, k);
      cur += ((self.firstPerson ? 0 : self.dist) - cur) * k;
      const cp = Math.cos(self.pitch);
      look.set(-Math.sin(self.yaw) * cp, -Math.sin(self.pitch), -Math.cos(self.yaw) * cp);
      cam.position.set(focus.x, focus.y + EYE, focus.z).addScaledVector(look, -cur);
      if (!self.firstPerson && self.pitchDeg() <= TOP_DOWN) keepInside(cam.position, focus.x, focus.y + EYE, focus.z);
      cam.rotation.set(-self.pitch, self.yaw, 0);

      // Hero to camera, so a camera that sits inside a wall still hits that wall's inner face.
      hits.length = 0;
      hitNow.clear();
      if (!self.firstPerson) {
        from.set(focus.x, focus.y + AIM_Y, focus.z);
        look.subVectors(cam.position, from);
        ray.far = look.length();
        ray.set(from, look.normalize());
        ray.intersectObjects(walls, false, hits);
        for (const h of hits) for (const w of h.object.userData.fadeWith ?? [h.object]) hitNow.add(w);
      }
      for (const w of faded) if (!hitNow.has(w)) { setFade(w, false); faded.delete(w); }
      for (const w of hitNow) if (!faded.has(w)) { setFade(w, true); faded.add(w); }
    },
    // Camera-local right/up offset in metres, after following; half strength in first person.
    shakeOffset(x, y) {
      const k = self.firstPerson ? 0.5 : 1;
      cam.translateX(x * k);
      cam.translateY(y * k);
    },
    pitchDeg: () => self.pitch / RAD,
    forward: () => ({ x: -Math.sin(self.yaw), z: -Math.cos(self.yaw) }),
  };
  return self;
}
