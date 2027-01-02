import { rng } from '../core/noise.js';
import { getTvStations } from '../render/tvcams.js';
// Where the big trackside structures stand. Pure maths (Node safe), so world/ can keep trees out of them:
//   import { reservedAt } from '../track/layout.js';  if (reservedAt(track, x, z, margin)) skip;
// s0/s1 in metres from the start line (may be negative), side -1 = left, +1 = right, o0/o1 = distance outside the wall.
export const PIT = { s0: -287, s1: -7, side: -1, lane0: 1.2, lane1: 15, depth: 14, bay: 7 };
export const STANDS = [
  { id: 'main', s: -108, side: 1, o: 3.5, len: 168, rows: 22, roof: true, accent: '#0e6f78' },
  { id: 'marina', s: 118, side: 1, o: 4, len: 90, rows: 15, roof: false, accent: '#c8452a' },
  { id: 'north', s: 142, side: -1, o: 4, len: 126, rows: 20, roof: true, accent: '#0e6f78' },
  { id: 'turn1', s: 566, side: 1, o: 4, len: 84, rows: 20, roof: true, accent: '#c8452a' },
  { id: 'hairpin', s: 1424, side: 1, o: 4, len: 70, rows: 16, roof: false, accent: '#0e6f78' },
  { id: 'esses', s: 2826, side: -1, o: 4, len: 90, rows: 18, roof: true, accent: '#c8452a' },
];
export const ROW = { tread: 0.86, rise: 0.46, base: 1.9 }; // stand rake
export const BRIDGES = [{ s: 3092, kind: 'foot' }, { s: 1334, kind: 'arch' }, { s: 2120, kind: 'foot' }, { s: 300, kind: 'arch' }];
export const GANTRY_S = 9;

/** Oriented footprint of a stand: centre of its front edge, unit vectors along (direction of travel) and out (away from the road). */
export function standFrame(t, d) {
  const s = ((d.s % t.length) + t.length) % t.length, wall = (q) => t.at(d.side > 0 ? t.wallR : t.wallL, q);
  const p = t.point(s, 0), h = Math.hypot(p.tx, p.tz), ax = p.tx / h, az = p.tz / h, ox = p.rx * d.side, oz = p.rz * d.side;
  let o = 0; // push out until every part of the front edge clears the wall
  for (let push = 0; push < 60; push += 0.5) {
    o = wall(s) + d.o + push; let ok = true;
    for (let a = -d.len / 2; a <= d.len / 2 && ok; a += 3) for (const b of [0, 8]) { const x = p.x + ox * (o + b) + ax * a, z = p.z + oz * (o + b) + az * a, q = t.project(x, z), w = t.at(q.lateral > 0 ? t.wallR : t.wallL, q.s); if (q.dist < w + 3) ok = false; }
    if (ok) break;
  }
  return { x: p.x + ox * o, z: p.z + oz * o, ax, az, ox, oz, len: d.len, depth: d.rows * ROW.tread + 5, y: t.at(t.y, s) };
}
/* ---- solid props and camera sight lines ---- */
const boxes = new WeakMap(), rays = new WeakMap();
/** Every solid prop beside the road: [{ name, x, y, z (centre), ax, az (unit vector along), h: [half along, half height, half outward], min: [x,y,z], max: [x,y,z] }]. Complete once createTrackVisuals has run. */
export const propBoxes = (t) => { if (!boxes.has(t)) boxes.set(t, []); return boxes.get(t); };
/** Box standing at lap position s, from `o` to `o + dep` outside the wall on side sd, between heights y0 and y1 above the ground there. */
export function propBox(t, name, s, sd, len, dep, o, y0, y1) { const q = ((s % t.length) + t.length) % t.length, w = t.at(sd > 0 ? t.wallR : t.wallL, q), p = t.point(q, sd * (w + o + dep / 2)), l = Math.hypot(p.tx, p.tz), ax = p.tx / l, az = p.tz / l, gy = Math.max(p.y, t.groundHeight(p.x, p.z)), ex = Math.abs(ax) * len / 2 + Math.abs(az) * dep / 2, ez = Math.abs(az) * len / 2 + Math.abs(ax) * dep / 2; return { name, x: p.x, y: gy + (y0 + y1) / 2, z: p.z, ax, az, h: [len / 2, (y1 - y0) / 2, dep / 2], min: [p.x - ex, gy + y0, p.z - ez], max: [p.x + ex, gy + y1, p.z + ez] }; }
export const addProp = (t, b) => { propBoxes(t).push(b); return b; };
/** Does the segment p→q ([x,y,z]) pass within `pad` metres of the box? */
export function segmentHits(b, p, q, pad = 0) { let t0 = 0, t1 = 1; const dx = p[0] - b.x, dy = p[1] - b.y, dz = p[2] - b.z, ex = q[0] - p[0], ey = q[1] - p[1], ez = q[2] - p[2], P = [dx * b.ax + dz * b.az, dy, -dx * b.az + dz * b.ax], E = [ex * b.ax + ez * b.az, ey, -ex * b.az + ez * b.ax]; for (let i = 0; i < 3; i++) { const h = b.h[i] + pad; if (Math.abs(E[i]) < 1e-9) { if (Math.abs(P[i]) > h) return false; continue; } let a = (-h - P[i]) / E[i], c = (h - P[i]) / E[i]; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) return false; } return true; }
/** True when the box would stand between one of the trackside cameras and the cars it films (220 m before it to 30 m after it). */
export function blocksCamera(t, b, pad = 0.35) { if (!rays.has(t)) { const R = []; for (const c of getTvStations(t)) for (let d = -222; d <= 30; d += 6) for (const u of [-0.75, 0, 0.75]) { const k = ((c.s + d) % t.length + t.length) % t.length, p = t.point(k, u * t.at(t.half, k)); R.push([[c.pos.x, c.pos.y, c.pos.z], [p.x, p.y + 0.45, p.z]]); } rays.set(t, R); }
  for (const [p, q] of rays.get(t)) { if (Math.min(p[0], q[0]) > b.max[0] + pad || Math.max(p[0], q[0]) < b.min[0] - pad || Math.min(p[2], q[2]) > b.max[2] + pad || Math.max(p[2], q[2]) < b.min[2] - pad) continue; if (segmentHits(b, p, q, pad)) return true; } return false; }
