// Bodywork: monocoque, sidepods + engine cover (single class-A skin), airbox, fin, halo, mirrors, floor, diffuser, exhaust, crash structure.
import { Skin, bspline, curve, clamp, lerp, smooth, circle, strut, mirrorX, TAU } from './builder.js';
import { REG, uvSkin, uvIn, swatch } from './atlas.js';

/* ---------- monocoque ---------- */
//            z     top   bottom wTop  wMid  wBot
const TUB = [[2.872, 0.222, 0.218, 0.001, 0.001, 0.001], [2.868, 0.258, 0.182, 0.060, 0.074, 0.054], [2.75, 0.298, 0.158, 0.088, 0.112, 0.082], [2.45, 0.362, 0.165, 0.104, 0.128, 0.092], [2.1, 0.436, 0.192, 0.122, 0.146, 0.098],
  [1.75, 0.502, 0.215, 0.146, 0.172, 0.108], [1.4, 0.588, 0.208, 0.176, 0.206, 0.128], [1.05, 0.636, 0.168, 0.222, 0.262, 0.172], [0.72, 0.622, 0.112, 0.292, 0.342, 0.25], [0.35, 0.668, 0.07, 0.345, 0.402, 0.33], [-0.05, 0.695, 0.06, 0.36, 0.42, 0.36], [-0.3, 0.71, 0.06, 0.34, 0.41, 0.36], [-0.52, 0.71, 0.06, 0.31, 0.38, 0.36]];
export const tub = new Skin(TUB.map(([z, t, b, wt, wm, wb]) => ({ z, p: [[0, t + 0.012], [wt * 0.55, t + 0.011], [wt, t], [wm * 0.985, t - (t - b) * 0.18], [wm, t - (t - b) * 0.5], [lerp(wm, wb, 0.5), b + (t - b) * 0.16], [wb * 0.9, b], [wb * 0.45, b], [0, b]] })), 1.1);
const CK = [0.66, -0.33, 0.238]; // cockpit opening: front z, rear z, half width
export const openHalf = (z) => { if (z >= CK[0] || z < CK[1]) return 0; const f = (CK[0] - z) / 0.42; return CK[2] * (f >= 1 ? 1 : Math.pow(1 - Math.pow(1 - f, 2.3), 1 / 2.1)) * (z < -0.2 ? 1 - 0.0 * (z + 0.2) : 1); };

