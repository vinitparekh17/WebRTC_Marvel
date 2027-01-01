import test from 'node:test';
import assert from 'node:assert/strict';
import { runRace } from './helpers.mjs';

test('difficulty sets pace: about 98 s at the bottom, 75 s at the top, evenly in between', () => {
  const t = [0, 0.25, 0.5, 0.75, 1].map((difficulty) => runRace({ seed: 4, laps: 2, cars: 1, shuffle: false, difficulty }).race.fastestLap.lapTime); console.log('  best laps', t.map((x) => x.toFixed(1)).join(' > '));
  for (let i = 1; i < t.length; i++) assert.ok(t[i] < t[i - 1] - 2.5 && t[i] > t[i - 1] - 12); assert.ok(t[0] > 96 && t[0] < 102); assert.ok(t[4] > 74 && t[4] < 77);
});
test('quicker drivers come through a slower field', () => {
  const mixed = runRace({ seed: 2, laps: 4, cars: 8, shuffle: false, difficulty: [0, 0, 0, 0, 1, 1, 1, 1] }), good = mixed.results.slice(0, 4).filter((x) => x.car.id >= 4).length; console.log(`  fast drivers starting behind slow ones: ${good}/4 in the top four after 4 laps`); assert.ok(good >= 3);
});
test('low difficulty waits a little for a slow human and no more; high difficulty never does', () => {
  const run = (difficulty) => { const r = runRace({ seed: 3, laps: 2, cars: 4, difficulty: [0.1, difficulty, difficulty, difficulty], onStep: (st) => { st.cars[0].isPlayer = true; } }), a = r.cars.slice(1).map((c) => c.ai.debug.band); return [Math.min(...a), Math.max(...a)]; };
  const low = run(0.1), casual = run(0.35), high = run(0.6); assert.ok(low[0] >= 0.81 && low[1] <= 1.021, `${low}`); assert.ok(casual[0] >= 0.955 && casual[1] <= 1.01, `${casual}`); assert.deepEqual(high, [1, 1]);
});