const TALL = { photo: 1.95, marshal: 1.95, van: 2.4, medical: 2.7, pickup: 2.0, tractor: 2.9, truck: 5.6, cabin: 3.1, tents: 3.7, tyres: 1.05, cones: 1.1, toilets: 2.4, light: 8, bank: 2.5 };
// Trackside life: [length along the wall, depth, smallest offset outside it]. Built in trackside.js; reserved here.
const KINDS = { photo: [5, 1.6, 3.0], marshal: [5, 1.6, 3.0], van: [7, 2.4, 3.2], medical: [7, 2.4, 3.2], pickup: [7.5, 2.4, 3.2], tractor: [8, 2.6, 3.2], truck: [11, 3, 3.6], cabin: [7, 3, 3.4], tents: [10, 5, 3.4], tyres: [6, 1.4, 3.0], cones: [7, 1.6, 3.0], toilets: [6, 1.8, 3.4], light: [4, 2, 3.2], bank: [28, 10, 3.4] };
let plan = null;
/** [{s, sd, kind, len, dep, o, box, blocked}] around the lap (blocked: in the way of a trackside camera, so left as empty ground), away from the start straight, stands and bridges, on ground flat enough to park on. */
export function tracksidePlan(t) {
  if (plan && plan.t === t) return plan.list; const R = rng(515), L = t.length, list = []; plan = { t, list }; const near = (a, b, r) => { let q = Math.abs(((a % L) + L) % L - ((b % L) + L) % L); q = Math.min(q, L - q); return q < r; };
  const small = ['photo', 'marshal', 'photo', 'marshal', 'tyres', 'cones'], big = ['van', 'pickup', 'tractor', 'medical', 'truck', 'cabin', 'tents', 'toilets', 'light', 'pickup', 'van', 'truck', 'cabin', 'tents', 'toilets'];
  for (const sd of [-1, 1]) { let s = 30 + R() * 20, last = '', lastBank = -500; while (s < L - 20) {
    let cv = 0; for (let q = -40; q <= 40; q += 8) { const c = t.at(t.curv, s + q); if (Math.abs(c) > Math.abs(cv)) cv = c; } const outer = Math.abs(cv) > 0.006 && (cv > 0 ? 1 : -1) === sd; let ok = false;
    for (let k = 0; k < 5 && !ok; k++) { const r = R(), kind = k === 0 && s - lastBank > 430 && (outer || R() < 0.35) ? 'bank' : r < 0.42 ? small[Math.floor(R() * small.length)] : big[Math.floor(R() * big.length)]; if (kind === last) continue; const [len, dep, o] = KINDS[kind], at = s + len / 2, w = t.at(sd > 0 ? t.wallR : t.wallL, at), lo = kind === 'bank' ? 3.4 : o;
      const P = (a, e) => t.point(at + a, sd * (w + e)), c = P(0, 0); if (c.z > 312 && Math.abs(c.x) < 430) break; if (STANDS.some((d) => d.side === sd && near(d.s, at, d.len / 2 + 9 + len / 2)) || BRIDGES.some((d) => near(d.s, at, 9 + len / 2))) continue;
      let got = null; for (const ex of [0, 5, 10, 16]) { const o1 = lo + ex; let hi = -1e9, mn = 1e9, clear = true; for (const a of [-len / 2, 0, len / 2]) for (const e of [o1, o1 + dep]) { const p = P(a, e), q = t.project(p.x, p.z), y = t.groundHeight(p.x, p.z); hi = Math.max(hi, y); mn = Math.min(mn, y); if (q.dist < t.at(q.lateral > 0 ? t.wallR : t.wallL, q.s) + lo - 0.7) clear = false; }
        if (!clear || mn < 1.2 || hi - mn > (kind === 'bank' ? 6.5 : small.includes(kind) ? 1.6 : 1.1)) { if (ex) continue; break; } const box = propBox(t, kind, at, sd, len, dep, o1, 0, TALL[kind]), it = { s: ((at % L) + L) % L, sd, kind, len, dep, o: o1, box, blocked: blocksCamera(t, box) }; if (!got || !it.blocked) got = it; if (!it.blocked) break; } // in the way of a camera: try further back before giving the place up
      if (!got) continue; list.push(got); last = kind; if (kind === 'bank') lastBank = s; s += len; ok = true; }
    s += ok ? 12 + R() * (outer ? 18 : 44) : 12; } }
  return list;
}
let cache = null;
export function reservedAt(t, x, z, margin = 3) {
  if (!cache || cache.t !== t) cache = { t, f: STANDS.map((d) => standFrame(t, d)) };
  for (const f of cache.f) { const dx = x - f.x, dz = z - f.z, a = dx * f.ax + dz * f.az, o = dx * f.ox + dz * f.oz; if (Math.abs(a) < f.len / 2 + 4 + margin && o > -4 - margin && o < f.depth + margin) return true; }
  for (const d of tracksidePlan(t)) { const f = (d.f ||= (() => { const w = t.at(d.sd > 0 ? t.wallR : t.wallL, d.s), p = t.point(d.s, d.sd * (w + d.o)), h = Math.hypot(p.tx, p.tz); return [p.x, p.z, p.tx / h, p.tz / h, p.rx * d.sd, p.rz * d.sd]; })()), dx = x - f[0], dz = z - f[1]; if (dx * dx + dz * dz > 1600) continue; const a = dx * f[2] + dz * f[3], o = dx * f[4] + dz * f[5]; if (Math.abs(a) < d.len / 2 + 0.8 + margin * 0.5 && o > -2 && o < d.dep + 0.8 + margin * 0.5) return true; }
  if (z < 316 && z > 277 - margin && x > -285 - margin && x < 122 + margin) return true; // pit complex, on the straight that runs along +X
  const q = t.project(x, z), wall = t.at(q.lateral > 0 ? t.wallR : t.wallL, q.s);
  if (q.dist < wall + 4.5 + margin) return true; // fences, hoardings, service road
  for (const b of BRIDGES) if (Math.abs(q.s - b.s) < 6 + margin && q.dist < wall + 10 + margin) return true;
  return false;
}
