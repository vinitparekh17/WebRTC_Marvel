// What a driver feels, turned into short pulses. Pure logic: `play` may be a phone's vibrator or a gamepad's motors, `edge` the screen-edge glow.
// Phones can only switch their motor on and off, so strength is pulse length and density. Nothing here ever runs continuously.
// Many motors need about 15 ms to start moving, so no pulse is shorter than that; light effects are sparse instead of short.
import { MODE, FLAG } from '../net/protocol.js';

/** One-off events: priority, shortest time between two of them (ms), how heavy the motor is (gamepads), edge colour, pattern for a level of 0..1. */
export const EVENTS = {
  hit: { pri: 9, gap: 180, heavy: 1, hue: 'red', wave: (v) => (v > 0.6 ? [70 + v * 70, 35, 30 + v * 40] : [Math.round(18 + v * 95)]) },
  finish: { pri: 8, gap: 3000, heavy: 0.5, hue: 'teal', wave: () => [45, 70, 45, 70, 130] },
  go: { pri: 8, gap: 1000, heavy: 0.8, hue: 'teal', wave: () => [95] },
  light: { pri: 7, gap: 200, heavy: 0.3, hue: 'red', wave: () => [22] },
  lap: { pri: 6, gap: 3000, heavy: 0.3, hue: 'paper', wave: () => [24, 70, 24] },
  boost: { pri: 5, gap: 500, heavy: 0.7, hue: 'teal', wave: () => [16, 22, 24, 18, 42] },
  drs: { pri: 5, gap: 300, heavy: 0.4, hue: 'teal', wave: () => [34] },
  drsReady: { pri: 3, gap: 1500, heavy: 0.1, hue: 'teal', wave: () => [16, 45, 16] },
  up: { pri: 4, gap: 70, heavy: 0.5, hue: '', wave: () => [18] },
  down: { pri: 4, gap: 70, heavy: 0.5, hue: '', wave: () => [15, 26, 17] },
  tap: { pri: 1, gap: 50, heavy: 0, hue: '', wave: () => [16] },
};
/** Surfaces and loads that last: [pulse, pause] in ms for a level of 0..1. Listed by priority. */
export const TEXTURES = {
  scrape: { min: 0.06, heavy: 0.9, hue: 'red', beat: (v) => [20 + v * 12, 46 - v * 16] },
  gravel: { min: 0.1, heavy: 1, hue: 'amber', beat: (v, r) => [17 + v * 11, 38 + r * 46 - v * 10] }, // loose and irregular
  kerb: { min: 0.1, heavy: 0.6, hue: 'amber', beat: (v) => [16, 96 - v * 50] }, // ribs: the faster, the closer together
  lock: { min: 0.12, heavy: 0.3, hue: 'amber', beat: (v) => [15, 62 - v * 20] },
  grass: { min: 0.1, heavy: 0.5, hue: 'amber', beat: (v, r) => [17, 88 + r * 40 - v * 26] },
  spin: { min: 0.15, heavy: 0.2, hue: '', beat: (v) => [15, 98 - v * 30] },
  slow: { min: 0.3, heavy: 0.3, hue: '', fade: 1300, beat: (v, r, f) => [15 + v * 4, 98 + f * 150 - v * 28] }, // braking load, thinning out
  push: { min: 0.42, heavy: 0.4, hue: '', fade: 1000, beat: (v, r, f) => [16, 140 + f * 120] }, // the shove of a launch or corner exit, then nothing
};
const ORDER = Object.keys(TEXTURES), POWER = [0.65, 1, 1.4], DUTY = 0.36, SHORTEST = 15, BANK = 260;

