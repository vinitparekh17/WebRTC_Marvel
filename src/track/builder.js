// Merged-geometry builder. Work in a local frame (a = along, y = up, o = out) and let it sort out winding; everything of one
// material inside one stretch of the lap ends up in a single draw call.
import * as THREE from 'three';

const _c = new THREE.Color(), cache = new Map();
const lin = (hex) => { let v = cache.get(hex); if (!v) { _c.set(hex); v = [_c.r, _c.g, _c.b]; cache.set(hex, v); } return v; };

export class Builder {
  constructor(hasUv = false) { this.p = []; this.n = []; this.c = []; this.m = []; this.u = hasUv ? [] : null; this.ix = []; this.col = [1, 1, 1]; this.sf = [0.7, 0, 1, 0]; this.F = [0, 0, 0, 1, 0, 0, 1, 0]; this.k = 1; }
  /** origin, unit horizontal "along" (ax,az) and "out" (ox,oz), optional rise per metre along */
  frame(x, y, z, ax, az, ox, oz, slope = 0) { const F = this.F; F[7] = slope; if (this.fine) this.fine.frame(x, y, z, ax, az, ox, oz, slope); F[0] = x; F[1] = y; F[2] = z; F[3] = ax; F[4] = az; F[5] = ox; F[6] = oz; return this; }
  /** colour, roughness, metalness, grime 0..1, emissive multiplier */
  style(hex, rough = 0.7, metal = 0, grime = 0.6, emit = 0) { this.col = typeof hex === 'string' ? lin(hex) : hex; this.sf = [rough, metal, grime, emit]; this.k = 1; return this; }
  shade(k) { this.k = k; return this; }
  v(a, y, o, na, ny, no, k = 1, u = 0, w = 0) {
    if (!(a + y + o + na + ny + no + this.F[1] < 1e9)) throw new Error("NaN " + [a, y, o, na, ny, no, ...this.F]);
    const F = this.F, i = this.p.length / 3; this.p.push(F[0] + F[3] * a + F[5] * o, F[1] + y + F[7] * a, F[2] + F[4] * a + F[6] * o); this.n.push(F[3] * na + F[5] * no, ny, F[4] * na + F[6] * no);
    k *= this.k; this.c.push(this.col[0] * k, this.col[1] * k, this.col[2] * k); this.m.push(...this.sf); if (this.u) this.u.push(u, w); return i;
  }
  tri(i, j, k) { // orient by the normal of i
    const p = this.p, n = this.n, a = i * 3, b = j * 3, c = k * 3, x1 = p[b] - p[a], y1 = p[b + 1] - p[a + 1], z1 = p[b + 2] - p[a + 2], x2 = p[c] - p[a], y2 = p[c + 1] - p[a + 1], z2 = p[c + 2] - p[a + 2];
    const d = (y1 * z2 - z1 * y2) * (n[a] + n[b] + n[c]) + (z1 * x2 - x1 * z2) * (n[a + 1] + n[b + 1] + n[c + 1]) + (x1 * y2 - y1 * x2) * (n[a + 2] + n[b + 2] + n[c + 2]); d >= 0 ? this.ix.push(i, j, k) : this.ix.push(i, k, j);
  }
  /** quad: four [a,y,o] corners in ring order, normal, optional uv rect [u0,v0,u1,v1] mapped p0=(u0,v0) p1=(u1,v0) p2=(u1,v1) p3=(u0,v1), ks = per-corner shade */
  quad(P, n, uv, ks) { const U = uv ? [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]] : null, I = P.map((q, j) => this.v(q[0], q[1], q[2], n[0], n[1], n[2], ks ? ks[j] : 1, U ? U[j][0] : 0, U ? U[j][1] : 0)); this.tri(I[0], I[1], I[2]); this.tri(I[0], I[2], I[3]); return this; }
  /** axis-aligned (in frame) box; skip: string of faces to omit from 'aAyYoO' (lower = min side). ao darkens the foot. */
  box(a0, a1, y0, y1, o0, o1, skip = '', ao = 1) {
    const f = (c) => !skip.includes(c), k = [ao, ao, 1, 1];
    if (f('o')) this.quad([[a0, y0, o0], [a1, y0, o0], [a1, y1, o0], [a0, y1, o0]], [0, 0, -1], null, k);
    if (f('O')) this.quad([[a0, y0, o1], [a1, y0, o1], [a1, y1, o1], [a0, y1, o1]], [0, 0, 1], null, k);
    if (f('a')) this.quad([[a0, y0, o0], [a0, y0, o1], [a0, y1, o1], [a0, y1, o0]], [-1, 0, 0], null, k);
    if (f('A')) this.quad([[a1, y0, o0], [a1, y0, o1], [a1, y1, o1], [a1, y1, o0]], [1, 0, 0], null, k);
    if (f('Y')) this.quad([[a0, y1, o0], [a1, y1, o0], [a1, y1, o1], [a0, y1, o1]], [0, 1, 0]);
    if (f('y')) this.quad([[a0, y0, o0], [a1, y0, o0], [a1, y0, o1], [a0, y0, o1]], [0, -1, 0], null, [0.6, 0.6, 0.6, 0.6]);
    return this;
  }
  /** round (or n-gon) bar from p to q ([a,y,o]) */
  bar(p, q, r, n = 6, cap = false) {
    const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...d) || 1, w = d.map((x) => x / l), h = Math.abs(w[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; let u = [w[1] * h[2] - w[2] * h[1], w[2] * h[0] - w[0] * h[2], w[0] * h[1] - w[1] * h[0]]; const ul = Math.hypot(...u); u = u.map((x) => x / ul); const t = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
    let A = [], B = []; for (let i = 0; i <= n; i++) { const g = ((i + 0.5) / n) * Math.PI * 2, c = Math.cos(g), s = Math.sin(g), nx = u.map((x, j) => x * c + t[j] * s); A.push(this.v(p[0] + nx[0] * r, p[1] + nx[1] * r, p[2] + nx[2] * r, ...nx)); B.push(this.v(q[0] + nx[0] * r, q[1] + nx[1] * r, q[2] + nx[2] * r, ...nx)); }
    for (let i = 0; i < n; i++) { this.tri(A[i], A[i + 1], B[i + 1]); this.tri(A[i], B[i + 1], B[i]); }
    if (cap) for (const [e, s] of [[p, -1], [q, 1]]) { const I = []; for (let i = 0; i < n; i++) { const g = ((i + 0.5) / n) * Math.PI * 2, nx = u.map((x, j) => x * Math.cos(g) + t[j] * Math.sin(g)); I.push(this.v(e[0] + nx[0] * r, e[1] + nx[1] * r, e[2] + nx[2] * r, w[0] * s, w[1] * s, w[2] * s)); } for (let i = 1; i < n - 1; i++) this.tri(I[0], I[i], I[i + 1]); }
    return this;
  }
  /** square-section beam between two points */
  beam(p, q, r) { return this.bar(p, q, r * 1.4142, 4); }
  /** profile [[o,y],...] swept along a from a0 to a1 with flat facets; closed ring => outward normals, open => normal to the left of the path unless flip */
  sweep(prof, a0, a1, { closed = false, caps = false, flip = false, uv = null } = {}) {
    const n = prof.length; let ar = 0; if (closed) for (let i = 0; i < n; i++) { const p = prof[i], q = prof[(i + 1) % n]; ar += p[0] * q[1] - q[0] * p[1]; } const s = (closed ? (ar > 0 ? 1 : -1) : -1) * (flip ? -1 : 1);
    for (let i = 0; i < (closed ? n : n - 1); i++) { const p = prof[i], q = prof[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1; this.quad([[a0, p[1], p[0]], [a1, p[1], p[0]], [a1, q[1], q[0]], [a0, q[1], q[0]]], [0, (-dx / l) * s, (dy / l) * s], uv); }
    if (caps) for (const [a, d] of [[a0, -1], [a1, 1]]) { const tr = THREE.ShapeUtils.triangulateShape(prof.map((p) => new THREE.Vector2(p[0], p[1])), []), I = prof.map((p) => this.v(a, p[1], p[0], d, 0, 0)); for (const [i, j, k] of tr) this.tri(I[i], I[j], I[k]); }
    return this;
  }
  get empty() { return !this.ix.length; }
  geometry() {
    const g = new THREE.BufferGeometry(), nc = this.p.length / 3, N = new Int8Array(nc * 4); for (let i = 0; i < nc; i++) for (let j = 0; j < 3; j++) N[i * 4 + j] = Math.round(Math.max(-1, Math.min(1, this.n[i * 3 + j])) * 127);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(N, 4), 3, 0, true)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.c), 3)); g.setAttribute('aSurf', new THREE.BufferAttribute(new Float32Array(this.m), 4)); if (this.u) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.u), 2));
    g.setIndex(nc > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.ix), 1) : new THREE.BufferAttribute(new Uint16Array(this.ix), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}

