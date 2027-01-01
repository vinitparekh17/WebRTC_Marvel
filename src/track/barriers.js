// Walls, rails, tyre stacks, energy-absorbing blocks, debris fencing and trackside boards. Inner faces sit on the wall line, never inside it.
import * as THREE from 'three';
import { rng } from '../core/noise.js';
import { wallSeg, wallAt } from './builder.js';
import { PIT, STANDS, tracksidePlan } from './layout.js';
import { TEAL, IVORY, VERMILION } from './surface.js';

/** Board readable from the road (or from outside with back = true). */
export function sign(b, side, a0, a1, y0, y1, o, uv, back = false, emit = 0) { b.style('#ffffff', 0.5, 0, 0.35, emit); const l = (side > 0) !== back ? a1 : a0, r = (side > 0) !== back ? a0 : a1; b.quad([[l, y0, o], [r, y0, o], [r, y1, o], [l, y1, o]], [0, 0, back ? 1 : -1], uv); }

export function createBarriers(ctx, line, C, atlas, mats) {
  const { track: t, scene } = ctx, N = t.N, L = t.length, ds = L / N, R = rng(21), sOf = (i) => i * ds;
  const main = (i) => t.z[i] > 312 && Math.abs(t.x[i]) < 420, inPit = (s) => { const q = s > L / 2 ? s - L : s; return q > PIT.s0 - 55 && q < PIT.s1 + 62; };
  // kind per side per 4 m cell: concrete | tec | tyre | armco, and whether there is a debris fence
  const M = Math.floor(N / 2), kind = [[], []], fence = [[], []];
  for (const sd of [-1, 1]) { const G = sd > 0 ? t.gravelR : t.gravelL, K = kind[(sd + 1) / 2], Fc = fence[(sd + 1) / 2];
    for (let c = 0; c < M; c++) { const i = c * 2; let k = 'armco'; if (main(i)) k = 'concrete'; else if (G[i] > 2.5) { let m = 0; for (let j = -30; j <= 30; j++) m = Math.max(m, Math.abs(t.curv[(i + j + N) % N])); k = m > 0.0195 ? 'tec' : 'tyre'; } K[c] = k; Fc[c] = k !== 'armco' ? 1 : 0; }
    for (const d of STANDS) if (d.side === sd) for (let c = 0; c < M; c++) { let q = Math.abs(c * 2 * ds - ((d.s + L) % L)); q = Math.min(q, L - q); if (q < d.len / 2 + 16) Fc[c] = 1; }
    for (let c = 0; c < M; c++) if (main(c * 2) && (inPit(sOf(c * 2)) ? sd < 0 : false)) Fc[c] = 2; }
  const rail = []; for (let r = 0; r < 3; r++) { const y = 0.16 + r * 0.32; rail.push([0.07, y], [0.0, y + 0.075], [0.075, y + 0.155], [0.0, y + 0.235], [0.07, y + 0.31]); }
  const tyres = [], lods = [];
  for (const sd of [-1, 1]) for (let c = 0; c < M; c++) {
    const i = c * 2, s0 = sOf(i), s1 = c === M - 1 ? L : sOf(i + 2), k = kind[(sd + 1) / 2][c], f = fence[(sd + 1) / 2][c], b = C.wall.at(s0), l = wallSeg(t, b, s0, s1, sd), far = C.wallLo.at(s0), lf = wallSeg(t, far, s0, s1, sd), pit = inPit(s0) && sd < 0, prevK = kind[(sd + 1) / 2][(c + M - 1) % M];
    if (k === 'concrete') {
      const h = 1.05, v = 0.93 + 0.12 * R(); far.style('#b3aea3', 0.82, 0, 1).shade(v).sweep([[0.02, -0.15], [0.08, 0.30], [0.11, h], [0.37, h]], 0, lf); if (pit) far.style(TEAL, 0.6, 0, 0.5).sweep([[0.12, h + 0.01], [0.34, h + 0.01]], 0, lf); b.style('#b3aea3', 0.82, 0, 1).shade(v); b.sweep([[0.02, -0.15], [0.02, 0.16], [0.07, 0.30], [0.09, h - 0.05], [0.13, h], [0.33, h], [0.37, h - 0.05], [0.42, 0.2], [0.44, -0.5]], 0.005, l - 0.005, { caps: true, closed: true });
      b.style('#24221f', 0.95).box(-0.012, 0.012, -0.1, h - 0.03, 0.096, 0.3); if (pit) b.style(TEAL, 0.6, 0, 0.5).box(0.015, l - 0.015, h, h + 0.012, 0.13, 0.33);
    } else if (k === 'armco' || k === 'tyre' || k === 'tec') {
      const o = k === 'armco' ? 0 : 0.95; b.style('#a5a9aa', 0.42, 0.85, 0.75).shade(0.93 + 0.1 * R()); const pr = rail.map(([a, y]) => [a + o + 0.01, y]); for (let r = 0; r < 3; r++) b.sweep(pr.slice(r * 5, r * 5 + 5), 0, l, { flip: false }); far.style('#a5a9aa', 0.42, 0.85, 0.75); for (let r = 0; r < 3; r++) { const y = 0.16 + r * 0.32; far.sweep([[o + 0.08, y], [o + 0.02, y + 0.155], [o + 0.08, y + 0.31]], 0, lf); } if (c % 2 === 0) far.style('#83827c', 0.6, 0.6, 1).box(-0.05, 0.05, -0.2, 1.14, o + 0.09, o + 0.2, 'yaA');
      const d = b.fine; d.style('#a5a9aa', 0.42, 0.85, 0.75); for (let r = 0; r < 3; r++) d.sweep(pr.slice(r * 5, r * 5 + 5).map(([a, y]) => [a + 0.006, y]), 0, l, { flip: true });
      b.style('#83827c', 0.6, 0.6, 1).box(-0.05, 0.05, -0.4, 1.14, o + 0.09, o + 0.2, 'y'); if (R() < 0.5) d.style('#8b8d8c', 0.5, 0.7, 1).box(-0.09, 0.09, 0.2, 1.08, o + 0.075, o + 0.092, 'yO');
      if (k !== 'armco' && prevK !== k) b.box(-0.06, 0.02, 0, 1.1, 0, 1.0);
    }
    if (k === 'tec') { const n = Math.max(1, Math.round(l / 1.33)), w = l / n; for (let q = 0; q < n; q++) { const id = (c * 3 + q) % 6, col = id === 0 ? VERMILION : id === 3 ? TEAL : '#d6d2c8', a0 = q * w + 0.018, a1 = (q + 1) * w - 0.018; const sh = 0.88 + R() * 0.16; b.style(col, 0.55, 0, 0.8).shade(sh); far.style(col, 0.55, 0, 0.8).shade(sh).sweep([[0.01, 0.02], [0.01, 0.97], [0.72, 0.97]], a0, a1); far.shade(sh * 0.12).quad([[a1, 0.02, 0.05], [a1 + 0.036, 0.02, 0.05], [a1 + 0.036, 0.96, 0.05], [a1, 0.96, 0.05]], [0, 0, -1]);
      for (const [y0, y1] of [[0.02, 0.49], [0.51, 0.98]]) b.sweep([[0.05, y0], [0.0, y0 + 0.05], [0.0, y1 - 0.05], [0.05, y1], [0.70, y1], [0.74, y1 - 0.04], [0.74, y0]], a0, a1, { closed: true, caps: true }); b.fine.style('#1b1c1d', 0.8, 0, 0.4).box(a0 + w * 0.5 - 0.05, a0 + w * 0.5 + 0.05, 0.03, 0.985, -0.0, 0.72, 'yaA'); b.fine.style('#2a2c2e', 0.6, 0.4, 0.4).bar([a0 - 0.018, 0.02, 0.28], [a0 - 0.018, 1.05, 0.28], 0.022, 5, true); } }
    if (k === 'tyre') { const n = Math.round(l / 0.605), w = l / n; for (let row = 0; row < 1; row++) for (let q = 0; q < n; q++) { const a = (q + 0.5) * w, F = b.F, o = 0.32 + (R() - 0.5) * 0.03; tyres.push([F[0] + F[3] * a + F[5] * o, F[1] + F[7] * a, F[2] + F[4] * a + F[6] * o, R(), s0]); }
      if (c % 14 < 5) { b.style('#191a1b', 0.75, 0, 0.8).box(0, l, 0.24, 0.76, 0.0, 0.012, 'aAy'); } }
    if (f) { const lo = f === 2, y0 = k === 'concrete' ? 1.05 : 0.2, y1 = lo ? 2.3 : 4.0, o = k === 'concrete' ? 0.24 : k === 'armco' ? 0.35 : 1.28, col = '#5f6668';
      if (c % 2 === 0 || !lo) far.style(col, 0.5, 0.75, 0.7).box(-0.05, 0.05, y0, y1, o - 0.02, o + 0.09, 'yYO'); b.style(col, 0.5, 0.75, 0.7).box(-0.05, 0.05, y0 - (k === 'concrete' ? 0 : 0.6), y1, o - 0.02, o + 0.09, 'y'); if (!lo) { b.bar([0, y1, o + 0.03], [0, y1 + 0.55, o - 0.2 * (k === 'concrete' ? 1 : 1)], 0.045, 4); b.fine.style('#6f7476', 0.5, 0.6, 0.6); if (c % 3 === 0) b.fine.bar([0, 2.7, o + 0.05], [0, 0.0, o + 1.25], 0.035, 4); }
      // the horizontal tension wires live in the fence shader: as geometry they broke up into floating dashes at a distance
      const fb = C.fence.at(s0), len = wallSeg(t, fb, s0, s1, sd); fb.style('#fff'); const u = s0, top = lo ? y1 : y1; fb.quad([[0, y0, o - 0.01], [len, y0, o - 0.01], [len, top, o - 0.01], [0, top, o - 0.01]], [0, 0, -1], [u, y0, u + len, top]); if (!lo) fb.quad([[0, y1, o - 0.01], [len, y1, o - 0.01], [len, y1 + 0.54, o - 0.2], [0, y1 + 0.54, o - 0.2]], [0, 0, -1], [u, y1, u + len, y1 + 0.54]); }
  }
  /* boards */
  const board = (s0, len, sd, y0, y1, o, name, post) => { const b = C.sign.at(s0 + len / 2), l = wallSeg(t, b, s0, s0 + len, sd, o); sign(b, sd, 0.02, l - 0.02, y0, y1, 0, atlas.uv[name]); if (post) { const p = C.wall.at(s0 + len / 2), q = wallSeg(t, p, s0, s0 + len, sd, o); p.style('#3a3f42', 0.6, 0.2, 0.7).box(0, q, y0 - 0.03, y1 + 0.03, 0.012, 0.06, ''); { const e = C.wallLo.at(s0 + len / 2), z = wallSeg(t, e, s0, s0 + len, sd, o); e.style('#3a3f42', 0.6, 0.2, 0.7).box(0, z, y0 - 0.03, y1 + 0.03, 0.012, 0.06, 'y'); } for (const a of [0.4, q / 2, q - 0.4]) { p.box(a - 0.04, a + 0.04, -0.6, y1, 0.06, 0.12, 'y'); p.bar([a, y1 * 0.8, 0.1], [a, -0.5, 0.9], 0.03, 4); } } };
  const B = atlas.boards, series = (seed) => B[Math.floor(seed * B.length) % B.length]; let nb = R();
  for (const sd of [-1, 1]) { const K = kind[(sd + 1) / 2]; let c = 0;
    while (c < M - 2) { const k = K[c], s = sOf(c * 2);
      if (k === 'concrete') { if (K[c + 1] !== k) { c++; continue; } if (Math.floor(s / 50) % 4 === 3 && !(inPit(s) && sd < 0)) { c += 2; continue; } if (Math.floor(c / 2) % 6 === 0) nb = R(); board(s + 0.03, 4 * ds - 0.06, sd, 0.20, 0.98, 0.0, (inPit(s) && sd < 0 && Math.floor(c / 2) % 3 === 0) ? 'HALCYON GP' : series(nb), false); c += 2; }
      else if (k === 'tec' || k === 'tyre') { if (K[c + 1] !== k) { c++; continue; } if (Math.floor(c / 2) % 5 === 0) nb = R(); board(s + 0.03, 4 * ds - 0.06, sd, 1.22, 2.2, 1.18, series(nb), false); const p = C.wall.at(s + 4), q = wallSeg(t, p, s, s + 4 * ds, sd, 1.18); p.style('#34393b', 0.7, 0.1, 0.6).box(0, q, 1.2, 2.22, 0.01, 0.04); { const e = C.wallLo.at(s + 4), z = wallSeg(t, e, s, s + 4 * ds, sd, 1.18); e.style('#34393b', 0.7, 0.1, 0.6).box(0, z, 1.2, 2.22, 0.01, 0.04, 'yaA'); } c += 2; }
      else { let clear = !tracksidePlan(t).some((q) => q.sd === sd && ['bank', 'photo', 'marshal', 'tents', 'cabin', 'pickup', 'tractor'].includes(q.kind) && q.s > s - 2 - q.len / 2 && q.s < s + 27 + q.len / 2); for (let j = -1; j < 9; j++) if (K[(c + j + M) % M] !== 'armco' || fence[(sd + 1) / 2][(c + j + M) % M]) clear = false; if (clear && (Math.floor(s / 90) + (sd > 0 ? 1 : 0)) % 3 === 0) { const nm = series(R()), n = 1 + Math.floor(R() * 3); for (let j = 0; j < n; j++) board(s + j * 8.2, 8, sd, 0.95, 1.95, 1.15, nm, true); c += n * 2 + 2; } else c++; } } }
  /* tyre columns: lathe with four carcasses */
  if (tyres.length) {
    const pr = [[0.05, 0]], q = 0.235; for (let r = 0; r < 4; r++) pr.push([0.255, r * q + 0.012], [0.305, r * q + 0.055], [0.305, r * q + 0.18], [0.255, r * q + 0.225]); pr.push([0.17, 4 * q], [0.15, 4 * q - 0.14], [0.0, 4 * q - 0.16]);
    const shape = (q, seg) => { const g = new THREE.LatheGeometry(q.map((p) => new THREE.Vector2(p[0], p[1])), seg), nv = g.attributes.position.count, y = g.attributes.position, col = new Float32Array(nv * 3), sf = new Float32Array(nv * 4); for (let i = 0; i < nv; i++) { const r = Math.hypot(y.getX(i), y.getZ(i)), k = (r < 0.27 && y.getY(i) < 4 * 0.235 - 0.01 ? 0.45 : 1) * (r < 0.16 ? 0.3 : 1); col.fill(0.045 * k, i * 3, i * 3 + 3); sf.set([0.86, 0, 0.9, 0], i * 4); } g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aSurf', new THREE.BufferAttribute(sf, 4)); return g; };
    const near = shape(pr, 9), shadow = shape([[0.25, 0], [0.25, 0.92], [0, 0.9]], 6), far = shape([[0.3, 0], [0.3, 0.9], [0.17, 0.94], [0.0, 0.8]], 6);
    const groups = new Map(); for (const e of tyres) { const k = Math.floor(e[4] / L * 22); (groups.get(k) || groups.set(k, []).get(k)).push(e); }
    const mx = new THREE.Matrix4(), qn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3(), cl = new THREE.Color(); const mat = mats.propInst;
    for (const [, list] of groups) { const im = new THREE.InstancedMesh(near, mat, list.length); list.forEach((e, i) => { mx.compose(P.set(e[0], e[1] - 0.02, e[2]), qn.setFromAxisAngle(up, e[3] * 6.28), S.set(1, 0.985 + e[3] * 0.05, 1)); im.setMatrixAt(i, mx); const w = Math.floor(i / 5) % 4; w === 0 ? cl.set(IVORY).multiplyScalar(11) : w === 2 ? cl.set(VERMILION).multiplyScalar(13) : cl.setRGB(1, 1, 1); im.setColorAt(i, cl); }); im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); im.name = 'track-tyres'; im.castShadow = false; scene.add(im); const sh = new THREE.InstancedMesh(shadow, mat, list.length); sh.instanceMatrix = im.instanceMatrix; sh.boundingSphere = im.boundingSphere; sh.castShadow = true; sh.layers.disable(0); sh.userData.noReflect = true; sh.name = 'track-tyres'; scene.add(sh); const lo = new THREE.InstancedMesh(far, mat, list.length); lo.instanceMatrix = im.instanceMatrix; lo.instanceColor = im.instanceColor; lo.boundingSphere = im.boundingSphere; lo.receiveShadow = true; lo.castShadow = false; lo.name = 'track-tyres'; scene.add(lo); lods.push({ sh, hi: im, lo, c: im.boundingSphere.center, r: im.boundingSphere.radius, d: 18 }); }
  }
  return { lods };
}
