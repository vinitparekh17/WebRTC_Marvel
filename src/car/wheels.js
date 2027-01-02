// Tyres, rims, covers, brakes, uprights and suspension. Bones: 1-4 hub (steer), 5-8 spin, 9-12 upright (no steer).
import { bspline, lerp, circle, strut, clamp, smooth, TAU } from './builder.js';
import { tub, body } from './body.js';
import { REG, uvIn } from './atlas.js';
export const HUBS = [[0.8, 0.36, 1.75], [-0.8, 0.36, 1.75], [0.78, 0.36, -1.75], [-0.78, 0.36, -1.75]];
export const TYRE_W = [0.152, 0.198];

export function buildWheels(b, q) {
  const I = (n, m = 2) => Math.max(m, Math.round(n * q)), hero = q >= 0.9, mid = q > 0.3, seg = hero ? 48 : mid ? 30 : 18, sr = hero ? 36 : mid ? 24 : 14;
  for (let w = 0; w < 4; w++) {
    const s = w % 2 ? -1 : 1, front = w < 2, W = TYRE_W[front ? 0 : 1], c = [HUBS[w][0] * s, 0.36, HUBS[w][2]], spin = { s, bone: 5 + w }, hub = { s, bone: 1 + w };
    /* tyre: closed profile inner bead -> tread -> outer bead */
    const half = [[W - 0.030, 0.231], [W - 0.012, 0.237], [W + 0.001, 0.256], [W + 0.006, 0.284], [W + 0.003, 0.312], [W - 0.006, 0.336], [W - 0.022, 0.3525], [W - 0.05, 0.3595], [W - 0.09, 0.3608], [0, 0.3612]], ctl = [...half.map(([x, r]) => [-x, r]), ...half.slice(0, -1).reverse()];
    const n = hero ? 16 : mid ? 12 : 8, prof = Array.from({ length: n + 1 }, (_, i) => bspline(ctl, i / n));
    // v is geometric: 0..0.3 inner wall, 0.3..0.7 tread, 0.7..1 outer wall. Bead points sit inboard of the shoulder, so the wall is told by radius first
    const vOf = (x, r) => { const e = clamp((r - 0.231) / (0.356 - 0.231)); const T = W - 0.022; return r < 0.34 || Math.abs(x) >= T ? (x > 0 ? 1 - 0.3 * e : 0.3 * e) : 0.5 + 0.2 * x / T; };
    b.lathe('tyre', c, prof, hero && front ? 60 : seg, { ...spin, uv: (o, u, i, t, a, r) => { o.u = s > 0 ? u : 1 - u; o.v = vOf(prof[i][0], prof[i][1]); } });
    /* rim: flange, lip, barrel */
    const M = { color: '#23252a', metal: 1, rough: 0.34 };
    b.lathe('misc', c, [[W - 0.034, 0.234], [W - 0.012, 0.236], [W - 0.006, 0.2325], [W - 0.008, 0.2275], [W - 0.022, 0.2225], [W - 0.03, 0.214]], hero && front ? 48 : sr, { ...spin, ...M, face: [1, 0, 0], color: '#3a3d44' });
    if (mid) { b.lathe('misc', c, [[-W + 0.02, 0.236], [-W + 0.004, 0.234], [-W + 0.01, 0.2265], [-W + 0.05, 0.218], [W - 0.06, 0.2145]], hero ? 22 : sr, { ...spin, ...M, inward: true }); }
    /* aerodynamic cover, dished, printed */
    const cv = [[W - 0.029, 0.2145], [W - 0.026, 0.208], [W - 0.03, 0.198], [W - 0.044, 0.165], [W - 0.056, 0.138], [W - 0.066, 0.13], [W - 0.082, 0.128]];
    b.lathe('paint', c, mid ? cv : [...cv.slice(0, 5), [W - 0.06, 0.02]], sr, { ...spin, face: [1, 0, 0], rough: 0.35, coat: 1, uv: (o, u, i, t, a, r) => uvIn(o, REG.cover, 0.3 + s * -Math.cos(a) * r / 0.215 * 0.29, 0.3 - Math.sin(a) * r / 0.215 * 0.29) });
    if (!mid) { b.patch('misc', 2, 13, (i, j, o) => { const a = (j / 12) * TAU; o.x = c[0] - W + 0.03; o.y = 0.36 + Math.sin(a) * 0.235 * i; o.z = c[2] + Math.cos(a) * 0.235 * i; }, { ...hub, face: [-1, 0, 0], color: '#08080a', rough: 0.8 }); continue; }
    /* ten twin-section spokes and centre bell */
    for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU, S = (r, x, da) => [c[0] + x, c[1] + Math.sin(a + da) * r, c[2] + Math.cos(a + da) * r]; b.sweep('misc', [S(0.048, W - 0.078, 0), S(0.09, W - 0.088, 0.05), S(0.14, W - 0.082, 0.09)], circle(hero ? 5 : 4, 0.7), (t) => [0.02, lerp(0.02, 0.014, t)], { ...spin, ...M, color: '#4a4e57', rough: 0.28, cap: 0, up: [1, 0, 0], glow: 8 }); }
    b.lathe('misc', c, [[W - 0.083, 0.129], [W - 0.086, 0.09], [W - 0.078, 0.046]], hero ? 26 : sr, { ...spin, thin: 1, glow: 9, color: '#050506', rough: 0.5, face: [1, 0, 0] }); // what the turning spokes average to; collapsed while the wheel is slow
    b.lathe('misc', c, [[W - 0.092, 0.062], [W - 0.074, 0.058], [W - 0.066, 0.05], [W - 0.064, 0.041], [W - 0.07, 0.039]], I(24, 8), { ...spin, color: '#2c2f36', metal: 1, rough: 0.3, face: [1, 0, 0] });
    // wheel nut: castellated, anodised
    const nut = s > 0 ? '#b3122a' : '#1549b8', K = I(18, 8); b.lathe('misc', c, [[W - 0.072, 0.0385], [W - 0.05, 0.0365], [W - 0.046, 0.033], [W - 0.046, 0.025], [W - 0.062, 0.022], [W - 0.085, 0.02], [W - 0.085, 0.0]], K, { ...spin, color: nut, metal: 1, rough: 0.26, face: [1, 0, 0] });
    if (hero) for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; b.blob('misc', [c[0] + W - 0.047, c[1] + Math.sin(a) * 0.029, c[2] + Math.cos(a) * 0.029], [0.007, 0.0055, 0.0055], 0.5, { ...spin, glow: 26, color: nut, metal: 1, rough: 0.3 }, null, 3); }
    /* brake disc with drilled edge look, glows through the cover's centre */
    const G = { ...spin, glow: 2 + w, color: '#1b1a1a', rough: 0.5, metal: 0.3 }; b.lathe('misc', c, [[W - 0.105, 0.06], [W - 0.104, 0.172], [W - 0.14, 0.172], [W - 0.141, 0.06]], hero ? 18 : sr, { ...G, hard: true });
    /* caliper + inboard drum (static on hub) */
    const dx = -W + 0.012; b.lathe('carbon', c, [[W - 0.15, 0.2], [dx + 0.03, 0.208], [dx + 0.008, 0.204], [dx, 0.192], [dx - 0.004, 0.16], [dx - 0.02, 0.11], [dx - 0.024, 0.04], [dx - 0.024, 0.0]], I(16, 12), hub);
    // duct scoop on the inboard face
    const L = I(14, 8), z0 = c[2] + (front ? 0.12 : 0.14), sc = Array.from({ length: L }, (_, i) => { const a = (i / L) * TAU, p = (x, e) => Math.sign(x) * Math.abs(x) ** e; return [(c[0] + dx - 0.038 + p(Math.cos(a), 0.6) * 0.03) * s, c[1] + 0.02 + p(Math.sin(a), 0.6) * (front ? 0.085 : 0.1), z0]; });
    b.duct('misc', sc, { lip: 0.005, depth: 0.1, shrink: 0.7, lipName: 'carbon', steps: 3 }, { bone: 1 + w });
    b.patch('carbon', 5, L + 1, (i, j, o) => { const p = sc[j % L], t = i / 4, k = Math.cos(t * 1.35); o.x = lerp(c[0] + dx - 0.008, p[0] * s, k); o.y = c[1] + 0.02 + (p[1] - c[1] - 0.02) * lerp(1, k, 0.35); o.z = z0 - t * 0.2; }, hub);
    // brake duct winglets
    for (let k = 0; k < (front ? 2 : 4); k++) b.sweep('carbon', [[c[0] + dx - 0.01, c[1] + (front ? -0.14 - k * 0.03 : 0.17 - k * 0.09), c[2] - 0.02], [c[0] + dx - 0.075, c[1] + (front ? -0.15 - k * 0.03 : 0.185 - k * 0.09), c[2] - 0.03]], strut(8), () => [front ? 0.13 : 0.2, 0.006], { s, bone: 9 + w, up: [0, 1, 0.25], cap: 1, capLen: 0.2 });
  }
  if (!mid) return;
  /* suspension arms: inner end on chassis, outer end on upright; straight by construction */
  // Where a link crosses the bodywork it gets a flared carbon boot, so nothing ends in the open.
  const inside = (skin, x, y, z) => { let c = false, q = null; for (let i = 0; i <= 40; i++) { const p = skin.raw(z, i / 40); if (q && (p[1] > y) !== (q[1] > y) && x < q[0] + (p[0] - q[0]) * (y - q[1]) / (p[1] - q[1])) c = !c; q = p; } return c; };
  const arm = (w, p0, p1, chord, th, o = {}) => { const s = w % 2 ? -1 : 1, n = hero ? 8 : 6, skin = w < 2 ? tub : body, P = (t) => p0.map((v, i) => lerp(v, p1[i], t)), len = Math.hypot(...p0.map((v, i) => p1[i] - v)); let t0 = 0.45; for (let i = 0; i <= 120; i++) { const t = 0.45 - i / 200; if (inside(skin, ...P(t))) { t0 = t; break; } if (i === 120) t0 = 0; }
    const a = Math.max(-0.12, t0 - 0.05 / len), k = [0, 0.05, 0.09, 0.14, 0.2].map((d) => a + d / len), T = [...(hero ? k : [a, k[3]]), 1]; // flare over the first 15 cm
    b.sweep(o.ch || 'carbon', T.map(P), strut(n), (t, i) => { const e = (T[i] - t0) * len, f = o.plain ? 0 : smooth(0.06, -0.008, e); return [chord * (1 + 0.5 * f), th * (1 + 1.5 * f)]; }, { s, bone: 0, bone2: o.steer ? 1 + w : 9 + w, up: o.up || [0, 1, 0.12], cap: 0, ...o, joints: (t, i) => [0, o.steer ? 1 + w : 9 + w, clamp(T[i])] });
    if (hero && !o.plain && t0 > 0) b.blob('carbon', P(t0 + 0.004 / len), [0.011, th * 0.5 + 0.011, chord * 0.5 + 0.022], 0.8, { s }, null, 4); // seal ring
    if (hero && !o.plain) b.blob('misc', p1, [0.02, 0.016, 0.02], 0.8, { s, bone: 9 + w, color: '#8f949c', metal: 1, rough: 0.3 }, null, 3); };
  for (const w of [0, 1]) { // front: push-rod
    arm(w, [0.10, 0.418, 1.97], [0.655, 0.505, 1.765], 0.062, 0.017); arm(w, [0.150, 0.462, 1.50], [0.655, 0.505, 1.745], 0.062, 0.017);
    arm(w, [0.12, 0.285, 2.03], [0.665, 0.225, 1.77], 0.066, 0.018); arm(w, [0.175, 0.265, 1.44], [0.665, 0.225, 1.74], 0.066, 0.018);
    arm(w, [0.125, 0.466, 1.70], [0.625, 0.255, 1.755], 0.034, 0.02); arm(w, [0.125, 0.335, 2.09], [0.665, 0.30, 1.885], 0.052, 0.016, { steer: true });
  }
  for (const w of [2, 3]) { // rear: pull-rod + driveshaft
    arm(w, [0.10, 0.475, -1.50], [0.60, 0.50, -1.72], 0.07, 0.018); arm(w, [0.085, 0.44, -2.0], [0.60, 0.50, -1.77], 0.07, 0.018);
    arm(w, [0.22, 0.215, -1.44], [0.60, 0.215, -1.72], 0.07, 0.018); arm(w, [0.13, 0.225, -2.08], [0.60, 0.215, -1.78], 0.07, 0.018);
    arm(w, [0.19, 0.19, -1.62], [0.585, 0.46, -1.70], 0.034, 0.02); arm(w, [0.11, 0.30, -2.1], [0.6, 0.30, -1.88], 0.05, 0.016);
    arm(w, [0.15, 0.345, -1.78], [0.62, 0.36, -1.75], 0.052, 0.052, { ch: 'misc', color: '#3c3f45', metal: 1, rough: 0.35, plain: true });
  }
}
