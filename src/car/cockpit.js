// Driver, helmet, steering wheel and cockpit interior. Bones: 14 steering wheel, 15 head.
import * as THREE from 'three';
import { Builder, bspline, clamp, lerp, smooth, circle, strut, mirrorX, curve, TAU } from './builder.js';
import { REG, uvIn, swatch } from './atlas.js';
import { tub, openHalf } from './body.js';
export const WHEEL_C = [0, 0.588, 0.455], WHEEL_TILT = -0.42, HEAD = [0, 0.60, -0.05];
const HC = [0, 0.715, -0.035];
const wheelM = new THREE.Matrix4().makeRotationX(-WHEEL_TILT).setPosition(...WHEEL_C); // local -Z faces the driver
export const wheelPoint = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(wheelM);

const lerp3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
export const ARM = { S: [0.202, 0.552, -0.02], E: [0.236, 0.444, 0.178], W: wheelPoint(0.1475, -0.064, -0.122).toArray() }; // left shoulder, elbow, wrist at rest
export function buildCockpit(b, q) {
  const I = (n, m = 2) => Math.max(m, Math.round(n * q)), hero = q >= 0.7, mid = q > 0.3, F = { rough: 0.85 };
  /* helmet: superellipsoid with chin bar, painted from the livery atlas */
  const R = I(22, 8), C = I(34, 12), shape = (lon, lat, off = 0) => { // lon 0 = forward, + = left
    const cl = Math.cos(lat), sl = Math.sin(lat), f = Math.cos(lon) * cl, chin = smooth(-0.15, -0.75, lat) * Math.max(0, Math.cos(lon)), brow = smooth(0.9, 0.35, lat) * smooth(0.0, 0.3, lat) * Math.max(0, Math.cos(lon)) * 0.004;
    const rx = 0.1205 + off, ry = (sl > 0 ? 0.128 : 0.135) + off, rz = 0.142 + off; return [Math.sin(lon) * cl * rx * (1 - 0.10 * smooth(0, -1, lat)), sl * ry, f * rz + chin * 0.030 + brow - (f < 0 ? f * 0.006 : 0)]; };
  b.patch('paint', R + 1, C + 1, (i, j, o) => { const lat = lerp(1.5707, -1.12, i / R), lon = (j / C) * TAU - Math.PI, p = shape(lon, lat); o.x = HC[0] + p[0]; o.y = HC[1] + p[1]; o.z = HC[2] + p[2]; uvIn(o, REG.helmet, (0.5 + lon / TAU) * 1.56, (1.5707 - lat) / 2.75 * 0.78); }, { bone: 15, rough: 0.25, coat: 1 });
  // visor, with its surround and tear-off tabs
  const V = I(26, 8), top = (l) => 0.40 - 0.10 * Math.pow(Math.abs(l) / 1.35, 3), bot = (l) => -0.20 + 0.20 * Math.pow(Math.abs(l) / 1.35, 2.2);
  const vis = (name, off, grow, o2) => b.patch(name, I(8, 4) + 1, V + 1, (i, j, o) => { const lon = lerp(-1.35 - grow, 1.35 + grow, j / V), t = i / I(8, 4), lat = lerp(top(lon) + grow, bot(lon) - grow, t), e = Math.min(1, Math.min(i, I(8, 4) - i, j, V - j)), p = shape(lon, lat, off * (e ? 1 : 0.1)); o.x = HC[0] + p[0]; o.y = HC[1] + p[1]; o.z = HC[2] + p[2]; }, { bone: 15, face: [0, 0, 1], ...o2 });
  vis('misc', 0.0022, 0.05, { color: '#08080a', rough: 0.5 }); vis('misc', 0.0052, 0, { color: '#4a3a2a', metal: 1, rough: 0.035, glow: 6 });
  if (mid) { mirrorX((s) => { const p = shape(1.42, 0.12, 0.004); b.blob('misc', [HC[0] + p[0], HC[1] + p[1], HC[2] + p[2]], [0.006, 0.017, 0.017], 0.9, { s, bone: 15, color: '#1a1b1f', rough: 0.35 }, null, I(10, 4)); });
    // rear spoiler and crown vents
    b.patch('paint', 3, I(16, 6) + 1, (i, j, o) => { const lon = Math.PI + lerp(-0.8, 0.8, j / I(16, 6)), p = shape(lon, lerp(0.62, 0.45, i / 2), [0.0005, 0.013, 0.001][i] * Math.max(0, Math.sin(Math.PI * j / I(16, 6))) ** 0.4); o.x = HC[0] + p[0]; o.y = HC[1] + p[1]; o.z = HC[2] + p[2] - (i === 1 ? 0.012 : 0); swatch(3)(o); }, { bone: 15, face: [0, 1, -1], coat: 1, rough: 0.3 });
    mirrorX((s) => b.blob('misc', [0.026, HC[1] + 0.118, HC[2] + 0.058], [0.011, 0.004, 0.018], 0.7, { s, bone: 15, color: '#050506', rough: 0.6 }, new THREE.Matrix4().makeRotationX(0.42), I(8, 4)));
  }
  /* headrest: U-shaped padded collar inside the rim */
  const hp = [], hn = I(22, 8), hk = [[0.200, 0.17], [0.206, 0.08], [0.206, -0.06], [0.196, -0.17], [0.13, -0.245], [0, -0.262]], ha = [...hk, ...hk.slice(0, -1).reverse().map(([x, z]) => [-x, z])]; for (let i = 0; i <= hn; i++) { const p = bspline(ha, i / hn), k = smooth(0.24, 0.02, p[1]); hp.push([p[0], 0.668 + 0.026 * k, p[1]]); }
  b.sweep('misc', hp, circle(I(10, 6), 0.55), (t) => { const e = Math.abs(t - 0.5) * 2; return [lerp(0.085, 0.052, e), lerp(0.12, 0.062, smooth(0.5, 1, e))]; }, { color: '#15161a', ...F, cap: 1 });
  b.blob('misc', [0, 0.715, -0.275], [0.15, 0.085, 0.055], 0.55, { color: '#101114', rough: 0.8 }, null, I(12, 4));
  /* torso, shoulders, belts, HANS */
  const S = [[0.66, 0.05, 0.05, -0.05], [0.632, 0.085, 0.07, -0.045], [0.60, 0.165, 0.095, -0.03], [0.565, 0.2, 0.115, -0.015], [0.48, 0.2, 0.13, 0.02], [0.36, 0.18, 0.13, 0.06], [0.2, 0.17, 0.13, 0.1]];
  b.patch('misc', S.length, I(28, 8) + 1, (i, j, o) => { const a = (j / I(28, 8)) * TAU, p = (x) => Math.sign(x) * Math.abs(x) ** 0.8, r = S[i]; o.x = p(Math.sin(a)) * r[1]; o.y = r[0]; o.z = r[3] + p(Math.cos(a)) * r[2]; }, { color: '#8a8d95', ...F, glow: 7 });
  if (mid) { mirrorX((s) => { const strap = [[0.058, 0.655, -0.10], [0.068, 0.648, -0.02], [0.075, 0.605, 0.075], [0.066, 0.52, 0.135], [0.035, 0.42, 0.18]]; b.sweep('misc', Array.from({ length: I(12, 5) }, (_, i) => bspline(strap, i / (I(12, 5) - 1))), circle(6, 0.4), () => [0.046, 0.005], { s, up: [0, 0.5, 1], color: '#b8101a', rough: 0.75, cap: 0 });
      const hans = [[0.085, 0.665, -0.115], [0.088, 0.66, -0.03], [0.092, 0.617, 0.05]]; b.sweep('carbon', Array.from({ length: I(8, 4) }, (_, i) => bspline(hans, i / (I(8, 4) - 1))), circle(8, 0.5), () => [0.05, 0.014], { s, up: [0, 0.5, 1], cap: 1 }); });
    b.sweep('carbon', Array.from({ length: 9 }, (_, i) => { const a = (i / 8 - 0.5) * 2.5; return [Math.sin(a) * 0.1, 0.672, -0.05 - Math.cos(a) * 0.085]; }), circle(8, 0.5), () => [0.014, 0.05], { cap: 1 }); }
  /* arms: torso -> upper arm -> forearm -> wheel, posed by the two-bone solver in index.js */
  mirrorX((s) => {
    const { S: Sh, E, W: Wr } = ARM, J = s > 0 ? 16 : 18, A = [[0.115, 0.578, -0.04], [0.185, 0.578, -0.012], [0.222, 0.515, 0.06], [0.240, 0.446, 0.150], [0.232, 0.440, 0.215], lerp3(E, Wr, 0.62), Wr, lerp3(E, Wr, 1.01)], n = I(27, 8), Q = (i) => (i <= n - 4 ? 0.75 * i / (n - 4) : [0.956, 0.976, 0.991, 1][i - n + 3]), P = Array.from({ length: n + 1 }, (_, i) => (i <= n - 4 ? bspline(A, Q(i)) : lerp3(bspline(A, 0.75), A[7], (i - n + 4) / 4))), dot = (a, b, c, d) => (a[0] - b[0]) * (d[0] - c[0]) + (a[1] - b[1]) * (d[1] - c[1]) + (a[2] - b[2]) * (d[2] - c[2]), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), La = dist(Sh, E), Lb = dist(E, Wr);
    const joints = (t, i) => { const p = P[clamp(i, 0, n)], u = dot(p, Sh, Sh, E) / La, f = dot(p, E, E, Wr) / Lb, e = (dot(p, E, Sh, E) / La + f) / 2; if (u < 0.06) return [0, J, smooth(-0.03, 0.06, u)]; if (f > Lb - 0.03) return [J + 1, 14, smooth(Lb - 0.03, Lb + 0.02, f)]; return [J, J + 1, smooth(-0.085, 0.085, e)]; };
    const sleeve = (t) => lerp(0.102, 0.078, smooth(0.08, 0.5, t)) - 0.017 * smooth(0.5, 0.88, t) + 0.0018 * Math.exp(-(((t - 0.962) / 0.020) ** 2)) - 0.020 * Math.max(0, (t - 0.962) / 0.038) ** 2;
    // sleeve: seamed cloth, gathered at the elbow and wrist
    b.sweep('misc', P, circle(I(24, 7)), (x, i) => { const t = Q(i), el = Math.exp(-(((t - 0.52) / 0.12) ** 2)), k = sleeve(t) + (0.0024 + 0.0030 * el) * Math.sin(t * 58 + Math.sin(t * 19)) * smooth(0.12, 0.3, t) * smooth(1, 0.86, t); return [k, k * (0.96 + 0.05 * el)]; }, { s, joints, color: '#8a8d95', ...F, glow: 7, up: [0, 0, 1], cap: 0 });
    if (hero) for (const [da, w] of [[0.9, 0.0095]]) b.sweep('misc', P, circle(4), (t) => [w, 0.0022], { s, joints, glow: 28, ...F, up: [0, 0, 1], cap: 0, shift: (x) => { const k = sleeve(Q(Math.round(x * n))) / 2 + 0.0012; return [Math.cos(da) * k, Math.sin(da) * k * 0.96, da]; } }); // piping
    if (mid) gloves(b, s, I, hero);
  });
  if (mid) steeringWheel(b, q, hero);
  if (mid) { b.blob('misc', [0, 0.41, 0.225], [0.034, 0.034, 0.012], 0.8, { color: '#2a2c31', metal: 1, rough: 0.35 }, null, I(10, 4)); b.sweep('misc', [[0, 0.40, 0.22], [0, 0.33, 0.27], [0, 0.22, 0.30]], circle(6, 0.4), () => [0.05, 0.006], { color: '#b8101a', rough: 0.75, cap: 0, up: [0, 0.6, 1] }); b.blob('misc', [0, 0.2, 0.12], [0.2, 0.05, 0.3], 0.5, { color: '#1c1d21', rough: 0.9 }, null, I(8, 4)); }
  // thighs and shins reaching into the footwell, crotch strap
  if (mid) b.blob('misc', [0, 0.624, 0.60], [0.075, 0.010, 0.04], 0.6, { color: '#0a0a0c', rough: 0.8 }, null, I(8, 4)); // dash pad
  if (mid) mirrorX((s) => { const L = [[0.10, 0.24, 0.02], [0.115, 0.31, 0.2], [0.12, 0.40, 0.42], [0.10, 0.40, 0.62], [0.085, 0.36, 0.95]]; b.sweep('misc', Array.from({ length: I(12, 5) }, (_, i) => bspline(L, i / (I(12, 5) - 1))), circle(I(14, 6)), (t) => [lerp(0.17, 0.12, t), lerp(0.16, 0.115, t)], { s, color: '#8a8d95', ...F, glow: 7, up: [0, 1, 0.2] }); });
  /* legs tunnel, dash hoop, seat */
  if (mid) { b.patch('misc', 9, 13, (i, j, o) => { const z = lerp(0.62, -0.3, i / 8), a = lerp(-1.62, 1.62, j / 12), w = 0.232, h = 0.5; o.x = Math.sin(a) * w; o.y = 0.56 - Math.cos(a) * h * 0.8 ; o.z = z; }, { inward: true, face: [0, 1, 0], color: '#26282d', rough: 0.8, inward: false });
    b.sweep('carbon', Array.from({ length: I(18, 6) + 1 }, (_, i) => { const a = (i / I(18, 6) - 0.5) * 2.9; return [Math.sin(a) * 0.21, 0.532 + Math.cos(a) * 0.098, 0.60 - 0.02 * Math.cos(a)]; }), circle(8, 0.6), () => [0.03, 0.022], { cap: 0, up: [0, 0, 1] });
    b.patch('misc', 2, 11, (i, j, o) => { const a = (j / 10 - 0.5) * 2.9; o.x = Math.sin(a) * 0.21 * i; o.y = 0.535 + (Math.cos(a) * 0.098) * i - (i ? 0 : 0.2); o.z = 0.615; }, { face: [0, 0, -1], color: '#15161a', rough: 1 });
    mirrorX((s) => { b.blob('misc', [0.215, 0.61, 0.36], [0.008, 0.018, 0.03], 0.5, { s, color: '#22242a', rough: 0.4 }, null, I(8, 4)); b.blob('misc', [0.209, 0.615, 0.36], [0.005, 0.006, 0.006], 0.8, { s, color: s > 0 ? '#e0b010' : '#d01818', rough: 0.35 }, null, I(6, 4)); }); }
}

