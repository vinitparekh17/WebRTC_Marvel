// Front wing, rear wing with DRS flap, beam wing.
import * as THREE from 'three';
import { aerofoil, curve, clamp, lerp, smooth, strut, circle, mirrorX, bspline } from './builder.js';
import { REG, uvIn, swatch } from './atlas.js';
const DEG = Math.PI / 180;
export const DRS_PIVOT = [0, 0.960, -2.502];

/** Loft an aerofoil. st(t) -> {x, y, z (leading edge), c chord, a pitch, r roll of the section normal in XY} over t in [-1, 1]. */
function wing(b, ch, st, N, sec, reg, rows, o = {}) {
  const S = sec.length, pts = []; let L = 0; for (let i = 0; i <= N; i++) { const p = st((i / N) * 2 - 1, i / N); if (i) L += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y); p.l = L; pts.push(p); }
  b.patch(ch, N + 1, S + 1, (i, j, v) => { const p = pts[i], q = sec[j % S], ca = Math.cos(p.a), sa = Math.sin(p.a), d = q[0] * p.c, h = q[1] * p.c * (p.th ?? 1), up = d * sa + h * ca, nx = Math.sin(p.r || 0), ny = Math.cos(p.r || 0); v.x = p.x + nx * up; v.y = p.y + ny * up; v.z = p.z - d * ca + h * sa;
    if (reg) { const top = j <= S / 2, w = Math.min(1, q[0]); uvIn(v, reg, reg.w / 2 - (L / 2 - p.l) * (o.us || 1), top ? rows[0] + (1 - w) * rows[1] : rows[2] + w * rows[3]); } }, o);
  for (const e of [0, N]) { const p = pts[e]; b.patch(ch, 2, S + 1, (i, j, v) => { const q = i ? sec[j % S] : [0.4, 0], ca = Math.cos(p.a), sa = Math.sin(p.a), d = q[0] * p.c, h = q[1] * p.c * (p.th ?? 1), up = d * sa + h * ca; v.x = p.x + Math.sin(p.r || 0) * up; v.y = p.y + Math.cos(p.r || 0) * up; v.z = p.z - d * ca + h * sa; if (reg) swatch(3)(v); }, { ...o, face: [e ? 1 : -1, p.r ? -1 : 0, 0] }); }
}

