// The Easy preset must not win on its own, and must reward a player who takes part. Whole races over several grids, in the same setup as core/main.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { raceWith } from './players.mjs';
import { easyPace } from '../src/net/assist.js';
const LEVELS = [0.1, 0.35, 0.6, 0.8, 1], show = (rows) => rows.map((r) => `P${r.pos}`).join(' ');

test('Easy left alone is slower at every difficulty, and every kind of input buys pace', () => {
  for (const l of LEVELS) { const a = easyPace(l, 0, 0), b = easyPace(l, 1, 1); assert.ok(a.k < b.k - 0.04, `corners at ${l}`); assert.ok(a.thr < b.thr - 0.05, `straights at ${l}`); assert.ok(b.k <= 0.98 && b.thr <= 1); }
  for (let i = 1; i < LEVELS.length; i++) assert.ok(easyPace(LEVELS[i], 0, 0).k > easyPace(LEVELS[i - 1], 0, 0).k);
});
for (const [level, name] of [[0.1, 'Beginner'], [0.35, 'Casual'], [0.8, 'Pro']]) test(`untouched Easy never reaches the podium at ${name}`, () => {
  const rows = [1, 2].map((seed) => raceWith('untouched', { level, seed })[0]); assert.ok(rows.every((r) => r.pos >= 4), show(rows)); assert.ok(rows.reduce((a, r) => a + r.pos, 0) / rows.length >= 5, show(rows)); assert.ok(rows.every((r) => r.walls === 0));
});
for (const [level, name] of [[0.1, 'Beginner'], [0.35, 'Casual']]) test(`attentive Easy can win at ${name}`, () => {
  const rows = [1, 2].map((seed) => raceWith('attentive', { level, seed })[0]); assert.ok(rows.some((r) => r.pos === 1) && rows.every((r) => r.pos <= 3), show(rows));
});
test('two players: untouched Easy loses to someone steering, also when the opponents are fast', () => {
  for (const level of [0.35, 1]) { const [a, b] = raceWith(['touchRelaxed', 'untouched'], { level, laps: 2, bots: 4, seed: 3 }); assert.ok(a.pos < b.pos, `level ${level}: P${a.pos} against P${b.pos}`); }
});
test('boost is worth well over a second a lap in Easy', () => {
  const lap = (who) => Math.min(...raceWith(who, { bots: 0, laps: 2 })[0].laps), a = lap('untouched'), b = lap('boostOnly'); assert.ok(a - b > 1.2, `${a.toFixed(1)} s and ${b.toFixed(1)} s`);
});
