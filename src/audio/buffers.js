// One-off synthesis into AudioBuffers: reverb impulses, crowd, sea, gulls, impacts. Everything is generated, nothing is sampled.
import { rng } from '../core/noise.js';
const TAU = Math.PI * 2;
/** Resonant two-pole bandpass on a plain array, in place of a filter node. */
function band(src, f, q, sr, out, gain) { const w = TAU * f / sr, a = Math.sin(w) / (2 * q), a0 = 1 + a, b0 = a / a0, a1 = -2 * Math.cos(w) / a0, a2 = (1 - a) / a0; let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < src.length; i++) { const x = src[i], y = b0 * (x - x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; out[i] += y * gain; } return out; }
const normal = (d, peak) => { let m = 1e-6; for (const v of d) m = Math.max(m, Math.abs(v)); for (let i = 0; i < d.length; i++) d[i] *= peak / m; return d; };
function loopFade(d, n) { const L = d.length - n; for (let i = 0; i < n; i++) { const t = i / n; d[i] = d[i] * Math.sqrt(t) + d[L + i] * Math.sqrt(1 - t); } return d.subarray(0, L); }
const make = (ctx, chans, sr) => { const b = ctx.createBuffer(chans.length, chans[0].length, sr); chans.forEach((c, i) => b.copyToChannel(c, i)); return b; };