export function buildAero(b, q) {
  const I = (n, m = 2) => Math.max(m, Math.round(n * q)), mid = q > 0.3, P = { rough: 0.32, coat: 1 };
  /* ---- front wing ---- */
  const T = 0.925, sec = aerofoil(I(16, 8) & ~1, 0.11, 0.10), secF = aerofoil(I(12, 6) & ~1, 0.09, 0.12);
  const zL = (x) => 2.85 - 0.02 * smooth(0, 0.3, x) - 0.235 * Math.pow(clamp((x - 0.05) / 0.875), 1.25), yL = curve([[0, 0.125], [0.18, 0.112], [0.45, 0.072], [0.75, 0.078], [0.925, 0.092]]);
  const E = [{ c: curve([[0, 0.215], [0.3, 0.19], [0.925, 0.145]]), a: curve([[0, 0], [0.22, 3], [0.6, 7], [0.925, 5]]) }, { c: curve([[0, 0.125], [0.5, 0.115], [0.925, 0.092]]), a: curve([[0, 9], [0.35, 16], [0.7, 20], [0.925, 15]]) }, { c: curve([[0, 0.115], [0.5, 0.112], [0.925, 0.082]]), a: curve([[0, 16], [0.35, 28], [0.7, 32], [0.925, 24]]) }, { c: curve([[0, 0.105], [0.35, 0.115], [0.925, 0.07]]), a: curve([[0, 22], [0.35, 41], [0.7, 45], [0.925, 34]]) }];
  const st = (k, x) => { let y = yL(x), z = zL(x); for (let i = 0; i < k; i++) { const c = E[i].c(x), a = E[i].a(x) * DEG; y += c * Math.sin(a) + 0.010; z += -c * Math.cos(a) + 0.017; } return { y, z, c: E[k].c(x), a: E[k].a(x) * DEG }; };
  for (let k = 0; k < 4; k++) { if (!mid && k === 2) continue;
    if (k === 0) wing(b, 'paint', (t) => { const x = Math.abs(t) * T; return { x: t * T, ...st(0, x) }; }, I(26, 10) & ~1, sec, REG.fw, [0.005, 0.105, 0.12, 0.105], P);
    else mirrorX((s) => { const x0 = 0.095, n = I(11, 4); wing(b, 'paint', (t) => { const x = lerp(x0, T, (t + 1) / 2); return { x: x * s, ...st(k, x) }; }, n, secF, { ...REG.fw, x: REG.fw.x + s * (x0 + T) / 2 }, [k * 0.235 + 0.005, 0.105, k * 0.235 + 0.12, 0.105], { ...P, us: s }); }); }
  if (mid) mirrorX((s) => {
    // slot-gap separators
    for (const x of [0.30, 0.52, 0.72, 0.86]) for (let k = 0; k < 3; k++) { const p = st(k, x), n = st(k + 1, x); b.sweep('misc', [[x, p.y + p.c * Math.sin(p.a) * 0.84 + 0.004, p.z - p.c * Math.cos(p.a) * 0.84], [x, n.y - 0.001, n.z - 0.004]], strut(6), () => [0.02, 0.003], { s, up: [1, 0, 0], cap: 0, color: '#9a9ea6', metal: 1, rough: 0.35 }); }
    // nose pylons blending wing to nose
    b.sweep('carbon', [[0.066, 0.10, 2.74], [0.066, 0.15, 2.73], [0.066, 0.2, 2.72]], strut(I(12, 6)), () => [0.15, 0.022], { s, up: [1, 0, 0], cap: 0 });
  });
  /* endplates: outwashing curved plate with rolled foot and dive plane */
  mirrorX((s) => { const zf = 2.70, zr = 2.165, n = I(22, 6), m = I(8, 4), top = curve([[0, 0.125], [0.12, 0.165], [0.4, 0.25], [0.7, 0.325], [0.92, 0.352], [1, 0.335]]), bot = curve([[0, 0.085], [0.1, 0.055], [0.5, 0.048], [0.85, 0.055], [1, 0.085]]);
    const X = (t, k) => 0.915 + 0.062 * Math.pow(t, 1.7) - 0.022 * smooth(0.45, 1, k) + 0.012 * Math.sin(k * Math.PI);
    const Tn = (i) => lerp(i / n, 0.5 - 0.5 * Math.cos(Math.PI * i / n), 0.55); // more points where the outline turns
    for (const f of [1, -1]) b.patch('paint', n + 1, m + 1, (i, j, o) => { const t = Tn(i), k = j / m; o.x = X(t, k) + (f * 0.0032) * (i && i < n && j && j < m ? 1 : 0.25); o.y = lerp(bot(t), top(t), k); o.z = lerp(zf, zr, t) - 0.05 * k * (1 - t) ; const w = (zf - o.z) * 1.35; const L = s * f > 0; uvIn(o, L ? REG.fepL : REG.fepR, L ? w : 0.78 - w, 0.33 - (o.y - 0.03)); }, { ...P, s, face: [f, 0, 0] });
    if (!mid) return;
    // foot: outward rolled lip
    b.patch('carbon', n + 1, 9, (i, j, o) => { const t = i / n, a = (j / 8) * Math.PI * 2, w = 0.022 * Math.sin(Math.PI * clamp(t * 0.93 + 0.05)) ** 0.5; o.x = X(t, 0) + w * (0.75 + Math.cos(a)); o.y = bot(t) + Math.sin(a) * 0.003 + 0.012 * (0.6 + Math.cos(a)) ** 2 * (w / 0.022) * 0.4; o.z = lerp(zf, zr, t); }, { s });
    // dive plane
    b.patch('paint', n + 1, 9, (i, j, o) => { const t = i / n, a = (j / 8) * Math.PI * 2, w = 0.018 * Math.sin(Math.PI * clamp(t * 0.96 + 0.02)) ** 0.6, z = lerp(2.46, 2.2, t), T2 = (zf - z) / (zf - zr); o.x = X(T2, 0.5) + w * (0.8 + Math.cos(a)); o.y = 0.13 + 0.05 * Math.pow(t, 1.8) + Math.sin(a) * 0.0028; o.z = z; swatch(3)(o); }, { ...P, s });
  });

  /* ---- rear wing ---- */
  const R = 0.105, xf = 0.408, yM = 0.832, zM = -2.115, flat = xf, arc = (R * Math.PI) / 2, down = 0.05, tot = flat + arc + down, secM = aerofoil(I(18, 8) & ~1, 0.10, 0.10);
  wing(b, 'paint', (t) => { const s = Math.sign(t), d = Math.abs(t) * tot; let x, y, r = 0; if (d < flat) { x = d; y = yM - 0.02 * Math.cos(Math.min(1, d / flat) * Math.PI / 2) ** 2; } else if (d < flat + arc) { r = (d - flat) / R; x = xf + Math.sin(r) * R; y = yM - R + Math.cos(r) * R; } else { r = Math.PI / 2; x = xf + R; y = yM - R - (d - flat - arc); } const k = smooth(flat * 0.8, flat + arc, d); const e = smooth(flat + arc * 0.35, flat + arc, d); return { x: (x - 0.004 * e) * s, y, z: zM + 0.012 * k, th: lerp(1, 0.06, e), c: lerp(0.275, 0.385, k), // thins out and ends inside the endplate
    a: lerp(9, 0, k) * DEG, r: r * s }; }, I(40, 14) & ~1, secM, REG.rw, [0.005, 0.3, 0.31, 0.2], { ...P, us: 0.9 });
  // flap, on the DRS bone
  wing(b, 'paint', (t) => { const e = smooth(0.86, 1, Math.abs(t)); return { x: t * 0.492, y: 0.872 - 0.012 * e, z: -2.370, c: 0.164, a: (35 - 4 * e) * DEG }; }, I(10, 4) & ~1, aerofoil(I(16, 6) & ~1, 0.095, 0.065), REG.rw, [0.515, 0.17, 0.69, 0.155], { ...P, bone: 13 });
  // gurney
  b.patch('carbon', 2, 2, (i, j, o) => { o.x = (i - 0.5) * 0.97; o.y = 0.964 + j * 0.013; o.z = -2.5075 - j * 0.003; }, { face: [0, 0, -1], bone: 13 }); b.patch('carbon', 2, 2, (i, j, o) => { o.x = (i - 0.5) * 0.97; o.y = 0.964 + j * 0.013; o.z = -2.505 - j * 0.003; }, { face: [0, 0, 1], bone: 13 });
  mirrorX((s) => { const n = I(10, 5), m = I(13, 6), zf = (k) => lerp(-2.26, -2.095, Math.pow(smooth(0, 0.7, k), 0.8)), zr = (k) => -2.42 - 0.125 * Math.pow(smooth(0, 0.7, k), 0.8) + 0.012 * smooth(0.93, 1, k), topZ = (z) => lerp(0.745, 0.982, smooth(-2.13, -2.43, z)) - 0.03 * smooth(-2.50, -2.55, z);
    for (const f of [1, -1]) b.patch('paint', n + 1, m + 1, (i, j, o) => { const k = j / m, z = lerp(zf(k), zr(k), i / n), y = lerp(0.20 + 0.06 * (i / n), topZ(z), k); o.x = xf + R + f * 0.0038 * (i && i < n ? 1 : 0.2) + 0.012 * smooth(0.5, 0.1, k) - 0.012 * smooth(0.80, 0.984, y); o.y = y; o.z = z; const u = (-2.07 - z) * 0.8; const L = s * f > 0; uvIn(o, L ? REG.repL : REG.repR, L ? u : 0.4 - u, 0.98 - y); }, { ...P, s, face: [f, 0, 0] });
    if (!mid) return;
    // tip fence louvres and rear LED strip
    b.patch('misc', 2, 2, (i, j, o) => { o.x = 0.506 + j * 0.008; o.y = 0.52 + i * 0.22; o.z = -2.5485 + 0.004 * (1 - i); }, { s, face: [0, 0, -1], color: '#ff1a0c', rough: 0.3, glow: 1 });
    // beam wing
  });
  for (const [y, z, c, a] of [[0.385, -2.18, 0.115, 14], [0.425, -2.275, 0.10, 34]]) wing(b, 'carbon', (t) => ({ x: t * 0.51, y: y + 0.03 * smooth(0.0, 0.5, Math.abs(t)) - 0.015 * smooth(0.8, 1, Math.abs(t)), z: z - 0.01 * Math.abs(t), c, a: a * DEG }), I(16, 6) & ~1, secF, null, null, {});
  if (mid) { // swan-neck pylons and DRS actuator
    mirrorX((s) => { const p = [[0.052, 0.47, -2.13], [0.052, 0.62, -2.075], [0.052, 0.78, -2.05], [0.052, 0.872, -2.085], [0.052, 0.888, -2.15], [0.052, 0.852, -2.225]]; b.sweep('carbon', Array.from({ length: I(16, 6) }, (_, i, ) => bspline(p, i / (I(16, 6) - 1))), strut(I(12, 6)), (t) => [lerp(0.085, 0.045, t), 0.011], { s, up: [1, 0, 0], cap: 1 }); });
    b.blob('paint', [0, 0.895, -2.29], [0.021, 0.026, 0.1], 0.8, { ...P, uv: swatch(3) }, new THREE.Matrix4().makeRotationX(0.12), I(12, 4));
    b.sweep('misc', [[0, 0.905, -2.36], [0, 0.925, -2.415]], circle(8), () => [0.011, 0.011], { color: '#c9ccd2', metal: 1, rough: 0.2, up: [1, 0, 0] });
  }
}