/* ---------- sidepods + engine cover ---------- */
const row = (z, ...p) => ({ z, p });
const BODY = [
  row(0.62, [0, 0.58], [0.1, 0.58], [0.2, 0.58], [0.29, 0.58], [0.35, 0.592], [0.50, 0.612], [0.70, 0.612], [0.815, 0.585], [0.80, 0.462], [0.60, 0.438], [0.44, 0.395], [0.395, 0.30], [0.385, 0.05]),
  row(0.42, [0, 0.58], [0.1, 0.58], [0.2, 0.58], [0.29, 0.58], [0.35, 0.598], [0.50, 0.632], [0.71, 0.632], [0.835, 0.588], [0.825, 0.435], [0.62, 0.40], [0.45, 0.35], [0.41, 0.25], [0.405, 0.05]),
  row(0.1, [0, 0.6], [0.1, 0.6], [0.2, 0.6], [0.29, 0.6], [0.36, 0.608], [0.50, 0.638], [0.71, 0.634], [0.845, 0.57], [0.835, 0.40], [0.66, 0.325], [0.49, 0.262], [0.44, 0.17], [0.435, 0.05]),
  row(-0.3, [0, 0.985], [0.085, 0.985], [0.142, 0.90], [0.175, 0.77], [0.275, 0.665], [0.50, 0.622], [0.70, 0.602], [0.835, 0.525], [0.83, 0.355], [0.70, 0.24], [0.55, 0.175], [0.50, 0.12], [0.495, 0.05]),
  row(-0.7, [0, 0.955], [0.075, 0.95], [0.128, 0.865], [0.165, 0.735], [0.25, 0.60], [0.45, 0.545], [0.645, 0.51], [0.79, 0.435], [0.80, 0.285], [0.71, 0.18], [0.59, 0.135], [0.56, 0.095], [0.555, 0.05]),
  row(-1.05, [0, 0.885], [0.06, 0.88], [0.108, 0.80], [0.145, 0.67], [0.21, 0.525], [0.36, 0.445], [0.525, 0.395], [0.665, 0.325], [0.69, 0.21], [0.62, 0.145], [0.54, 0.115], [0.52, 0.09], [0.515, 0.05]),
  row(-1.4, [0, 0.79], [0.05, 0.785], [0.092, 0.71], [0.125, 0.595], [0.17, 0.465], [0.255, 0.37], [0.36, 0.305], [0.455, 0.245], [0.475, 0.17], [0.44, 0.13], [0.395, 0.11], [0.38, 0.09], [0.375, 0.05]),
  row(-1.75, [0, 0.685], [0.045, 0.68], [0.08, 0.62], [0.108, 0.535], [0.138, 0.435], [0.18, 0.35], [0.225, 0.285], [0.26, 0.23], [0.265, 0.18], [0.25, 0.15], [0.225, 0.135], [0.21, 0.12], [0.2, 0.09]),
  row(-2.08, [0, 0.578], [0.042, 0.574], [0.07, 0.535], [0.09, 0.475], [0.105, 0.415], [0.12, 0.36], [0.132, 0.31], [0.138, 0.27], [0.136, 0.235], [0.128, 0.21], [0.112, 0.195], [0.07, 0.19], [0, 0.19]),
  row(-2.27, [0, 0.52], [0.04, 0.517], [0.064, 0.485], [0.08, 0.44], [0.09, 0.40], [0.098, 0.36], [0.104, 0.32], [0.106, 0.29], [0.103, 0.265], [0.094, 0.245], [0.08, 0.235], [0.05, 0.23], [0, 0.23]),
];
// plan sweep: inlets and leading edges rake rearwards outboard
export const body = new Skin(BODY, -0.35, (z, x) => (z > -0.3 ? -0.11 * smooth(0.42, 0.86, Math.abs(x)) * smooth(-0.3, 0.55, z) : 0));
const ZF = 0.56, ZA = -0.345; // sidepod front edge, engine cover front edge
export const G = {}; for (let c = 0; c < 13; c++) G[c] = 0; // girth anchors for livery (filled below)
{ const x = (v) => body.raw(-0.35, v); const find = (f) => { let b = 0, bv = 1e9; for (let i = 0; i <= 200; i++) { const e = f(x(i / 200)); if (e < bv) { bv = e; b = i / 200; } } return body.girth(b); }; G.valley = find((p) => Math.abs(p[0] - 0.3) + (p[1] > 0.75 ? 1 : 0)); G.edge = find((p) => -p[0]); G.side = find((p) => Math.abs(p[1] - 0.42) + (p[0] < 0.6 ? 1 : 0)); G.under = find((p) => Math.abs(p[1] - 0.25) + (p[0] < 0.5 ? 1 : 0)); G.end = body.girth(1); }

const rowsZ = (keys, n) => { const o = []; for (let k = 0; k < keys.length - 1; k++) { const m = Math.max(1, Math.round(keys[k][1] * n)); for (let i = 0; i < m; i++) o.push(lerp(keys[k][0], keys[k + 1][0], i / m)); } o.push(keys[keys.length - 1][0]); return o; };
const full = (skin, C, v0 = () => 0, v1 = () => 1) => (reg, zs, warpUV) => { // full-width sheet, right bottom .. centre .. left bottom
  const W = 2 * C + 1; return [zs.length, W, (i, j, o) => { const z = zs[i], s = j < C ? -1 : 1, t = Math.abs(j - C) / C, a = v0(z), v = a + (v1(z) - a) * t, p = skin.at(z, v); o.x = p[0] * s; o.y = p[1]; o.z = p[2]; uvSkin(o, reg, z, skin.girth(v) * s); }];
};