/** Reverb impulse. open = trackside: discrete slaps from walls and hills, then a thin tail. Otherwise a warm hall for music. */
export function impulse(ctx, seconds, open) {
  const sr = ctx.sampleRate, n = Math.floor(seconds * sr), R = rng(open ? 31 : 57), out = [];
  for (let c = 0; c < 2; c++) {
    const d = new Float32Array(n); let lp = 0, e = 0;
    for (let i = 0; i < n; i++) { const t = i / sr, k = Math.exp(-t * TAU * (open ? 0.65 : 0.4) * 1.1), cut = open ? 0.42 * Math.exp(-t * 2.4) + 0.03 : 0.3 * Math.exp(-t * 1.6) + 0.02; lp += ((R() * 2 - 1) - lp) * cut; e = open ? Math.min(1, t / 0.05) : Math.min(1, t / 0.02); d[i] = lp / Math.sqrt(cut) * k * e * (open ? 0.12 : 0.25); }
    if (open) for (let j = 0; j < 14; j++) { const at = (0.007 + 0.16 * R() * R() + (j > 9 ? 0.12 * R() : 0)) * sr | 0, g = (R() < 0.5 ? -1 : 1) * (0.75 / (1 + j * 0.35)), w = 6 + R() * 26 | 0; for (let i = 0; i < w && at + i < n; i++) d[at + i] += g * Math.sin(Math.PI * i / w) / Math.sqrt(w); }
    out.push(d);
  }
  let en = 0; for (const d of out) for (const v of d) en += v * v; const g = 1 / Math.sqrt(en / 2); for (const d of out) for (let i = 0; i < n; i++) d[i] *= g; return make(ctx, out, sr);
}
/** Hundreds of overlapping voices. cheer 0 = grandstand murmur loop, 1 = a rising roar with whistles. */
export function crowd(ctx, cheer) {
  const sr = 24000, T = cheer ? 4.2 : 9, n = T * sr, chans = [], R = rng(cheer ? 71 : 12);
  for (let c = 0; c < 2; c++) {
    const buzz = new Float32Array(n), tmp = new Float32Array(n), out = new Float32Array(n);
    for (let v = 0, V = cheer ? 60 : 46; v < V; v++) {
      const f0 = (R() < 0.5 ? 110 + 70 * R() : 190 + 140 * R()) * (cheer ? 1.5 : 1); let ph = R(), i = (R() * 0.6 * sr) | 0;
      while (i < n) { const dur = ((cheer ? 0.6 + 1.6 * R() : 0.1 + 0.22 * R()) * sr) | 0, a = 0.3 + 0.7 * R(), f1 = f0 * (0.85 + 0.35 * R()), bend = cheer ? 0.25 : (R() - 0.6) * 0.3; for (let k = 0; k < dur && i + k < n; k++) { const u = k / dur, e = Math.sin(Math.PI * Math.pow(u, 0.6)); ph += f1 * (1 + bend * Math.sin(u * 3)) / sr; if (ph > 1) ph -= 1; buzz[i + k] += (Math.exp(-ph * 7) - 0.14) * a * e; } i += dur + ((cheer ? 0.1 : 0.05 + 0.5 * R() * R()) * sr) | 0; }
    }
    for (let i = 0; i < n; i++) buzz[i] += (R() * 2 - 1) * (cheer ? 0.9 : 0.22) * (0.8 + 0.2 * Math.sin(i / sr * 2.1 + c));
    band(buzz, 620, 1.3, sr, out, 1); band(buzz, 1150, 1.8, sr, out, 0.7); band(buzz, 2600, 1.6, sr, out, 0.28); band(buzz, 260, 1, sr, out, 0.35);
    if (cheer) { for (let w = 0; w < 5; w++) { let ph = 0; const s0 = (0.4 + 2.4 * R()) * sr | 0, L = 0.45 * sr | 0, f = 1900 + 900 * R(); for (let k = 0; k < L && s0 + k < n; k++) { const u = k / L; ph += (f + 700 * Math.sin(u * 5)) / sr; out[s0 + k] += Math.sin(TAU * ph) * Math.sin(Math.PI * u) * 0.25; } } for (let i = 0; i < n; i++) { const u = i / n; out[i] *= Math.min(1, u * 5) * Math.pow(1 - u, 0.9); } }
    chans.push(cheer ? normal(out, 0.6) : normal(loopFade(out, sr), 0.6)); tmp.fill(0);
  }
  return make(ctx, chans, sr);
}
/** Waves breaking on the shore: three swells of different period per loop. */
export function sea(ctx) {
  const sr = 24000, n = 16 * sr, R = rng(8), chans = [];
  for (let c = 0; c < 2; c++) { const x = new Float32Array(n), low = new Float32Array(n), hi = new Float32Array(n), out = new Float32Array(n); let b = 0; for (let i = 0; i < n; i++) { const w = R() * 2 - 1; b += (w - b) * 0.05; x[i] = w; low[i] = b * 3; } band(low, 180, 0.6, sr, out, 1.1); band(x, 900, 0.5, sr, hi, 0.5); band(x, 3600, 0.6, sr, hi, 0.4);
    for (let i = 0; i < n; i++) { const t = i / sr, w = (p, o, k) => { const u = ((t / p + o + c * 0.04) % 1); return Math.pow(u < 0.3 ? u / 0.3 : 1 - (u - 0.3) / 0.7, k); }; out[i] = out[i] * (0.55 + 0.4 * w(7.5, 0, 1.5)) + hi[i] * (0.08 + 0.75 * w(7.5, 0, 3) + 0.4 * w(5, 0.35, 3)); } chans.push(normal(loopFade(out, sr), 0.6)); }
  return make(ctx, chans, sr);
}
export function gull(ctx, seed) {
  const sr = 24000, R = rng(seed), calls = 2 + (R() * 3 | 0), n = (calls * 0.42 + 0.3) * sr | 0, d = new Float32Array(n); let ph = 0;
  for (let c = 0; c < calls; c++) { const s = (c * 0.42 + R() * 0.05) * sr | 0, L = (0.24 + 0.1 * R()) * sr | 0, f = 1250 + 350 * R(); for (let k = 0; k < L && s + k < n; k++) { const u = k / L, fr = f * (u < 0.25 ? 0.75 + u * 1.6 : 1.15 - (u - 0.25) * 0.5) * (1 + 0.02 * Math.sin(k * 0.02)); ph += fr / sr; d[s + k] += (Math.sin(TAU * ph + 1.4 * Math.sin(TAU * ph)) * 0.7 + 0.25 * Math.sin(TAU * ph * 2)) * Math.sin(Math.PI * Math.pow(u, 0.7)); } }
  return make(ctx, [normal(d, 0.5)], sr);
}
/** Carbon and metal against a barrier. size 0 = tap, 1 = heavy crash. */
export function impact(ctx, size, seed) {
  const sr = ctx.sampleRate, T = 0.35 + size * 1.1, n = T * sr | 0, R = rng(seed), x = new Float32Array(n), out = new Float32Array(n);
  for (let i = 0; i < n; i++) { const t = i / sr; x[i] = (R() * 2 - 1) * Math.exp(-t * (42 - 20 * size)); if (R() < (0.0022 * size + 0.0004) * Math.exp(-t * 3)) x[i] += (R() * 2 - 1) * 5 * Math.exp(-t * 2.2); } // crunch, then splinters landing
  band(x, 190 - 70 * size, 0.9, sr, out, 2.4); band(x, 720, 1.4, sr, out, 1); for (const [f, q] of [[1480, 7], [2330, 9], [3710, 8], [5400, 6]]) band(x, f * (0.9 + 0.2 * R()), q, sr, out, 0.9);
  let ph = 0; for (let i = 0; i < n; i++) { const t = i / sr; ph += (48 + 70 * Math.exp(-t * 28)) / sr; out[i] = Math.tanh((out[i] * 2 + Math.sin(TAU * ph) * Math.exp(-t * 13) * (0.35 + 0.9 * size)) * 1.3) * Math.min(1, i / 40) * Math.min(1, (n - i) / 600); }
  return make(ctx, [normal(out, 0.9)], sr);
}
export function noise(ctx, seconds) { const sr = ctx.sampleRate, R = rng(3), d = new Float32Array(seconds * sr | 0); for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1; return make(ctx, [d], sr); }
