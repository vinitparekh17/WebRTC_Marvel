import test from 'node:test';
import assert from 'node:assert/strict';
import { runRace } from './helpers.mjs';

const seeds = [4, 5, 6], stats = [];
for (const seed of seeds) test(`12-car race, seed ${seed}`, () => {
  const r = runRace({ seed, laps: 5 }), R = r.results, lap = r.race.fastestLap.lapTime; stats.push(r);
  console.log(`  finished ${r.cars.filter((c) => c.finished).length}/12, fastest lap ${lap.toFixed(2)}, average lap ${(R[5].time / 5).toFixed(2)}, spread ${R[11].gap.toFixed(1)} s, top ${r.top.toFixed(0)} km/h, ${(-r.gBrake).toFixed(1)}/${r.gLat.toFixed(1)} g, overtakes ${r.overtakes}, contacts ${r.contacts} (max ${r.hardest.toFixed(1)} m/s), off ${r.off}, spins ${r.spins}, resets ${r.resets}, limits ${r.limits}, ${r.msPerFrame.toFixed(2)} ms/frame`);
  assert.ok(r.cars.every((c) => c.finished), 'all finish'); assert.equal(r.nan, 0); assert.ok(r.wallOver < 0.6, `wall ${r.wallOver}`); assert.ok(lap > 74 && lap < 92, `lap ${lap}`); assert.ok(r.off <= 6, `off ${r.off}`); assert.ok(r.spins <= 2); assert.ok(r.resets <= 1); assert.ok(r.contacts <= 10); assert.ok(r.msPerFrame < 2.5);
  // timing adds up
  for (const c of r.cars) { const T = c.timing; assert.equal(T.lapTimes.length, 5); assert.ok(Math.abs(T.lapTimes.reduce((a, b) => a + b, 0) - T.finishTime) < 1e-6); }
  assert.deepEqual(R.map((x) => x.position), R.map((_, i) => i + 1));
});
test('overtakes happen across the season', () => { const n = stats.reduce((a, r) => a + r.overtakes, 0); console.log(`  ${n} overtakes in ${stats.length} races`); assert.ok(n >= stats.length * 5); });
