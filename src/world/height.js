// World height field: circuit cut-and-fill near the walls, rolling hills around it, and a fluvially eroded range beyond.
import { rng, fbm, noise2, clamp, lerp, smoothstep } from '../core/noise.js';

export const MAP = { size: 12288, x0: -6144, z0: -7900, n: 512 }; // far height map footprint
export const HARBOUR = { x0: 268, x1: 640, quayN: 376, quayS: 397, top: 2.3, bed: -6 };
export const TOWN = { x: 925, z: 215, r: 270, h: 66 };

/** Waterline z at a given x (sea is to the south). Straight-ish beach at the circuit, capes and bays further out. */
const coastZ = (x) => {
  const near = 385 + fbm(x * 0.004, 7.7, 3) * 34, g = (c, w, h) => h * Math.exp(-(((x - c) / w) ** 2));
  const capes = g(1900, 480, 900) + g(3300, 600, 500) + g(5400, 1100, 2700) + g(-2250, 560, 1250) + g(-3700, 500, 500) + g(-5700, 1000, 2600);
  return near + capes * smoothstep(900, 1700, Math.abs(x));
};
const ISLANDS = [[1150, 3250, 560, 210], [-900, 4050, 800, 260], [2650, 3900, 420, 150]]; // x, z, radius, height
const landAt = (x, z) => coastZ(x) - z + (fbm(x * 0.0016 + 3, z * 0.0016 - 8, 5) * 420 + fbm(x * 0.006, z * 0.006, 3) * 60) * smoothstep(1200, 2300, Math.hypot(x, Math.min(0, z)));

/** Stream-power erosion (implicit, O(n) per step) with a talus limit: gives dendritic valleys and sharp ridges. */
function erode(h, U, fixed, KF, n, cell, steps, dt, K, talus) {
  const N = n * n, rcv = new Int32Array(N), len = new Float32Array(N), cnt = new Int32Array(N + 1), don = new Int32Array(N), ord = new Int32Array(N), area = new Float32Array(N), stack = new Int32Array(N);
  const off = [-1, 1, -n, n, -n - 1, -n + 1, n - 1, n + 1], dl = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2];
  for (let it = 0; it < steps; it++) {
    cnt.fill(0);
    for (let i = 0; i < N; i++) {
      rcv[i] = i; len[i] = 1; const cx = i % n, cz = (i / n) | 0; if (fixed[i] || cx === 0 || cz === 0 || cx === n - 1 || cz === n - 1) continue;
      let best = 0; for (let k = 0; k < 8; k++) { const s = (h[i] - h[i + off[k]]) / dl[k] * (0.86 + 0.28 * RND[(i * 7 + k * 131 + it * 977) & 4095]); if (h[i + off[k]] >= h[i]) continue; if (s > best) { best = s; rcv[i] = i + off[k]; len[i] = dl[k] * cell; } }
    }
    for (let i = 0; i < N; i++) if (rcv[i] !== i) cnt[rcv[i] + 1]++;
    for (let i = 0; i < N; i++) cnt[i + 1] += cnt[i];
    const pos = cnt.slice(); for (let i = 0; i < N; i++) if (rcv[i] !== i) don[pos[rcv[i]]++] = i;
    let m = 0; for (let i = 0; i < N; i++) if (rcv[i] === i) { let sp = 0; stack[sp++] = i; while (sp) { const j = stack[--sp]; ord[m++] = j; for (let k = cnt[j]; k < cnt[j + 1]; k++) stack[sp++] = don[k]; } }
    area.fill(cell * cell); for (let k = m - 1; k >= 0; k--) { const i = ord[k]; if (rcv[i] !== i) area[rcv[i]] += area[i]; }
    for (let k = 0; k < m; k++) {
      const i = ord[k]; if (fixed[i]) continue; const r = rcv[i]; h[i] += U[i] * dt; if (r === i) continue;
      const f = K * KF[i] * dt * Math.pow(area[i], 0.45) / len[i]; h[i] = Math.min((h[i] + f * h[r]) / (1 + f), h[r] + talus * len[i]);
    }
    for (let z = 1; z < n - 1; z++) for (let x = 1; x < n - 1; x++) { const i = z * n + x; if (!fixed[i]) h[i] += ((h[i - 1] + h[i + 1] + h[i - n] + h[i + n]) * 0.25 - h[i]) * 0.045; }
  }
  return area;
}