export function buildBody(b, q) {
  const hero = q >= 0.7, mid = q > 0.3, I = (n, m = 2) => Math.max(m, Math.round(n * q)), P = { rough: 0.32, coat: 1 };
  /* tub: two sheets, forward closed part and trimmed cockpit part */
  const zs = rowsZ([[2.8719, 2], [2.869, 3], [2.86, 3], [2.83, 3], [2.77, 5], [2.1, 10], [1.2, 9], [CK[0], 0]], q); 
  const TC = I(15, 6), seam = (v, s) => { const n = tub.normal(CK[0], v); n.x *= s; return n; }; b.patch('paint', ...full(tub, TC)(REG.tub, zs), { ...P, ref: 1, nrm: (i, j) => i === zs.length - 1 ? seam(Math.abs(j - TC) / TC, j < TC ? -1 : 1) : null });
  const zc = rowsZ([[CK[0], 9], [0.6, 7], [0.4, 9], [-0.2, 3], [-0.5, 0]], q), v0 = (z) => tub.vAtX(z, openHalf(z));
  mirrorX((s) => { const C = TC; b.patch('paint', zc.length, C + 1, (i, j, o) => { const z = zc[i], a = v0(z), t = j / C, v = lerp(a, 1, lerp(t, t * (0.75 + 0.25 * t), smooth(CK[0], CK[0] - 0.15, z))), p = tub.at(z, v); o.x = p[0]; o.y = p[1]; o.z = z; uvSkin(o, REG.tub, z, tub.girth(v) * s); }, { ...P, s, face: [1, 0.3, 0], nrm: (i, j) => i ? null : seam(j / C, s) });
    /* cockpit rim: rounded coaming and inner wall */
    const zr = rowsZ([[CK[0], 8], [0.6, 6], [0.4, 8], [CK[1] + 0.02, 0]], q);
    b.patch('carbon', zr.length, 6, (i, j, o) => { const z = zr[i], h = openHalf(z), p = tub.at(z, v0(z)), k = Math.max(0, h - [0, 0.006, 0.014, 0.017, 0.02, 0.028][j]); o.x = h ? k : 0; o.y = p[1] + [0, 0.006, 0.004, -0.02, -0.12, -0.4][j]; o.z = z - (z > 0.5 ? [0, 0.004, 0.012, 0.016, 0.02, 0.03][j] : 0); }, { s, face: [-1, 0.4, -0.2] });
  });
  /* rear skin: engine cover sheet */
  const zb = rowsZ([[ZA, 13], [-1.1, 12], [-1.9, 6], [-2.262, 0]], q);
  const BC = I(21, 10); b.patch('paint', ...full(body, BC)(REG.body, zb), { ...P, nrm: (i, j) => { if (i || j === BC) return null; const N = body.normal(ZA, Math.abs(j - BC) / BC); if (j < BC) N.x = -N.x; return N; } });
  /* rear skin: sidepod sheet ahead of the cover, trimmed inside the tub flank */
  const zp = rowsZ([[ZF, 4], [0.48, 10], [ZA, 0]], q), vIn = (z) => body.vAtX(z, 0.33);
  zp.push(ZA - 0.02); // tucked under the cover, so the joint between the two sheets cannot open
  mirrorX((s) => { const C = I(23, 8); b.patch('paint', zp.length, C + 1, (i, j, o) => { const z = zp[i], v = lerp(vIn(z), 1, j / C), p = body.at(z, v), N = i > zp.length - 3 ? body.normal(z, v) : 0, h = i === zp.length - 1 ? -0.004 : -0.0004; o.x = p[0] + (N ? N.x * h : 0); o.y = p[1] + (N ? N.y * h : 0); o.z = p[2]; uvSkin(o, REG.body, z, body.girth(v) * s); }, { ...P, s, face: [1, 0.35, 0], nrm: (i, j) => { if (i < zp.length - 2) return null; const N = body.normal(ZA, lerp(vIn(ZA), 1, j / C)); N.x *= s; return N; } });
    /* letterbox inlet */
    const v1 = body.vAtX(ZF, 0.385); let v2 = v1; while (v2 < 1 && !(body.raw(ZF, v2)[1] < 0.42 && body.raw(ZF, v2)[0] < 0.47)) v2 += 0.004;
    const loop = [], n = I(34, 10); for (let i = 0; i <= n; i++) { const p = body.at(ZF, lerp(v1, v2, i / n)); loop.push([p[0] * s, p[1], p[2]]); }
    const a = loop[loop.length - 1], c = loop[0], m = I(5, 1); for (let i = 1; i < m; i++) loop.push([lerp(a[0], c[0], i / m), lerp(a[1], c[1], i / m), lerp(a[2], c[2], i / m)]);
    b.duct('misc', loop, { lip: 0.0075, depth: 0.21, shrink: 0.84, core: 29, lipName: 'paint', steps: hero ? 6 : 3 }, { lip: { ...P, uv: (o) => { uvSkin(o, REG.body, ZF - 0.01, G.edge * s); } } });
    if (mid) for (let k = 0; k < 2; k++) b.patch('carbon', 2, 2, (i, j, o) => { o.x = 0.525 + k * 0.125 + (j - 0.5) * 0.0; o.y = lerp(0.44, 0.612, j); o.z = ZF - 0.05 - 0.09 * smooth(0.42, 0.86, 0.525 + k * 0.125) - i * 0.06; }, { s, face: [1, 0, 0] });
    /* cooling louvres on the pod shoulder */
    if (mid) for (let k = 0; k < 9; k++) { const z0 = -0.42 - k * 0.062, g0 = G.valley + 0.12 + k * 0.004, w = 0.2 - k * 0.011, L = I(6, 3);
      b.patch('paint', 4, L + 1, (i, j, o) => { const t = j / L, e = Math.sin(Math.PI * clamp(t * 1.0, 0, 1)) ** 0.35, z = z0 - i * 0.0135 + t * 0.035, g = g0 + t * w, v = body.vAtGirth(g), p = body.at(z, v), N = body.normal(z, v), h = [0.0, 0.007, 0.012, 0.0145][i] * e; o.x = p[0] + N.x * h; o.y = p[1] + N.y * h; o.z = p[2] + N.z * h; uvSkin(o, REG.body, z - 0.0, g * s); }, { ...P, s, face: [0.2, 1, 0.3] });
      b.patch('misc', 2, L + 1, (i, j, o) => { const t = j / L, e = Math.sin(Math.PI * t) ** 0.35, z = z0 - 0.0405 + t * 0.035, g = g0 + t * w, v = body.vAtGirth(g), p = body.at(z, v), N = body.normal(z, v), h = (i ? 0.0008 : 0.0145) * e; o.x = p[0] + N.x * h; o.y = p[1] + N.y * h; o.z = p[2]; }, { s, face: [0, 0, -1], color: '#030303', rough: 1 }); }
  });
  /* airbox: lip and duct from the cover's own leading edge, closed below by a chin line */
  let vk = 0; while (body.raw(ZA, vk)[1] > 0.835) vk += 0.004; const lp = [], n = I(14, 5);
  for (let i = -n; i <= n; i++) { const p = body.at(ZA, vk * Math.abs(i) / n); lp.push([p[0] * Math.sign(i), p[1], p[2]]); } const e = lp[lp.length - 1], m = I(8, 2); for (let i = 1; i < m; i++) { const t = i / m; lp.push([lerp(e[0], -e[0], t), e[1] - 0.02 * Math.sin(t * Math.PI), e[2]]); }
  b.duct('misc', lp, { lip: 0.009, depth: 0.24, shrink: 0.78, core: 29, lipName: 'paint', steps: hero ? 6 : 3, drop: 0.03 }, { lip: { ...P, uv: (o) => uvSkin(o, REG.body, ZA - 0.01, 0) } });
  if (mid) b.sweep('carbon', [[0, e[1] - 0.02, ZA + 0.004], [0, 0.985 - 0.02, ZA - 0.02]], strut(8), () => [0.05, 0.008], { up: [1, 0, 0], cap: 0 });
  /* roll-hoop fascia closing the gap between airbox and tub, behind the headrest */
  b.patch('carbon', 2, I(20, 6) + 1, (i, j, o) => { const C = I(20, 6), t = (j / C) * 2 - 1, v = lerp(vk, body.vAtX(ZA, 0.36), Math.abs(t)), p = body.at(ZA, v); o.x = (i ? p[0] : p[0] * 0.98) * Math.sign(t); o.y = i ? p[1] : Math.min(p[1], 0.56); o.z = ZA + (i ? 0 : 0.03); }, { face: [0, 0, 1] });
  /* shark fin: thin blade growing out of the spine */
  const zt = rowsZ([[-0.62, 8], [-1.1, 8], [-1.9, 5], [-2.2, 0]], q), topY = (z) => body.raw(z, 0)[1], finH = curve([[-0.62, 0], [-0.75, 0.012], [-1.0, 0.055], [-1.4, 0.13], [-1.8, 0.205], [-2.12, 0.262], [-2.2, 0.262]]);
  const fin = (z, k) => { const lean = z < -2.02 ? (z + 2.02) * 0 : 0; return topY(z) - 0.02 + (finH(z) + 0.02) * k + lean; };
  for (const s of [1, -1]) b.patch('paint', zt.length, 7, (i, j, o) => { const z = zt[i] + (j / 6) * 0.07 * smooth(-1.7, -2.2, zt[i]), k = [0, 0.08, 0.2, 0.5, 0.8, 0.97, 1][j], w = [0.022, 0.0095, 0.0055, 0.0045, 0.004, 0.0035, 0][j] * smooth(-0.6, -0.8, z); o.x = w * s; o.y = fin(zt[i], k); o.z = z; uvIn(o, s > 0 ? REG.finL : REG.finR, s > 0 ? -0.6 - z : 1.9 + 0.6 + z, clamp(0.98 - o.y, 0, 0.5) * 0.6); }, { ...P, face: [s, 0, 0] });
  b.patch('paint', 2, 7, (i, j, o) => { const y = fin(-2.2, j / 6); o.x = (i ? 1 : -1) * 0.004; o.y = y; o.z = -2.2 + (j / 6) * 0.07; swatch(3)(o); }, { ...P, face: [0, 0, -1] });
  halo(b, q); mirrors(b, q); floor(b, q); tail(b, q);
  /* T-camera and antennas */
  if (mid) { mirrorX((s) => b.blob('paint', [0.062, 0.996, -0.44], [0.055, 0.014, 0.034], 0.7, { s, thin: 1, ...P, uv: swatch(2) }, null, I(9, 4))); b.blob('misc', [0, 0.985, -0.44], [0.02, 0.028, 0.045], 0.6, { thin: 1, color: '#101012', rough: 0.4 }, null, I(8, 4)); mirrorX((s) => b.sweep('misc', [[0.08, 0.996, -0.408], [0.08, 0.996, -0.404]], circle(8), () => [0.018, 0.018], { s, up: [0, 1, 0], color: '#0a1020', rough: 0.05, metal: 0.9 }));
    for (const [z, h] of [[1.52, 0.055], [1.38, 0.07], [-0.86, 0.06]]) { const y = z > 0 ? tub.raw(z, 0)[1] : body.raw(z, 0)[1]; b.sweep('misc', [[0, y - 0.01, z], [0, y + h * 0.4, z - 0.006], [0, y + h, z - 0.018]], strut(8), (t) => [lerp(0.022, 0.012, t), 0.006], { up: [1, 0, 0], color: '#0c0c0e', rough: 0.5, cap: 1 }); } }
  /* pitot + nose camera pods */
  if (mid) { const y = tub.raw(2.3, 0)[1]; b.sweep('misc', [[0, y - 0.01, 2.3], [0, y + 0.05, 2.315], [0, y + 0.055, 2.36], [0, y + 0.055, 2.41]], circle(8), () => [0.007, 0.007], { color: '#b8bcc4', metal: 1, rough: 0.3, cap: 1, up: [1, 0, 0] }); }
  if (mid) mirrorX((s) => { b.blob('paint', [0.185, 0.36, 2.28], [0.036, 0.017, 0.055], 0.75, { s, ...P, uv: swatch(3) }, null, I(8, 4)); b.sweep('carbon', [[0.12, 0.352, 2.28], [0.18, 0.36, 2.28]], strut(8), () => [0.045, 0.012], { s, up: [0, 1, 0], cap: 0 }); });
}

