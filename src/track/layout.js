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
let cache = null;
export function reservedAt(t, x, z, margin = 3) {
  if (!cache || cache.t !== t) cache = { t, f: STANDS.map((d) => standFrame(t, d)) };
  for (const f of cache.f) { const dx = x - f.x, dz = z - f.z, a = dx * f.ax + dz * f.az, o = dx * f.ox + dz * f.oz; if (Math.abs(a) < f.len / 2 + 4 + margin && o > -4 - margin && o < f.depth + margin) return true; }
  if (z < 316 && z > 277 - margin && x > -285 - margin && x < 122 + margin) return true; // pit complex, on the straight that runs along +X
  const q = t.project(x, z), wall = t.at(q.lateral > 0 ? t.wallR : t.wallL, q.s);
  if (q.dist < wall + 4.5 + margin) return true; // fences, hoardings, service road
  for (const b of BRIDGES) if (Math.abs(q.s - b.s) < 6 + margin && q.dist < wall + 10 + margin) return true;
  return false;
}
