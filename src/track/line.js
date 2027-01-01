// A plausible racing line for rubber, marbles and tyre marks: minimum-curvature path inside the road, then a speed profile for braking zones.
import { clamp } from '../core/noise.js';

export function rubberLine(t) {
  const N = t.N; let off = new Float32Array(N);
  for (const [st, it] of [[12, 5000], [6, 1500], [3, 400]]) { // coarse to fine Gauss-Seidel on the squared second difference
    const n = Math.floor(N / st), ix = Array.from({ length: n }, (_, i) => Math.round(i * N / n) % N), o = Float64Array.from(ix, (i) => off[i]), X = (k) => { k = (k + n) % n; const i = ix[k]; return [t.x[i] + t.rx[i] * o[k], t.z[i] + t.rz[i] * o[k]]; };
    const px = new Float64Array(n), pz = new Float64Array(n); for (let k = 0; k < n; k++) [px[k], pz[k]] = X(k);
    for (let r = 0; r < it; r++) for (let k = 0; k < n; k++) { const a = (k + n - 2) % n, b = (k + n - 1) % n, c = (k + 1) % n, d = (k + 2) % n, i = ix[k], qx = (4 * (px[b] + px[c]) - px[a] - px[d]) / 6, qz = (4 * (pz[b] + pz[c]) - pz[a] - pz[d]) / 6, m = t.half[i] - 1.15; o[k] = clamp((qx - t.x[i]) * t.rx[i] + (qz - t.z[i]) * t.rz[i], -m, m); px[k] = t.x[i] + t.rx[i] * o[k]; pz[k] = t.z[i] + t.rz[i] * o[k]; }
    for (let k = 0; k < n; k++) { const i0 = ix[k], i1 = ix[(k + 1) % n], len = (i1 - i0 + N) % N || N; for (let j = 0; j < len; j++) off[(i0 + j) % N] = o[k] + (o[(k + 1) % n] - o[k]) * (j / len); }
  }
  for (let r = 0; r < 12; r++) { const B = off.slice(); for (let i = 0; i < N; i++) off[i] = B[i] * 0.5 + (B[(i + N - 1) % N] + B[(i + 1) % N]) * 0.25; }
  const v = new Float32Array(N), brake = new Float32Array(N), x = (i) => t.x[i] + t.rx[i] * off[i], z = (i) => t.z[i] + t.rz[i] * off[i];
  for (let i = 0; i < N; i++) { const a = (i + N - 5) % N, b = (i + 5) % N, ax = x(i) - x(a), az = z(i) - z(a), bx = x(b) - x(i), bz = z(b) - z(i), k = Math.abs(ax * bz - az * bx) / (Math.hypot(ax, az) * Math.hypot(bx, bz)) / 10; v[i] = Math.min(88, Math.sqrt(30 / Math.max(k, 1e-4))); }
  for (let r = 0; r < 2; r++) { for (let i = N * 2; i > 0; i--) { const a = (i - 1) % N, b = i % N; v[a] = Math.min(v[a], Math.sqrt(v[b] * v[b] + 2 * 38 * 2)); } for (let i = 0; i < N * 2; i++) { const a = i % N, b = (i + 1) % N; v[b] = Math.min(v[b], Math.sqrt(v[a] * v[a] + 2 * 11 * 2)); } }
  for (let i = 0; i < N; i++) { const a = (i + 1) % N; brake[i] = clamp((v[i] * v[i] - v[a] * v[a]) / (4 * 38), 0, 1); }
  for (let r = 0; r < 10; r++) { const B = brake.slice(); for (let i = 0; i < N; i++) brake[i] = B[i] * 0.5 + (B[(i + N - 1) % N] + B[(i + 1) % N]) * 0.25; }
  // corners, for boards and barriers
  const corners = []; let run = null; for (let i = 0; i < N; i++) { const c = t.curv[i]; if (Math.abs(c) > 0.004) { run ||= { i0: i, i1: i, k: 0, apex: i }; run.i1 = i; if (Math.abs(c) > Math.abs(run.k)) { run.k = c; run.apex = i; } } else if (run) { corners.push(run); run = null; } }
  for (const c of corners) { let i = c.apex, n = 0, best = 0; while (n < 160) { best = Math.max(best, brake[(i - n + N) % N]); n++; } c.brake = best; c.outer = c.k > 0 ? 1 : -1; }
  return { off, v, brake, corners };
}
