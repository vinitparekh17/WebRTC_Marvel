// Procedural surface toolkit: B-spline skins, lofted patches, tubes, ducts, blades, vertex AO.
// Everything is authored in car space (+Z forward, +X left, +Y up) in metres and merged per material channel.
import * as THREE from 'three';

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const TAU = Math.PI * 2;

/** Piecewise curve through [x, y] keys (monotone cubic, no overshoot). */
export function curve(keys) {
  const k = keys.slice().sort((a, b) => a[0] - b[0]), n = k.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d[i] = (k[i + 1][1] - k[i][1]) / (k[i + 1][0] - k[i][0]);
  for (let i = 0; i < n; i++) m[i] = i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  return (x) => {
    if (x <= k[0][0]) return k[0][1]; if (x >= k[n - 1][0]) return k[n - 1][1];
    let i = 0; while (x > k[i + 1][0]) i++;
    const h = k[i + 1][0] - k[i][0], t = (x - k[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * k[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * k[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}

const B = (t) => { const s = 1 - t, t2 = t * t, t3 = t2 * t; return [s * s * s / 6, (3 * t3 - 6 * t2 + 4) / 6, (-3 * t3 + 3 * t2 + 3 * t + 1) / 6, t3 / 6]; };
/** Uniform cubic B-spline through padded ends. pts: array of arrays. */
export function bspline(pts, t) {
  const n = pts.length, x = clamp(t) * (n + 1), i = Math.min(n, Math.floor(x)), w = B(x - i), dim = pts[0].length, o = new Array(dim).fill(0);
  for (let k = 0; k < 4; k++) { const p = pts[clamp(i + k - 2, 0, n - 1)]; for (let d = 0; d < dim; d++) o[d] += p[d] * w[k]; }
  return o;
}

/** Tensor B-spline skin: rows of {z, p:[[x,y],...]} running front to rear, columns from top centreline to bottom. */
export class Skin {
  constructor(rows, refZ, warp) {
    this.rows = rows; this.warp = warp; this.n = rows.length; this.m = rows[0].p.length; this.cache = new Map();
    const N = 200; this.arc = new Float32Array(N + 1); let q = this.raw(refZ, 0);
    for (let i = 1; i <= N; i++) { const p = this.raw(refZ, i / N); this.arc[i] = this.arc[i - 1] + Math.hypot(p[0] - q[0], p[1] - q[1]); q = p; }
  }
  section(z) { // control polygon at a given z, by inverting the row spline
    const key = Math.round(z * 1e5); let s = this.cache.get(key); if (s) return s;
    let a = 0, b = 1; const zs = this.rows.map((r) => [r.z]);
    for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (bspline(zs, m)[0] > z) a = m; else b = m; }
    const t = (a + b) / 2; s = [];
    for (let c = 0; c < this.m; c++) s.push(bspline(this.rows.map((r) => r.p[c]), t));
    this.cache.set(key, s); return s;
  }
  raw(z, v) { return bspline(this.section(z), v); }
  at(z, v) { const p = this.raw(z, v); return [p[0], p[1], this.warp ? z + this.warp(z, p[0], p[1]) : z]; }
  girth(v) { const x = clamp(v) * 200, i = Math.min(199, Math.floor(x)); return lerp(this.arc[i], this.arc[i + 1], x - i); }
  vAtGirth(g) { let i = 0; while (i < 199 && this.arc[i + 1] < g) i++; return (i + clamp((g - this.arc[i]) / (this.arc[i + 1] - this.arc[i] || 1))) / 200; }
  /** Smallest v whose x reaches h (surface trimming). */
  vAtX(z, h) { if (h <= 1e-4) return 0; let v = 0; while (v < 1 && this.raw(z, v)[0] < h) v += 0.01; let a = Math.max(0, v - 0.01), b = v; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (this.raw(z, m)[0] < h) a = m; else b = m; } return b; }
  normal(z, v) { const e = 0.004, a = this.at(z, Math.max(0, v - e)), b = this.at(z, Math.min(1, v + e)), c = this.at(z + e, v), d = this.at(z - e, v); const n = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(new THREE.Vector3(c[0] - d[0], c[1] - d[1], c[2] - d[2])).normalize(); const p = this.raw(z, v); if (n.x * p[0] + n.y * (p[1] - 0.35) < 0) n.negate(); return n; }
}

class Channel {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.pbr = []; this.si = []; this.sw = []; this.idx = []; this.n = 0; }
}
const tmpC = new THREE.Color();
export class Builder {
  constructor() { this.ch = {}; }
  channel(n) { return this.ch[n] || (this.ch[n] = new Channel()); }
  /**
   * R x C vertex grid. f(i, j, o) fills o.x,y,z and optionally o.u,v,w (w = weight of bone2).
   * o: { s: -1 mirrors x, thin (ignored as an AO occluder), face, inward, color, rough, metal, glow, bone, bone2, coat }
   */
  patch(name, R, C, f, o = {}) {
    const c = this.channel(name), base = c.n, s = o.s || 1, P = new Float32Array(R * C * 3), N = new Float32Array(R * C * 3), v = { x: 0, y: 0, z: 0, u: 0, v: 0, w: 0, c: null, b: 0, b2: 0 };
    tmpC.set(o.color || '#ffffff'); const cr = tmpC.r, cg = tmpC.g, cb = tmpC.b;
    for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
      v.u = v.v = v.w = 0; v.c = null; v.b = o.bone || 0; v.b2 = o.bone2 || 0; f(i, j, v); const k = (i * C + j) * 3; P[k] = v.x * s; P[k + 1] = v.y; P[k + 2] = v.z;
      c.uv.push(v.u, v.v); if (v.c) { tmpC.set(v.c); c.col.push(tmpC.r, tmpC.g, tmpC.b); } else c.col.push(cr, cg, cb);
      c.pbr.push(o.rough ?? 0.5, o.metal ?? 0, o.glow ?? 0, o.coat ?? 0); c.si.push(v.b, v.b2, 0, 0); c.sw.push(1 - v.w, v.w, 0, 0);
    }
    // winding is resolved automatically: closed surfaces by signed volume, open sheets by o.face / o.inward
    const T = [], tri = (a, b, d) => {
      const A = a * 3, Q = b * 3, D = d * 3, ux = P[Q] - P[A], uy = P[Q + 1] - P[A + 1], uz = P[Q + 2] - P[A + 2], vx = P[D] - P[A], vy = P[D + 1] - P[A + 1], vz = P[D + 2] - P[A + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; if (nx * nx + ny * ny + nz * nz < 1e-18) return;
      for (const k of [A, Q, D]) { N[k] += nx; N[k + 1] += ny; N[k + 2] += nz; } T.push(a, b, d);
    };
    for (let i = 0; i < R - 1; i++) for (let j = 0; j < C - 1; j++) {
      const a = i * C + j, b = a + 1, d = a + C, e = d + 1;
      // split along the shorter diagonal for cleaner highlights
      const l1 = (P[a * 3] - P[e * 3]) ** 2 + (P[a * 3 + 1] - P[e * 3 + 1]) ** 2 + (P[a * 3 + 2] - P[e * 3 + 2]) ** 2, l2 = (P[b * 3] - P[d * 3]) ** 2 + (P[b * 3 + 1] - P[d * 3 + 1]) ** 2 + (P[b * 3 + 2] - P[d * 3 + 2]) ** 2;
      if (l1 <= l2) { tri(a, b, e); tri(a, e, d); } else { tri(a, b, d); tri(b, e, d); }
    }
    let vol = 0, mx = 0, my = 0, mz = 0; for (let k = 0; k < R * C; k++) { mx += P[k * 3]; my += P[k * 3 + 1]; mz += P[k * 3 + 2]; } mx /= R * C; my /= R * C; mz /= R * C;
    for (let k = 0; k < R * C; k++) vol += o.face ? N[k * 3] * o.face[0] * s + N[k * 3 + 1] * o.face[1] + N[k * 3 + 2] * o.face[2] : N[k * 3] * (P[k * 3] - mx) + N[k * 3 + 1] * (P[k * 3 + 1] - my) + N[k * 3 + 2] * (P[k * 3 + 2] - mz);
    const flip = (vol < 0) !== !!o.inward; if (flip) for (let k = 0; k < N.length; k++) N[k] = -N[k];
    for (let k = 0; k < T.length; k += 3) c.idx.push(base + T[k], base + T[k + (flip ? 2 : 1)], base + T[k + (flip ? 1 : 2)]);
    if (!o.hard) { const W = new Map(); for (let k = 0; k < R * C; k++) { const i = k % C, r = (k / C) | 0; if (i && i < C - 1 && r && r < R - 1) continue; const q = `${Math.round(P[k * 3] * 2e4)},${Math.round(P[k * 3 + 1] * 2e4)},${Math.round(P[k * 3 + 2] * 2e4)}`; (W.get(q) || W.set(q, []).get(q)).push(k); }
      for (const L of W.values()) if (L.length > 1) { let x = 0, y = 0, z = 0; for (const k of L) { x += N[k * 3]; y += N[k * 3 + 1]; z += N[k * 3 + 2]; } for (const k of L) { N[k * 3] = x; N[k * 3 + 1] = y; N[k * 3 + 2] = z; } } }
    for (let k = 0; k < R * C; k++) { if (o.nrm) { const q = o.nrm((k / C) | 0, k % C); if (q) { N[k * 3] = q.x; N[k * 3 + 1] = q.y; N[k * 3 + 2] = q.z; } } const l = Math.hypot(N[k * 3], N[k * 3 + 1], N[k * 3 + 2]) || 1; c.pos.push(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]); c.nor.push(N[k * 3] / l, N[k * 3 + 1] / l, N[k * 3 + 2] / l); }
    c.n += R * C; if (o.thin) (c.thin ||= []).push(c.idx.length - T.length, c.idx.length);
  }
  /** Sweep a 2D loop along a 3D path. path: [[x,y,z],...]; size(t) -> [width, height]; loop: unit [[a,b]...] closed; up: reference. */
  sweep(name, path, loop, size, o = {}) {
    const n = path.length, L = loop.length, V = (a) => new THREE.Vector3(...a), up = V(o.up || [0, 1, 0]), P = path.map(V), F = [];
    for (let i = 0; i < n; i++) { const t = P[Math.min(n - 1, i + 1)].clone().sub(P[Math.max(0, i - 1)]).normalize(); const u = typeof o.upAt === 'function' ? V(o.upAt(i / (n - 1))) : up, a = u.clone().cross(t).normalize(), b = t.clone().cross(a).normalize(); F.push([a, b, t]); }
    const cap = o.cap ?? 2, R = n + cap * 2; let len = [0]; for (let i = 1; i < n; i++) len[i] = len[i - 1] + P[i].distanceTo(P[i - 1]);
    this.patch(name, R, L + 1, (i, j, v) => {
      let k = clamp(i - cap, 0, n - 1), sc = 1, off = 0; const [w, h] = size(k / (n - 1), k);
      if (cap) { if (i < cap) { sc = i === 0 ? 0 : 0.72; off = -(i === 0 ? 1 : 0.7) * Math.min(w, h) * (o.capLen ?? 0.5); } else if (i >= cap + n) { const e = i - cap - n + 1; sc = e === cap ? 0 : 0.72; off = (e === cap ? 1 : 0.7) * Math.min(w, h) * (o.capLen ?? 0.5); } }
      const q = loop[j % L], [a, b, t] = F[k], Q = o.shift ? o.shift(k / (n - 1)) : null, x = Q ? Q[0] + Math.cos(Q[2]) * q[1] * h * sc - Math.sin(Q[2]) * q[0] * w * sc : q[0] * w * sc, y = Q ? Q[1] + Math.sin(Q[2]) * q[1] * h * sc + Math.cos(Q[2]) * q[0] * w * sc : q[1] * h * sc; v.x = P[k].x + a.x * x + b.x * y + t.x * off; v.y = P[k].y + a.y * x + b.y * y + t.y * off; v.z = P[k].z + a.z * x + b.z * y + t.z * off;
      v.w = o.w ? o.w(k / (n - 1)) : 0; if (o.joints) [v.b, v.b2, v.w] = o.joints(k / (n - 1), k); if (o.uv) o.uv(v, len[k], j / L, len[n - 1]);
    }, o);
  }
  /** Rounded box via superellipsoid; m optional Matrix4. */
  blob(name, c, r, e, o = {}, m, seg = 10) {
    const p = (x, k) => Math.sign(x) * Math.pow(Math.abs(x), k), V = new THREE.Vector3(), R = Math.max(seg < 5 ? 2 : 3, seg >> 1) * 2 + 1, C = seg * 2 + 1;
    this.patch(name, R, C, (i, j, v) => { const a = (i / (R - 1) - 0.5) * Math.PI, b = (j / (C - 1)) * TAU, ca = p(Math.cos(a), e), sa = p(Math.sin(a), e); V.set(ca * p(Math.cos(b), e) * r[0], sa * r[1], ca * p(Math.sin(b), e) * r[2]); if (m) V.applyMatrix4(m); v.x = V.x + c[0]; v.y = V.y + c[1]; v.z = V.z + c[2]; if (o.uv) o.uv(v, j / (C - 1), i / (R - 1)); }, o);
  }
  /** Surface of revolution about the X axis at centre c; prof: [[x, r],...] travelling so that the left side is outside. */
  lathe(name, c, prof, seg, o = {}) {
    const len = [0]; for (let i = 1; i < prof.length; i++) len[i] = len[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]);
    this.patch(name, prof.length, seg + 1, (i, j, v) => { const a = (j / seg) * TAU, [x, r] = prof[i]; v.x = c[0] + x; v.y = c[1] + Math.sin(a) * r; v.z = c[2] + Math.cos(a) * r; if (o.uv) o.uv(v, j / seg, i, len[i] / len[len.length - 1], a, r); }, o);
  }
  /** Rounded lip and blind duct from a closed 3D loop lying roughly in an XY plane; dir = depth direction along z. */
  duct(name, loop, { lip = 0.008, depth = 0.25, shrink = 0.5, dz = -1, dark = '#050506', core = 0, lipName, steps = 5, drop = 0 }, o = {}) {
    const n = loop.length; let cx = 0, cy = 0; for (const p of loop) { cx += p[0] / n; cy += p[1] / n; }
    const nrm = loop.map((p, i) => { const a = loop[(i + n - 1) % n], b = loop[(i + 1) % n]; let x = -(b[1] - a[1]), y = b[0] - a[0]; const l = Math.hypot(x, y) || 1; x /= l; y /= l; if (x * (cx - p[0]) + y * (cy - p[1]) < 0) { x = -x; y = -y; } return [x, y]; });
    this.patch(lipName || name, steps + 1, n + 1, (i, j, v) => { const a = (i / steps) * Math.PI, p = loop[j % n], q = nrm[j % n], d = lip * (1 - Math.cos(a)); v.x = p[0] + q[0] * d; v.y = p[1] + q[1] * d; v.z = p[2] - dz * lip * 1.3 * Math.sin(a); if (o.uv) o.uv(v, j / n, i / steps); }, { ...o, face: [0, 0, -dz], ...(o.lip || {}) });
    this.patch(name, 5, n + 1, (i, j, v) => { const t = i / 4, p = loop[j % n], q = nrm[j % n], k = 1 - (1 - shrink) * smooth(0, 1, t); const x = p[0] + q[0] * lip * 2, y = p[1] + q[1] * lip * 2; v.x = cx + (x - cx) * k; v.y = cy + (y - cy) * k - drop * t; v.z = p[2] + dz * depth * t; }, { ...o, uv: undefined, inward: true, color: dark, rough: 0.9, metal: 0, glow: core ? 30 : 0 });
    this.patch(name, 2, n + 1, (i, j, v) => { const p = loop[j % n]; const k = i ? 0 : shrink; v.x = cx + (p[0] - cx) * k; v.y = cy + (p[1] - cy) * k - drop; v.z = p[2] + dz * depth; }, { ...o, uv: undefined, face: [0, 0, -dz], ...(core ? { color: '#8c8f96', rough: 0.5, glow: core } : { color: '#020202', rough: 1 }), metal: 0 });
  }
  tris() { let t = 0; for (const k in this.ch) t += this.ch[k].idx.length / 3; return t; }
  /** Vertex ambient occlusion from a coarse voxelisation of everything built so far. */
  bakeAO(occluder = this) {
    const cs = 0.034, ox = -1.1, oy = -0.03, oz = -2.75, nx = 66, ny = 33, nz = 172, G = occluder.G || (occluder.G = (() => {
      const g = new Uint8Array(nx * ny * nz);
      for (const k in occluder.ch) { const c = occluder.ch[k], p = c.pos, I = c.idx, th = c.thin || []; let q = 0;
        for (let i = 0; i < I.length; i += 3) { if (q < th.length && i >= th[q]) { i = th[q + 1] - 3; q += 2; continue; }  const a = I[i] * 3, b = I[i + 1] * 3, d = I[i + 2] * 3, m = Math.max(Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]), Math.hypot(p[a] - p[d], p[a + 1] - p[d + 1], p[a + 2] - p[d + 2]), Math.hypot(p[d] - p[b], p[d + 1] - p[b + 1], p[d + 2] - p[b + 2])), n = Math.min(40, Math.ceil(m / cs * 1.3));
          for (let u = 0; u <= n; u++) for (let w = 0; w <= n - u; w++) { const s = n ? u / n : 0, t = n ? w / n : 0, r = 1 - s - t, X = ((p[a] * r + p[b] * s + p[d] * t - ox) / cs) | 0, Y = ((p[a + 1] * r + p[b + 1] * s + p[d + 1] * t - oy) / cs) | 0, Z = ((p[a + 2] * r + p[b + 2] * s + p[d + 2] * t - oz) / cs) | 0; if (X >= 0 && Y >= 0 && Z >= 0 && X < nx && Y < ny && Z < nz) g[(Z * ny + Y) * nx + X] = 1; } } }
      return g; })());
    const D = []; for (let i = 0; i < 26; i++) { const y = 1 - (2 * (i + 0.5)) / 26, r = Math.sqrt(1 - y * y), a = i * 2.39996; D.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
    for (const k in this.ch) { const c = this.ch[k], ao = (c.ao = new Float32Array(c.n));
      for (let i = 0; i < c.n; i++) { const X = c.nor[i * 3], Y = c.nor[i * 3 + 1], Z = c.nor[i * 3 + 2], x = c.pos[i * 3] + X * cs * 1.7, y = c.pos[i * 3 + 1] + Y * cs * 1.7, z = c.pos[i * 3 + 2] + Z * cs * 1.7; let s = 0, W = 0;
        for (const d of D) { const w = d[0] * X + d[1] * Y + d[2] * Z; if (w < 0.12) continue; W += w; let hit = 0;
          for (let t = 0.4; t < 11; t += t < 4 ? 0.9 : 1.5) { const yy = y + d[1] * t * cs; if (yy < 0) { hit = Math.max(hit, 0.55 * (1 - t / 14)); break; } const xi = ((x + d[0] * t * cs - ox) / cs) | 0, yi = ((yy - oy) / cs) | 0, zi = ((z + d[2] * t * cs - oz) / cs) | 0; if (xi < 0 || yi < 0 || zi < 0 || xi >= nx || yi >= ny || zi >= nz) break; if (G[(zi * ny + yi) * nx + xi]) { hit = 1 - (t / 11) * 0.85; break; } }
          s += w * (1 - hit); }
        ao[i] = W ? clamp(s / W * 1.12, 0.04, 1) : 1; }
      // wheels turn, so what is baked into them has to be the same all the way round
      const M = new Map(), key = (i) => { const w = c.si[i * 4]; if (w < 5 || w > 8) return 0; const z = w < 7 ? 1.75 : -1.75; return `${w},${Math.round(c.pos[i * 3] * 2e3)},${Math.round(Math.hypot(c.pos[i * 3 + 1] - 0.36, c.pos[i * 3 + 2] - z) * 2e3)},${Math.round(c.nor[i * 3] * 4)}`; };
      for (let i = 0; i < c.n; i++) { const q = key(i); if (q) { const e = M.get(q) || M.set(q, [0, 0]).get(q); e[0] += ao[i]; e[1]++; } } for (let i = 0; i < c.n; i++) { const q = key(i); if (q) { const e = M.get(q); ao[i] = e[0] / e[1]; } } }
  }
  geometry(name) {
    const c = this.ch[name], g = new THREE.BufferGeometry(); if (!c) return null;
    const f = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n);
    g.setAttribute('position', f(c.pos, 3)); g.setAttribute('normal', f(c.nor, 3)); g.setAttribute('uv', f(c.uv, 2));
    g.setAttribute('color', f(c.col, 3)); g.setAttribute('aPbr', f(c.pbr, 4)); g.setAttribute('aAo', new THREE.BufferAttribute(c.ao || new Float32Array(c.n).fill(1), 1));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(c.si), 4)); g.setAttribute('skinWeight', f(c.sw, 4));
    g.setIndex(c.n > 65535 ? new THREE.BufferAttribute(new Uint32Array(c.idx), 1) : new THREE.BufferAttribute(new Uint16Array(c.idx), 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.45, 0.1), 3.1); g.boundingBox = new THREE.Box3(new THREE.Vector3(-1.1, -0.1, -2.8), new THREE.Vector3(1.1, 1.15, 3)); return g;
  }
}