export const HALO = [[0.292, 0.70, -0.37], [0.292, 0.765, -0.27], [0.288, 0.815, -0.12], [0.272, 0.838, 0.08], [0.232, 0.843, 0.26], [0.155, 0.838, 0.41], [0.055, 0.83, 0.485], [0, 0.827, 0.497]];
/** Rounded nose, tapering tail: the pillar's section. */
const foil = (n) => Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, c = Math.cos(a); return [c * 0.5, Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.9 * 0.5 * (0.60 - 0.40 * c)]; });
function halo(b, q) {
  const n = Math.max(9, Math.round(26 * q)), H = Math.max(8, Math.round(12 * q)), left = HALO, all = [...left, ...left.slice(0, -1).reverse().map(([x, y, z]) => [-x, y, z])], pts = Array.from({ length: n * 2 + 1 }, (_, i) => bspline(all, i / (n * 2)));
  const sec = Array.from({ length: H }, (_, i) => { const a = (i / H) * TAU, p = (x) => Math.sign(x) * Math.abs(x) ** 0.8; return [p(Math.cos(a)) * 0.5, p(Math.sin(a)) * 0.5]; });
  b.sweep('paint', pts, sec, (t) => { const e = Math.abs(t - 0.5) * 2; return [lerp(0.05, 0.046, e), lerp(0.044, 0.05, e)]; }, { thin: 1, rough: 0.32, coat: 1, uv: (o, l, v, L) => uvIn(o, REG.halo, 0.02 + l / L * 1.94, 0.01 + v * 0.16) });
  // front pillar, blade-like and flared at both ends
  const pil = [[0, 0.829, 0.487], [0, 0.812, 0.52], [0, 0.765, 0.595], [0, 0.71, 0.665], [0, 0.665, 0.72], [0, 0.63, 0.77], [0, 0.585, 0.835]], m = Math.max(5, Math.round(20 * q)), PS = q >= 0.7 ? 12 : Math.max(8, H);
  b.sweep('paint', Array.from({ length: m + 1 }, (_, i) => bspline(pil, i / m)), foil(PS), (t) => [0.054 + 0.05 * smooth(0.50, 0.95, t) ** 1.5 - 0.016 * smooth(0.14, 0, t), 0.024 + 0.030 * smooth(0.24, 0.02, t) ** 1.5 + 0.034 * smooth(0.55, 0.92, t) ** 1.6], { thin: 1, up: [1, 0, 0], rough: 0.32, coat: 1, cap: 0, uv: (o, l, v, L) => uvIn(o, REG.halo, 0.99, 0.09) });
  // rear mounts
  mirrorX((s) => b.blob('paint', [0.292, 0.70, -0.37], [0.045, 0.04, 0.075], 0.7, { s, thin: 1, rough: 0.35, coat: 1, uv: swatch(3) }, null, Math.max(4, Math.round(9 * q))));
  // windscreen lip in front of the cockpit
  const W = Math.max(6, Math.round(24 * q)); for (const f of [1, -1]) b.patch('misc', 4, W + 1, (i, j, o) => { const a = (j / W) * 2 - 1, k = i / 3, z = CK[0] - 0.15 * Math.pow(Math.abs(a), 1.8), h = openHalf(z), y = tub.at(z, tub.vAtX(z, h))[1], e = Math.pow(1 - a * a, 1.4); o.x = Math.sign(a) * (h + 0.007 + 0.002 * f); o.z = z + 0.007 + 0.002 * f - k * 0.02 * e; o.y = y - 0.004 + (0.003 + 0.004 * k) * e; }, { face: f > 0 ? [0, 0.1, 1] : [0, 0.1, -1], color: '#0b0d10', rough: 0.08, metal: 0.1 });
}
function mirrors(b, q) {
  const I = (n, m) => Math.max(m, Math.round(n * q)), S = q >= 0.7 ? 14 : q > 0.3 ? 9 : 5;
  mirrorX((s) => {
    const cx = 0.60, cy = 0.755, z = 0.385, L = S * 2, loop = Array.from({ length: L }, (_, i) => { const a = (i / L) * TAU, p = (x, e) => Math.sign(x) * Math.abs(x) ** e; return [p(Math.cos(a), 0.68), p(Math.sin(a), 0.72)]; });
    const R = [[0.0, 0.0, 0.078], [0.5, 0.45, 0.074], [0.8, 0.76, 0.055], [0.94, 0.925, 0.030], [0.960, 0.947, 0.0225], [0.951, 0.935, 0.0205], [0.972, 0.962, 0.0185], [1, 1, -0.003], [1.0, 1.0, -0.010], [0.985, 0.965, -0.0155], [0.955, 0.90, -0.0165], [0.925, 0.845, -0.013], [0.92, 0.83, -0.006]];
    b.patch('paint', R.length, L + 1, (i, j, o) => { const p = loop[j % L], r = R[i]; o.x = cx + p[0] * 0.098 * r[0] + 0; o.y = cy + p[1] * 0.031 * r[1] + p[0] * 0.004; o.z = z + r[2] - 0.02 * p[0] * r[0]; uvIn(o, REG.mirror, 0.18 + p[0] * r[0] * 0.14 * s, 0.11 - p[1] * r[1] * 0.045); }, { s, thin: 1, rough: 0.32, coat: 1 });
    b.patch('misc', 2, L + 1, (i, j, o) => { const p = loop[j % L]; o.x = cx + p[0] * 0.0905 * i; o.y = cy + p[1] * 0.0275 * i; o.z = z - 0.006 - 0.02 * p[0] * i; }, { s, thin: 1, face: [0, 0, -1], color: '#dfe6ee', metal: 1, rough: 0.015, glow: 25 });
    for (const [x0, y0, z0, x1] of [[0.345, 0.655, 0.40, 0.535], [0.60, 0.625, 0.33, 0.615]]) b.sweep('carbon', [[x0, y0, z0], [lerp(x0, x1, 0.55), lerp(y0, cy, x1 > 0.6 ? 0.5 : 0.75), lerp(z0, z + 0.03, 0.5)], [x1, x1 > 0.6 ? cy - 0.025 : cy - 0.004, z + 0.03]], strut(I(12, 6)), (t) => [lerp(0.040, 0.030, smooth(0, 0.5, t)) + 0.014 * smooth(0.72, 1, t), 0.0085 + 0.007 * smooth(0.2, 0, t) + 0.005 * smooth(0.8, 1, t)], { s, thin: 1, up: [0, 1, 0.01], cap: 0 });
  });
}

