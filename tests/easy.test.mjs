// The Easy preset must not win on its own, and must reward a player who takes part. Whole races over several grids, in the same setup as core/main.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { raceWith } from './players.mjs';
import { createPilot, easyPace } from '../src/net/assist.js';
import { lines, track } from './helpers.mjs';
const LEVELS = [0.1, 0.35, 0.6, 0.8, 1], show = (rows) => rows.map((r) => `P${r.pos}`).join(' ');

test('Easy left alone is slower at every difficulty, and every kind of input buys pace', () => {
  for (const l of LEVELS) { const a = easyPace(l, 0, 0), b = easyPace(l, 1, 1); assert.ok(a.k < b.k - 0.03, `corners at ${l}`); assert.ok(a.thr < b.thr - 0.05, `straights at ${l}`); assert.ok(b.k <= 0.98 && b.thr <= 1); }
  for (let i = 1; i < LEVELS.length; i++) assert.ok(easyPace(LEVELS[i], 0, 0).k > easyPace(LEVELS[i - 1], 0, 0).k);
});
for (const [level, name] of [[0.1, 'Beginner'], [0.35, 'Casual'], [0.8, 'Pro']]) test(`untouched Easy never reaches the podium at ${name}`, () => {
  const rows = [1, 2].map((seed) => raceWith('untouched', { level, seed })[0]); assert.ok(rows.every((r) => r.pos >= 4), show(rows)); assert.ok(rows.reduce((a, r) => a + r.pos, 0) / rows.length >= 5, show(rows)); assert.ok(rows.every((r) => r.walls === 0));
});
test('attentive Easy wins at Beginner and is in the fight at Casual', () => {
  const run = (level, seeds) => seeds.map((seed) => raceWith('attentive', { level, seed })[0]); const b = run(0.1, [1, 2]), c = run(0.35, [1, 2, 3, 4]);
  assert.ok(b.every((r) => r.pos === 1), show(b)); assert.ok(c.every((r) => r.pos <= 4 && r.gap < 6) && c.reduce((a, r) => a + r.pos, 0) / c.length <= 3, show(c));
});
test('Easy does not fade while the player keeps taking part', () => {
  for (const seed of [32, 33]) { const [r] = raceWith('attentive', { level: 0.1, seed }); assert.ok(r.pos === 1, `seed ${seed}: P${r.pos}`); assert.ok(r.pilot.slack === 0 && r.laps[2] < r.laps[1] + 4, r.laps.map((x) => x.toFixed(1)).join(' ')); }
});
test('above Club, steering and braking by hand is worth more than holding boost in Easy', () => {
  for (const level of [0.8, 1]) { const lap = (who) => Math.min(...raceWith(who, { level, bots: 0, laps: 2 })[0].laps), a = lap('touchGood'), b = lap('boostOnly'); assert.ok(a < b - 1, `level ${level}: Touch ${a.toFixed(1)} s, boost only ${b.toFixed(1)} s`); }
});
test('Brake help trusts the player until the corner is over, not for a fixed time', () => {
  const pilot = createPilot(), vb = lines.race.vb; let i = 0; while (!(lines.race.brake[i] > 0.5 && vb[i] < 45)) i++; const car = { speed: vb[i] * 0.95, trackIndex: i, headingError: 0, wheelsOff: 0, gear: 3, steer: 0, damage: 0, lastHit: null };
  pilot.brakeHelp(car, track, { brake: 1, throttle: 0 }, 1 / 120); for (let t = 0; t < 3; t += 1 / 120) pilot.brakeHelp(car, track, { brake: 0, throttle: 1 }, 1 / 120); assert.ok(pilot.trust > 0, 'still in the corner after 3 s');
});
test('two players: untouched Easy loses to someone steering, also when the opponents are fast', () => {
  for (const level of [0.35, 1]) { const [a, b] = raceWith(['touchRelaxed', 'untouched'], { level, laps: 2, bots: 4, seed: 3 }); assert.ok(a.pos < b.pos, `level ${level}: P${a.pos} against P${b.pos}`); }
});
test('boost is worth well over a second a lap in Easy', () => {
  const lap = (who) => Math.min(...raceWith(who, { bots: 0, laps: 2 })[0].laps), a = lap('untouched'), b = lap('boostOnly'); assert.ok(a - b > 1.2, `${a.toFixed(1)} s and ${b.toFixed(1)} s`);
});
