const r2 = (v) => Math.round(v * 100) / 100;

export function createDynRes({ min = 0.5, max = 1.5, start = max } = {}) {
  let slow = [], fast = [];
  const self = {
    value: start,
    update(ms) {
      slow.push(ms); fast.push(ms);
      const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;
      if (slow.length >= 30) {
        if (avg(slow) > 18.5) { self.value = r2(Math.max(min, self.value - 0.1)); fast = []; }
        slow = [];
      }
      if (fast.length >= 120) {
        if (avg(fast) < 17.5) self.value = r2(Math.min(max, self.value + 0.05));
        fast = [];
      }
      return self.value;
    },
  };
  return self;
}

export function createCapDetector() {
  let n = 0;
  const self = {
    capped30: false,
    add(interval, work) {
      if (interval < 20) { n = 0; self.capped30 = false; }
      else if (interval >= 32 && interval <= 35 && work < 10) { if (++n >= 120) self.capped30 = true; }
      else n = 0;
    },
  };
  return self;
}
