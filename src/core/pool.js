export function createPool(cap, make) {
  const free = [];
  const live = new Set();
  return {
    acquire() {
      if (live.size >= cap) return null;
      const o = free.pop() ?? make();
      live.add(o);
      return o;
    },
    release(o) {
      if (live.delete(o)) free.push(o);
    },
    get active() { return live.size; },
  };
}
