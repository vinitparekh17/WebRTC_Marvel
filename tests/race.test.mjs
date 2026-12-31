import test from 'node:test';
import assert from 'node:assert/strict';
import { createDriverAI, getRacingLine } from '../src/ai/index.js';
import { createRace } from '../src/race/index.js';
import { stepCars } from '../src/physics/index.js';
import { DRIVERS } from '../src/core/config.js';
import { DT, track, makeCar, runRace } from './helpers.mjs';

test('racing line stays on the circuit and is continuous', () => {
  const L = getRacingLine(track); for (const k of ['lateral', 'speed', 'brake']) assert.equal(L[k].length, track.N);
  for (let i = 0; i < track.N; i++) { const j = (i + 1) % track.N; assert.ok(Math.abs(L.lateral[i]) < track.half[i]); assert.ok(Math.abs(L.lateral[j] - L.lateral[i]) < 0.7); assert.ok(L.speed[i] > 15 && L.speed[i] < 100); assert.ok(L.brake[i] >= 0 && L.brake[i] <= 1); }
  let slow = 1e9; for (const v of L.speed) slow = Math.min(slow, v); console.log(`  ideal lap ${L.time.toFixed(1)} s, slowest corner ${(slow * 3.6).toFixed(0)} km/h`); assert.ok(slow * 3.6 > 60 && slow * 3.6 < 95);
});
const seeds = [1, 2, 3, 4, 5, 6], stats = [];
for (const seed of seeds) test(`12-car race, seed ${seed}`, () => {
  const r = runRace({ seed, laps: 5 }), R = r.results, lap = r.race.fastestLap.lapTime; stats.push(r);
  console.log(`  finished ${r.cars.filter((c) => c.finished).length}/12, fastest lap ${lap.toFixed(2)}, average lap ${(R[5].time / 5).toFixed(2)}, spread ${R[11].gap.toFixed(1)} s, top ${r.top.toFixed(0)} km/h, ${(-r.gBrake).toFixed(1)}/${r.gLat.toFixed(1)} g, overtakes ${r.overtakes}, contacts ${r.contacts} (max ${r.hardest.toFixed(1)} m/s), off ${r.off}, spins ${r.spins}, resets ${r.resets}, limits ${r.limits}, ${r.msPerFrame.toFixed(2)} ms/frame`);
  assert.ok(r.cars.every((c) => c.finished), 'all finish'); assert.equal(r.nan, 0); assert.ok(r.wallOver < 0.6, `wall ${r.wallOver}`); assert.ok(lap > 74 && lap < 92, `lap ${lap}`); assert.ok(r.off <= 6, `off ${r.off}`); assert.ok(r.spins <= 2); assert.ok(r.resets <= 1); assert.ok(r.contacts <= 10); assert.ok(r.msPerFrame < 2.5);
  // timing adds up
  for (const c of r.cars) { const T = c.timing; assert.equal(T.lapTimes.length, 5); assert.ok(Math.abs(T.lapTimes.reduce((a, b) => a + b, 0) - T.finishTime) < 1e-6); }
  assert.deepEqual(R.map((x) => x.position), R.map((_, i) => i + 1));
});
test('overtakes happen across the season', () => { const n = stats.reduce((a, r) => a + r.overtakes, 0); console.log(`  ${n} overtakes in ${stats.length} races`); assert.ok(n >= stats.length * 4); });
test('no first-corner pile-up', () => { for (const seed of [11, 12, 13, 14]) { const r = runRace({ seed, laps: 5, maxTime: 36 }); const v = r.cars.map((c) => c.s); assert.ok(Math.min(...v) > 700, 'everyone is through'); assert.ok(r.contacts <= 4, `contacts ${r.contacts}`); assert.equal(r.resets, 0); } });
test('difficulty orders pace', () => {
  const t = [0, 0.35, 0.7, 1].map((difficulty) => { const r = runRace({ seed: 4, laps: 2, cars: 1, shuffle: false, difficulty }); return r.race.fastestLap.lapTime; }); console.log('  best laps', t.map((x) => x.toFixed(1)).join(' > ')); for (let i = 1; i < t.length; i++) assert.ok(t[i] < t[i - 1] - 0.5);
  const mixed = runRace({ seed: 2, laps: 4, cars: 8, shuffle: false, difficulty: [0, 0, 0, 0, 1, 1, 1, 1] }), good = mixed.results.slice(0, 4).filter((x) => x.car.id >= 4).length; console.log(`  fast drivers starting behind slow ones: ${good}/4 in the top four after 4 laps`); assert.ok(good >= 3);
});
test('start procedure: five lights, random hold, jump start penalty', () => {
  const times = new Set(); for (let k = 0; k < 4; k++) {
    const c = makeCar(); c.placeOnGrid(0); const race = createRace({ cars: [c], track, laps: 3, session: {} }), on = []; let t = 0, n = 0; while (race.phase === 'grid' && t < 12) { race.step(DT); t += DT; if (race.lights > n) { n = race.lights; on.push(t); } if (k === 3 && t > 4) c.setControls({ steer: 0, throttle: 1, brake: 0 }); else c.setControls({ steer: 0, throttle: 0, brake: 1, revs: 1 }); stepCars([c], DT, track); }
    assert.equal(on.length, 5); for (let i = 1; i < 5; i++) assert.ok(Math.abs(on[i] - on[i - 1] - 1) < 0.02); times.add((t - on[4]).toFixed(3)); assert.ok(race.lightsOut && race.lights === 0); assert.equal(c.timing.penalties, k === 3 ? 5 : 0);
  } assert.ok(times.size >= 3);
});
test('wrong way, track limits and live order', () => {
  const c = makeCar(), o = makeCar({}, track, 1, 1); c.placeAt(3800, 0, 20); o.placeAt(3700, 3, 20); const race = createRace({ cars: [o, c], track, laps: 3, session: {} }); race.skipCountdown(); race.step(DT); assert.equal(race.order[0], c); assert.equal(c.position, 1); assert.ok(o.timing.gapAhead > 1);
  c.quat.premultiply(c.quat.clone().setFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.PI)); c.body.vx *= -1; c.body.vz *= -1; for (let i = 0; i < 200; i++) { race.step(DT); c.setControls({ steer: 0, throttle: 0.3, brake: 0 }); o.setControls({ steer: 0, throttle: 0, brake: 1 }); stepCars([c, o], DT, track); } assert.ok(c.wrongWay);
  const d = makeCar(), r2 = createRace({ cars: [d], track, laps: 9, session: {} }); r2.skipCountdown(); d.placeAt(3700, 0, 40); let warns = 0, seen = 0; for (let k = 0; k < 5; k++) { for (let i = 0; i < 1000; i++) { if (i === 0) d.placeAt(3700, 0, 40); if (i === 60) d.placeAt(3740, track.half[1870] + 1.6, 40); if (i === 120) d.placeAt(3780, 0, 40); r2.step(DT); d.setControls({ steer: 0, throttle: 0.4, brake: 0 }); if (i < 300) stepCars([d], DT, track); } for (const e of r2.events) if (e.id > seen) { seen = e.id; if (e.type === 'trackLimits') warns++; } } assert.equal(warns >= 3, true, `warnings ${warns}`); assert.ok(d.timing.penalties >= 5);
});
test('a spun or stranded AI car rejoins', () => {
  for (const [s, lat, yaw] of [[900, 0, Math.PI], [2000, 10, 1.6], [3480, -4, -2.4]]) { const c = makeCar(), ai = createDriverAI({ car: c, track, driver: DRIVERS[3], seed: 4 }), race = createRace({ cars: [c], track, laps: 9, session: {} }); c.placeAt(s, lat, 0); c.quat.premultiply(c.quat.clone().setFromAxisAngle({ x: 0, y: 1, z: 0 }, yaw)); race.skipCountdown(); let t = 0; while (t < 20) { race.step(DT); c.setControls(ai.update(DT, [c], race)); stepCars([c], DT, track); t += DT; } assert.ok(Math.abs(c.headingError) < 0.5 && c.speed > 20, `s=${s} v=${c.speed} he=${c.headingError}`); }
});
