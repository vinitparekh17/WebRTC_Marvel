// Track limits by difficulty: Beginner only loses the lap time, Casual is warned when it gained, Club and above are strict.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRace, limitsFor } from '../src/race/index.js';
import { track, makeCar } from './helpers.mjs';

/** One car moved by hand round the lap at 60 m/s, leaving the road for 30 m every 400 m from the second lap on, at `cut` times its usual speed there. */
function cuts(difficulty, cut) {
  const c = makeCar({}, track, 0, 0), race = createRace({ cars: [c], track, laps: 5, session: { difficulty } }), L = track.length, dt = 1 / 60; let p = 0; const seen = []; let last = 0;
  c.s = 0; c.trackIndex = 0; c.lateral = 0; race.skipCountdown();
  while (p < 3 * L - 50) {
    const s = p % L, off = p > L && s % 400 > 200 && s % 400 < 230; c.speed = c.forwardSpeed = off ? 60 * cut : 60; p += c.speed * dt; c.s = p % L; c.trackIndex = Math.floor((c.s / L) * track.N) % track.N; c.lateral = off ? track.half[c.trackIndex] + 2 : 0; race.step(dt);
    for (const e of race.events) if (e.id > last) { last = e.id; if (e.type === 'trackLimits' || e.type === 'penalty') seen.push(e); }
  }
  return { T: c.timing, seen, count: (t) => seen.filter((e) => e.type === t).length, race };
}
test('Beginner: the lap time goes, never any seconds', () => {
  const r = cuts(0.1, 1.3); assert.equal(r.T.penalties, 0); assert.ok(r.count('trackLimits') >= 15); assert.ok(r.seen.every((e) => e.counts === false && e.max === 0)); assert.equal(r.T.valid, false); assert.equal(r.race.trackLimits.max, 0);
});
test('Casual: running wide without gaining costs nothing but the lap time; gaining is warned six times, then penalised', () => {
  const slow = cuts(0.35, 0.95); assert.equal(slow.T.penalties, 0); assert.ok(slow.seen.length >= 15 && slow.seen.every((e) => !e.counts));
  const fast = cuts(0.35, 1.3), first = fast.seen.findIndex((e) => e.type === 'penalty'); assert.ok(first > 0); assert.equal(fast.seen.slice(0, first).filter((e) => e.counts).length, 6);
});
test('Club and above: three warnings, then five seconds', () => {
  for (const d of [0.6, 0.8, 1, undefined]) { const r = cuts(d, 0.95); assert.equal(r.seen[3].type, 'penalty'); assert.equal(r.seen[3].seconds, 5); } assert.deepEqual(limitsFor(0.6), limitsFor(1));
});
