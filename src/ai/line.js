// Racing lines: minimum curvature inside a corridor, then a speed profile from the car's own performance envelope.
import { envelope } from '../physics/params.js';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const cache = new WeakMap();

function solve(track, lo, hi, warm) {
  const N = track.N, n = new Float32Array(N); if (warm) n.set(warm); for (let i = 0; i < N; i++) n[i] = clamp(n[i], lo[i], hi[i]);
  // multigrid-style: coarse strides move the long wavelengths, fine ones finish the apexes
  for (const st of [16, 8, 4, 2, 1]) {
    const M = Math.floor(N / st), id = (k) => (((k % M) + M) % M) * st, X = new Float64Array(M), Z = new Float64Array(M);
    for (let k = 0; k < M; k++) { const i = k * st; X[k] = track.x[i] + track.rx[i] * n[i]; Z[k] = track.z[i] + track.rz[i] * n[i]; }
    const its = st > 2 ? 500 : st === 2 ? 220 : 120;
    for (let it = 0; it < its; it++) for (let q = 0; q < M; q++) {
      const k = it & 1 ? M - 1 - q : q, i = k * st, a = (k + M - 1) % M, aa = (k + M - 2) % M, b = (k + 1) % M, bb = (k + 2) % M;
      // minimise the squared second differences that involve point k, plus a whisper of path length
      const tx = (4 * (X[a] + X[b]) - X[aa] - X[bb]) / 6, tz = (4 * (Z[a] + Z[b]) - Z[aa] - Z[bb]) / 6, lx = (X[a] + X[b]) / 2, lz = (Z[a] + Z[b]) / 2, w = 0.004;
      const ox = tx * (1 - w) + lx * w, oz = tz * (1 - w) + lz * w; let v = (ox - track.x[i]) * track.rx[i] + (oz - track.z[i]) * track.rz[i];
      v = n[i] + (v - n[i]) * 1.35; v = clamp(v, lo[i], hi[i]); n[i] = v; X[k] = track.x[i] + track.rx[i] * v; Z[k] = track.z[i] + track.rz[i] * v;
    }
    if (st > 1) for (let k = 0; k < M; k++) { const i = k * st, j = id(k + 1), e = k === M - 1 ? N : i + st; for (let p = i; p < e; p++) { const f = (p - i) / (e - i); n[p] = clamp(n[i] + (n[j] - n[i]) * f, lo[p], hi[p]); } }
  }
  for (let it = 0; it < 6; it++) { const m = n.slice(); for (let i = 0; i < N; i++) n[i] = m[i] * 0.5 + (m[(i + N - 1) % N] + m[(i + 1) % N]) * 0.25; }
  return n;
}

/** Curvature, heading, corner limit (vb: corner speed including the braking zone before it) and achievable speed for a lateral profile. */
export function profileOf(track, lateral, grip = 1) {
  const N = track.N, F = () => new Float32Array(N), curv = F(), vc = F(), vb = F(), speed = F(), brake = F(), ds = F(), psi = F(), accel = F();
  const X = F(), Z = F(); for (let i = 0; i < N; i++) { X[i] = track.x[i] + track.rx[i] * lateral[i]; Z[i] = track.z[i] + track.rz[i] * lateral[i]; }
  let k0 = F();
  for (let i = 0; i < N; i++) {
    const a = (i + N - 2) % N, b = (i + 2) % N, j = (i + 1) % N, x1 = X[i] - X[a], z1 = Z[i] - Z[a], x2 = X[b] - X[i], z2 = Z[b] - Z[i], x3 = X[b] - X[a], z3 = Z[b] - Z[a];
    k0[i] = -2 * (x1 * z2 - z1 * x2) / Math.max(1e-6, Math.hypot(x1, z1) * Math.hypot(x2, z2) * Math.hypot(x3, z3)); // > 0 = left
    ds[i] = Math.hypot(X[j] - X[i], Z[j] - Z[i]); psi[i] = Math.atan2(X[j] - X[(i + N - 1) % N], Z[j] - Z[(i + N - 1) % N]);
  }
  for (let it = 0; it < 4; it++) { const m = k0.slice(); for (let i = 0; i < N; i++) k0[i] = m[i] * 0.5 + (m[(i + N - 1) % N] + m[(i + 1) % N]) * 0.25; }
  curv.set(k0);
  const extra = F(); // normal acceleration from hills
  for (let i = 0; i < N; i++) extra[i] = (track.ty[(i + 3) % N] - track.ty[(i + N - 3) % N]) / 12;
  const bankG = (i) => { const c = curv[i]; return Math.sign(c) * track.bank[i] * 9.81; }; // helps when the outside is higher
  const lat = (v, i) => Math.max(4, envelope(v, extra[i] * v * v).lat * grip + bankG(i));
  for (let i = 0; i < N; i++) { const c = Math.abs(curv[i]); let v = 105; if (c > 2e-4) { v = 40; for (let q = 0; q < 14; q++) v = v * 0.4 + 0.6 * Math.min(105, Math.sqrt(lat(v, i) / c)); } vc[i] = v; }
  vb.set(vc);
  const left = (v, i) => { const u = Math.min(1, v * v * Math.abs(curv[i]) / lat(v, i)); return Math.sqrt(Math.max(0, 1 - u * u)); };
  for (let q = 0; q < 2 * N; q++) { const i = (2 * N - 1 - q) % N, j = (i + 1) % N, v = vb[j], e = envelope(v, extra[i] * v * v), a = (e.brake - e.drag) * grip * 0.93 * Math.min(1, left(v, i) + 0.06) + e.drag + track.ty[i] * 9.81; vb[i] = Math.min(vc[i], Math.sqrt(v * v + 2 * Math.max(1, a) * ds[i])); }
  speed.set(vb);
  for (let q = 0; q < 2 * N; q++) { const i = q % N, j = (i + 1) % N, v = speed[i], e = envelope(v), a = Math.min(e.drive, (e.drive + e.drag) * (left(v, i) + 0.05) - e.drag) - track.ty[i] * 9.81; speed[j] = Math.min(vb[j], Math.sqrt(Math.max(25, v * v + 2 * a * ds[i]))); }
  let time = 0; for (let i = 0; i < N; i++) { const j = (i + 1) % N; accel[i] = (speed[j] ** 2 - speed[i] ** 2) / (2 * ds[i]); const e = envelope(speed[i]); brake[i] = clamp((-accel[i] - e.drag) / Math.max(1, e.brake), 0, 1); time += ds[i] / Math.max(1, (speed[i] + speed[j]) / 2); }
  return { lateral, curv, psi, vc, vb, speed, brake, accel, ds, time };
}

