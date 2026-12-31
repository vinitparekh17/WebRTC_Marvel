// Original team liveries, painted at true scale onto the atlas. Pure black (#000) = exposed satin carbon in the paint shader.
import * as THREE from 'three';
import { AW, AH, REG } from './atlas.js';
import { G } from './body.js';
import { canvas, hash } from './textures.js';
const K = '#000000';
const FONT = '"Arial Black", "Helvetica Neue", "Liberation Sans", Arial, sans-serif';
const mix = (a, b, t) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();

class Painter {
  constructor(size) { this.c = canvas(size, size * AH / AW); this.k = size / AW; this.x = this.c.getContext('2d'); this.s = 1; }
  /** Work inside a region, clipped, in metres. */
  box(r, fn) { const x = this.x, k = this.k; x.save(); x.setTransform(k, 0, 0, k, r.x * k, r.y * k); x.beginPath(); x.rect(-0.004, -0.004, r.w + 0.008, r.h + 0.008); x.clip(); this.s = 1; fn(x, r); x.restore(); }
  /** Draw on both flanks of a flattened skin; g = girth from the centreline, X(z) = distance along. Text helper keeps lettering readable. */
  skin(r, fn) { for (const s of [1, -1]) this.box(r, (x) => { x.translate(0, r.h / 2); x.scale(1, s * r.sg); this.s = s; fn(x, (z) => r.z0 - z, s); }); this.s = 1; }
  poly(pts, col) { const x = this.x; x.fillStyle = col; x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo(...p) : x.moveTo(...p))); x.closePath(); x.fill(); }
  /** Smooth closed shape through points (Catmull-Rom). */
  blob(pts, col) { const x = this.x, n = pts.length; x.fillStyle = col; x.beginPath(); x.moveTo(...pts[0]); for (let i = 0; i < n; i++) { const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n], d = pts[(i + 2) % n]; x.bezierCurveTo(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]); } x.closePath(); x.fill(); }
  /** Band between two curves sampled along X. */
  band(x0, x1, f, g, col, n = 60) { const a = [], b = []; for (let i = 0; i <= n; i++) { const X = x0 + (x1 - x0) * i / n; a.push([X, f(X)]); b.unshift([X, g(X)]); } this.poly([...a, ...b], col); }
  text(str, X, Y, h, col, o = {}) { const x = this.x; x.save(); x.translate(X, Y); if (this.s < 0) x.scale(-1, 1); x.rotate(o.rot || 0); x.transform(1, 0, o.skew ?? -0.18, 1, 0, 0); x.scale((o.wide || 1), 1); x.font = `${o.w || 900} 100px ${FONT}`; x.scale(h / 72, h / 72); x.letterSpacing = `${o.track || 0}px`; x.textAlign = o.align || 'center'; x.textBaseline = 'alphabetic'; if (o.max) { const m = x.measureText(str).width * h / 72 * (o.wide || 1); if (m > o.max) x.scale(o.max / m, 1); } if (o.stroke) { x.strokeStyle = o.stroke; x.lineWidth = o.sw || 14; x.lineJoin = 'round'; x.strokeText(str, 0, 36); } x.fillStyle = col; x.fillText(str, 0, 36); x.restore(); }
  grad(x0, y0, x1, y1, stops) { const g = this.x.createLinearGradient(x0, y0, x1, y1); stops.forEach(([t, c]) => g.addColorStop(t, c)); return g; }
}
const SPONSORS = { aurelia: ['VANTOR', 'ORRIN & CO', 'MEZZANO'], nordlys: ['PELAGO', 'ISBRE', 'VANTOR'], kestrel: ['TRELLIS', 'OAKMERE', 'PELAGO'], voltaic: ['OHMNI', 'VANTOR', 'GRIDLINE'], mistral: ['ALTIMA PEAK', 'ORRIN & CO', 'NEVISE'], tanuki: ['HOSHI', 'TRELLIS', 'KITE LABS'] };