/* ---------- floor ---------- */
const FW = curve([[0.86, 0.34], [0.78, 0.47], [0.62, 0.62], [0.42, 0.70], [0.1, 0.755], [-0.4, 0.785], [-0.95, 0.785], [-1.12, 0.77], [-1.24, 0.70], [-1.34, 0.585], [-1.42, 0.535], [-1.6, 0.52]]);
const roof = (z, x) => 0.068 + 0.165 * smooth(0.22, 0.86, z) * smooth(0.12, 0.34, x) * (1 - 0.55 * smooth(0.42, 0.7, x));
function floor(b, q) {
  const I = (n, m = 2) => Math.max(m, Math.round(n * q)), hero = q >= 0.9, mid = q > 0.3, zs = rowsZ([[0.86, 6], [0.7, 10], [0.1, 9], [-1.05, 8], [-1.42, 2], [-1.6, 0]], q), C = I(9, 5), E = [[0, 0], [0.006, 0.003], [0.009, -0.006], [0.005, -0.014], [-0.004, -0.018]];
  mirrorX((s) => {
    b.patch('carbon', zs.length, C + E.length + 5, (i, j, o) => { const z = zs[i], w = FW(z); o.z = z; if (j <= C) { const t = j / C, x = w * Math.pow(t, 0.8); o.x = x; const curl = 0.03 * smooth(0.90, 1, t) * smooth(0.3, 0.0, z) * smooth(-1.25, -0.9, z); o.y = roof(z, x) + curl; } else if (j < C + 1 + E.length) { const e = E[j - C - 1], cu = 0.03 * smooth(0.3, 0, z) * smooth(-1.25, -0.9, z); o.x = w + e[0]; o.y = roof(z, w) + e[1] + cu; } else { const t = (j - C - E.length) / 4, x = w * (1 - t) ; o.x = Math.max(0, x - 0.004); o.y = roof(z, x) - 0.018; } }, { s, face: [0, 0.01, 0] });
    // plank
    b.patch('misc', 2, 4, (i, j, o) => { o.z = i ? -1.6 : 0.9; o.x = [0, 0.15, 0.152, 0.152][j]; o.y = [0.028, 0.028, 0.03, 0.07][j]; }, { s, face: [0, -1, 0], color: '#2a2118', rough: 0.85 });
    if (!mid) return;
    // tunnel entry fences, fanned outwards
    for (let k = 0; k < 4; k++) { const x0 = 0.255 + k * 0.085, L = I(8, 3); for (const f of [1, -1]) b.patch('carbon', L + 1, 3, (i, j, o) => { const t = i / L, z = lerp(0.875 - k * 0.055, 0.42 - k * 0.05, t), x = x0 + 0.05 * k * t + 0.05 * t * t + 0.02 * (1 - t) * k * 0.3; o.x = x + 0.002 * f; o.z = z; o.y = lerp(roof(z, x) + 0.004, 0.04 + 0.05 * smooth(0.2, 0, t), j / 2); }, { s, face: [f, 0, 0] }); }
    // floor edge wing: raised slotted strip with supports
    const L = I(26, 6), ze = (t) => lerp(0.12, -1.06, t); b.patch('carbon', L + 1, 9, (i, j, o) => { const t = i / L, z = ze(t), a = (j / 8) * TAU, c = 0.036 * Math.sin(Math.PI * clamp(t * 1.02)) ** 0.4 + 0.004; o.x = FW(z) + 0.035 + Math.cos(a) * c; o.y = 0.118 + Math.sin(a) * 0.0035 + Math.cos(a) * c * 0.38 - 0.02 * t; o.z = z; }, { s });
    for (let k = 0; k < 6; k++) { const z = 0.0 - k * 0.19; b.sweep('misc', [[FW(z) - 0.02, 0.078, z], [FW(z) + 0.02, 0.112 - 0.02 * (k / 6), z - 0.01]], strut(6), () => [0.03, 0.004], { s, up: [0, 1, 0], cap: 0, color: '#8b8f96', metal: 1, rough: 0.35 }); }
    // longitudinal floor fences ahead of the rear tyre
    for (const [x, z0, z1, h] of [[0.70, -0.72, -1.2, 0.055], [0.61, -0.95, -1.36, 0.075]]) for (const f of [1, -1]) b.patch('carbon', I(8, 3) + 1, 3, (i, j, o) => { const t = i / I(8, 3), z = lerp(z0, z1, t); o.z = z; o.x = Math.min(x, FW(z) - 0.02) + 0.0022 * f - 0.05 * t * t + (j / 2) * 0.01; o.y = 0.066 + (j / 2) * h * Math.sin(Math.PI * (0.12 + 0.85 * t)) ** 0.6; }, { s, face: [f, 0, 0] });
  });
  /* diffuser */
  const dz = rowsZ([[-1.5, 7], [-2.0, 6], [-2.27, 0]], q), dy = (z) => 0.052 + 0.265 * Math.pow(clamp((-1.5 - z) / 0.77), 1.35), dw = (z) => 0.52 + 0.012 * smooth(-1.9, -2.27, z);
  const DC = Math.max(9, I(17)), ry = (z, t) => dy(z) - 0.075 * Math.pow(Math.abs(t), 7) * smooth(-1.7, -2.2, z), lipK = [[0, 0], [0.012, 0.004], [0.020, 0.018], [0.012, 0.024], [-0.012, 0.012]];
  b.patch('carbon', dz.length + lipK.length + dz.length - 1, DC, (i, j, o) => { const t = (j / (DC - 1)) * 2 - 1, n = dz.length; let z, y; if (i < n) { z = dz[i]; y = ry(z, t); } else if (i < n + lipK.length) { const e = lipK[i - n]; z = -2.27 - e[0]; y = ry(-2.27, t) + e[1]; } else { z = dz[n - 2 - (i - n - lipK.length)] ?? dz[0]; y = ry(z, t) + 0.012; } o.x = t * dw(z); o.y = y; o.z = z; });
  // side walls and turning vanes: solid plates with a finite trailing edge
  for (const x of mid ? [0.525, 0.375, 0.225] : [0.525]) mirrorX((s) => { const out = x > 0.5, th = 0.0035, zz = dz.filter((z) => out || z > -2.235); b.patch('carbon', zz.length * 2, 4, (i, j, o) => { const n = zz.length, f = i < n ? 1 : -1, z = zz[i < n ? i : 2 * n - 1 - i], xx = x + (out ? 0.012 * smooth(-1.9, -2.27, z) : 0.045 * Math.pow(smooth(-1.55, -2.27, z), 1.4)), top = ry(z, Math.min(1, xx / dw(z))) + (out ? 0.012 : 0.004), bot = out ? 0.042 + 0.02 * smooth(-2.1, -2.27, z) : 0.055 + 0.055 * smooth(-1.9, -2.24, z), k = j / 3; o.x = xx + th * f + (out ? 0 : 0.012 * (1 - k)); o.z = z; o.y = lerp(bot, Math.max(top, bot + 0.004), k); }, { s, hard: true }); });
}

