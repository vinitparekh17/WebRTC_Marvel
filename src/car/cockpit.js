// Driver, helmet, steering wheel and cockpit interior. Bones: 14 steering wheel, 15 head.
import * as THREE from 'three';
import { Builder, bspline, clamp, lerp, smooth, circle, strut, mirrorX, curve, TAU } from './builder.js';
import { REG, uvIn, swatch } from './atlas.js';
import { tub, openHalf } from './body.js';
export const WHEEL_C = [0, 0.588, 0.455], WHEEL_TILT = -0.42, HEAD = [0, 0.60, -0.05];
const HC = [0, 0.715, -0.035];
const wheelM = new THREE.Matrix4().makeRotationX(-WHEEL_TILT).setPosition(...WHEEL_C); // local -Z faces the driver
export const wheelPoint = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(wheelM);

export function buildCockpit(b, q) {
  const I = (n, m = 2) => Math.max(m, Math.round(n * q)), hero = q >= 0.9, mid = q > 0.3, F = { rough: 0.85 };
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
    b.patch('paint', 3, I(16, 6) + 1, (i, j, o) => { const lon = Math.PI + lerp(-0.8, 0.8, j / I(16, 6)), p = shape(lon, lerp(0.62, 0.45, i / 2), [0.0005, 0.013, 0.001][i] * Math.sin(Math.PI * j / I(16, 6)) ** 0.4); o.x = HC[0] + p[0]; o.y = HC[1] + p[1]; o.z = HC[2] + p[2] - (i === 1 ? 0.012 : 0); swatch(3)(o); }, { bone: 15, face: [0, 1, -1], coat: 1, rough: 0.3 });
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
  /* arms: elbow on the chassis, wrist on the steering wheel */
  mirrorX((s) => {
    const gp = wheelPoint(0.136, 0.0, -0.016), wr = wheelPoint(0.142, -0.05, -0.065), A = [[0.12, 0.575, -0.035], [0.20, 0.572, 0.0], [0.23, 0.52, 0.08], [0.225, 0.475, 0.17], [0.20, 0.475, 0.265], [wr.x, wr.y - 0.012, wr.z - 0.03], [wr.x, wr.y, wr.z]], n = I(14, 6);
    b.sweep('misc', Array.from({ length: n + 1 }, (_, i) => bspline(A, i / n)), circle(I(18, 6)), (t) => [lerp(0.108, 0.048, t) + 0.005 * Math.sin(t * 38) * (1 - t), lerp(0.108, 0.046, t) + 0.005 * Math.sin(t * 38) * (1 - t)], { s, bone: 0, bone2: 14, w: (t) => smooth(0.4, 1, t), color: '#8a8d95', ...F, glow: 7, up: [0, 0, 1] });
    if (!mid) return;
    const Gl = { s, bone: 14, color: '#17181c', rough: 0.72 }, W = (x, y, z) => wheelPoint(x, y, z).toArray();
    b.sweep('misc', [W(0.142, -0.060, -0.076), W(0.142, -0.032, -0.05)], circle(I(22, 6)), () => [0.066, 0.061], { ...Gl, color: '#1d1f24', up: [0, 0, 1], cap: 1 });
    b.blob('misc', W(0.143, -0.012, -0.034), [0.026, 0.043, 0.024], 0.8, Gl, new THREE.Matrix4().makeRotationX(-WHEEL_TILT), I(18, 5));
    for (let k = 0; k < 4; k++) { const y = 0.026 - k * 0.0195, f = [[0.156, y, -0.03], [0.163, y + 0.001, -0.004], [0.155, y + 0.001, 0.021], [0.133, y, 0.024], [0.121, y, 0.014]]; b.sweep('misc', Array.from({ length: hero ? 7 : 4 }, (_, i, ) => bspline(f, i / (hero ? 6 : 3))).map((p) => W(...p)), circle(hero ? 7 : 5), (t) => [lerp(0.0215, 0.017, t), lerp(0.0215, 0.017, t)], { ...Gl, up: [0, 1, 0.3], cap: hero ? 2 : 1 }); }
    { const f = [[0.147, 0.012, -0.044], [0.13, 0.03, -0.042], [0.112, 0.036, -0.031], [0.1, 0.034, -0.024]]; b.sweep('misc', Array.from({ length: hero ? 8 : 4 }, (_, i) => bspline(f, i / (hero ? 7 : 3))).map((p) => W(...p)), circle(hero ? 8 : 5), (t) => [lerp(0.025, 0.018, t), lerp(0.025, 0.018, t)], { ...Gl, up: [0, 1, 0.3] }); }
  });
  if (mid) steeringWheel(b, q, hero);
  if (mid) { b.blob('misc', [0, 0.41, 0.225], [0.034, 0.034, 0.012], 0.8, { color: '#2a2c31', metal: 1, rough: 0.35 }, null, I(10, 4)); b.sweep('misc', [[0, 0.40, 0.22], [0, 0.33, 0.27], [0, 0.22, 0.30]], circle(6, 0.4), () => [0.05, 0.006], { color: '#b8101a', rough: 0.75, cap: 0, up: [0, 0.6, 1] }); b.blob('misc', [0, 0.2, 0.12], [0.2, 0.05, 0.3], 0.5, { color: '#060607', rough: 0.9 }, null, I(8, 4)); }
  // thighs and shins reaching into the footwell, crotch strap
  if (mid) b.blob('misc', [0, 0.644, 0.625], [0.075, 0.012, 0.04], 0.6, { color: '#0a0a0c', rough: 0.8 }, null, I(8, 4)); // dash pad
  if (mid) mirrorX((s) => { const L = [[0.10, 0.24, 0.02], [0.115, 0.31, 0.2], [0.12, 0.40, 0.42], [0.10, 0.40, 0.62], [0.085, 0.36, 0.95]]; b.sweep('misc', Array.from({ length: I(12, 5) }, (_, i) => bspline(L, i / (I(12, 5) - 1))), circle(I(14, 6)), (t) => [lerp(0.17, 0.12, t), lerp(0.16, 0.115, t)], { s, color: '#8a8d95', ...F, glow: 7, up: [0, 1, 0.2] }); });
  /* legs tunnel, dash hoop, seat */
  if (mid) { b.patch('misc', 9, 13, (i, j, o) => { const z = lerp(0.62, -0.3, i / 8), a = lerp(-1.9, 1.9, j / 12), w = 0.232, h = 0.5; o.x = Math.sin(a) * w; o.y = 0.56 - Math.cos(a) * h * 0.8 ; o.z = z; }, { inward: true, face: [0, 1, 0], color: '#0a0a0c', rough: 0.8, inward: false });
    b.sweep('carbon', Array.from({ length: I(18, 6) + 1 }, (_, i) => { const a = (i / I(18, 6) - 0.5) * 2.9; return [Math.sin(a) * 0.21, 0.545 + Math.cos(a) * 0.098, 0.60 - 0.02 * Math.cos(a)]; }), circle(8, 0.6), () => [0.03, 0.022], { cap: 0, up: [0, 0, 1] });
    b.patch('misc', 2, 11, (i, j, o) => { const a = (j / 10 - 0.5) * 2.9; o.x = Math.sin(a) * 0.21 * i; o.y = 0.545 + (Math.cos(a) * 0.098) * i - (i ? 0 : 0.2); o.z = 0.615; }, { face: [0, 0, -1], color: '#020203', rough: 1 });
    mirrorX((s) => { b.blob('misc', [0.215, 0.61, 0.36], [0.008, 0.018, 0.03], 0.5, { s, color: '#22242a', rough: 0.4 }, null, I(8, 4)); b.blob('misc', [0.209, 0.615, 0.36], [0.005, 0.006, 0.006], 0.8, { s, color: s > 0 ? '#e0b010' : '#d01818', rough: 0.35 }, null, I(6, 4)); }); }
}