/** Per-team artwork. Each entry paints base + graphics; decals are laid on top afterwards. ink = colour for the title sponsor on the sidepod. */
const DESIGN = {
  aurelia(p, [r, w, g]) { // rosso with a cream spear rising from the undercut and a gold keyline
    const dk = mix(r, '#2a0008', 0.62);
    p.skin(REG.body, (x, X) => { x.fillStyle = r; x.fillRect(-1, 0, 5, 2); x.fillStyle = p.grad(X(-0.4), 0, X(-2.2), 0, [[0, r], [1, dk]]); x.fillRect(X(-0.4), 0, 3, 2);
      const f = (q) => G.valley + 0.02 + 0.36 * Math.pow(Math.max(0, (X(-0.35) - q) / 0.95), 1.3) * (q < X(-0.35) ? 1 : 0) + 0; p.band(X(-0.95), X(-2.4), (q) => G.edge - 0.06 - (q - X(-0.95)) * 0.52, () => 2, w); p.band(X(-0.95), X(-2.4), (q) => G.edge - 0.086 - (q - X(-0.95)) * 0.52, (q) => G.edge - 0.07 - (q - X(-0.95)) * 0.52, g); });
    p.skin(REG.tub, (x, X) => { x.fillStyle = r; x.fillRect(-1, 0, 5, 2); const e = X(0.62), up = (q) => 0.088 + q * 0.06 + 0.195 * Math.pow(q / e, 4), lo = (q) => 0.21 + q * 0.1 - 0.02 * Math.pow(q / e, 5); p.band(0, e, up, lo, w); p.band(0, e + 0.1, (q) => up(q) - 0.014, (q) => up(q) - 0.006, g); });
    return { ink: w, num: w, fin: r, wing: r, wing2: w, ep: r, epInk: w, halo: r, mir: w, sw: [r, w, g], top: w, tubInk: r, tubG: 0.315, noseInk: r, noseG: 0.215 };
  },
  nordlys(p, [n, m, i]) { // deep navy with aurora curtains
    p.skin(REG.body, (x, X) => { x.fillStyle = p.grad(0, 0, 0, 1.5, [[0, '#071533'], [0.5, n], [1, '#061029']]); x.fillRect(-1, 0, 5, 2);
      for (let k = 0; k < 26; k++) { const t = k / 26, a = X(-0.55 - t * 1.75), g0 = 1.12 - t * 0.42, h = 0.55 + 0.25 * hash(k); x.fillStyle = p.grad(0, g0, 0, g0 - h, [[0, k % 3 ? m : '#8ff7e2'], [0.35, mix(m, '#5a6cf0', 0.35)], [1, 'rgba(56,120,225,0)']]); x.globalAlpha = 0.35 + 0.5 * hash(k + 3); p.poly([[a, g0 + 0.3], [a + 0.09, g0 + 0.3], [a + 0.24 + 0.1 * hash(k), g0 - h], [a + 0.13, g0 - h]], x.fillStyle); } x.globalAlpha = 1; p.band(X(-0.45), X(-2.4), (q) => 1.17 - (q - X(-0.45)) * 0.25, (q) => 1.2 - (q - X(-0.45)) * 0.235, i); });
    p.skin(REG.tub, (x, X) => { x.fillStyle = n; x.fillRect(-1, 0, 5, 2); x.fillStyle = p.grad(0, 0, X(1.3), 0, [[0, m], [0.32, mix(m, '#4a62e8', 0.45)], [1, 'rgba(20,40,110,0)']]); x.fillRect(-1, 0, 5, 2); for (let k = 0; k < 9; k++) { x.globalAlpha = 0.5; p.poly([[0.25 + k * 0.12, 0.6], [0.3 + k * 0.12, 0.6], [0.52 + k * 0.13, 0], [0.45 + k * 0.13, 0]], k & 1 ? n : '#8ff7e2'); } x.globalAlpha = 1; });
    return { ink: i, num: m, fin: n, wing: n, wing2: m, ep: n, epInk: m, halo: K, mir: m, sw: [n, m, i], top: i };
  },
  kestrel(p, [g, c, o]) { // racing green, cream wing feathers, orange tips
    p.skin(REG.body, (x, X) => { x.fillStyle = p.grad(X(0.5), 0, X(-2.2), 0, [[0, g], [1, mix(g, '#031a12', 0.55)]]); x.fillRect(-1, 0, 5, 2);
      for (let k = 0; k < 6; k++) { const a = X(-0.72 - k * 0.21), q = 1.1 - k * 0.085; p.poly([[a, 2], [a + 0.13, 2], [a + 0.13, q + 0.06], [a + 0.62, q - 0.36], [a + 0.50, q - 0.36], [a, q]], k === 5 ? o : k & 1 ? mix(c, g, 0.35) : c); } });
    p.skin(REG.tub, (x, X) => { x.fillStyle = g; x.fillRect(-1, 0, 5, 2); p.poly([[-0.1, 0], [X(1.0), 0], [X(1.16), 0.035], [X(2.3), 0.075], [-0.1, 0.2]], c); p.poly([[X(1.0), 0], [X(1.16), 0.035], [X(2.3), 0.075], [X(2.3), 0.09], [X(1.1), 0.05], [X(0.93), 0]], o); });
    return { ink: c, num: c, fin: g, wing: g, wing2: c, ep: c, epInk: g, halo: g, mir: o, sw: [g, c, o], top: g };
  },
  voltaic(p, [k, y, s]) { // exposed carbon and graphite, acid arc-flash shards
    const d = '#1b1e24'; p.skin(REG.body, (x, X) => { x.fillStyle = d; x.fillRect(-1, 0, 5, 2); p.poly([[X(-0.1), 0], [X(-0.75), 0], [X(-1.35), 0.6], [X(-1.2), 2], [X(0.3), 2], [X(-0.45), 0.62]], K);
      const bolt = (a, g0, sc, col) => p.poly([[a, g0], [a + 0.5 * sc, g0 - 0.30 * sc], [a + 0.42 * sc, g0 - 0.13 * sc], [a + 1.05 * sc, g0 - 0.42 * sc], [a + 0.55 * sc, g0 + 0.06 * sc], [a + 0.62 * sc, g0 - 0.06 * sc]], col); bolt(X(-0.52), 1.20, 1.35, y); bolt(X(-1.1), 1.24, 1.0, s); p.poly([[X(-1.45), 0.9], [X(-2.4), 0.2], [X(-2.4), 0.34], [X(-1.5), 1.02]], y);
      x.fillStyle = y; for (let i = 0; i < 15; i++) for (let j = 0; j < 9; j++) { const q = 0.0085 * (1 - i / 15); x.beginPath(); x.arc(X(-0.42) - i * 0.03 + (j & 1) * 0.015, 0.50 + j * 0.026, q, 0, 7); x.fill(); } });
    p.skin(REG.tub, (x, X) => { x.fillStyle = d; x.fillRect(-1, 0, 5, 2); p.poly([[-0.1, 0], [0.42, 0], [0.62, 0.07], [0.5, 0.075], [0.9, 0.17], [0.4, 0.15], [0.5, 0.2], [-0.1, 0.4]], y); p.poly([[X(1.5), 0.13], [X(0.7), 0.19], [X(0.8), 0.22], [X(-0.2), 0.34], [X(0.6), 0.30], [X(0.55), 0.27]], y); p.poly([[X(1.2), 0.3], [X(-0.5), 0.5], [X(-0.5), 2], [X(1.4), 2]], K); });
    return { ink: y, num: y, fin: d, wing: K, wing2: y, ep: y, epInk: '#15181d', halo: K, mir: y, sw: [d, y, s], top: y };
  },
  mistral(p, [b, w, k]) { // glacier facets: blue into white, coral accents
    const facet = (x, x0, x1, g0, g1, f) => { const n = 13, m = 7; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const P = (a, c) => [x0 + (x1 - x0) * (a + (a > 0 && a < n ? (hash(a * 7 + c * 13) - 0.5) * 0.8 : 0)) / n, g0 + (g1 - g0) * (c + (c > 0 && c < m ? (hash(a * 3 + c * 29) - 0.5) * 0.8 : 0)) / m], A = P(i, j), B = P(i + 1, j), C = P(i + 1, j + 1), D = P(i, j + 1); for (const [q, T] of [[0, [A, B, C]], [1, [A, C, D]]]) { const u = (i + q * 0.5 + 0.5) / n, v = (j + 0.5) / m, c = f(u, v, hash(i * 31 + j * 17 + q * 5)); if (c) { p.poly(T, c); x.strokeStyle = c; x.lineWidth = 0.002; x.stroke(); } } } };
    p.skin(REG.body, (x, X) => { x.fillStyle = b; x.fillRect(-1, 0, 5, 2); facet(x, X(-0.35), X(-2.4), 0, 1.6, (u, v, h) => { const t = u * 1.35 + v * 0.25 - 0.32 + (h - 0.5) * 0.55; return t < 0.05 ? mix(b, '#0a4aa8', h * 0.45) : t < 0.35 ? mix(b, w, 0.25 + h * 0.3) : t < 0.55 ? mix(w, b, h * 0.3) : w; }); });
    p.skin(REG.tub, (x, X) => { x.fillStyle = b; x.fillRect(-1, 0, 5, 2); facet(x, -0.1, X(0.9), 0, 0.8, (u, v, h) => { const t = 1.05 - u * 1.3 - v * 0.25 + (h - 0.5) * 0.4; return t < 0.05 ? mix(b, '#0a4aa8', h * 0.35) : t < 0.35 ? mix(b, w, 0.3 + h * 0.3) : w; }); p.poly([[-0.1, 0], [0.16, 0], [0.26, 0.4], [-0.1, 0.4]], k); });
    return { ink: w, num: k, fin: w, wing: b, wing2: k, ep: w, epInk: b, halo: w, mir: k, sw: [b, w, k], top: b };
  },
  tanuki(p, [o, n, c]) { // orange over ink blue, wave scales dissolving between the two
    const scales = (x, x0, x1, g0, g1, f, r = 0.062) => { let j = 0; for (let g = g0; g < g1; g += r * 0.5, j++) for (let a = x0 + (j & 1 ? r : 0); a < x1; a += r * 2) { const t = f(a, g); if (t <= 0) continue; for (const [q, col] of [[1, n], [0.74, o], [0.5, n]]) { x.fillStyle = col; x.beginPath(); x.arc(a, g, r * q * Math.min(1, t * 1.4), 0, 7); x.fill(); } } };
    p.skin(REG.body, (x, X) => { x.fillStyle = o; x.fillRect(-1, 0, 5, 2); scales(x, X(-0.55), X(-2.5), 0.1, 1.6, (a, g) => (a - X(-0.72)) * 1.6 + (g - 0.9) * 1.1 - 0.15); p.band(X(-1.35), X(-2.5), (q) => 1.15 - (q - X(-1.35)) * 1.0, () => 2, n); p.band(X(-1.33), X(-2.5), (q) => 1.12 - (q - X(-1.35)) * 1.0, (q) => 1.155 - (q - X(-1.35)) * 1.0, c); });
    p.skin(REG.tub, (x, X) => { x.fillStyle = o; x.fillRect(-1, 0, 5, 2); p.poly([[-0.1, 0], [0.34, 0], [0.5, 0.5], [-0.1, 0.6]], n); p.poly([[0.34, 0], [0.38, 0], [0.54, 0.5], [0.5, 0.5]], c); scales(x, 0.42, X(1.3), 0.0, 0.7, (a) => (1.05 - a) * 1.3, 0.045); });
    return { ink: n, num: '#ffffff', fin: n, wing: n, wing2: o, ep: o, epInk: n, halo: n, mir: c, sw: [o, n, c], top: n };
  },
};
const lum = (h) => { const c = new THREE.Color(h); return c.r * 0.3 + c.g * 0.6 + c.b * 0.1; };
const contrast = (bg, a, b) => (Math.abs(lum(bg) - lum(a)) > Math.abs(lum(bg) - lum(b)) ? a : b);