/** All lines of a circuit: [race, left corridor, right corridor], cached per track. */
export function getLines(track) {
  let L = cache.get(track); if (L) return L;
  const N = track.N, F = () => new Float32Array(N), lo = F(), hi = F();
  const lim = (i, side) => track.half[i] - 1.02 + 0.55 * Math.min(1, (side > 0 ? track.kerbR[i] : track.kerbL[i]) / 1.2);
  for (let i = 0; i < N; i++) { lo[i] = -lim(i, -1); hi[i] = lim(i, 1); }
  const race = profileOf(track, solve(track, lo, hi));
  const lh = F(), rl = F(); for (let i = 0; i < N; i++) { lh[i] = -1.45; rl[i] = 1.45; lo[i] = Math.max(lo[i], -track.half[i] + 1.15); hi[i] = Math.min(hi[i], track.half[i] - 1.15); }
  const left = profileOf(track, solve(track, lo, lh)), right = profileOf(track, solve(track, rl, hi));
  // braking points, corner by corner, and which side is the inside of the next corner
  const inside = new Int8Array(N), toBrake = F(), turnIn = F(); let ins = 0, bd = 0, td = 0;
  for (let q = 0; q < 2 * N; q++) { const i = (2 * N - 1 - q) % N; if (Math.abs(track.curv[i]) > 0.006) { ins = track.curv[i] > 0 ? -1 : 1; td = 0; } else td += 2; if (race.brake[i] > 0.25) bd = 0; else bd += 2; inside[i] = ins; toBrake[i] = bd; turnIn[i] = td; }
  L = { race, left, right, inside, toBrake, turnIn, N }; cache.set(track, L); return L;
}
/** The same three lines driven by someone less brave: corner speeds times `corner`, braking at `brake` of what the car could do. */
export function easedSpeeds(track, corner, brake) {
  const L = getLines(track), N = track.N, key = `${corner.toFixed(3)}/${brake.toFixed(3)}`; L.eased ||= new Map(); let E = L.eased.get(key); if (E) return E;
  E = ['race', 'left', 'right'].reduce((o, name) => {
    const p = L[name], vb = new Float32Array(N), cap = (i) => (p.vc[i] > 104 ? 105 : Math.min(105, p.vc[i] * corner)); for (let i = 0; i < N; i++) vb[i] = cap(i);
    for (let q = 0; q < 2 * N; q++) { const i = (2 * N - 1 - q) % N, v = vb[(i + 1) % N], e = envelope(v), u = Math.min(1, v * v * Math.abs(p.curv[i]) / Math.max(4, e.lat * corner * corner)); vb[i] = Math.min(cap(i), Math.sqrt(v * v + 2 * Math.max(1.5, ((e.brake - e.drag) * 0.93 * Math.min(1, Math.sqrt(1 - u * u) + 0.06) + track.ty[i] * 9.81) * brake + e.drag * 0.9) * p.ds[i])); }
    o[name] = vb; return o;
  }, {});
  L.eased.set(key, E); return E;
}
/** Public racing line: typed arrays of length track.N. brake is 0..1; time is the ideal lap in seconds. */
export function getRacingLine(track) { const r = getLines(track).race; return { lateral: r.lateral, speed: r.speed, brake: r.brake, curv: r.curv, accel: r.accel, time: r.time }; }