/** Driving glove on the grip: palm and back of the hand, four separate fingers wrapped behind the rim, jointed thumb inside it, soft cuff. Panels match the overalls. */
function gloves(b, s, I, hero) {
  const G = { s, bone: 14, glow: 27, rough: 0.85 }, D = { ...G, color: '#33363f' }, L = { ...G, glow: 7 }, seamC = { ...G, color: '#8f939c' }, W = (p) => wheelPoint(...p).toArray(), path = (c, n) => Array.from({ length: n + 1 }, (_, i) => W(bspline(c, i / n))), bump = (t, c, w) => Math.exp(-(((t - c) / w) ** 2)), up = [1, 0, 0];
  // back of the hand and palm: wrist towards the driver, knuckles outside the grip
  const H = [[0.149, -0.055, -0.108], [0.150, -0.046, -0.090], [0.155, -0.026, -0.064], [0.1620, -0.006, -0.036], [0.1650, 0.0, -0.014], [0.1645, 0.0, 0.000]];
  b.sweep('misc', path(H, I(13, 5)), circle(I(18, 7), 0.84), (t) => [lerp(0.049, 0.030, smooth(0.15, 0.75, t)) - 0.007 * smooth(0.75, 1, t), lerp(0.052, 0.082, smooth(0.15, 0.72, t)) - 0.006 * smooth(0.85, 1, t)], { ...D, up, cap: 1, capLen: 0.25 });
  // padded panel over the back of the hand, in the colour of the overalls
  if (hero) b.sweep('misc', path([[0.1625, -0.034, -0.071], [0.1715, -0.017, -0.050], [0.1760, -0.006, -0.032], [0.1765, -0.002, -0.022]], 7), circle(12, 0.8), (t) => [0.0095, lerp(0.034, 0.062, smooth(0, 0.8, t))], { ...L, up, cap: 2, capLen: 0.4 });
  for (let k = 0; k < 4; k++) { const y = 0.0318 - k * 0.0212, d = [0, 0.0028, 0.0016, -0.0024][k], r = [0.0194, 0.0200, 0.0192, 0.0168][k], m = hero ? 9 : 4;
    const c = [[0.1615 + d, y * 0.84 - 0.002, -0.041], [0.1680 + d, y * 0.95, -0.022], [0.1725 + d, y, -0.003], [0.1695 + d, y + 0.0005, 0.0165], [0.1575, y + 0.001, 0.0285], [0.1415, y + 0.001, 0.0300], [0.1290, y, 0.0235], [0.1220, y, 0.0130]];
    const size = (t) => { const e = lerp(r, r * 0.80, t) * (1 + 0.20 * bump(t, 0.17, 0.06) + 0.10 * bump(t, 0.46, 0.055) + 0.06 * bump(t, 0.72, 0.05) - 0.07 * bump(t, 0.32, 0.07)); return [e, e * 0.97]; };
    b.sweep('misc', path(c, m), circle(hero ? 9 : 5), size, { ...D, up: [0, 1, 0.3], cap: hero ? 2 : 1 });
    if (hero) b.sweep('misc', path(c.slice(1, 6).map(([x, yy, z], i) => { const a = [-0.25, 0.1, 0.7, 1.25, 1.8][i]; return [x + Math.cos(a) * r * 0.49, yy, z + Math.sin(a) * r * 0.49]; }), 7), circle(4), () => [0.0020, 0.0014], { ...seamC, up: [0, 1, 0.3], cap: 0 }); }
  // thumb: two joints, tapering, resting on the grip short of the buttons
  const th = [[0.1555, -0.020, -0.046], [0.1510, 0.004, -0.0565], [0.1425, 0.0275, -0.0505], [0.1330, 0.0370, -0.0395], [0.1255, 0.0405, -0.0300], [0.1205, 0.0400, -0.0240]];
  b.sweep('misc', path(th, hero ? 13 : 4), circle(hero ? 11 : 5), (t) => { const e = (lerp(0.030, 0.0165, smooth(0, 0.95, t)) + 0.016 * smooth(0.34, 0.02, t) ** 1.5) * (1 + 0.10 * bump(t, 0.56, 0.08) - 0.05 * bump(t, 0.74, 0.07) + 0.05 * bump(t, 0.9, 0.08)); return [e, e * 0.88]; }, { ...D, up: [0, 1, 0.3], cap: hero ? 2 : 1, capLen: 0.45, glow: 31 });
  if (hero) b.sweep('misc', path(th.slice(1, 5).map(([x, y, z], i) => [x + 0.001, y + 0.0035, z - [0.0125, 0.0112, 0.0098, 0.0086][i]]), 8), circle(4), () => [0.0020, 0.0014], { ...seamC, up: [0, 1, 0.3], cap: 0 });
  // soft cuff in the overall colour with a rolled hem and a wrist strap; its open end follows the forearm
  const EB = s > 0 ? 17 : 19, cuffJ = (t) => [EB, 14, lerp(0.45, 1, smooth(0, 1, t))], aw = (k) => lerp3(ARM.W, ARM.E, k), cu = [aw(0.11), aw(0.04), W([0.1490, -0.054, -0.103]), W([0.1500, -0.046, -0.090])], cn = hero ? 8 : 3;
  b.sweep('misc', Array.from({ length: cn + 1 }, (_, i) => bspline(cu, i / cn)), circle(I(28, 7)), (t) => { const e = lerp(0.0520, 0.0575, smooth(0, 0.45, t)) - 0.0022 * smooth(0.45, 1, t) + 0.0005 * Math.sin(t * 34); return [e, e * 1.03]; }, { ...L, glow: 32, joints: cuffJ, up, cap: 1, capLen: 0.05 });
  if (hero) b.sweep('misc', path([[0.1482, -0.060, -0.114], [0.1492, -0.053, -0.101]], 3), circle(I(28, 7)), (t) => { const e = 0.0606 - 0.002 * t + 0.0015 * Math.sin(t * Math.PI); return [e, e * 1.03]; }, { ...G, color: '#15161a', joints: (t) => cuffJ(0.55 + 0.3 * t), up, cap: 1, capLen: 0.03 });
}

