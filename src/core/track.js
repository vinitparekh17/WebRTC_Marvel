// Costa Halcyon: the single source of truth for circuit geometry. Pure maths, runs in Node too.
// Metres, Y up. lateral > 0 is to the RIGHT of travel. s is arc length from the start line.
import { fbm, clamp, lerp, smoothstep } from './noise.js';

// Corner vertices: x, z, elevation, road width, corner radius. Straights join them; arcs round them off.
const V = [
  [592, 318, 9, 14.5, 26], [556, 150, 17, 13, 60], [655, 40, 25, 13, 48], [615, -165, 36, 13, 120], [450, -292, 43, 13, 62],
  [246, -225, 40, 13, 30], [292, -30, 31, 13, 38], [118, 62, 26, 13, 62], [-28, -62, 32, 13, 60], [-14, -262, 43, 13, 55],
  [-178, -356, 50, 13, 80], [-408, -290, 48, 13, 42], [-362, -62, 35, 13, 85], [-486, 44, 27, 13, 75], [-726, 74, 14, 13.5, 24], [-636, 326, 8, 14.5, 44],
];
const START = [60, 325, 7, 15];
export const SEA_LEVEL = 0;
const STEP = 2;

export function createTrack() {
  const raw = [START.slice()], vn = V.length;
  const line = (b) => { const a = raw[raw.length - 1], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3)); for (let k = 1; k <= n; k++) { const u = k / n, e = u * u * (3 - 2 * u); raw.push([lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], e), lerp(a[3], b[3], u)]); } };
  for (let i = 0; i < vn; i++) {
    const v = V[i], p = i ? V[i - 1] : START, q = i < vn - 1 ? V[i + 1] : START;
    let ax = p[0] - v[0], az = p[1] - v[1], bx = q[0] - v[0], bz = q[1] - v[1]; const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz); ax /= la; az /= la; bx /= lb; bz /= lb;
    const inner = Math.acos(clamp(ax * bx + az * bz, -1, 1)), T = v[4] / Math.tan(inner / 2), D = v[4] / Math.sin(inner / 2), mx = ax + bx, mz = az + bz, ml = Math.hypot(mx, mz), cx = v[0] + (mx / ml) * D, cz = v[1] + (mz / ml) * D;
    line([v[0] + ax * T, v[1] + az * T, v[2], v[3]]);
    const a0 = Math.atan2(v[1] + az * T - cz, v[0] + ax * T - cx); let da = Math.atan2(v[1] + bz * T - cz, v[0] + bx * T - cx) - a0; da = Math.atan2(Math.sin(da), Math.cos(da));
    const n = Math.ceil(Math.abs(da) * v[4] / 1.5); for (let k = 1; k <= n; k++) { const g = a0 + da * k / n; raw.push([cx + Math.cos(g) * v[4], cz + Math.sin(g) * v[4], v[2], v[3]]); }
  }
  line(START); raw.pop();
  let len = 0; const cum = [0];
  for (let i = 0; i < raw.length; i++) { const a = raw[i], b = raw[(i + 1) % raw.length]; len += Math.hypot(b[0] - a[0], b[1] - a[1]); cum.push(len); }
  const N = Math.round(len / STEP);
  let P = [];
  for (let i = 0, j = 0; i < N; i++) { const s = (i / N) * len; while (cum[j + 1] < s) j++; const t = (s - cum[j]) / (cum[j + 1] - cum[j]), a = raw[j], b = raw[(j + 1) % raw.length]; P.push(a.map((v, c) => lerp(v, b[c], t))); }
  for (let it = 0; it < 40; it++) P = P.map((p, i) => { const a = P[(i + N - 1) % N], b = P[(i + 1) % N]; return p.map((v, c) => v * 0.5 + (a[c] + b[c]) * 0.25); });
  for (let it = 0; it < 900; it++) { const Y = P.map((p) => p[2]); for (let i = 0; i < N; i++) P[i][2] = Y[i] * 0.5 + (Y[(i + N - 1) % N] + Y[(i + 1) % N]) * 0.25; }
  const F = () => new Float32Array(N);
  const t = { N, x: F(), y: F(), z: F(), tx: F(), ty: F(), tz: F(), rx: F(), rz: F(), s: F(), half: F(), curv: F(), bank: F(), kerbL: F(), kerbR: F(), wallL: F(), wallR: F(), gravelL: F(), gravelR: F() };
  let L = 0;
  for (let i = 0; i < N; i++) { const p = P[i], b = P[(i + 1) % N]; t.x[i] = p[0]; t.z[i] = p[1]; t.y[i] = p[2]; t.half[i] = p[3] / 2; t.s[i] = L; L += Math.hypot(b[0] - p[0], b[1] - p[1]); }
  t.length = L; for (let i = 0; i < N; i++) t.s[i] = (i / N) * L; // s is uniform in sample index, so at(), point() and project() agree exactly
  for (let i = 0; i < N; i++) {
    const a = (i + N - 1) % N, b = (i + 1) % N, dx = t.x[b] - t.x[a], dy = t.y[b] - t.y[a], dz = t.z[b] - t.z[a], h = Math.hypot(dx, dz), q = Math.hypot(h, dy);
    t.tx[i] = dx / q; t.ty[i] = dy / q; t.tz[i] = dz / q; t.rx[i] = -dz / h; t.rz[i] = dx / h;
  }
  const smooth = (arr, k) => { let A = Float32Array.from(arr); for (let it = 0; it < k; it++) { const B = A.slice(); for (let i = 0; i < N; i++) A[i] = B[i] * 0.5 + (B[(i + N - 1) % N] + B[(i + 1) % N]) * 0.25; } return A; };
  for (let i = 0; i < N; i++) { const a = (i + N - 1) % N, b = (i + 1) % N; t.curv[i] = -(t.tx[a] * t.tz[b] - t.tz[a] * t.tx[b]) / (2 * STEP); } // curv > 0 = LEFT turn
  t.curv = smooth(t.curv, 12);
  t.bank = smooth(t.curv.map((c) => clamp(c * 5, -0.07, 0.07)), 60); // slope: dy per metre of lateral; left turn raises the right side
  for (let i = 0; i < N; i++) {
    let near = 0; for (let k = -14; k <= 14; k++) { const c = t.curv[(i + k + N) % N]; if (Math.abs(c) > Math.abs(near)) near = c; }
    const w = smoothstep(0.0045, 0.009, Math.abs(near)) * 1.5;
    t.kerbL[i] = w; t.kerbR[i] = w;
    const main = t.z[i] > 312 && t.x[i] > -420 && t.x[i] < 420;
    const outer = smoothstep(0.006, 0.016, Math.abs(near)) * 17;
    t.wallL[i] = t.half[i] + (main ? 3.5 : 7 + (near < 0 ? outer : 2));
    t.wallR[i] = t.half[i] + (main ? 5 : 7 + (near > 0 ? outer : 2));
  }
  t.kerbL = smooth(t.kerbL, 4); t.kerbR = smooth(t.kerbR, 4); t.wallL = smooth(t.wallL, 40); t.wallR = smooth(t.wallR, 40);
  // gravel band width between the 3 m run-off verge and the wall, only where there is room for it
  for (let i = 0; i < N; i++) { t.gravelL[i] = Math.max(0, t.wallL[i] - t.half[i] - 13); t.gravelR[i] = Math.max(0, t.wallR[i] - t.half[i] - 13); }

  const CELL = 20, grid = new Map(), key = (a, b) => a * 10007 + b;
  for (let i = 0; i < N; i++) { const k = key(Math.floor(t.x[i] / CELL), Math.floor(t.z[i] / CELL)); (grid.get(k) || grid.set(k, []).get(k)).push(i); }
  const d2 = (i, x, z) => (t.x[i] - x) ** 2 + (t.z[i] - z) ** 2;
  const nearest = (x, z, hint = -1) => {
    let best = -1, bd = Infinity;
    if (hint >= 0) { for (let k = -12; k <= 12; k++) { const i = (hint + k + N) % N, d = d2(i, x, z); if (d < bd) { bd = d; best = i; } } if (bd < 40 * 40) return best; }
    best = -1; bd = Infinity; const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let r = 0; r <= 8; r++) { for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue; const g = grid.get(key(cx + a, cz + b)); if (g) for (const i of g) { const d = d2(i, x, z); if (d < bd) { bd = d; best = i; } } } if (best >= 0 && bd < (r * CELL) ** 2) return best; }
    if (best < 0) for (let i = 0; i < N; i += 4) { const d = d2(i, x, z); if (d < bd) { bd = d; best = i; } }
    return best;
  };
  /** Project a world point: {i, f, s, lateral, dist}. Pass the previous i as hint for moving objects. */
  t.project = (x, z, hint = -1) => {
    let i = nearest(x, z, hint); const j = (i + 1) % N, h = (i + N - 1) % N;
    let f = ((x - t.x[i]) * (t.x[j] - t.x[i]) + (z - t.z[i]) * (t.z[j] - t.z[i])) / Math.max(1e-6, d2(j, t.x[i], t.z[i]));
    if (f < 0) { f = clamp(1 + ((x - t.x[i]) * (t.x[i] - t.x[h]) + (z - t.z[i]) * (t.z[i] - t.z[h])) / Math.max(1e-6, d2(h, t.x[i], t.z[i])), 0, 1); i = h; } else f = clamp(f, 0, 1);
    const k = (i + 1) % N, rx = lerp(t.rx[i], t.rx[k], f), rz = lerp(t.rz[i], t.rz[k], f), px = lerp(t.x[i], t.x[k], f), pz = lerp(t.z[i], t.z[k], f);
    return { i, f, s: (((i + f) / N) * L) % L, lateral: (x - px) * rx + (z - pz) * rz, dist: Math.hypot(x - px, z - pz) };
  };
  const at = (arr, i, f) => lerp(arr[i], arr[(i + 1) % N], f);
  t.at = (arr, s) => { s = ((s % L) + L) % L; const q = (s / L) * N, i = Math.floor(q) % N; return at(arr, i, q - Math.floor(q)); };
  /** World point + frame at arc length s and lateral offset. */
  t.point = (s, lateral = 0, out = {}) => { const rx = t.at(t.rx, s), rz = t.at(t.rz, s); out.x = t.at(t.x, s) + rx * lateral; out.z = t.at(t.z, s) + rz * lateral; out.y = profile(s, lateral); out.rx = rx; out.rz = rz; out.tx = t.at(t.tx, s); out.ty = t.at(t.ty, s); out.tz = t.at(t.tz, s); out.yaw = Math.atan2(out.tx, out.tz); return out; };
  // Cross-section inside the walls: banked road, raised kerb, gently falling verge.
  const profile = (s, lat) => {
    const half = t.at(t.half, s), a = Math.abs(lat), y = t.at(t.y, s) + t.at(t.bank, s) * clamp(lat, -half - 2, half + 2);
    const kw = t.at(lat > 0 ? t.kerbR : t.kerbL, s);
    if (a <= half) return y - 0.012 * a; // crown
    let h = -0.012 * half; const e = a - half;
    if (kw > 0.2 && e < kw) h += 0.05 * Math.sin(Math.min(1, e / kw) * Math.PI) ;
    return y + h - 0.03 * Math.max(0, e - kw);
  };
  t.profile = profile;
  const natural = (x, z) => { // landscape before the circuit was cut into it
    const inland = smoothstep(430, -500, z);
    let h = 3 + inland * 55 + fbm(x * 0.0035, z * 0.0035, 5) * (14 + inland * 50);
    const far = Math.max(0, Math.hypot(x, z + 40) - 750); if (z < 300) h += smoothstep(0, 1500, far) * smoothstep(350, -350, z) * (230 + 330 * Math.abs(fbm(x * 0.0011 + 4, z * 0.0011, 6)));
    const coast = 385 + fbm(x * 0.004, 7.7, 3) * 34; // beach line, sea to the south
    return lerp(h, -14, smoothstep(coast - 30, coast + 70, z));
  };
  t.naturalHeight = natural;
  /** Ground height anywhere (road, kerb, verge or landscape). Terrain meshes MUST use this. */
  t.groundHeight = (x, z, hint = -1) => {
    const p = t.project(x, z, hint), wall = p.lateral > 0 ? at(t.wallR, p.i, p.f) : at(t.wallL, p.i, p.f);
    if (p.dist <= wall + 2) return profile(p.s, p.lateral);
    return lerp(profile(p.s, Math.sign(p.lateral) * (wall + 2)), natural(x, z), smoothstep(wall + 2, wall + 70, p.dist));
  };
  /** Surface under a wheel. Writes and returns out: {y,nx,ny,nz,type,i,s,lateral}. type: asphalt|kerb|grass|gravel|runoff */
  t.surfaceAt = (x, z, hint = -1, out = {}) => {
    const p = t.project(x, z, hint), a = Math.abs(p.lateral), half = at(t.half, p.i, p.f), kw = at(p.lateral > 0 ? t.kerbR : t.kerbL, p.i, p.f), gw = at(p.lateral > 0 ? t.gravelR : t.gravelL, p.i, p.f), wall = at(p.lateral > 0 ? t.wallR : t.wallL, p.i, p.f);
    out.i = p.i; out.s = p.s; out.lateral = p.lateral; out.y = p.dist <= wall + 2 ? profile(p.s, p.lateral) : t.groundHeight(x, z, p.i);
    const e = 0.4, gx = (t.groundHeight(x + e, z, p.i) - t.groundHeight(x - e, z, p.i)) / (2 * e), gz = (t.groundHeight(x, z + e, p.i) - t.groundHeight(x, z - e, p.i)) / (2 * e), q = Math.hypot(gx, 1, gz);
    out.nx = -gx / q; out.ny = 1 / q; out.nz = -gz / q;
    const ed = a - half; out.type = ed <= 0 ? 'asphalt' : ed < kw ? 'kerb' : t.z[p.i] > 312 && Math.abs(t.x[p.i]) < 420 ? 'runoff' : ed > kw + 4 && gw > 1 && a < wall - 2 ? 'gravel' : 'grass';
    return out;
  };
  /** Grid slot pose for position 0..n. Two staggered columns behind the line. */
  t.gridSlot = (k) => t.point(L - 10 - k * 8, k % 2 ? 3.2 : -3.2);
  return t;
}
