// Original team liveries, painted at true scale onto the atlas. Pure black (#000) = exposed satin carbon in the paint shader.
import * as THREE from 'three';
import { AW, AH, REG } from './atlas.js';
import { G } from './body.js';
import { canvas, hash } from './textures.js';
const K = '#000000';
const FONT = '"Arial Black", "Helvetica Neue", "Liberation Sans", Arial, sans-serif';
const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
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
const SPONSORS = { aurelia: ['VESKORIN', 'ORRIVELL', 'MEZZANO'], nordlys: ['PELAVANE', 'ISKARVE', 'VESKORIN'], kestrel: ['THRENDLE', 'OAKMERE', 'PELAVANE'], voltaic: ['QUILLON', 'VESKORIN', 'GRIDEVAR'], mistral: ['ALTIMA PEAK', 'ORRIVELL', 'NEVISE'], tanuki: ['HOSHIRUNE', 'THRENDLE', 'KITE LABS'] };

/** Per-team artwork. Each entry paints base + graphics; decals are laid on top afterwards. ink = colour for the title sponsor on the sidepod. */
const DESIGN = {
  aurelia(p, [r, w, g]) { // burgundy; a rising sun of ivory and jade arcs fills the tail
    const dk = mix(r, '#1d020b', 0.55), cx = -1.78, cy = 1.12, ring = (x, X, R, W, c) => { x.strokeStyle = c; x.lineWidth = W; x.beginPath(); x.arc(X(cx), cy, R, 0, 7); x.stroke(); };
    p.skin(REG.body, (x, X) => { x.fillStyle = p.grad(X(0.5), 0, X(-1.9), 0, [[0, r], [0.45, r], [1, dk]]); x.fillRect(-1, 0, 5, 2); x.fillStyle = w; x.beginPath(); x.arc(X(cx), cy, 0.50, 0, 7); x.fill(); x.fillStyle = r; x.beginPath(); x.arc(X(cx), cy, 0.33, 0, 7); x.fill(); x.fillStyle = g; x.beginPath(); x.arc(X(cx), cy, 0.24, 0, 7); x.fill();
      ring(x, X, 0.555, 0.045, g); ring(x, X, 0.645, 0.026, w); ring(x, X, 0.715, 0.013, g); ring(x, X, 0.765, 0.006, w); });
    p.skin(REG.tub, (x, X) => { x.fillStyle = r; x.fillRect(-1, 0, 5, 2); p.poly([[-0.1, 0], [X(1.52), 0], [X(2.2), 0.062], [-0.1, 0.082]], w); p.poly([[X(1.46), 0], [X(1.36), 0], [X(2.2), 0.084], [-0.1, 0.104], [-0.1, 0.09], [X(2.2), 0.07]], g); p.band(X(0.95), X(-0.6), (q) => 0.235 - 0.02 * Math.cos(q), (q) => 0.243 - 0.02 * Math.cos(q), g); });
    return { ink: w, num: w, fin: w, wing: r, wing2: w, ep: r, epInk: w, halo: w, mir: g, sw: [r, w, g], top: w, tubInk: w, tubG: 0.315, noseInk: w, noseG: 0.215, noseNum: r, suit: r, acc: w };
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
  mistral(p, [b, w, k]) { // violet over ivory, parted by a long gust of apricot and lilac streamlines
    const lil = mix(b, w, 0.45), deep = mix(b, '#170b46', 0.6), gust = (X, k0) => (q) => { const t = Math.max(0, q - X(-0.50)); return 1.20 - k0 - 0.62 * (1 - Math.exp(-t * 1.5)) + 0.055 * Math.sin(t * 5.2 + k0 * 9) * Math.min(1, t * 2); };
    p.skin(REG.body, (x, X) => { x.fillStyle = p.grad(0, 0, 0, 1.1, [[0, deep], [0.42, b], [1, b]]); x.fillRect(-1, 0, 5, 2); const a = X(-0.50), e = X(-2.5); p.band(a, e, gust(X, 0), () => 2, w); p.band(a, e, gust(X, 0.055), gust(X, 0), k); p.band(a + 0.02, e, gust(X, 0.105), gust(X, 0.082), w); p.band(a + 0.05, e, gust(X, 0.15), gust(X, 0.138), lil); p.band(a + 0.10, e, gust(X, 0.195), gust(X, 0.188), k); });
    p.skin(REG.tub, (x, X) => { x.fillStyle = b; x.fillRect(-1, 0, 5, 2); const f = (h) => (q) => h - 0.055 * Math.sin(q * 2.1) * Math.min(1, q) - 0.02 * q; p.band(-0.1, X(1.45), () => 0, (q) => 0.105 * Math.pow(Math.max(0, 1 - q / X(1.42)), 0.7), w); p.band(-0.1, X(1.40), (q) => 0.105 * Math.pow(Math.max(0, 1 - q / X(1.42)), 0.7), (q) => 0.105 * Math.pow(Math.max(0, 1 - q / X(1.42)), 0.7) + 0.016 * Math.max(0, 1 - q / X(1.42)) + 0.002, k); p.band(X(1.3), X(-0.6), f(0.235), f(0.226), lil); p.band(X(1.15), X(-0.6), f(0.213), f(0.208), k); });
    return { ink: w, num: w, fin: w, wing: b, wing2: w, ep: w, epInk: b, halo: b, mir: k, sw: [b, w, k], top: w, tubInk: w, noseInk: w, noseG: 0.2, noseNum: b, suit: '#ece7dc', acc: b };
  },
  tanuki(p, [o, n, c]) { // mustard engine cover over an indigo flank; seigaiha waves carry one into the other
    const wave = (x, x0, x1, g0, g1, f, r) => { let j = 0; for (let g = g0; g < g1; g += r * 0.5, j++) for (let a = x0 + (j & 1 ? r : 0); a < x1; a += r * 2) { if (f(a, g) <= 0) continue; for (const [q, col] of [[1, c], [0.90, n], [0.68, o], [0.44, n], [0.22, c]]) { x.fillStyle = col; x.beginPath(); x.arc(a, g, r * q, 0, 7); x.fill(); } } };
    p.skin(REG.body, (x, X) => { x.fillStyle = o; x.fillRect(-1, 0, 5, 2); const top = (q) => G.valley + 0.06 + 0.30 * smoothstep(X(-0.45), X(-1.5), q), r = 0.058; p.band(-1, X(-2.6), top, () => 2, n); wave(x, X(-0.66), X(-2.5), G.valley - 0.04, 1.35, (a, g) => (g > top(a) - 0.05 && a > X(-0.74) + (1.0 - g) * 0.5 ? 1 : 0), r); p.band(-1, X(-0.62), (q) => top(q) - 0.014, top, c); });
    p.skin(REG.tub, (x, X) => { x.fillStyle = o; x.fillRect(-1, 0, 5, 2); p.band(-0.1, 4, (q) => 0.135 + 0.10 * smoothstep(0.2, 2.2, q), () => 2, n); p.band(-0.1, 4, (q) => 0.123 + 0.10 * smoothstep(0.2, 2.2, q), (q) => 0.135 + 0.10 * smoothstep(0.2, 2.2, q), c); p.poly([[-0.1, 0], [0.17, 0], [0.13, 0.6], [-0.1, 0.6]], n); p.poly([[0.17, 0], [0.19, 0], [0.15, 0.6], [0.13, 0.6]], c); });
    return { ink: c, num: n, fin: n, wing: o, wing2: n, ep: n, epInk: c, halo: n, mir: o, sw: [n, o, c], top: n, tubInk: c, noseInk: c, noseG: 0.225, noseNum: n, capInk: n, suit: n, acc: o };
  },
};
/** Overalls and piping that go with each team's artwork. */
export const kit = (team) => { const C = team.colors, K2 = { aurelia: [C[0], C[1]], nordlys: ['#dfe6f2', C[0]], kestrel: ['#e6dcb8', C[0]], voltaic: ['#23262d', C[1]], mistral: ['#ece7dc', C[0]], tanuki: [C[1], C[0]] }[team.id]; return K2 || [C[0], C[1]]; };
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
    p.text(SP[1], X(-1.2), G.valley - 0.09, 0.052, D.capInk || contrast(D.fin === '#000000' ? '#111' : D.sw[0], wht, dark), { max: 0.5, rot: 0.1 });
    p.text(num, X(-0.52), G.valley * 0.48, 0.15, D.num, { stroke: lum(D.num) > 0.25 ? K : wht, sw: 10 }); // engine cover number
    p.text('TORVA', X(-1.68), G.valley - 0.12, 0.034, wht, { rot: 0.14 }); p.text('HALCYON GP', X(-0.12), G.side + 0.075, 0.026, wht, { track: 6, skew: 0 });
    p.text('!', X(-0.45), G.valley - 0.10, 0.03, '#e8c81a', { skew: 0 });
  });
  /* nose and monocoque */
  p.skin(REG.tub, (c, X, s) => { p.band(-0.1, 4, (q) => 0.30 + 0.17 * Math.min(1, Math.max(0, (q - 0.9) / 1.3)) + 0.05, () => 2, K); p.band(-0.1, 4, (q) => 0.342 + 0.17 * Math.min(1, Math.max(0, (q - 0.9) / 1.3)), (q) => 0.35 + 0.17 * Math.min(1, Math.max(0, (q - 0.9) / 1.3)), D.sw[2]);
    p.text(SP[2], X(1.06), D.tubG || 0.30, 0.055, D.tubInk || contrast(D.sw[0], wht, dark), { max: 0.5, rot: 0.07 }); p.text(team.sponsor, X(2.37), (D.noseG || 0.20) - 0.035, 0.05, D.noseInk || contrast(D.sw[0], wht, dark), { max: 0.34, rot: 0.03 });
    c.fillStyle = '#e02222'; c.beginPath(); c.arc(X(0.68), 0.30, 0.017, 0, 7); c.fill(); p.text('E', X(0.68), 0.30, 0.02, '#fff', { skew: 0 }); });
  p.box(REG.tub, (c, r) => { c.translate(0, r.h / 2); const at = (z) => r.z0 - z; // on the centreline, read from the front; the number sits behind the pitot, clear of the sponsor
    c.save(); c.translate(at(2.07), 0); c.rotate(Math.PI / 2); c.scale(1, 1 / 1); { const ink = D.noseNum || D.num; p.text(num, 0, 0, 0.125, ink, { stroke: contrast(ink, '#101114', '#f2f0ea'), sw: 20, skew: 0, max: 0.17 }); } c.restore();
    c.save(); c.translate(at(1.28), 0); c.rotate(Math.PI / 2); p.text(team.sponsor, 0, 0, 0.05, D.capInk || contrast(D.sw[0], wht, dark), { skew: 0, max: 0.26 }); c.restore(); });
  /* front wing: carbon mainplane, painted flaps */
  p.box(REG.fw, (c) => { c.fillStyle = K; c.fillRect(0, 0, 2, 1); for (let k = 1; k < 4; k++) { const y = k * 0.235; c.fillStyle = k === 3 ? D.wing2 : k === 2 ? D.wing : K; c.fillRect(0, y, 2, 0.115); if (k === 1) { c.fillStyle = D.sw[2]; c.fillRect(0, y + 0.006, 2, 0.007); } }
    for (const a of [-1, 1]) { p.text(team.sponsor, 1 + a * 0.6, 2 * 0.235 + 0.055, 0.058, contrast(D.wing === K ? '#111111' : D.wing, wht, dark), { max: 0.46 }); p.text(SP[0], 1 + a * 0.58, 3 * 0.235 + 0.055, 0.045, contrast(D.wing2, wht, dark), { max: 0.36 }); p.text(SP[1], 1 + a * 0.62, 0.052, 0.045, '#9a9da3', { max: 0.38 }); } });
  /* rear wing */
  p.box(REG.rw, (c, r) => { c.fillStyle = D.wing; c.fillRect(0, 0, r.w, r.h); c.fillStyle = K; c.fillRect(0, 0.305, r.w, 0.205); c.fillStyle = D.wing2; c.fillRect(0, 0.512, r.w, 0.34); for (const e of [0, r.w - 0.155]) { c.fillStyle = D.ep; c.fillRect(e, 0, 0.155, 0.305); } const w2 = contrast(D.wing2, wht, dark); p.text(team.sponsor, r.w / 2, 0.155, 0.118, contrast(D.wing === K ? '#111111' : D.wing, wht, dark), { max: 0.64 });
    for (const [t, y, h, col] of [[team.sponsor, 0.786, 0.088, w2], [team.sponsor, 0.41, 0.1, '#e8e6e0']]) { c.save(); c.translate(r.w / 2, y); c.rotate(Math.PI); p.text(t, 0, 0, h, col, { max: t === team.sponsor && y > 0.6 ? 0.66 : 0.78 }); c.restore(); } });
  for (const r of [REG.repL, REG.repR]) p.box(r, (c) => { const left = r === REG.repL; c.fillStyle = D.ep; c.fillRect(0, 0, r.w, r.h); c.fillStyle = D.ep === D.sw[0] ? D.sw[1] : D.sw[0]; const q = (a) => (left ? a : r.w - a); p.poly([[q(0), 0.52], [q(0.4), 0.36], [q(0.4), 0.85], [q(0), 0.85]], c.fillStyle); p.poly([[q(0), 0.50], [q(0.4), 0.34], [q(0.4), 0.355], [q(0), 0.515]], D.sw[2]); p.poly([[q(0), 0.70], [q(0.4), 0.62], [q(0.4), 0.9], [q(0), 0.9]], K);
    p.text(SP[0], 0.215, 0.275, 0.05, D.epInk, { max: 0.27, skew: left ? -0.12 : -0.12 }); p.text(num, 0.21, 0.56, 0.085, contrast(D.ep === D.sw[0] ? D.sw[1] : D.sw[0], wht, dark), {}); });
  for (const r of [REG.fepL, REG.fepR]) p.box(r, (c) => { const left = r === REG.fepL, q = (a) => (left ? a : r.w - a); c.fillStyle = D.ep; c.fillRect(0, 0, r.w, r.h); p.poly([[q(0), 0.0], [q(0.22), 0], [q(0.02), 0.34], [q(0), 0.34]], D.sw[2]); p.text(SP[2], left ? 0.5 : r.w - 0.5, 0.137, 0.052, D.epInk, { max: 0.32 }); c.fillStyle = K; c.fillRect(0, 0.285, r.w, 0.06); });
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
  const R = REG.helmet, h = (k) => hash(d.number * 3.7 + k), pal = [D.sw[0], D.sw[1], D.sw[2], '#f3f1ea', '#0f1116'], own = h(1) > 0.5 ? D.sw[2] : D.sw[1], base = h(2) > 0.5 ? '#f1efe8' : h(3) > 0.4 ? D.sw[0] : '#11131a', st = d.number % 4, y = (lat) => (Math.PI / 2 - lat) / 2.75 * 0.78;
  p.box(R, (c, r) => { c.fillStyle = base; c.fillRect(0, 0, r.w, r.h); const A = contrast(base, own, D.sw[1]), Q = contrast(base, D.sw[2], '#f3f1ea');
    if (st === 0) { for (let k = 0; k < 5; k++) p.band(0, r.w, (X) => 0.10 + k * 0.05 + 0.03 * Math.cos(X / r.w * 12.566), (X) => 0.128 + k * 0.05 + 0.03 * Math.cos(X / r.w * 12.566), k & 1 ? Q : A); }
    if (st === 1) { for (let k = -3; k <= 3; k++) { const m = r.w / 2 + k * 0.2; p.poly([[m - 0.05, 0], [m + 0.05, 0], [m + k * 0.09 + 0.02, 0.5], [m + k * 0.09 - 0.02, 0.5]], k & 1 ? A : Q); } c.fillStyle = A; c.fillRect(0, 0.56, r.w, 0.05); }
    if (st === 2) { for (const s of [-1, 1]) { const m = r.w / 2; p.blob([[m + s * 0.12, 0.05], [m + s * 0.42, 0.16], [m + s * 0.78, 0.12], [m + s * 0.78, 0.36], [m + s * 0.5, 0.42], [m + s * 0.3, 0.27]], A); p.blob([[m + s * 0.2, 0.55], [m + s * 0.45, 0.46], [m + s * 0.78, 0.44], [m + s * 0.78, 0.52], [m + s * 0.4, 0.62]], Q); } }
    if (st === 3) { for (let i = 0; i < 26; i++) for (let j = 0; j < 7; j++) { const q = 0.034 * (1 - j / 8) * (0.6 + 0.4 * h(i + j)); c.fillStyle = (i + j) % 3 ? A : Q; c.save(); c.translate((i + (j & 1) * 0.5) * 0.06, 0.05 + j * 0.05); c.rotate(0.785); c.fillRect(-q / 2, -q / 2, q, q); c.restore(); } }
    c.fillStyle = D.sw[0]; c.fillRect(0, 0.66, r.w, 0.2); c.fillStyle = Q; c.fillRect(0, 0.65, r.w, 0.012); const ink = contrast(D.sw[0], '#f3f1ea', '#101114');
    p.text(team.sponsor, r.w / 2, y(-0.62), 0.042, contrast(base, '#f3f1ea', '#101114'), { skew: 0, max: 0.3 }); for (const s of [-1, 1]) p.text(String(d.number), r.w / 2 + s * 0.47, y(-0.42), 0.075, contrast(base, '#f3f1ea', '#101114'), { stroke: contrast(base, '#101114', '#f3f1ea'), sw: 8 }); p.text(d.short, 0.13, y(0.0), 0.07, contrast(base, '#f3f1ea', '#101114'), {}); p.text(d.short, r.w - 0.13, y(0.0), 0.07, contrast(base, '#f3f1ea', '#101114'), {}); });
}
