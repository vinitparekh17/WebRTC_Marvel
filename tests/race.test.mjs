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