/* ---------- tail: exhaust, gearbox, crash structure, rain light ---------- */
function tail(b, q) {
  const I = (n, m = 2) => Math.max(m, Math.round(n * q)), mid = q > 0.3, z0 = -2.255, loop = Array.from({ length: I(24, 8) }, (_, i, ) => { const n = I(24, 8), t = (i / n) * 2, s = t < 1 ? 1 : -1, v = t < 1 ? t : 2 - t, p = body.at(z0, v); return [p[0] * s, p[1], z0]; });
  b.duct('misc', loop, { lip: 0.004, depth: 0.16, shrink: 0.8, dz: 1, dark: '#070708' }, { lip: { color: '#0d0d0f', rough: 0.4 } });
  // exhaust tailpipe: polished, heat-tinted
  const N = I(24, 8), ring = [[-2.08, 0.05], [-2.2, 0.049], [-2.31, 0.0485], [-2.316, 0.046], [-2.31, 0.0435], [-2.2, 0.043], [-2.1, 0.042]];
  b.patch('misc', ring.length, N + 1, (i, j, o) => { const a = (j / N) * TAU; o.x = Math.cos(a) * ring[i][1]; o.y = 0.44 + (ring[i][0] + 2.2) * -0.12 + Math.sin(a) * ring[i][1]; o.z = ring[i][0]; o.c = i > 4 ? '#141210' : ['#8d8378', '#9a8672', '#7d6d78', '#8f8790', '#4a4440'][i]; }, { metal: 1, rough: 0.28 });
  if (mid) mirrorX((s) => b.sweep('misc', [[0.03, 0.375, -2.1], [0.034, 0.372, -2.3]], circle(I(10, 6)), () => [0.022, 0.022], { s, color: '#8a7e74', metal: 1, rough: 0.3 }));
  // crash structure
  b.sweep('carbon', [[0, 0.29, -2.1], [0, 0.295, -2.3], [0, 0.30, -2.47], [0, 0.30, -2.53]], circle(I(16, 6), 0.65), (t) => [lerp(0.13, 0.085, t), lerp(0.13, 0.09, t)], { up: [0, 1, 0], cap: 1, capLen: 0.05 });
  // rain light: LED matrix
  b.patch('misc', 2, 2, (i, j, o) => { o.x = (j - 0.5) * 0.062; o.y = 0.30 + (i - 0.5) * 0.074; o.z = -2.5375; }, { face: [0, 0, -1], color: '#120203', rough: 0.25 });
  const R = mid ? 5 : 1, K = mid ? 4 : 1; for (let r = 0; r < R; r++) for (let k = 0; k < K; k++) b.patch('misc', 2, 2, (i, j, o) => { o.x = ((k + 0.5) / K - 0.5) * 0.056 + (j - 0.5) * 0.056 / K * 0.8; o.y = 0.30 + ((r + 0.5) / R - 0.5) * 0.068 + (i - 0.5) * 0.068 / R * 0.8; o.z = -2.5385; }, { face: [0, 0, -1], color: '#ff1408', rough: 0.3, glow: 1 });
}
