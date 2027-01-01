// The grid and each driver's form change from race to race, and a seed brings any race back exactly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { raceSeed, seedFor, drawGrid, driverForm } from '../src/ai/form.js';
import { DRIVERS } from '../src/core/config.js';
import { runRace } from './helpers.mjs';

const pool = DRIVERS.map((_, i) => i), q = (s) => new URLSearchParams(s), SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

test('the seed comes from ?seed=, is fixed under ?manual=1, and is otherwise new each race', () => {
  assert.equal(raceSeed(q('seed=42'), 0), 42); assert.equal(raceSeed(q('seed=42'), 1), 43);
  assert.equal(raceSeed(q('manual=1'), 0), raceSeed(q('manual=1'), 0)); assert.equal(raceSeed(q('manual=1&seed=9'), 0), 9);
  assert.ok(new Set(Array.from({ length: 20 }, () => raceSeed(q(''), 0))).size > 15);
});
test('a grid holds each driver once, repeats for a seed and differs between seeds', () => {
  const grids = SEEDS.map((s) => drawGrid(DRIVERS, pool, pool.length, s));
  for (const [i, g] of grids.entries()) { assert.deepEqual([...g].sort((a, b) => a - b), pool); assert.deepEqual(drawGrid(DRIVERS, pool, pool.length, SEEDS[i]), g); }
  assert.ok(new Set(grids.map(String)).size >= 7); assert.ok(new Set(grids.map((g) => g[0])).size >= 3);
  const few = drawGrid(DRIVERS, pool.slice(1), 5, 3); assert.equal(few.length, 5); assert.equal(new Set(few).size, 5); assert.ok(!few.includes(0));
});
test('form repeats for a seed, varies between races and stays small', () => {
  for (const d of DRIVERS) { const f = SEEDS.map((s) => driverForm(d, seedFor(s, 1))); assert.deepEqual(driverForm(d, seedFor(1, 1)), f[0]); assert.ok(new Set(f.map((x) => x.pace)).size >= 7); for (const x of f) assert.ok(Math.abs(x.pace) <= 0.05 && Math.abs(x.arc) <= 0.05); }
});
test('the same seed gives the same race; other seeds give other races, with passing and little contact', () => {
  const go = (seed) => runRace({ seed, laps: 2, difficulty: 0.8, grid: drawGrid(DRIVERS, pool, 12, seed) }), key = (r) => r.results.map((x) => `${x.driver.short}${x.gap}`).join();
  const a = go(1), b = go(1), c = go(2); assert.equal(key(a), key(b)); assert.notEqual(key(a), key(c));
  const moved = [a, c].map((r) => r.results.reduce((n, x) => n + Math.abs(x.grid - x.position), 0) / 12); console.log(`  overtakes ${a.overtakes}, ${c.overtakes}; mean places moved ${moved.map((m) => m.toFixed(2))}; contacts ${a.contacts}, ${c.contacts}`);
  for (const [i, r] of [a, c].entries()) { assert.ok(r.overtakes >= 6); assert.ok(moved[i] >= 0.6); assert.ok(r.contacts <= 4); }
});