export const circle = (n, e = 1) => Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, p = (x) => Math.sign(x) * Math.pow(Math.abs(x), e); return [p(Math.cos(a)) * 0.5, p(Math.sin(a)) * 0.5]; });
/** Symmetric aero strut section: chord along a, thickness along b. */
export const strut = (n) => Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, c = Math.cos(a); return [c * 0.5, Math.sin(a) * 0.5 * (0.62 + 0.38 * c)]; });
/** Cambered aerofoil loop, inverted for downforce: [chord 0 LE..1 TE, height] from TE over the top to LE and back underneath. */
export function aerofoil(n, th = 0.1, camber = 0.08) {
  const o = [], h = n >> 1, T = (x) => 5 * th * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1 * x ** 4) + 0.004 * x, C = (x) => -camber * 4 * x * (1 - x) * (0.7 + 0.6 * x);
  for (let i = 0; i <= h; i++) { const x = 0.5 + 0.5 * Math.cos((i / h) * Math.PI); o.push([x, C(x) + T(x)]); }
  for (let i = 1; i <= h; i++) { const x = 0.5 - 0.5 * Math.cos((i / h) * Math.PI); o.push([x, C(x) - T(x)]); }
  return o;
}
export const mirrorX = (fn) => { fn(1); fn(-1); };
