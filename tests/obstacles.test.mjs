import test from 'node:test';
import assert from 'node:assert/strict';
import { createDriverAI } from '../src/ai/index.js';
import { createRace } from '../src/race/index.js';
import { stepCars } from '../src/physics/index.js';
import { DRIVERS } from '../src/core/config.js';
import { DT, track, makeCar, rng } from './helpers.mjs';

/** A field with one human in it. inject(time, car) returns the human's controls, or null to let the AI drive. */
function field({ bots, slot, seed, maxT, inject, each }) {
  const rnd = rng(seed), cars = Array.from({ length: bots + 1 }, (_, k) => { const c = makeCar({}, track, k, k); c.placeOnGrid(k); c.isPlayer = k === slot; c.ai = createDriverAI({ car: c, track, driver: DRIVERS[k], difficulty: 0.8, seed: seed * 100 + k }); return c; });
  const me = cars[slot], race = createRace({ cars, track, laps: 3, random: rnd }); race.skipCountdown();
  while (race.time < maxT) { race.step(DT); for (const c of cars) c.setControls((c === me && inject(race.time, c)) || c.ai.update(DT, cars, race)); stepCars(cars, DT, track); each?.(race, cars, me); }
  return { cars, me, others: cars.filter((c) => c !== me), race };
}
const idle = { steer: 0, throttle: 0, brake: 0 };
test('a player who never leaves the grid does not park the field behind', () => {
  for (const [bots, slot] of [[11, 0], [11, 3], [11, 6], [5, 3]]) for (const seed of [1, 2]) {
    const past = new Map(), r = field({ bots, slot, seed, maxT: 32, inject: () => idle, each: (race, cars, me) => { for (const c of cars) if (c !== me && !past.has(c) && c.progress > me.progress + 8) past.set(c, race.time); } });
    const last = Math.max(...r.others.map((c) => past.get(c) ?? 99)); console.log(`  ${bots} bots, slot ${slot}: last one by after ${last.toFixed(1)} s`); assert.ok(last < 20, `slot ${slot} seed ${seed}: ${last}`); assert.ok(r.others.every((c) => c.progress > 400)); assert.ok(r.others.reduce((a, c) => a + c.resets, 0) <= 1);
  }
});
test('a car stopped on the road is passed at speed, and nobody is left behind it', () => {
  for (const X of [300, 520, 1500, 3200]) { let stop = false, hit = 0, slow = new Map(), worst = 0;
    const r = field({ bots: 11, slot: 0, seed: 1, maxT: X / 40 + 32, inject: (t, c) => { if (c.progress > X) stop = true; return stop ? { steer: 0, throttle: 0, brake: c.speed > 1 ? 1 : 0 } : null; }, each: (race, cars, me) => { if (!stop) return; if (me.lastHit?.kind === 'car') hit = Math.max(hit, me.lastHit.strength); for (const c of cars) if (c !== me) { const q = c.speed < 4 && race.time > 3 ? (slow.get(c) || 0) + DT : 0; slow.set(c, q); worst = Math.max(worst, q); } } });
    console.log(`  stopped at ${X} m: longest halt ${worst.toFixed(1)} s, hardest hit on it ${hit.toFixed(1)} m/s`); assert.ok(r.others.every((c) => c.progress > r.me.progress + 50)); assert.ok(worst < 6, `halted ${worst}`); assert.ok(hit < 12, `hit ${hit}`); }
});
test('boxed in nose to tail, a driver backs up and goes round within a few seconds', () => {
  const a = makeCar({}, track, 0, 0), b = makeCar({}, track, 1, 1); a.placeAt(1500, 0, 0); b.placeAt(1493.8, 0, 0); const ai = createDriverAI({ car: b, track, driver: DRIVERS[1], seed: 2 }), race = createRace({ cars: [a, b], track, laps: 3 }); race.skipCountdown(); race.time = 20; let t = 0, rev = false;
  while (t < 15 && b.s < a.s + 6) { race.step(DT); a.setControls(idle); b.setControls(ai.update(DT, [a, b], race)); stepCars([a, b], DT, track); rev ||= b.gear < 0; t += DT; } console.log(`  clear after ${t.toFixed(1)} s`); assert.ok(rev, 'used reverse'); assert.ok(t < 8, `${t}`); assert.equal(b.resets, 0);
});
