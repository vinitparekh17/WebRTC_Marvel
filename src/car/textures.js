// Shared procedural textures: carbon twill, panel relief, tyres, contact shadow, screen.
import * as THREE from 'three';
import { AW, AH, REG } from './atlas.js';
import { G } from './body.js';
export const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; };
export const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const setup = (t, srgb, aniso = 8) => { t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
export const canvasTex = (c, srgb = true, aniso = 8) => setup(new THREE.CanvasTexture(c), srgb, aniso);

/** 2x2 twill, 8 tows per tile. rg = normal tilt, b = tow brightness, a = 1 */
export function carbonTexture() {
  const N = 256, T = 8, d = new Uint8Array(N * N * 4), p = N / T;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = Math.floor(x / p), j = Math.floor(y / p), fx = x / p - i - 0.5, fy = y / p - j - 0.5, warp = ((i + j) & 3) < 2, k = (y * N + x) * 4;
    const across = warp ? fx : fy, run = warp ? ((((i + j) & 3) + 0) + 0) : 0, fil = (hash(Math.floor((warp ? x : y) * 1.0) + (warp ? i * 37 : j * 91)) - 0.5) * 0.22, c = across * 1.1 + fil;
    d[k] = 127.5 + 127 * (warp ? c : 0); d[k + 1] = 127.5 + 127 * (warp ? 0 : c); d[k + 2] = 255 * ((warp ? 0.42 : 0.9) * (1 - 0.55 * Math.pow(Math.abs(across * 2), 6)) + run * 0); d[k + 3] = 255;
  }
  return setup(new THREE.DataTexture(d, N, N, THREE.RGBAFormat), false);
}

/** Panel gaps, fasteners and hatches, in livery space. rg = normal, b = 1 - gap occlusion. */
export function panelTexture(size) {
  const W = size, H = Math.round(size * AH / AW), k = W / AW, c = canvas(W, H), x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#808080'; x.fillRect(0, 0, W, H);
  const line = (pts, w = 0.003, col = '#141414') => { x.strokeStyle = col; x.lineWidth = Math.max(1.05 / k, w); x.lineJoin = 'round'; x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo(...p) : x.moveTo(...p))); x.stroke(); };
  const screw = (px, py, r = 0.0062) => { x.fillStyle = '#3a3a3a'; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill(); x.fillStyle = '#9a9a9a'; x.beginPath(); x.arc(px, py, r * 0.72, 0, 7); x.fill(); x.fillStyle = '#4a4a4a'; x.fillRect(px - r * 0.45, py - r * 0.12, r * 0.9, r * 0.24); };
  const along = (pts, step) => { for (let i = 0; i < pts.length - 1; i++) { const [a, b] = [pts[i], pts[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / step)); for (let j = 0; j < n; j++) screw(a[0] + (b[0] - a[0]) * (j + 0.5) / n, a[1] + (b[1] - a[1]) * (j + 0.5) / n); } };
  const sheet = (r, fn) => { for (const s of [1, -1]) { x.save(); x.setTransform(k, 0, 0, k * s * r.sg, r.x * k, (r.y + r.h / 2) * k); fn((z) => r.z0 - z); x.restore(); } };
  sheet(REG.body, (X) => {
    const V = G.valley, E = G.edge, S = G.side;
    line([[X(-0.36), 0.0], [X(-0.36), V + 0.02]]); line([[X(-0.36), V + 0.02], [X(-0.9), V - 0.0], [X(-1.5), V - 0.03], [X(-2.2), V - 0.05]]); along([[X(-0.42), V - 0.012], [X(-1.5), V - 0.045]], 0.12);
    line([[X(0.36), V - 0.1], [X(0.36), E + 0.03], [X(0.26), S + 0.06]]); line([[X(-1.02), V], [X(-0.98), E], [X(-0.9), S + 0.1]]); along([[X(-0.985), V + 0.05], [X(-0.945), E]], 0.075);
    line([[X(0.36), E + 0.045], [X(-0.2), E + 0.05], [X(-0.98), E + 0.045]]); along([[X(0.3), E + 0.06], [X(-0.9), E + 0.062]], 0.17);
    line([[X(-1.62), 0], [X(-1.6), V], [X(-1.55), S]]); along([[X(-1.635), 0.03], [X(-1.61), V]], 0.09);
    x.strokeStyle = '#141414'; x.lineWidth = 0.003; x.beginPath(); x.roundRect(X(0.24), V + 0.085, 0.16, 0.10, 0.02); x.stroke(); for (const [a, b] of [[0.225, 0.1], [0.095, 0.1], [0.225, 0.17], [0.095, 0.17]]) screw(X(a), V + b, 0.005);
  });
  sheet(REG.tub, (X) => {
    line([[X(1.52), 0], [X(1.52), 0.8]]); along([[X(1.55), 0.02], [X(1.55), 0.34]], 0.085); line([[X(0.88), 0], [X(0.8), 0.16], [X(0.76), 0.5]]); along([[X(0.9), 0.03], [X(0.83), 0.16]], 0.06);
    x.strokeStyle = '#141414'; x.lineWidth = 0.003; x.beginPath(); x.roundRect(X(1.42), -0.075, 0.30, 0.15, 0.03); x.stroke(); for (const [a, b] of [[1.40, 0.058], [1.265, 0.062], [1.14, 0.058]]) screw(X(a), b, 0.005);
    x.beginPath(); x.roundRect(X(2.02), 0.15, 0.13, 0.07, 0.02); x.stroke(); line([[X(2.63), 0], [X(2.63), 0.5]], 0.002); line([[X(0.3), 0.33], [X(0.3), 0.9]]);
  });
  const box = (r, pts) => { x.save(); x.setTransform(k, 0, 0, k, r.x * k, r.y * k); pts(); x.restore(); };
  for (const r of [REG.repL, REG.repR]) box(r, () => { line([[0, 0.31], [r.w, 0.31]]); along([[0.03, 0.325], [r.w - 0.03, 0.325]], 0.07); });
  for (const r of [REG.fepL, REG.fepR]) box(r, () => along([[0.1, 0.27], [0.66, 0.27]], 0.09));
  box(REG.fw, () => { for (const a of [-1, 1]) for (let i = 0; i < 4; i++) { line([[1 + a * 0.33, i * 0.235], [1 + a * 0.33, i * 0.235 + 0.11]], 0.002); screw(1 + a * 0.35, i * 0.235 + 0.055, 0.0045); screw(1 + a * 0.86, i * 0.235 + 0.055, 0.0045); } });
  box(REG.rw, () => { for (const a of [-0.3, 0.3]) line([[0.575 + a, 0.52], [0.575 + a, 0.68]], 0.002); });
  box(REG.cover, () => { for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283 + 0.3; screw(0.3 + Math.cos(a) * 0.235, 0.3 + Math.sin(a) * 0.235, 0.0075); } x.strokeStyle = '#141414'; x.lineWidth = 0.003; for (const r of [0.262, 0.2]) { x.beginPath(); x.arc(0.3, 0.3, r, 0, 7); x.stroke(); } });
  const src = x.getImageData(0, 0, W, H).data, d = new Uint8Array(W * H * 4), h = (i, j) => src[(Math.min(H - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i))) * 4];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const q = (j * W + i) * 4, gx = h(i - 1, j) - h(i + 1, j), gy = h(i, j - 1) - h(i, j + 1); d[q] = Math.min(255, Math.max(0, 128 + gx * 0.62)); d[q + 1] = Math.min(255, Math.max(0, 128 + gy * 0.62)); d[q + 2] = Math.min(255, h(i, j) * 2); d[q + 3] = 255; }
  return setup(new THREE.DataTexture(d, W, H, THREE.RGBAFormat), false);
}

