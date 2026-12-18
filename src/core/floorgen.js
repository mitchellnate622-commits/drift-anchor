const DIRS = { n: [0, -1, "s"], s: [0, 1, "n"], e: [1, 0, "w"], w: [-1, 0, "e"] };

export function generateFloor(rng, { combatRooms = 4 } = {}) {
  const rooms = [];
  const at = (x, y) => rooms.find((r) => r.gx === x && r.gy === y);
  const add = (from, d) => {
    const [dx, dy, back] = DIRS[d];
    const x = from.gx + dx, y = from.gy + dy;
    if (at(x, y)) return null;
    const r = { id: rooms.length, gx: x, gy: y, type: "combat", doors: { [back]: from.id } };
    from.doors[d] = r.id;
    rooms.push(r);
    return r;
  };
  rooms.push({ id: 0, gx: 0, gy: 0, type: "start", doors: {} });
  const normal = combatRooms + 3; // start + treasure + shrine + combat
  while (rooms.length < normal) add(rng.pick(rooms), rng.pick(Object.keys(DIRS)));

  const dist = new Map([[0, 0]]);
  for (const id of dist.keys())
    for (const n of Object.values(rooms[id].doors)) if (!dist.has(n)) dist.set(n, dist.get(id) + 1);

  // Attach the boss to the farthest room that has a free neighbour cell.
  const far = rooms.slice().sort((a, b) => dist.get(b.id) - dist.get(a.id) || a.id - b.id);
  let boss, parent;
  for (parent of far) {
    boss = null;
    for (const d of rng.shuffle(Object.keys(DIRS))) if ((boss = add(parent, d))) break;
    if (boss) break;
  }
  boss.type = "boss";

  const cands = rooms.filter((r) => r.type === "combat" && r !== parent);
  const deadEnds = rng.shuffle(cands.filter((r) => Object.keys(r.doors).length === 1));
  const others = rng.shuffle(cands.filter((r) => Object.keys(r.doors).length > 1));
  const [t, s] = [...deadEnds, ...others];
  t.type = "treasure";
  s.type = "shrine";
  return { rooms, startId: 0, bossId: boss.id };
}