const RND = (() => { const r = rng(71), a = new Float32Array(4096); for (let i = 0; i < 4096; i++) a[i] = r(); return a; })();
function farMap(track) {
  let n = 128, h, U, fixed, KF; const wx = (i) => MAP.x0 + (i + 0.5) * MAP.size / n, wz = (i) => MAP.z0 + (i + 0.5) * MAP.size / n;
  const step = (m, steps, K, talus) => { const prev = h; n = m; setup(prev); return erode(h, U, fixed, KF, n, MAP.size / n, steps, 26, K, talus); };
  const setup = (prev) => {
    h = new Float32Array(n * n); U = new Float32Array(n * n); fixed = new Uint8Array(n * n); KF = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, x = wx(i), z = wz(j); let land = landAt(x, z), isl = 0;
      for (const [ix, iz, r, ht] of ISLANDS) { const d = Math.hypot((x - ix) * 0.75, z - iz) / r + fbm(x * 0.003, z * 0.003, 4) * 0.7; if (d < 1) { isl = Math.max(isl, (1 - d) * ht); land = Math.max(land, (1 - d) * r); } }
      const rn = Math.hypot(x * 0.8, z + 40);
      if (rn < 560 && z < 420) { h[k] = track.naturalHeight(x, z); fixed[k] = 1; continue; }
      if (land <= 0) { h[k] = Math.max(-40, land * 0.12 - 1); fixed[k] = 1; continue; }
      KF[k] = (isl ? 0.35 : 0.05 + 0.95 * smoothstep(650, 1900, rn)) * (0.8 + 0.4 * RND[(i * 31 + j * 1777) & 4095]);
      const range = smoothstep(750, 2300, rn + fbm(x * 0.0007, z * 0.0007 + 5, 3) * 900), mass = 0.35 + 0.95 * smoothstep(-0.35, 0.45, fbm(x * 0.00042 + 9.1, z * 0.00042 - 3.3, 3));
      U[k] = isl ? 0.3 : ((0.05 + range * mass * 1.0) * smoothstep(-60, 1000, land) + 0.05) * (0.15 + 0.85 * smoothstep(800, 1700, rn));
      if (prev) { const u = clamp((i + 0.5) / 2 - 0.5, 0, n / 2 - 1.001), v = clamp((j + 0.5) / 2 - 0.5, 0, n / 2 - 1.001), a = u | 0, b = v | 0, m = n / 2; h[k] = lerp(lerp(prev[b * m + a], prev[b * m + a + 1], u - a), lerp(prev[(b + 1) * m + a], prev[(b + 1) * m + a + 1], u - a), v - b) + noise2(x * 0.021, z * 0.021) * 1.2; } else { const nat = rn < 1800 && z < 330 ? Math.min(track.naturalHeight(x, z), 95 + fbm(x * 0.002, z * 0.002, 3) * 60) : 0, base = 4 + 70 * smoothstep(60, 900, land) + Math.max(0, land - 900) * 0.05 + fbm(x * 0.0022, z * 0.0022, 5) * 60 * smoothstep(0, 700, land); h[k] = isl ? 2 + isl * 0.5 : lerp(nat, base, z < 330 ? smoothstep(700, 1700, rn) : 1); }
    }
  };
  step(128, 170, 0.027, 0.7); step(256, 50, 0.03, 0.8); const area = step(512, 12, 0.033, 0.95);
  for (let i = 0; i < h.length; i++) if (!fixed[i] && h[i] < 2.5) h[i] = 2.5;
  for (let i = 0; i < h.length; i++) if (h[i] > 300) h[i] = 300 + 1100 * (1 - Math.exp(-(h[i] - 300) / 1100)); // soft ceiling
  return { h, area };
}