/** One Builder per stretch of the lap. */
export class Chunks {
  constructor(t, count, hasUv, fine = null) { this.fine = fine; this.t = t; this.n = count; this.b = Array.from({ length: count }, () => new Builder(hasUv)); }
  at(s) { const L = this.t.length, b = this.b[Math.floor((((s % L) + L) % L) / L * this.n) % this.n]; if (this.fine) b.fine = this.fine.at(s); return b; } // .fine: same frame, small parts drawn only up close
  mount(scene, material, { cast = true, receive = true, name = '', order = 0, reflect = false } = {}) { const out = []; for (const b of this.b) if (!b.empty) { const m = new THREE.Mesh(b.geometry(), material); m.castShadow = cast; m.receiveShadow = receive; m.name = `track-${name}`; m.matrixAutoUpdate = false; m.renderOrder = order; m.userData.noReflect = !(reflect || name === 'walls'); scene.add(m); out.push(m); } this.b = null; return out; }
}
/** Track-aligned frame data at arc length s, lateral offset; side multiplies "out". */
export function frameAt(t, s, lateral = 0, side = 1) { s = ((s % t.length) + t.length) % t.length; const p = t.point(s, lateral), h = Math.hypot(p.tx, p.tz); return { x: p.x, y: p.y, z: p.z, ax: p.tx / h, az: p.tz / h, ox: p.rx * side, oz: p.rz * side, s }; }
export const wallAt = (t, s, side) => t.at(side > 0 ? t.wallR : t.wallL, s);
/** Straight piece between two points on (or outside) the wall: frame origin at s0, returns its length. */
export function wallSeg(t, b, s0, s1, side, off = 0) {
  const L = t.length, w = (s) => { s = ((s % L) + L) % L; return t.point(s, side * (wallAt(t, s, side) + off)); }, p = w(s0), x = p.x, y = p.y, z = p.z, q = w(s1), dx = q.x - x, dz = q.z - z, l = Math.hypot(dx, dz) || 1e-6;
  b.frame(x, y, z, dx / l, dz / l, side > 0 ? -dz / l : dz / l, side > 0 ? dx / l : -dx / l, (q.y - y) / l); return l;
}
