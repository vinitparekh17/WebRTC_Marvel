// What makes one race differ from the next: who starts where, and what kind of day each driver is having.
// Everything follows from one race seed, so the same seed replays the same grid and the same drivers' form.
const mix = (a, b) => { let h = (a ^ Math.imul(b + 0x9e37, 0x85ebca6b)) | 0; h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return (h ^ (h >>> 15)) >>> 0; };
const stream = (seed) => { let k = 0; return () => mix(seed, ++k) / 4294967296; };
const bell = (r) => (r() + r() + r() - 1.5) / 1.5; // -1..1, mostly near 0

/** Seed for the next race: ?seed=N, else a fixed one under ?manual (captures and tests), else a new one every time. `count` moves a chosen seed on for each restart. */
export function raceSeed(params, count = 0) {
  const s = params?.get('seed'); if (s !== null && s !== undefined && s !== '') { const n = Number(s); return (Number.isFinite(n) ? Math.trunc(n) : [...s].reduce((a, c) => mix(a, c.charCodeAt(0)), 7)) + count; }
  return params?.has('manual') ? 1 + count : (Math.random() * 0x7fffffff) | 0;
}
export const seedFor = (seed, k) => mix(seed | 0, k + 101) & 0x7fffffff;

/** Starting order of the computer drivers: a short qualifying in which skill helps and one good or bad lap matters more. `pool` holds driver indices. */
export function drawGrid(drivers, pool, count, seed) {
  const r = stream(seedFor(seed, 1)), q = pool.map((d) => ({ d, lap: (drivers[d].skill - 0.93) * 0.2 + bell(r) * 0.06, r: r() }));
  const field = count >= pool.length ? q : q.slice().sort((a, b) => a.r - b.r).slice(0, count);
  return field.sort((a, b) => b.lap - a.lap || a.d - b.d).map((x) => x.d);
}

/** One driver's day. pace: overall; arc > 0 comes alive late, < 0 is quick early and fades; start: how the opening lap goes; errors: how often a corner goes wrong. */
export function driverForm(driver, seed, slot = 6) {
  const r = stream(seedFor(seed, 2000 + driver.number)), aggression = Math.max(0.25, Math.min(1, (driver.aggression ?? 0.6) + bell(r) * 0.25));
  // tyres, chosen before the start: soft (< 0) is quick early and falls away, hard (> 0) comes good late. Cars at the front mostly qualified on softs; those behind mostly gamble on the long run
  const soft = r() < 0.72 - 0.44 * Math.min(1, slot / 7), tyre = (soft ? -1 : 1) * (0.022 + r() * 0.022);
  return { tyre, pace: bell(r) * 0.045, arc: bell(r) * 0.035, start: bell(r), errors: 0.6 + r() * 0.9, aggression };
}

/** How tyre choice plays out over a race, `x` 0..1: hard tyres are a little slow for the first third, level near half distance and clearly better at the end. Multiplied by form.tyre. */
export const tyreLife = (x) => (x < 0.3 ? -0.45 : x < 0.75 ? -0.45 + ((x - 0.3) / 0.45) * 1.35 : 0.9);