export function paintLivery(team, driver, size) {
  const p = new Painter(size), x = p.x, C = team.colors, SP = SPONSORS[team.id] || SPONSORS.aurelia, num = String(driver.number); x.fillStyle = C[0]; x.fillRect(0, 0, p.c.width, p.c.height);
  const D = (DESIGN[team.id] || DESIGN.aurelia)(p, C), dark = '#0c0d10', wht = '#eeece6', alt = driver.number % 2 === 1; // team-mates differ by T-cam and helmet
  /* sidepods, engine cover */
  p.skin(REG.body, (c, X, s) => {
    // exposed carbon: undercut and floor-side sills, exhaust shroud
    p.band(-0.1, 3, (q) => G.side + 0.105 + 0.05 * Math.sin(q * 1.6), () => 2, K); p.band(-0.1, 3, (q) => G.side + 0.095 + 0.05 * Math.sin(q * 1.6), (q) => G.side + 0.105 + 0.05 * Math.sin(q * 1.6), D.sw[2]); p.poly([[X(-2.02), 0], [X(-1.9), 1], [4, 1], [4, 0]], K);
    p.text(team.sponsor, X(-0.13), G.edge - 0.022, 0.118, D.ink, { max: 0.92, wide: 1.05 }); // title sponsor on the pod flank
    p.text(SP[0], X(0.13), G.valley + 0.30, 0.05, D.ink, { max: 0.42 });
    p.text(SP[1], X(-1.2), G.valley - 0.09, 0.052, contrast(D.fin === '#000000' ? '#111' : D.sw[0], wht, dark), { max: 0.5, rot: 0.1 });
    p.text(num, X(-0.52), G.valley * 0.48, 0.15, D.num, { stroke: K, sw: 10 }); // engine cover number
    p.text('TORVA', X(-1.68), G.valley - 0.12, 0.034, wht, { rot: 0.14 }); p.text('HALCYON GP', X(-0.12), G.side + 0.075, 0.026, wht, { track: 6, skew: 0 });
    p.text('!', X(-0.45), G.valley - 0.10, 0.03, '#e8c81a', { skew: 0 });
  });
  /* nose and monocoque */
  p.skin(REG.tub, (c, X, s) => { p.band(-0.1, 4, (q) => 0.30 + 0.17 * Math.min(1, Math.max(0, (q - 0.9) / 1.3)) + 0.05, () => 2, K); p.band(-0.1, 4, (q) => 0.342 + 0.17 * Math.min(1, Math.max(0, (q - 0.9) / 1.3)), (q) => 0.35 + 0.17 * Math.min(1, Math.max(0, (q - 0.9) / 1.3)), D.sw[2]);
    p.text(SP[2], X(1.08), D.tubG || 0.30, 0.055, D.tubInk || contrast(D.sw[0], wht, dark), { max: 0.5, rot: 0.07 }); p.text(team.sponsor, X(2.0), D.noseG || 0.20, 0.05, D.noseInk || contrast(D.sw[0], wht, dark), { max: 0.5, rot: 0.05 });
    c.fillStyle = '#e02222'; c.beginPath(); c.arc(X(0.68), 0.30, 0.017, 0, 7); c.fill(); p.text('E', X(0.68), 0.30, 0.02, '#fff', { skew: 0 }); });
  p.box(REG.tub, (c, r) => { c.translate(0, r.h / 2); const at = (z) => r.z0 - z; // on the centreline, read from the front
    c.save(); c.translate(at(2.38), 0); c.rotate(Math.PI / 2); c.scale(1, 1 / 1); p.text(num, 0, 0, 0.125, D.num === D.top ? D.num : D.num, { stroke: contrast(D.num, '#101114', '#f2f0ea'), sw: 12, skew: 0, max: 0.17 }); c.restore();
    c.save(); c.translate(at(1.28), 0); c.rotate(Math.PI / 2); p.text(team.sponsor, 0, 0, 0.05, contrast(D.sw[0], wht, dark), { skew: 0, max: 0.26 }); c.restore(); });
  /* front wing: carbon mainplane, painted flaps */
  p.box(REG.fw, (c) => { c.fillStyle = K; c.fillRect(0, 0, 2, 1); for (let k = 1; k < 4; k++) { const y = k * 0.235; c.fillStyle = k === 3 ? D.wing2 : k === 2 ? D.wing : K; c.fillRect(0, y, 2, 0.115); if (k === 1) { c.fillStyle = D.sw[2]; c.fillRect(0, y + 0.006, 2, 0.007); } }
    for (const a of [-1, 1]) { p.text(team.sponsor, 1 + a * 0.6, 2 * 0.235 + 0.055, 0.058, contrast(D.wing === K ? '#111111' : D.wing, wht, dark), { max: 0.46 }); p.text(SP[0], 1 + a * 0.58, 3 * 0.235 + 0.055, 0.045, contrast(D.wing2, wht, dark), { max: 0.36 }); p.text(SP[1], 1 + a * 0.62, 0.052, 0.045, '#9a9da3', { max: 0.38 }); } });
  /* rear wing */
  p.box(REG.rw, (c, r) => { c.fillStyle = D.wing; c.fillRect(0, 0, r.w, r.h); c.fillStyle = K; c.fillRect(0, 0.305, r.w, 0.205); c.fillStyle = D.wing2; c.fillRect(0, 0.512, r.w, 0.34); const w2 = contrast(D.wing2, wht, dark); p.text(team.sponsor, r.w / 2, 0.155, 0.125, contrast(D.wing === K ? '#111111' : D.wing, wht, dark), { max: 0.68 }); p.text(team.sponsor, r.w / 2, 0.60, 0.085, w2, { max: 0.72 });
    for (const [t, y, h, col] of [[team.sponsor, 0.77, 0.095, w2], [team.sponsor, 0.41, 0.1, '#e8e6e0']]) { c.save(); c.translate(r.w / 2, y); c.rotate(Math.PI); p.text(t, 0, 0, h, col, { max: 0.78 }); c.restore(); } });
  for (const r of [REG.repL, REG.repR]) p.box(r, (c) => { const left = r === REG.repL; c.fillStyle = D.ep; c.fillRect(0, 0, r.w, r.h); c.fillStyle = D.ep === D.sw[0] ? D.sw[1] : D.sw[0]; const q = (a) => (left ? a : r.w - a); p.poly([[q(0), 0.52], [q(0.4), 0.36], [q(0.4), 0.85], [q(0), 0.85]], c.fillStyle); p.poly([[q(0), 0.50], [q(0.4), 0.34], [q(0.4), 0.355], [q(0), 0.515]], D.sw[2]); p.poly([[q(0), 0.70], [q(0.4), 0.62], [q(0.4), 0.9], [q(0), 0.9]], K);
    p.text(SP[0], 0.2, 0.275, 0.05, D.epInk, { max: 0.3, skew: left ? -0.12 : -0.12 }); p.text(num, 0.21, 0.56, 0.085, contrast(D.ep === D.sw[0] ? D.sw[1] : D.sw[0], wht, dark), {}); });
  for (const r of [REG.fepL, REG.fepR]) p.box(r, (c) => { const left = r === REG.fepL, q = (a) => (left ? a : r.w - a); c.fillStyle = D.ep; c.fillRect(0, 0, r.w, r.h); p.poly([[q(0), 0.0], [q(0.22), 0], [q(0.02), 0.34], [q(0), 0.34]], D.sw[2]); p.text(SP[2], left ? 0.46 : r.w - 0.46, 0.17, 0.062, D.epInk, { max: 0.4 }); c.fillStyle = K; c.fillRect(0, 0.285, r.w, 0.06); });
  /* fin */
  for (const r of [REG.finL, REG.finR]) p.box(r, (c) => { const left = r === REG.finL, q = (a) => (left ? a : r.w - a); c.fillStyle = D.fin; c.fillRect(0, 0, r.w, r.h); p.poly([[q(1.42), 0], [q(1.9), 0], [q(1.9), 0.3], [q(1.32), 0.3]], D.sw[2]); c.save(); c.translate(left ? 1.18 : r.w - 1.18, 0.14); c.scale(1, 0.6); p.text(driver.short, 0, 0, 0.115, contrast(D.fin, wht, dark), { max: 0.4 }); c.restore(); });
  /* halo, mirrors, swatches */
  p.box(REG.halo, (c, r) => { c.fillStyle = D.halo; c.fillRect(0, 0, r.w, r.h); c.fillStyle = D.sw[2]; c.fillRect(0.88, 0, 0.22, r.h); });
  p.box(REG.mirror, (c, r) => { c.fillStyle = D.mir; c.fillRect(0, 0, r.w, r.h); p.text(num, r.w / 2, r.h / 2, 0.04, contrast(D.mir, wht, dark), {}); });
  [D.sw[0], D.sw[1], alt ? '#f0d020' : '#101114', K].forEach((c, i) => p.box(REG['sw' + i], (y, r) => { y.fillStyle = c; y.fillRect(0, 0, r.w, r.h); }));
  /* wheel cover */
  p.box(REG.cover, (c) => { c.fillStyle = K; c.fillRect(0, 0, 0.6, 0.6); c.lineWidth = 0.012; c.strokeStyle = D.sw[2]; c.beginPath(); c.arc(0.3, 0.3, 0.277, 0, 7); c.stroke(); c.lineWidth = 0.022; for (let i = 0; i < 3; i++) { c.strokeStyle = i ? D.sw[1] : D.sw[0]; const a = i * 2.094 - 0.5; c.beginPath(); c.arc(0.3, 0.3, 0.232, a, a + 1.2); c.stroke(); } });
  helmet(p, team, driver, D); return p.c;
}