/** play(pattern in ms, or 0 to stop, {name, level, heavy}), edge({name, hue, level, side}) for events, glow(hue, level) for lasting ones. */
export function createHaptics({ play = null, edge = null, glow = null, now = () => performance.now(), rand = Math.random } = {}) {
  let on = true, power = 1, edges = false, live = false, was = null, busy = 0, busyPri = 0, next = 0, bank = BANK, at = now(), heard = -1e9, glowing = 0, hue = '', cur = null; const last = {}, since = {}, level = {};
  const H = { log: null };
  const send = (pattern, name, v, heavy) => { H.log?.push({ name, pattern, t: now() }); play?.(pattern.length === 1 ? pattern[0] : pattern, { name, level: v, heavy }); };
  const scaled = (ms) => Math.max(SHORTEST, Math.round(ms * POWER[power]));
  function event(name, v = 1, side = 0) {
    const e = EVENTS[name], t = now(); if (t - (last[name] ?? -1e9) < e.gap || (t < busy && e.pri < busyPri)) return false; last[name] = t;
    if (on && play) { const w = e.wave(v).map((ms, i) => (i & 1 ? Math.round(ms) : scaled(ms))), sum = w.reduce((a, b) => a + b, 0), felt = w.reduce((a, b, i) => a + (i & 1 ? 0 : b), 0); busy = t + sum + 12; busyPri = e.pri; next = busy + 20; bank = Math.max(0, bank - felt); send(w, name, v, e.heavy); }
    if (edges && e.hue) edge?.({ name, hue: e.hue, level: v, side }); return true;
  }
  /** Stops at once and forgets what was going on. */
  function quiet() { if (live || cur) { play?.(0, null); } live = false; was = null; cur = null; busy = 0; for (const k of ORDER) level[k] = 0; if (glowing) glow?.('', (glowing = 0)); }
  /** One telemetry packet. Only a race that the player is driving is ever felt. */
  function frame(t) {
    heard = now(); const auto = !!(t.flags & FLAG.auto), ran = was && live;
    if (ran && !auto && (t.mode === MODE.wait || t.flags & FLAG.finished)) { event('finish'); const b = busy; live = false; was = null; cur = null; for (const k of ORDER) level[k] = 0; if (glowing) glow?.('', (glowing = 0)); busy = b; return; }
    if (t.mode !== MODE.race || auto || t.flags & FLAG.finished) { if (live) quiet(); return; }
    live = true; const p = was; was = { hit: t.hit, shifts: t.shifts, lights: t.lights, lap: t.lap, flags: t.flags }; for (const k of ORDER) level[k] = t[k] || 0;
    if (!p) return; const rose = (f) => t.flags & f && !(p.flags & f); // the first packet only sets the reference
    if (t.hit !== p.hit) event('hit', Math.max(0.12, t.hitLevel), t.hitSide); if (t.lights > p.lights) event('light'); if (p.lights && !t.lights) event('go'); if (t.lap > p.lap) event('lap');
    if (rose(FLAG.boost)) event('boost'); if (rose(FLAG.drsOpen)) event('drs'); else if (rose(FLAG.drsAvail)) event('drsReady'); if (t.shifts !== p.shifts) event(t.shiftDir < 0 ? 'down' : 'up');
  }
  /** Call often (60 Hz). Runs the lasting textures inside a strict time budget. */
  function tick() {
    const t = now(), dt = Math.min(100, t - at); at = t; bank = Math.min(BANK, bank + dt * DUTY); if (live && t - heard > 400) return quiet(); if (!live) return;
    let k = null; for (const n of ORDER) { const T = TEXTURES[n]; if (level[n] < T.min * (since[n] ? 0.7 : 1)) { since[n] = 0; continue; } since[n] ||= t; if (!k && !(T.fade && t - since[n] > T.fade)) k = n; }
    const g = k && edges && TEXTURES[k].hue ? level[k] * 0.7 : 0; if (g || glowing) { if (g) hue = TEXTURES[k].hue; glowing += (g - glowing) * Math.min(1, dt / 120); if (glowing < 0.02) glowing = 0; glow?.(hue, glowing); } // a steady glow, never a flicker
    cur = k; if (!k || !on || !play || t < busy || t < next) return;
    const T = TEXTURES[k], v = Math.min(1, level[k]), [a, b] = T.beat(v, rand(), T.fade ? (t - since[k]) / T.fade : 0), ms = scaled(a); if (bank < ms) return; bank -= ms; next = t + ms + b / Math.sqrt(POWER[power]); send([ms], k, v, T.heavy);
  }
  return Object.assign(H, { out: { play, edge, glow }, event, frame, tick, quiet, tap: () => event('tap'), set(o) { if ('on' in o) { if (on && !o.on) play?.(0, null); on = o.on; } if ('power' in o) power = o.power; if ('edges' in o) { edges = o.edges; if (!edges && glowing) glow?.('', (glowing = 0)); } }, get live() { return live; } });
}