export const DISPLAY = { w: 0.098, h: 0.058, y: 0.012, z: -0.0245 };
function steeringWheel(b, q, hero) {
  const I = (n, m = 2) => Math.max(m, Math.round(n * q)), M = wheelM, O = { bone: 14 }, W = (x, y, z) => wheelPoint(x, y, z).toArray();
  // body plate: butterfly outline with thickness
  const N = I(44, 18), out = (a) => { const c = Math.cos(a), s = Math.sin(a), p = (x, e) => Math.sign(x) * Math.abs(x) ** e; const x = p(c, 0.62) * 0.118, y = p(s, 0.66) * (s > 0 ? 0.066 : 0.070) * (1 - 0.10 * smooth(0.4, 1, Math.abs(c))); return [x, y - (s < 0 ? 0.004 : 0)]; };
  const pr = [[0, -0.0205], [0.80, -0.0205], [0.95, -0.018], [1, -0.011], [1, 0.006], [0.94, 0.012], [0, 0.014]];
  b.patch('carbon', pr.length, N + 1, (i, j, o) => { const p = out((j / N) * TAU), v = wheelPoint(p[0] * pr[i][0], p[1] * pr[i][0], pr[i][1]); o.x = v.x; o.y = v.y; o.z = v.z; }, O);
  // rubber grips
  mirrorX((s) => { const g = [[0.112, 0.062, -0.006], [0.134, 0.058, -0.003], [0.142, 0.03, 0], [0.1385, -0.005, 0], [0.139, -0.04, 0], [0.128, -0.068, -0.002], [0.106, -0.07, -0.006]]; b.sweep('misc', Array.from({ length: I(22, 8) + 1 }, (_, i) => bspline(g, i / I(22, 8))).map((p) => W(...p)), circle(I(12, 6)), () => [0.027, 0.031], { ...O, s, color: '#0d0d0f', rough: 0.9, up: [0, 0.4, 1] });
    // shift and clutch paddles
    b.sweep('carbon', [W(0.05, 0.02, 0.03), W(0.09, 0.03, 0.034), W(0.118, 0.034, 0.03)], strut(8), () => [0.045, 0.004], { ...O, s, up: [0, 1, 0.4] }); });
  // screen bezel and rev-LED housing
  const D = DISPLAY; b.blob('misc', W(0, D.y, -0.0205), [D.w / 2 + 0.006, D.h / 2 + 0.006, 0.0035], 0.25, { ...O, color: '#050506', rough: 0.35 }, new THREE.Matrix4().makeRotationX(-WHEEL_TILT), I(10, 5));
  for (let k = 0; k < 15; k++) { const x = (7 - k) * 0.0072; b.blob('misc', W(x, 0.0525, -0.0215), [0.0026, 0.0026, 0.0022], 1, { ...O, glow: 10 + k, color: k < 5 ? '#0c9a2a' : k < 10 ? '#c21010' : '#3a28d8', rough: 0.2 }, null, 3); }
  const T = new THREE.Matrix4().makeRotationX(Math.PI / 2 - WHEEL_TILT);
  const knob = (x, y, r, h, col, cap) => { const pts = [W(x, y, -0.019), W(x, y, -0.021 - h)]; b.sweep('misc', pts, circle(hero ? 14 : 5), () => [r * 2, r * 2], { ...O, color: '#17181b', rough: 0.45, up: [0, 1, 0], cap: 1, capLen: 0.12 }); b.sweep('misc', [W(x, y, -0.021 - h), W(x, y, -0.0225 - h)], circle(hero ? 12 : 5), () => [r * 1.5, r * 1.5], { ...O, color: col, rough: 0.35, up: [0, 1, 0], cap: 1, capLen: 0.06 }); };
  // buttons: x>0 is the driver's left
  for (const [x, y, c] of [[0.074, 0.043, '#e8e23a'], [0.093, 0.032, '#e0e0e0'], [0.074, 0.018, '#18a34a'], [0.094, 0.008, '#e06a10'], [-0.074, 0.043, '#d01818'], [-0.093, 0.032, '#1d6fe0'], [-0.074, 0.018, '#e8e23a'], [-0.094, 0.008, '#e8e8e8'], [0.074, -0.006, '#1d6fe0'], [-0.074, -0.006, '#c026d3']]) knob(x, y, 0.0062, 0.004, c);
  for (const [x, y, c] of [[0.052, -0.046, '#d8d8dc'], [0, -0.05, '#d01818'], [-0.052, -0.046, '#d8a010']]) { knob(x, y, 0.0125, 0.009, c); b.sweep('misc', [W(x, y + 0.002, -0.0325), W(x, y + 0.011, -0.0325)], circle(4), () => [0.0022, 0.0022], { ...O, color: '#ffffff', rough: 0.5, up: [0, 0, 1], cap: 0 }); }
  for (const [x, y] of [[0.088, -0.028], [-0.088, -0.028]]) { const pts = [W(x - 0.0045, y, -0.024), W(x + 0.0045, y, -0.024)]; b.sweep('misc', pts, circle(hero ? 14 : 7), () => [0.02, 0.02], { ...O, color: '#c8a020', rough: 0.4, up: [0, 1, 0], cap: 1, capLen: 0.1 }); }
  // quick-release boss and column
  b.sweep('misc', [W(0, 0, 0.01), W(0, 0, 0.05)], circle(I(16, 8)), () => [0.06, 0.06], { ...O, color: '#9aa0a8', metal: 1, rough: 0.3, up: [0, 1, 0] }); b.sweep('carbon', [W(0, 0, 0.05), W(0, 0, 0.17)], circle(I(14, 6)), () => [0.04, 0.04], { up: [0, 1, 0], cap: 0 });
}
