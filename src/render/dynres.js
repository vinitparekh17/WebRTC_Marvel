// Dynamic resolution. Watches presented frame time and moves the internal scale in coarse steps, with hysteresis and back-off so
// it never hunts (each step reallocates render targets).
const STEPS = [1, 0.9, 0.8, 0.7, 0.6, 0.55];
export function createDynamicResolution({ enabled, floor, budget = 18.2 }) {
  let i = 0, last = 0, avg = 16, settle = 90, good = 0, retry = 480, slow = 0;
  return {
    get scale() { return STEPS[i]; }, enabled,
    update() {
      if (!this.enabled) return 1; const now = performance.now(), ms = now - last; last = now; if (ms <= 0) return STEPS[i];
      if (ms > 250 && ++slow < 6) { settle = Math.max(settle, 20); return STEPS[i]; } if (ms <= 250) slow = 0; // one long frame is a tab switch or a load; six in a row is a slow machine
      avg += (Math.min(ms, 60) - avg) * 0.06; if (settle > 0) { settle -= ms > 100 ? 8 : 1; return STEPS[i]; }
      if (avg > budget && STEPS[i + 1] >= floor) { if (good === 0) retry = Math.min(7200, retry * 2); i++; settle = 60; good = 0; } // a failed step up doubles the wait before the next try
      else if (avg < budget * 0.95) { if (++good > retry && i > 0) { i--; settle = 60; good = 0; } } else good = 0;
      return STEPS[i];
    },
  };
}