/** Tyre sheet: u around, v inner bead 0 .. tread .. outer bead 1. r = rubber tone, g = compound ink mask, b = white ink mask. */
export function tyreTextures(size) {
  const W = size * 2, H = size / 2, c = canvas(W, H), x = c.getContext('2d'), sx = W / 1.9, sy = H * 0.3 / 0.125; x.fillStyle = 'rgb(120,0,0)'; x.fillRect(0, 0, W, H);
  // tread: circumferential wear rings, fine scrub, torn graining and rolled-up marbles at the shoulders
  for (let j = 0, a = 0.5, b = 0.5; j < H; j++) { const v = j / H; if (v < 0.3 || v > 0.7) continue; a += (hash(j + 0.3) - a) * 0.45; b += (hash(j + 77.3) - b) * 0.06; const q = Math.round(120 + (a - 0.5) * 74 + (b - 0.5) * 190); x.fillStyle = `rgb(${Math.max(30, Math.min(215, q))},0,0)`; x.fillRect(0, j, W, 1.2); }
  for (let i = 0; i < 2600; i++) { const v = 0.3 + hash(i) * 0.4, a = hash(i + 9) * 0.07; x.fillStyle = `rgba(${hash(i + 3) > 0.45 ? 210 : 40},0,0,${a})`; x.fillRect(hash(i + 5) * W - 100, v * H, 80 + hash(i + 7) * W * 0.3, 0.6 + hash(i + 2) * 2); }
  for (let i = 0; i < 5200; i++) { const e = Math.pow(hash(i + 0.5), 2.2) * 0.15, v = i & 1 ? 0.31 + e : 0.69 - e; x.fillStyle = `rgba(${hash(i + 4) > 0.5 ? 225 : 20},0,0,${0.10 + 0.18 * hash(i + 6)})`; x.fillRect(hash(i + 1.7) * W, v * H, 3 + hash(i) * 16, 1 + hash(i + 8) * 2.5); }
  for (let i = 0; i < 5200; i++) { const sd = i & 1 ? 1 : -1, e = 0.2 - Math.pow(hash(i + 0.21), 1.5) * 0.10, v = 0.5 + sd * e, l = 5 + hash(i + 0.9) * 15, k = W / 4096; x.save(); x.translate(hash(i + 0.13) * W, v * H); x.rotate(sd * (0.9 + 0.5 * hash(i + 0.7))); x.fillStyle = `rgba(0,0,0,${0.25 + 0.3 * hash(i)})`; x.fillRect(0, 0, l * k, 2.2 * k); x.fillStyle = `rgba(235,0,0,${0.16 + 0.24 * hash(i + 2)})`; x.fillRect(0, -2 * k, l * k, 1.6 * k); x.restore(); }
  for (let i = 0; i < 620; i++) { const sd = i & 1 ? 1 : -1, v = 0.5 + sd * (0.198 - Math.pow(hash(i + 0.4), 2) * 0.16), px = hash(i + 0.6) * W, k = W / 4096, r = (1.0 + 2.1 * hash(i + 0.8) ** 2) * k; x.fillStyle = 'rgba(0,0,0,.75)'; x.beginPath(); x.ellipse(px + 2 * k, v * H + 1.5 * k, r * 1.9, r, hash(i) * 3, 0, 7); x.fill(); x.fillStyle = `rgb(${150 + 80 * hash(i + 3)},0,0)`; x.beginPath(); x.ellipse(px, v * H, r * 1.7, r * 0.8, hash(i) * 3, 0, 7); x.fill(); }
  for (let i = 0; i < 46; i++) { const px = hash(i + 0.33) * W, v = 0.36 + 0.28 * hash(i + 0.44), w = (60 + 300 * hash(i + 0.55)) * W / 4096, h = (0.01 + 0.03 * hash(i + 0.66)) * H, g = x.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, i % 3 ? 'rgba(20,0,0,.34)' : 'rgba(230,0,0,.26)'); g.addColorStop(1, 'rgba(120,0,0,0)'); x.save(); x.translate(px, v * H); x.scale(w, h); x.fillStyle = g; x.fillRect(-1, -1, 2, 2); x.restore(); } // scuffs
  // sidewall: moulded ribs, slight bloom
  for (const [a, b] of [[0, 0.3], [0.7, 1]]) { for (let i = 0; i < 500; i++) { x.fillStyle = `rgba(${hash(i) > 0.5 ? 190 : 60},0,0,0.05)`; x.fillRect(hash(i + 2) * W - 60, (a + hash(i + 3) * (b - a)) * H, W * 0.15, 1 + 3 * hash(i + 5)); } for (const f of [0.03, 0.045, 0.27, 0.285]) { x.fillStyle = 'rgba(210,0,0,.35)'; x.fillRect(0, (a === 0 ? f : 1 - f) * H, W, 1.5); } }
  const ink = (white) => (white ? 'rgb(120,0,255)' : 'rgb(120,255,0)');
  const wall = (flip) => { x.save(); if (flip) { x.translate(W, 0.3 * H); x.scale(-1, -1); } else x.translate(0, 0.7 * H); x.scale(1, 1); // here y 0 = shoulder, 0.3H = bead
    const h = 0.3 * H, T = (s, u, y, size, white, wide = 1, style = 'italic 900') => { x.save(); x.translate(u * W, y * h); x.scale(sx / sy * wide, 1); x.font = `${style} ${size * h}px "Arial Black", "Helvetica Neue", Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = ink(white); x.fillText(s, 0, 0); x.restore(); };
    for (let k = 0; k < 2; k++) { const o = k * 0.5; T('TORVA', 0.125 + o, 0.47, 0.40, true, 1.15); T('APEX  SLICK', 0.375 + o, 0.43, 0.25, false, 1.0); T('305/720-18   RADIAL TUBELESS   MADE FOR HALCYON GP', 0.375 + o, 0.70, 0.075, true, 1.0, '600');
      x.fillStyle = ink(false); const arcs = [[0.232, 0.272], [0.478, 0.518]]; for (const [a, b] of arcs) { x.fillRect((a + o) * W, 0.36 * h, (b - a) * W, 0.055 * h); x.fillRect((a + o) * W, 0.47 * h, (b - a) * W, 0.055 * h); } }
    x.fillStyle = ink(false); x.fillRect(0, 0.17 * h, W, 0.028 * h); x.restore(); };
  wall(false); wall(true);
  // rotational blur: every row averages to a ring. The masks are linear coverage; lettering is held down because a smear that faint is mostly lost in the shutter
  const bl = canvas(256, H), y = bl.getContext('2d', { willReadFrequently: true }); y.drawImage(c, 0, 0, 256, H); const im = y.getImageData(0, 0, 256, H), D = im.data;
  for (let j = 0; j < H; j++) for (let ch = 0; ch < 3; ch++) { let m = 0; for (let i = 0; i < 256; i++) m += D[(j * 256 + i) * 4 + ch]; m /= 256; if (ch) m = m > 215 ? 120 : Math.pow(m / 255, 1.25) * 52; for (let i = 0; i < 256; i++) D[(j * 256 + i) * 4 + ch] = m; }
  const S = bl; y.putImageData(im, 0, 0);
  return [canvasTex(c, false, 16), canvasTex(S, false, 8)];
}

export function shadowTexture() {
  const c = canvas(256, 512), x = c.getContext('2d'); x.filter = 'blur(9px)'; const k = 512 / 6.4, X = (v) => 128 + v * k, Y = (z) => 256 - (z - 0.1) * k, R = (a, b, w, h, o) => { x.fillStyle = `rgba(0,0,0,${o})`; x.beginPath(); x.roundRect(X(a - w / 2), Y(b + h / 2), w * k, h * k, 8); x.fill(); };
  R(0, -0.4, 1.5, 2.6, 0.95); R(0, 1.2, 0.5, 1.6, 0.55); R(0, 2.45, 1.8, 0.5, 0.6); R(0, -1.9, 1.05, 0.9, 0.8); x.filter = 'blur(5px)'; for (const [a, b, w] of [[0.8, 1.75, 0.34], [-0.8, 1.75, 0.34], [0.78, -1.75, 0.43], [-0.78, -1.75, 0.43]]) { R(a, b, w, 0.55, 0.9); R(a, b, w, 0.2, 1); }
  const t = canvasTex(c, false, 4); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}

/** Live dash. Redrawn only when a value it shows has changed. */
export function createScreen(w = 384, h = 228) {
  const c = canvas(w, h), x = c.getContext('2d'), t = canvasTex(c, true, 8); let key = '';
  const F = (px, wt = 800) => `${wt} ${px}px "Helvetica Neue", Arial, sans-serif`;
  const draw = (s) => { const k = `${s.gear}|${Math.round(s.speed)}|${s.rev}|${Math.round(s.ers * 50)}|${s.drs}|${s.pos}|${s.lap}|${s.time}|${s.temp}`; if (k === key) return; key = k;
    x.fillStyle = '#04070a'; x.fillRect(0, 0, w, h); x.textBaseline = 'middle'; x.fillStyle = '#10202a'; x.fillRect(0, 26, w, 2); x.fillRect(128, 28, 2, 150); x.fillRect(254, 28, 2, 150); x.fillRect(0, 178, w, 2);
    const n = 24; for (let i = 0; i < n; i++) { x.fillStyle = i < s.rev * n ? (i < 12 ? '#19d65b' : i < 19 ? '#ff3b2f' : '#8b5cff') : '#121a20'; x.fillRect(4 + i * (w - 8) / n, 5, (w - 8) / n - 3, 15); }
    x.textAlign = 'center'; x.fillStyle = s.rev > 0.95 ? '#ff4b3a' : '#ffffff'; x.font = F(146, 900); x.fillText(s.gear < 0 ? 'R' : s.gear || 'N', w / 2, 108);
    const cell = (l, v, a, b, col = '#e9f4ff', sz = 40) => { x.fillStyle = '#6f8796'; x.font = F(14, 700); x.fillText(l, a, b - 28); x.fillStyle = col; x.font = F(sz, 800); x.fillText(v, a, b); };
    cell('KM/H', Math.round(s.speed), 63, 70); cell('POS', 'P' + s.pos, 63, 144, '#ffd23a', 34); cell('LAP', s.lap, 320, 70, '#e9f4ff', 36); cell('TYRE', s.temp, 320, 144, s.temp > 108 ? '#ff5a3a' : '#37e08a', 34);
    x.fillStyle = '#132028'; x.fillRect(8, 188, 250, 32); x.fillStyle = '#ffc400'; x.fillRect(8, 188, 250 * s.ers, 32); x.fillStyle = '#04070a'; x.font = F(20, 900); x.fillText('ERS', 36, 205); x.fillStyle = s.drs ? '#19d65b' : '#17242c'; x.fillRect(270, 188, 106, 32); x.fillStyle = s.drs ? '#02140a' : '#5c7482'; x.fillText('DRS', 323, 205); t.needsUpdate = true; };
  draw({ gear: 1, speed: 0, rev: 0.3, ers: 1, drs: false, pos: 1, lap: 1, time: 0, temp: 92 }); return { texture: t, draw };
}
