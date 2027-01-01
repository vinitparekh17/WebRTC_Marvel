// Driving tips. One coach per player: the controls of the device in hand on the grid, then a single tip the first time something is useful.
// Each tip is shown until it has been acted on or has had its time, then remembered for good. Settings can bring them back.
import { stuck } from '../net/carinfo.js'; import { getLines } from '../ai/line.js';
const KEY = 'hgp.tips', read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
let seen = read(); const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch { /* private mode */ } };
export const resetTips = () => { seen = {}; keep(); };
/** What each control is called on a device. */
export const WORDS = {
  kb0: { name: 'Keyboard', grid: [['W A S D', 'Drive'], ['Left Shift', 'Boost'], ['F', 'DRS'], ['C', 'Camera'], ['R', 'Hold to reset']], boost: 'Hold Left Shift', drs: 'Press F', rev: 'Hold S', reset: 'Hold R' },
  kb1: { name: 'Keyboard', grid: [['Arrow keys', 'Drive'], ['Right Shift', 'Boost'], ['/', 'DRS'], ['M', 'Camera'], ['J', 'Hold to reset']], boost: 'Hold Right Shift', drs: 'Press /', rev: 'Hold \u2193', reset: 'Hold J' },
  solo: { name: 'Keyboard', grid: [['W A S D or arrows', 'Drive'], ['Space', 'Boost'], ['F', 'DRS'], ['C', 'Camera'], ['R', 'Hold to reset']], boost: 'Hold Space', drs: 'Press F', rev: 'Hold S', reset: 'Hold R' },
  gamepad: { name: 'Gamepad', grid: [['Left stick', 'Steer'], ['RT  LT', 'Throttle, brake'], ['A', 'Boost'], ['X', 'DRS'], ['D-pad down', 'Hold to reset']], boost: 'Hold A', drs: 'Press X', rev: 'Hold LT', reset: 'Hold D-pad down' },
  easy: { name: 'Easy', grid: [['Swipe left side', 'Change lane'], ['Brake', 'Slow down'], ['Boost', 'Hold on straights']], boost: 'Hold Boost', drs: 'Tap DRS', rev: 'Hold Brake', reset: 'Hold Reset' },
  tilt: { name: 'Tilt', grid: [['Tilt', 'Steer'], ['Left half', 'Brake'], ['Right half', 'Boost']], boost: 'Hold the right half', drs: 'Tap DRS', rev: 'Hold the left half', reset: 'Hold Reset' },
  touch: { name: 'Touch', grid: [['Left thumb', 'Steer'], ['Brake', 'Slow down'], ['Boost', 'Hold on straights']], boost: 'Hold Boost', drs: 'Tap DRS', rev: 'Hold Brake', reset: 'Hold Reset' },
  pro: { name: 'Pro', grid: [['Left thumb or tilt', 'Steer'], ['Right thumb', 'Throttle, brake'], ['Boost', 'Extra power'], ['DRS', 'When outlined']], boost: 'Hold Boost', drs: 'Tap DRS', rev: 'Hold Brake', reset: 'Hold Reset' },
};
export function wordsFor(input, p) { const ph = input.presetOf?.(p), d = input.players[p]?.device; if (ph && d !== 'gamepad') return ph; if (d === 'gamepad' || (input.pads || []).some((g) => g.on && g.player === p)) return 'gamepad'; return !input.versus ? 'solo' : (input.swap ? 1 - p : p) ? 'kb1' : 'kb0'; }

const resetWords = (W) => (W.reset === 'Hold Reset' ? 'Hold Reset' : `${W.reset} to reset`);

export function createCoach({ game, input, car, player, prefs }) {
  let kind = '', cur = null, t = 0, still = 0, wasBoost = false; const race = game.race, L = getLines(game.track);
  const done = (id) => { if (!seen[id]) { seen[id] = 1; keep(); } if (cur?.id === id) cur = null; }, start = (id, text, secs) => { if (!seen[id] && !cur) { cur = { id, text }; t = secs; } };
  return {
    get kind() { return kind; }, get grid() { return prefs.tips && race.phase === 'grid' && !car.assists.autoDrive && !seen['grid-' + kind] ? WORDS[kind] : null; }, get tip() { return cur?.text || ''; },
    /** Put the current tip, or the grid card, away for good. */
    dismiss() { if (race.phase === 'grid') done('grid-' + kind); if (cur) done(cur.id); },
    update(dt) {
      const k = wordsFor(input, player); kind = k; const W = WORDS[k]; if (!prefs.tips || car.assists.autoDrive || car.finished) { cur = null; return; }
      if (race.phase === 'grid') return; if (race.time > 3 && race.time < 4) done('grid-' + k);
      if (car.boost) wasBoost = true; if (wasBoost) done('boost'); if (car.drs) done('drs'); if (car.gear < 0) done('reverse');
      still = Math.abs(car.speed) < 1.2 && race.time > 6 ? still + dt : 0;
      if (car.drsAvailable) start('drs', `${W.drs}: DRS opens the rear wing for more speed`, 7);
      else if (still > 1.2) start('reverse', `${W.rev} to reverse, or ${resetWords(W).replace('Hold', 'hold')}`, 8);
      else if (race.time > 9 && (car.ers ?? 0) > 0.4 && L.toBrake[car.trackIndex] > 180 && car.speed > 30) start('boost', `${W.boost} on the straights to boost`, 7);
      if (cur && (t -= dt) <= 0) done(cur.id);
    },
    /** Shown for as long as it applies, every time. */
    get alert() { return !car.finished && !car.assists.autoDrive && (stuck(car) || car.wrongWay) ? resetWords(WORDS[kind || 'solo']) : ''; },
  };
}