export const DISPLAY = { w: 0.098, h: 0.058, y: 0.012, z: -0.0245 };
function steeringWheel(b, q, hero) {
  const I = (n, m = 2) => Math.max(m, Math.round(n * q)), M = wheelM, O = { bone: 14 }, W = (x, y, z) => wheelPoint(x, y, z).toArray();
  // body plate: butterfly outline with thickness
  const N = I(44, 18), out = (a) => { const c = Math.cos(a), s = Math.sin(a), p = (x, e) => Math.sign(x) * Math.abs(x) ** e; const x = p(c, 0.62) * 0.118, y = p(s, 0.66) * (s > 0 ? 0.066 : 0.070) * (1 - 0.10 * smooth(0.4, 1, Math.abs(c))); return [x, y - 0.004 * smooth(0.02, 0.5, -s)]; };
  const pr = [[0, -0.0205], [0.80, -0.0205], [0.95, -0.018], [1, -0.011], [1, 0.006], [0.94, 0.012], [0, 0.014]];
  b.patch('carbon', pr.length, N + 1, (i, j, o) => { const p = out(((j % N) / N) * TAU), v = wheelPoint(p[0] * pr[i][0], p[1] * pr[i][0], pr[i][1]); o.x = v.x; o.y = v.y; o.z = v.z; }, O);
  // rubber grips
  mirrorX((s) => { const g = [[0.112, 0.062, -0.006], [0.134, 0.058, -0.003], [0.142, 0.03, 0], [0.1385, -0.005, 0], [0.139, -0.04, 0], [0.128, -0.068, -0.002], [0.106, -0.07, -0.006]]; b.sweep('misc', Array.from({ length: I(22, 8) + 1 }, (_, i) => bspline(g, i / I(22, 8))).map((p) => W(...p)), circle(I(12, 6)), () => [0.027, 0.031], { ...O, s, color: '#0d0d0f', rough: 0.9, up: [0, 0.4, 1] });
    // shift and clutch paddles
    b.sweep('carbon', [W(0.05, 0.02, 0.03), W(0.09, 0.03, 0.034), W(0.118, 0.034, 0.03)], strut(8), () => [0.045, 0.004], { ...O, s, up: [0, 1, 0.4] }); });
  // screen bezel and rev-LED housing
  const D = DISPLAY; b.blob('misc', W(0, D.y, -0.0205), [D.w / 2 + 0.006, D.h / 2 + 0.006, 0.0035], 0.25, { ...O, color: '#050506', rough: 0.35 }, new THREE.Matrix4().makeRotationX(-WHEEL_TILT), I(10, 5));
  for (let k = 0; k < 15; k++) { const x = (7 - k) * 0.0072; b.blob('misc', W(x, 0.0525, -0.0215), [0.0026, 0.0026, 0.0022], 1, { ...O, glow: 10 + k, color: k < 5 ? '#0c9a2a' : k < 10 ? '#c21010' : '#3a28d8', rough: 0.2 }, null, 3); }
  const T = new THREE.Matrix4().makeRotationX(Math.PI / 2 - WHEEL_TILT);
  const knob = (x, y, r, h, col, cap) => { const pts = [W(x, y, -0.019), W(x, y, -0.021 - h)]; b.sweep('misc', pts, circle(hero ? (r > 0.01 ? 16 : 10) : 5), () => [r * 2, r * 2], { ...O, color: '#1b1c20', rough: 0.45, up: [0, 1, 0], cap: 1, capLen: 0.12 }); b.sweep('misc', [W(x, y, -0.021 - h), W(x, y, -0.0225 - h)], circle(hero ? (r > 0.01 ? 16 : 10) : 5), () => [r * 1.58, r * 1.58], { ...O, color: col, rough: 0.35, up: [0, 1, 0], cap: hero ? 2 : 1, capLen: 0.14 }); };
  // buttons: x>0 is the driver's left
  for (const [x, y, c] of [[0.074, 0.043, '#e8e23a'], [0.093, 0.032, '#e0e0e0'], [0.074, 0.018, '#18a34a'], [0.094, 0.008, '#e06a10'], [-0.074, 0.043, '#d01818'], [-0.093, 0.032, '#1d6fe0'], [-0.074, 0.018, '#e8e23a'], [-0.094, 0.008, '#e8e8e8'], [0.074, -0.006, '#1d6fe0'], [-0.074, -0.006, '#c026d3']]) knob(x, y, 0.0062, 0.004, c);
  for (const [x, y, c] of [[0.052, -0.046, '#d8d8dc'], [0, -0.05, '#d01818'], [-0.052, -0.046, '#d8a010']]) { knob(x, y, 0.0125, 0.009, c); b.sweep('misc', [W(x, y + 0.002, -0.0325), W(x, y + 0.011, -0.0325)], circle(4), () => [0.0022, 0.0022], { ...O, color: '#ffffff', rough: 0.5, up: [0, 0, 1], cap: 0 }); }
  for (const [x, y] of [[0.088, -0.028], [-0.088, -0.028]]) { const pts = [W(x - 0.0045, y, -0.024), W(x + 0.0045, y, -0.024)]; b.sweep('misc', pts, circle(hero ? 14 : 7), () => [0.02, 0.02], { ...O, color: '#c8a020', rough: 0.4, up: [0, 1, 0], cap: 1, capLen: 0.1 }); }
  // quick-release boss and column
  b.sweep('misc', [W(0, 0, 0.01), W(0, 0, 0.05)], circle(I(16, 8)), () => [0.06, 0.06], { ...O, color: '#9aa0a8', metal: 1, rough: 0.3, up: [0, 1, 0] }); b.sweep('carbon', [W(0, 0, 0.05), W(0, 0, 0.17)], circle(I(14, 6)), () => [0.04, 0.04], { up: [0, 1, 0], cap: 0 });
}
