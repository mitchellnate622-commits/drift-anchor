import { BOSSES, DODGE, clearsGround } from "../core/combat.js";

// Marks are fixed for the whole warning. Strips are centred on (x,z) and run along z unless across.
function marks(kind, A, heroes, parity) {
  const living = heroes.filter((h) => !h.dead);
  const offset = (r) => (Math.random() * 2 - 1) * r;
  if (A.extra) { // rings: one under each hero, the rest anywhere
    const spots = living.map(({ x, z }) => ({ x, z }));
    for (let i = 0; i < A.extra; i++) spots.push({ x: offset(A.x), z: offset(A.z) });
    return spots;
  }
  if (kind === "goblin_king") {
    const h = living[Math.floor(Math.random() * living.length)], x = h.x + offset(A.offset), z = h.z + offset(A.offset);
    return [{ x, z }, { x, z, across: true }];
  }
  const strips = [];
  for (let i = parity; i < A.n; i += 2) strips.push({ x: (i + 0.5 - A.n / 2) * A.w, z: 0 });
  return strips;
}

function covers(m, A, h) {
  const x = Math.abs(h.x - m.x), z = Math.abs(h.z - m.z);
  if (A.radius) return Math.hypot(x, z) <= A.radius;
  // Give a shared grid edge to just one strip, even along the centre line.
  const side = m.across ? h.z - m.z : h.x - m.x;
  return (m.across ? x : z) <= A.len / 2 && side >= -A.w / 2 && side < A.w / 2;
}

// Host only. The arena runs on room time, even during a slow, a dive or a daze.
export function updateArena(e, dt, heroes, fx) {
  const A = BOSSES[e.kind].arena;
  if (!e.arena) {
    e.arena = { age: 0, next: 0, parity: 0 };
    dt = 0; // show the first frame before starting the warning clock
  }
  const a = e.arena;
  a.age += dt;
  if (e.kind === "hollow_regent") {
    a.radius = A.start + (A.end - A.start) * Math.min(1, a.age / A.shrink);
    if (a.age < A.warn + a.next) return;
    a.next += A.every;
    for (const h of heroes) if (!h.dead && Math.hypot(h.x, h.z) > a.radius && !clearsGround(h, DODGE.slam)) h.hit(A.dmg);
    return;
  }
  if (!a.marks && a.age >= a.next) {
    a.marks = marks(e.kind, A, heroes, a.parity);
    a.parity ^= 1;
    a.next += A.every;
    a.fire = a.age + A.warn;
  }
  if (!a.marks || a.age < a.fire) return;
  // Check each hero once, even at a crossing or under several rocks.
  for (const h of heroes) if (!h.dead && !clearsGround(h, DODGE.slam) && a.marks.some((m) => covers(m, A, h))) h.hit(A.dmg);
  for (const { x, z, across } of a.marks) {
    if (A.radius) { fx?.dust(x, z); fx?.hitSpark(x, z, A.dmg * 2); }
    else {
      const dx = across ? A.len / 2 : 0, dz = across ? 0 : A.len / 2;
      fx?.tracer(x - dx, z - dz, x + dx, z + dz, e.kind === "zero_day" ? "#ff3d8a" : "#ff7a2a", 0.15);
    }
  }
  a.marks = null;
}

// One frame at a time from the host's state, so a cancelled warning leaves no pooled effect behind.
export function drawArena(e, fx) {
  const a = e.arena, A = BOSSES[e.kind].arena;
  if (a.radius) return fx?.boundary(a.radius);
  if (!a.marks) return;
  const p = 1 - (a.fire - a.age) / A.warn;
  for (const { x, z, across } of a.marks) {
    if (A.radius) fx?.warning(x, z, A.radius, p, e.kind === "deep_maw"); // rocks fall; spores come up
    else fx?.lane(x - (across ? A.len / 2 : 0), z - (across ? 0 : A.len / 2), across ? Math.PI / 2 : 0, A.len, A.w, p);
  }
}