/** Individual helmet art: layout chosen by driver number, palette drifts from the team colours. */
function helmet(p, team, d, D) {
  const R = REG.helmet, h = (k) => hash(d.number * 3.7 + k), pal = [D.sw[0], D.sw[1], D.sw[2], '#f3f1ea', '#0f1116'], hue = new THREE.Color().setHSL(h(1), 0.75, 0.48), own = '#' + hue.getHexString(), base = h(2) > 0.5 ? '#f1efe8' : h(3) > 0.4 ? D.sw[0] : '#11131a', st = d.number % 4, y = (lat) => (Math.PI / 2 - lat) / 2.75 * 0.78;
  p.box(R, (c, r) => { c.fillStyle = base; c.fillRect(0, 0, r.w, r.h); const A = contrast(base, own, D.sw[1]), Q = contrast(base, D.sw[2], '#f3f1ea');
    if (st === 0) { for (let k = 0; k < 5; k++) p.band(0, r.w, (X) => 0.10 + k * 0.05 + 0.03 * Math.cos(X / r.w * 12.566), (X) => 0.128 + k * 0.05 + 0.03 * Math.cos(X / r.w * 12.566), k & 1 ? Q : A); }
    if (st === 1) { for (let k = -3; k <= 3; k++) { const m = r.w / 2 + k * 0.2; p.poly([[m - 0.05, 0], [m + 0.05, 0], [m + k * 0.09 + 0.02, 0.5], [m + k * 0.09 - 0.02, 0.5]], k & 1 ? A : Q); } c.fillStyle = A; c.fillRect(0, 0.56, r.w, 0.05); }
    if (st === 2) { for (const s of [-1, 1]) { const m = r.w / 2; p.blob([[m + s * 0.12, 0.05], [m + s * 0.42, 0.16], [m + s * 0.78, 0.12], [m + s * 0.78, 0.36], [m + s * 0.5, 0.42], [m + s * 0.3, 0.27]], A); p.blob([[m + s * 0.2, 0.55], [m + s * 0.45, 0.46], [m + s * 0.78, 0.44], [m + s * 0.78, 0.52], [m + s * 0.4, 0.62]], Q); } }
    if (st === 3) { for (let i = 0; i < 26; i++) for (let j = 0; j < 7; j++) { const q = 0.034 * (1 - j / 8) * (0.6 + 0.4 * h(i + j)); c.fillStyle = (i + j) % 3 ? A : Q; c.save(); c.translate((i + (j & 1) * 0.5) * 0.06, 0.05 + j * 0.05); c.rotate(0.785); c.fillRect(-q / 2, -q / 2, q, q); c.restore(); } }
    c.fillStyle = D.sw[0]; c.fillRect(0, 0.66, r.w, 0.2); c.fillStyle = Q; c.fillRect(0, 0.65, r.w, 0.012); const ink = contrast(D.sw[0], '#f3f1ea', '#101114');
    p.text(team.sponsor, r.w / 2, y(-0.62), 0.042, contrast(base, '#f3f1ea', '#101114'), { skew: 0, max: 0.3 }); for (const s of [-1, 1]) p.text(String(d.number), r.w / 2 + s * 0.47, y(-0.42), 0.075, contrast(base, '#f3f1ea', '#101114'), { stroke: contrast(base, '#101114', '#f3f1ea'), sw: 8 }); p.text(d.short, 0.13, y(0.0), 0.07, contrast(base, '#f3f1ea', '#101114'), {}); p.text(d.short, r.w - 0.13, y(0.0), 0.07, contrast(base, '#f3f1ea', '#101114'), {}); });
}
