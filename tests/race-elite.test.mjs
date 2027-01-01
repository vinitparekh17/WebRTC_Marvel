import test from 'node:test';
import assert from 'node:assert/strict';
import { runRace } from './helpers.mjs';

test('top difficulty: fast, clean and still overtaking', () => {
  let con = 0, hard = 0, ov = 0; const n = 3;
  for (let seed = 1; seed <= n; seed++) { const r = runRace({ seed, laps: 5, difficulty: 1 }); con += r.contacts; hard = Math.max(hard, r.hardest); ov += r.overtakes; assert.equal(r.resets, 0); assert.equal(r.nan, 0); assert.ok(r.cars.every((c) => c.finished)); assert.ok(r.race.fastestLap.lapTime < 76.8); }
  console.log(`  ${(con / n).toFixed(1)} contacts a race, hardest ${hard.toFixed(1)} m/s, ${(ov / n).toFixed(1)} overtakes`); assert.ok(con / n <= 2); assert.ok(hard < 8); assert.ok(ov / n >= 6);
});
test('no first-corner pile-up', () => { for (const seed of [11, 12, 13, 14]) { const r = runRace({ seed, laps: 5, maxTime: 36 }); const v = r.cars.map((c) => c.s); assert.ok(Math.min(...v) > 700, 'everyone is through'); assert.ok(r.contacts <= 4, `contacts ${r.contacts}`); assert.equal(r.resets, 0); } });