export function createField(track) {
  const far = farMap(track), FN = MAP.n, FC = MAP.size / FN;
  const cubic = (p0, p1, p2, p3, t) => p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  const farAt = (x, z) => {
    const u = clamp((x - MAP.x0) / FC - 0.5, 1, FN - 3), v = clamp((z - MAP.z0) / FC - 0.5, 1, FN - 3), i = u | 0, j = v | 0, a = u - i, b = v - j, h = far.h;
    const row = (k) => { const o = (j + k) * FN + i; return cubic(h[o - 1], h[o], h[o + 1], h[o + 2], a); };
    return cubic(row(-1), row(0), row(1), row(2), b);
  };
  // Raster of distance beyond the wall and a smooth blend of wall-foot heights (avoids creases where two parts of the lap meet).
  const C = 4, RX0 = -880, RZ0 = -520, RW = 430, RH = 250, F = new Float32Array(RW * RH).fill(999), E = new Float32Array(RW * RH), W = new Float32Array(RW * RH), R = 112;
  for (let i = 0; i < track.N; i++) {
    const x = track.x[i], z = track.z[i], s = track.s[i], hl = track.profile(s, -track.wallL[i] - 2), hr = track.profile(s, track.wallR[i] + 2);
    const a0 = Math.max(0, Math.ceil((x - R - RX0) / C)), a1 = Math.min(RW - 1, (x + R - RX0) / C), b0 = Math.max(0, Math.ceil((z - R - RZ0) / C)), b1 = Math.min(RH - 1, (z + R - RZ0) / C);
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) {
      const dx = RX0 + a * C - x, dz = RZ0 + b * C - z, d = Math.hypot(dx, dz); if (d > R) continue;
      const right = dx * track.rx[i] + dz * track.rz[i] > 0, f = d - (right ? track.wallR[i] : track.wallL[i]), k = b * RW + a, w = 1 / Math.max(1, f) ** 4 * (1 - d / R); if (f < F[k]) F[k] = f; E[k] += w * (right ? hr : hl); W[k] += w;
    }
  }
  const T = {};
  const raster = (A, x, z) => { const u = (x - RX0) / C, v = (z - RZ0) / C, i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * RW + i; return lerp(lerp(A[o], A[o + 1], a), lerp(A[o + RW], A[o + RW + 1], a), b); };
  const inR = (x, z) => x > RX0 && z > RZ0 && x < RX0 + (RW - 2) * C && z < RZ0 + (RH - 2) * C;
  /** Approximate metres beyond the barrier (negative on the circuit, 999 far away). */
  T.beyond = (x, z) => { if (!inR(x, z)) return 999; const f = raster(F, x, z); return f > 95 ? 999 : f; };
  T.beyondExact = (x, z) => { const p = track.project(x, z), i = p.i, j = (i + 1) % track.N; return p.dist - (p.lateral > 0 ? lerp(track.wallR[i], track.wallR[j], p.f) : lerp(track.wallL[i], track.wallL[j], p.f)); };
  const open = (x, z) => { // landscape without the circuit
    const r = Math.hypot(x * 0.8, z + 40), k = smoothstep(560, 800, r); let h = k < 1 ? track.naturalHeight(x, z) : 0; if (k > 0) { let q = farAt(x, z); const n = smoothstep(2600, 900, r); if (q > 1 && n > 0) q += fbm(x * 0.011, z * 0.011, 4) * 16 * n * smoothstep(1, 40, q); h = lerp(h, q, k); }
    const dt = Math.hypot(x - TOWN.x, (z - TOWN.z) * 1.15); if (dt < TOWN.r * 1.5) { const m = smoothstep(TOWN.r * 1.25, TOWN.r * 0.12, dt + fbm(x * 0.012, z * 0.012, 3) * 34); h = Math.max(h, lerp(Math.max(h, 2), TOWN.h, m * smoothstep(6, 150, coastZ(x) - z))); }
    if (z > 335 && Math.abs(x) < 1300) { const c = coastZ(x), d = c - z; const beach = d > 0 ? 0.25 + d * 0.075 : d * 0.09 - Math.max(0, -d - 40) * 0.12; const near = smoothstep(1300, 1050, Math.abs(x)) * smoothstep(335, 352, z); h = lerp(h, Math.min(h, Math.max(-22, beach)) * 0.35 + Math.max(-22, beach) * 0.65, near * smoothstep(48, 18, d)); }
    return h;
  };
  T.coastZ = coastZ;
  /** Ground height of the rendered landscape. Matches track.groundHeight at the barrier. */
  T.height = (x, z, f = T.beyond(x, z)) => {
    let h;
    if (f < 9) { const e = f < 5 ? T.beyondExact(x, z) : f, a = track.groundHeight(x, z); if (e <= 2) h = a; else h = lerp(a, raster(E, x, z) / Math.max(1e-9, raster(W, x, z)), smoothstep(2, 9, e)); if (e > 2) h = lerp(h, open(x, z), smoothstep(4, 74, e)); }
    else if (f < 74) h = lerp(raster(E, x, z) / Math.max(1e-9, raster(W, x, z)), open(x, z), smoothstep(4, 74, f)); else h = open(x, z);
    const H = HARBOUR; if (z > 352 && x > H.x0 - 60 && x < H.x1 + 60 && z < 640) { // flat apron, dredged basin
      const m = smoothstep(H.x0 - 45, H.x0 + 4, x) * smoothstep(H.x1 + 45, H.x1 - 4, x) * smoothstep(352, 370, z) * smoothstep(640, 590, z); h = lerp(h, lerp(H.top - 0.15, H.bed, smoothstep(H.quayN + 2, H.quayS - 3, z)), m); }
    return h;
  };
  T.far = far; T.farAt = farAt; T.landAt = landAt; T.track = track;
  return T;
}
