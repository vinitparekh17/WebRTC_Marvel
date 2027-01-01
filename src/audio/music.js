// "Golden hour": an original generative piece for the menus. 84 bpm, D major leaning lydian. Nothing is recorded or quoted.
// Harmony moves in an eight-bar arc, a small motif is invented per section, repeated, answered and varied, and layers come and go.
import { rng } from '../core/noise.js';
const BPM = 84, BEAT = 60 / BPM, BAR = BEAT * 4, SWING = 0.055;
const m2f = (m) => 440 * 2 ** ((m - 69) / 12);
// [bass, chord tones low to high]; voiced for smooth inner movement
const PROG = {
  A: [[43, [59, 62, 66, 69]], [45, [59, 61, 64, 69]], [42, [57, 61, 64, 69]], [47, [57, 61, 62, 66]], [40, [55, 59, 62, 66]], [45, [55, 59, 62, 64]], [38, [54, 57, 61, 64]], [38, [54, 57, 59, 64]]],
  B: [[47, [57, 61, 62, 66]], [43, [57, 59, 62, 66]], [38, [57, 61, 64, 66]], [45, [57, 59, 64, 66]], [40, [57, 59, 62, 67]], [42, [57, 61, 64, 68]], [43, [59, 62, 66, 69]], [45, [59, 62, 64, 71]]],
};
const FORM = [ // section, layers
  { p: 'A', pad: 1, ep: 0.6 }, { p: 'A', pad: 1, ep: 1, bass: 1, mel: 0.7, hat: 0.4 }, { p: 'A', pad: 0.9, ep: 1, bass: 1, drum: 1, hat: 1, mel: 1 },
  { p: 'B', pad: 1, ep: 0.9, bass: 1, drum: 1, hat: 1, mel: 1, high: 1 }, { p: 'B', pad: 1, ep: 0.7, bass: 0.6, hat: 0.3 }, { p: 'A', pad: 1, ep: 1, bass: 1, drum: 1, hat: 1, mel: 1, high: 1 },
];
const SCALE = [0, 2, 4, 7, 9]; // D major pentatonic: safe over every chord above, colour comes from the voicings
export function createMusic(ctx, out, noiseBuf, seed = 2027) {
  const R = rng(seed), bus = ctx.createGain(), pads = ctx.createBiquadFilter(), echo = ctx.createDelay(2), fb = ctx.createGain(), echoLp = ctx.createBiquadFilter(), echoIn = ctx.createGain(), wet = ctx.createGain(); bus.gain.value = 1;
  pads.type = 'lowpass'; pads.frequency.value = 900; pads.Q.value = 0.5; pads.connect(bus); echo.delayTime.value = BEAT * 0.75; fb.gain.value = 0.36; echoLp.type = 'lowpass'; echoLp.frequency.value = 2300; echoIn.gain.value = 0.3; echoIn.connect(echo); echo.connect(echoLp); echoLp.connect(fb); fb.connect(echo); echoLp.connect(bus); wet.gain.value = 0.32; bus.connect(wet); wet.connect(out.hall); const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 30; hp.Q.value = 0.6; bus.connect(hp); hp.connect(out.music); // two-operator FM leaves a DC offset
  const osc = (type, f, t, end, dest, det = 0) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; o.connect(dest); o.start(t); o.stop(end); return o; };
  const env = (t, a, peak, d, sus, len, r) => { const g = ctx.createGain(), p = g.gain; p.setValueAtTime(0, t); p.linearRampToValueAtTime(peak, t + a); p.setTargetAtTime(peak * sus, t + a, d); p.setTargetAtTime(0, t + Math.max(a, len), r); return g; };
  const panned = (g, p, ...dest) => { const s = ctx.createStereoPanner(); s.pan.value = p; g.connect(s); for (const d of dest) s.connect(d); return s; };
  const free = (o, ...n) => { o.onended = () => { for (const x of n) x.disconnect(); }; };
  function pad(t, notes, len, v) { notes.forEach((m, i) => { const g = env(t, 0.9, 0.056 * v, 1.5, 0.75, len, 0.5), s = panned(g, (i / 3 - 0.5) * 1.1, pads), e = t + len + 2.6; osc('sawtooth', m2f(m), t, e, g, -6); osc('sawtooth', m2f(m), t, e, g, 7); free(osc('triangle', m2f(m - 12), t, e, g, 2), g, s); }); }
  function keys(t, m, v, len, p, send = true) { // two-operator electric piano with a short tine
    const f = m2f(m), g = env(t, 0.003, 0.3 * v, 0.55, 0.12, len, 0.14), mod = ctx.createGain(), tine = ctx.createGain(), s = panned(g, p, bus, ...(send ? [echoIn] : [])), e = t + len + 1.1; mod.gain.setValueAtTime(f * (0.5 + 1.6 * v), t); mod.gain.setTargetAtTime(f * 0.12, t, 0.22); tine.gain.setValueAtTime(f * 1.1 * v, t); tine.gain.setTargetAtTime(0, t, 0.035);
    const c = ctx.createOscillator(); c.frequency.value = f; mod.connect(c.frequency); tine.connect(c.frequency); osc('sine', f, t, e, mod); osc('sine', f * 14, t, e, tine); c.connect(g); c.start(t); c.stop(e); free(c, g, mod, tine, s);
  }
  function bass(t, m, len, v) { const f = m2f(m), g = env(t, 0.012, 0.15 * v, 0.35, 0.55, len, 0.06), lp = ctx.createBiquadFilter(), e = t + len + 0.6; lp.type = 'lowpass'; lp.frequency.setValueAtTime(700, t); lp.frequency.setTargetAtTime(260, t, 0.12); osc('triangle', f, t, e, lp); const o = osc('sine', f, t, e, lp); lp.connect(g); g.connect(bus); free(o, lp, g); }
  function lead(t, m, len, v, p) { // soft flute-like voice with delayed vibrato and a little breath
    const f = m2f(m), g = env(t, 0.05, 0.14 * v, 0.3, 0.7, len, 0.11), s = panned(g, p, bus, echoIn), e = t + len + 1, vib = ctx.createGain(); vib.gain.setValueAtTime(0, t); vib.gain.linearRampToValueAtTime(f * 0.006, t + 0.45); osc('sine', 5.1, t, e, vib); const a = osc('sine', f, t, e, g), b = osc('triangle', f, t, e, g, 4); vib.connect(a.frequency); vib.connect(b.frequency);
    const h = ctx.createGain(); h.gain.value = 0.16; osc('sine', f * 2, t, e, h); h.connect(g); free(a, g, s, vib, h);
  }
  function hit(t, type, f, q, dec, v, p) { const n = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = env(t, 0.002, v, dec, 0.0001, 0.004, dec); n.buffer = noiseBuf; b.type = type; b.frequency.value = f; b.Q.value = q; n.connect(b); b.connect(g); const s = panned(g, p, bus); n.start(t, R() * 0.8, dec * 8 + 0.05); free(n, b, g, s); }
  function kick(t, v) { const g = env(t, 0.003, 0.27 * v, 0.09, 0.0001, 0.02, 0.09), o = osc('sine', 100, t, t + 0.6, g); o.frequency.setValueAtTime(105, t); o.frequency.exponentialRampToValueAtTime(46, t + 0.09); g.connect(bus); free(o, g); }

  let motif = null, answer = null; const near = (m, chord) => chord.some((c) => (c - m) % 12 === 0);
  function invent() { // rhythm first, then a contour that mostly steps and leaps once
    const cells = [[0, 1.5, 2, 3], [0.5, 1, 2, 3.5], [0, 0.5, 1.5, 3], [1, 1.5, 2.5, 3]], r = cells[(R() * 4) | 0].concat(R() < 0.6 ? [4 + (R() < 0.5 ? 0 : 0.5), 5.5] : [4.5]); let d = 5 + ((R() * 3) | 0), leap = 1 + ((R() * (r.length - 1)) | 0); const dir = R() < 0.5 ? 1 : -1;
    return r.map((b, i) => { if (i) d += i === leap ? dir * (2 + ((R() * 2) | 0)) : (R() < 0.62 ? -dir : dir); d = Math.max(2, Math.min(11, d)); return [b, d]; });
  }
  const pitch = (deg) => 62 + 12 * Math.floor(deg / 5) + SCALE[((deg % 5) + 5) % 5];
  function bar(i, t) {
    const sec = FORM[Math.floor(i / 8) % FORM.length], b = i % 8, [root, chord] = PROG[sec.p][b], at = (beat) => t + beat * BEAT + (Math.abs((beat * 2) % 2 - 1) < 0.01 ? SWING * BEAT : 0) + (R() - 0.5) * 0.008;
    pads.frequency.setTargetAtTime(900 + 900 * (sec.drum ? 1 : 0.4) + 350 * Math.sin(i * 0.4), t, 1.5);
    if (sec.pad) pad(t, chord, BAR * 0.96, sec.pad);
    if (sec.ep) { const pat = b % 2 ? [0, 1.5, 2.5] : [0, 2.5, 3.5]; for (const [k, q] of pat.entries()) { const v = (k ? 0.42 : 0.6) * sec.ep * (0.85 + 0.3 * R()); if (k && R() < 0.18) continue; chord.forEach((m, j) => { if (k && j === 0) return; keys(at(q) + j * (k ? 0.004 : 0.014), m, v * (0.8 + 0.1 * j), k ? BEAT * 0.55 : BEAT * 1.3, -0.25 + j * 0.16, false); }); } }
    if (sec.bass) { bass(at(0), root, BEAT * 1.35, 0.95 * sec.bass); if (R() < 0.85) bass(at(1.5), root + (R() < 0.3 ? 12 : 0), BEAT * 0.4, 0.6 * sec.bass); bass(at(2.5), root + 7, BEAT * 0.8, 0.7 * sec.bass); if (b % 4 === 3) bass(at(3.5), root + (R() < 0.5 ? 2 : -2), BEAT * 0.4, 0.55 * sec.bass); }
    if (sec.drum) { kick(at(0), 1); kick(at(2.5), 0.75); if (b % 2) kick(at(1.75), 0.4); hit(at(1), 'bandpass', 1850, 0.9, 0.055, 0.2, 0.05); hit(at(3), 'bandpass', 1750, 0.9, 0.06, 0.22, 0.05); if (b === 7) for (let k = 0; k < 3; k++) hit(at(3.25 + k * 0.25), 'bandpass', 900 - k * 190, 2.5, 0.07, 0.1, -0.3 + k * 0.3); }
    if (sec.hat) for (let k = 0; k < 8; k++) if (R() < (k % 2 ? 0.92 : 0.6)) hit(at(k / 2), 'highpass', 7600, 0.7, k === 7 ? 0.07 : 0.022, 0.07 * sec.hat * (k % 2 ? 1 : 0.6) * (0.7 + 0.5 * R()), 0.28);
    if (b === 0) { motif = invent(); answer = motif.map(([q, d], k) => [q, k > motif.length - 3 ? d + (R() < 0.5 ? -1 : -2) : d]); }
    if (sec.mel && b % 2 === 0) { const line = b % 4 === 0 ? motif : answer; if (!(b === 6 && R() < 0.35)) line.forEach(([q, d], k) => { const nx = line[k + 1]?.[0] ?? q + 1.8, ch = q >= 4 ? PROG[sec.p][b + 1][1] : chord; let m = pitch(d); if (k === line.length - 1 && !near(m, ch)) { let best = m, bd = 9; for (const c of ch) for (let o = -12; o <= 24; o += 12) if (Math.abs(c + o - m) < bd) { bd = Math.abs(c + o - m); best = c + o; } m = best; } const v = sec.mel * (0.62 + 0.3 * R()); if (sec.high) lead(at(q), m + (m < 67 ? 12 : 0), Math.min(1.7, (nx - q) * 0.92) * BEAT, v, 0.15); else keys(at(q), m, v * 0.8, Math.min(2, nx - q) * BEAT, 0.3); }); }
  }
  let next = 0, nBar = 0, timer = 0, playing = false;
  const api = {
    /** Schedule every bar that starts before `until` (context time). */
    fill(until) { if (next < ctx.currentTime) next = ctx.currentTime + 0.12; while (next < until) { bar(nBar++, next); next += BAR; } },
    start() { if (playing) return; playing = true; clearInterval(timer); next = ctx.currentTime + 0.15; if (nBar % 8) nBar += 8 - (nBar % 8); bus.gain.cancelScheduledValues(ctx.currentTime); bus.gain.setTargetAtTime(1, ctx.currentTime, 0.4); api.fill(ctx.currentTime + 1.5); timer = setInterval(() => api.fill(ctx.currentTime + 1.5), 250); },
    stop(fade = 0.8) { if (!playing) return; playing = false; clearInterval(timer); bus.gain.cancelScheduledValues(ctx.currentTime); bus.gain.setTargetAtTime(0, ctx.currentTime, fade / 3); },
    get playing() { return playing; }, dispose() { clearInterval(timer); playing = false; bus.disconnect(); },
  };
  return api;
}
