// Sponsor and signage atlas (all brands invented), drawn once on a canvas.
import { TEAMS } from '../core/config.js';
import * as THREE from 'three';
import { rng } from '../core/noise.js';

const HEAVY = '"Arial Black", "Helvetica Neue", Arial, sans-serif', SERIF = 'Georgia, "Times New Roman", serif', SANS = '"Helvetica Neue", Helvetica, Arial, sans-serif';
// name, background, ink, accent, font, weight/style, letter spacing em, glyph
// the first six are the teams' title sponsors, so a board always matches its car
const BRANDS = [
  [TEAMS[0].sponsor, '#8a1236', '#f4efe6', '#8fd3c4', SERIF, 'italic 700', 0.06, 'sun'], [TEAMS[1].sponsor, '#0b1f4b', '#e9f1ff', '#38e1c6', SANS, '700', 0.1, 'peaks'], [TEAMS[2].sponsor, '#0f5c3f', '#e8d9a8', '#ff6a13', SERIF, '700', 0.14, 'leaf'], [TEAMS[3].sponsor, '#101216', '#e6ff2a', '#8b93a1', HEAVY, 'italic 900', 0.02, 'bolt'],
  [TEAMS[4].sponsor, '#e9ecef', '#5a3fc0', '#ff9a62', SANS, '300', 0.22, 'peaks'], [TEAMS[5].sponsor, '#d9a11e', '#22305c', '#f0e6d0', HEAVY, '900', 0.04, 'dots'], ['COSTA HALCYON', '#0b6b74', '#f1ece0', '#f2a93b', SERIF, 'italic 700', 0.08, 'wing'], ['TESSERINE', '#f3c318', '#141414', '#141414', HEAVY, 'italic 900', 0.03, 'ring'],
  ['ORRERY 1871', '#12241d', '#d8c48a', '#d8c48a', SERIF, '400', 0.2, 'ring'], ['PELAVANE AIR', '#e9e6dc', '#0c3c78', '#e0482e', SANS, 'italic 700', 0.05, 'wing'], ['LUMORVANE', '#2a1147', '#f7f2ff', '#ff5fa2', SANS, '300', 0.26, 'sun'], ['QUILLON', '#e9e6dc', '#101010', '#c0301c', SERIF, '700', 0.18, 'bars'],
  ['NIVENCAUL', '#7a8f9c', '#ffffff', '#12202a', SANS, '700', 0.04, 'dots'], ['ZEPHRA', '#d81e5b', '#ffffff', '#ffd23f', HEAVY, 'italic 900', 0.08, 'bars'], ['OKTRESK', '#141414', '#ffffff', '#ff5a1f', HEAVY, '900', 0.3, 'dots'], ['VERDELLA', '#e4eadb', '#285c2c', '#e2a12d', SERIF, 'italic 400', 0.1, 'leaf'],
  ['HALCYON GP', '#c0301c', '#f1ece0', '#0b2f3a', HEAVY, 'italic 900', 0.06, 'wing'], ['MERIDIAN 9', '#083d77', '#ebebd3', '#f4d35e', SANS, '700', 0.12, 'ring'], ['TARN & HOLT', '#3b2a20', '#efe3cf', '#c98b4a', SERIF, '700', 0.08, 'bars'], ['AXTRIVEL', '#e9e6dc', '#e0482e', '#101820', HEAVY, '900', 0.16, 'bolt'],
];
function glyph(g, k, x, y, r, c) {
  g.fillStyle = g.strokeStyle = c; g.lineWidth = r * 0.24; g.lineCap = 'round'; g.beginPath();
  if (k === 'sun') { g.arc(x, y + r * 0.3, r * 0.5, Math.PI, 0); g.fill(); for (let i = 0; i < 5; i++) { const a = Math.PI + (i + 0.5) * Math.PI / 5; g.beginPath(); g.moveTo(x + Math.cos(a) * r * 0.7, y + r * 0.3 + Math.sin(a) * r * 0.7); g.lineTo(x + Math.cos(a) * r, y + r * 0.3 + Math.sin(a) * r); g.stroke(); } }
  else if (k === 'peaks') { g.moveTo(x - r, y + r * 0.7); g.lineTo(x - r * 0.25, y - r * 0.8); g.lineTo(x + r * 0.15, y); g.lineTo(x + r * 0.45, y - r * 0.4); g.lineTo(x + r, y + r * 0.7); g.fill(); }
  else if (k === 'leaf') { g.moveTo(x - r * 0.8, y + r * 0.8); g.quadraticCurveTo(x - r, y - r * 0.8, x + r * 0.8, y - r * 0.8); g.quadraticCurveTo(x + r * 0.9, y + r * 0.9, x - r * 0.8, y + r * 0.8); g.fill(); }
  else if (k === 'bolt') { g.moveTo(x + r * 0.3, y - r); g.lineTo(x - r * 0.7, y + r * 0.2); g.lineTo(x - r * 0.05, y + r * 0.2); g.lineTo(x - r * 0.35, y + r); g.lineTo(x + r * 0.7, y - r * 0.25); g.lineTo(x + r * 0.05, y - r * 0.25); g.fill(); }
  else if (k === 'dots') { for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(x + ((i % 3) - 1) * r * 0.66, y + (Math.floor(i / 3) - 1) * r * 0.66, r * (0.12 + 0.045 * (i % 3 + Math.floor(i / 3))), 0, 7); g.fill(); } }
  else if (k === 'wing') { for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(x - r, y + r * (0.55 - i * 0.38)); g.quadraticCurveTo(x + r * 0.1, y + r * (0.5 - i * 0.42), x + r * (1 - i * 0.12), y - r * (0.35 + i * 0.28)); g.stroke(); } }
  else if (k === 'ring') { g.arc(x, y, r * 0.76, 0.5, 5.6); g.stroke(); g.beginPath(); g.arc(x, y, r * 0.26, 0, 7); g.fill(); }
  else { for (let i = 0; i < 4; i++) { g.save(); g.transform(1, 0, -0.35, 1, x + (i - 1.5) * r * 0.48, y); g.fillRect(-r * 0.14, -r * (0.35 + i * 0.18), r * 0.28, r * (0.7 + i * 0.36)); g.restore(); } }
}
const fit = (g, txt, x, y, maxW, px, style, font, sp, ink) => { g.textBaseline = 'middle'; g.textAlign = 'center'; for (;;) { g.font = `${style} ${px}px ${font}`; if ('letterSpacing' in g) g.letterSpacing = `${px * sp}px`; if (g.measureText(txt).width <= maxW || px < 12) break; px *= 0.94; } g.fillStyle = ink; g.fillText(txt, x + px * sp * 0.5, y + px * 0.04); return g.measureText(txt).width; };

export function createSigns(ctx, aniso) {
  const S = Math.min(2048, Math.max(1024, ctx.quality.textures)), k = S / 2048, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d'), uv = {}; g.scale(k, k); g.fillStyle = '#888'; g.fillRect(0, 0, 2048, 2048);
  const tile = (name, x, y, w, h, bg, draw) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = bg; g.fillRect(x, y, w, h); g.translate(x, y); draw?.(w, h); g.restore(); if ('letterSpacing' in g) g.letterSpacing = '0px'; const e = 1.5; uv[name] = [(x + e) / 2048, 1 - (y + h - e) / 2048, (x + w - e) / 2048, 1 - (y + e) / 2048]; };
  const boards = [];
  BRANDS.forEach((b, i) => { const [n, bg, ink, ac, f, st, sp, gl] = b; boards.push(n); tile(n, (i % 2) * 1024, Math.floor(i / 2) * 128, 1024, 128, bg, (w, h) => {
    if (i % 3 === 1) { g.fillStyle = ac; g.fillRect(0, h - 12, w, 12); } else if (i % 3 === 2) { g.fillStyle = ac; g.beginPath(); g.moveTo(w - 150, 0); g.lineTo(w, 0); g.lineTo(w, h); g.lineTo(w - 200, h); g.fill(); g.beginPath(); g.moveTo(0, 0); g.lineTo(60, 0); g.lineTo(10, h); g.lineTo(0, h); g.fill(); }
    const tw = fit(g, n, w / 2 + 50, h / 2, 690, 88, st, f, sp, ink); glyph(g, gl, w / 2 + 50 - tw / 2 - 70, h / 2, 38, i % 3 === 2 && ac === bg ? ink : ac); }); });
  ['150', '100', '50'].forEach((n, i) => tile(n, i * 256, 1280, 256, 256, '#efece2', (w, h) => { g.fillStyle = '#101214'; g.fillRect(0, 0, w, 14); g.fillRect(0, h - 14, w, 14); fit(g, n, w / 2, h * 0.47, 226, 170, '900', HEAVY, -0.04, '#101214'); g.fillStyle = '#c0301c'; for (let q = 0; q <= i; q++) g.fillRect(24, h - 48 - q * 0 , 0, 0); for (let q = 0; q < 3 - i; q++) { g.save(); g.transform(1, 0, -0.5, 1, 84 + q * 52, h - 54); g.fillRect(0, 0, 30, 28); g.restore(); } }));
  tile('80', 768, 1280, 256, 256, '#efece2', (w, h) => { g.strokeStyle = '#c0301c'; g.lineWidth = 30; g.beginPath(); g.arc(w / 2, h / 2, 100, 0, 7); g.stroke(); fit(g, '80', w / 2, h / 2, 140, 120, '900', HEAVY, -0.04, '#101214'); });
  tile('chevL', 1024, 1280, 256, 256, '#efece2', () => { g.fillStyle = '#c0301c'; for (let q = 0; q < 2; q++) { const x = 40 + q * 110; g.beginPath(); g.moveTo(x + 80, 20); g.lineTo(x + 20, 128); g.lineTo(x + 80, 236); g.lineTo(x + 30, 236); g.lineTo(x - 30, 128); g.lineTo(x + 30, 20); g.fill(); } });
  tile('clock', 1280, 1280, 256, 256, '#101a20', (w, h) => { g.fillStyle = '#efe9d8'; g.beginPath(); g.arc(w / 2, h / 2, 112, 0, 7); g.fill(); g.strokeStyle = '#101a20'; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; g.lineWidth = i % 3 ? 5 : 12; g.beginPath(); g.moveTo(128 + Math.cos(a) * 84, 128 + Math.sin(a) * 84); g.lineTo(128 + Math.cos(a) * 102, 128 + Math.sin(a) * 102); g.stroke(); } g.lineWidth = 10; g.beginPath(); g.moveTo(128, 128); g.lineTo(80, 160); g.moveTo(128, 128); g.lineTo(108, 44); g.stroke(); });
  tile('crest', 1536, 1280, 512, 256, '#0b6b74', (w, h) => { glyph(g, 'wing', w / 2, 90, 66, '#f2a93b'); fit(g, 'HALCYON', w / 2, 200, 440, 74, 'italic 700', SERIF, 0.12, '#f1ece0'); });
  for (let i = 0; i < 16; i++) tile(`n${i + 1}`, i * 128, 1536, 128, 128, '#f07a1c', (w, h) => fit(g, String(i + 1), w / 2, h / 2, 100, 92, '900', HEAVY, 0, '#141414'));
  ctx.TEAMS.forEach((T, i) => tile(`team${i}`, (i % 4) * 512, 1664 + Math.floor(i / 4) * 64, 512, 64, T.colors[0], (w, h) => { g.fillStyle = T.colors[1]; g.fillRect(0, h - 7, w, 7); fit(g, T.name.toUpperCase(), w / 2, h / 2 - 2, 460, 38, '700', SANS, 0.08, T.colors[1] === '#1a1f2b' ? '#fff' : T.colors[1]); }));
  tile('control', 1024, 1728, 512, 64, '#17242b', (w, h) => fit(g, 'RACE CONTROL', w / 2, h / 2, 460, 38, '700', SANS, 0.16, '#f1ece0')); tile('medical', 1536, 1728, 512, 64, '#eceae2', (w, h) => fit(g, 'MEDICAL CENTRE', w / 2, h / 2, 460, 38, '700', SANS, 0.1, '#b3261e'));
  tile('arch', 0, 1792, 1024, 256, '#0b6b74', (w, h) => { glyph(g, 'wing', 130, 128, 86, '#f2a93b'); fit(g, 'COSTA HALCYON', w / 2 + 90, 104, 720, 104, 'italic 700', SERIF, 0.05, '#f1ece0'); fit(g, 'GRAND PRIX CIRCUIT', w / 2 + 90, 192, 720, 40, '700', SANS, 0.34, '#f1ece0'); });
  const R = rng(5); for (const [j, c] of [['seatA', '#0e6f78'], ['seatB', '#aaa290']].entries()) tile(c[0], 1024 + j * 512, 1792, 512, 128, '#15191b', (w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = R() < 0.1 ? '#d9d4c6' : c[1]; g.beginPath(); g.roundRect(i * 64 + 5, 10, 54, h - 14, 12); g.fill(); g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(i * 64 + 5, h * 0.72, 54, h * 0.3); g.fillStyle = 'rgba(255,255,255,.13)'; g.fillRect(i * 64 + 12, 16, 40, 10); } });
  tile('scr', 1024, 1920, 512, 128, '#0a1016', (w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = ['#1d6fa5', '#2fae66', '#d9a441', '#c0301c'][i % 4]; g.fillRect(i * 64 + 6, 10, 52, 8); g.strokeStyle = ['#38e1c6', '#e6ff2a'][i % 2]; g.lineWidth = 3; g.beginPath(); for (let x = 0; x < 52; x += 4) g.lineTo(i * 64 + 6 + x, 70 + Math.sin(x * 0.3 + i * 2) * 22 * R()); g.stroke(); g.fillStyle = '#7f8c96'; for (let q = 0; q < 3; q++) g.fillRect(i * 64 + 6, 100 + q * 8, 20 + R() * 30, 4); } });
  tile('white', 1536, 1920, 256, 128, '#e9e6dc');
  tile('stencil', 1792, 1920, 256, 128, '#8f948f', (w, h) => { g.globalAlpha = 0.78; fit(g, 'HGP 417', w / 2, 46, 214, 54, '900', HEAVY, 0.06, '#20262a'); fit(g, 'PANEL 8 M  ·  RETURN TO STORE B', w / 2, 94, 226, 22, '700', SANS, 0.02, '#20262a'); g.globalAlpha = 1; g.fillStyle = '#8f948f'; for (const x of [70, 128, 186]) g.fillRect(x, 12, 4, 66); });
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = aniso; return { tex, uv, boards };
}

/** Transparent road paint: big lettering and grid numbers. */
export function createPaint(aniso) {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512; const g = cv.getContext('2d'), uv = {};
  const put = (n, x, y, w, h, txt, font, style, sp) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); fit(g, txt, w / 2, h / 2, w * 0.94, h * 0.95, style, font, sp, '#fff'); g.restore(); if ('letterSpacing' in g) g.letterSpacing = '0px'; uv[n] = [x / 1024, 1 - (y + h) / 512, (x + w) / 1024, 1 - y / 512]; };
  put('halcyon', 0, 0, 1024, 160, 'HALCYON', HEAVY, 'italic 900', 0.08); put('costa', 0, 160, 1024, 128, 'COSTA HALCYON', HEAVY, 'italic 900', 0.05); for (let i = 0; i < 20; i++) put(`g${i + 1}`, (i % 10) * 102, 290 + Math.floor(i / 10) * 110, 100, 108, String(i + 1), HEAVY, '900', -0.03);
  // knock chips out of the paint so asphalt shows through
  const R = rng(9); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 2600; i++) { g.globalAlpha = 0.25 + R() * 0.6; g.fillRect(R() * 1024, R() * 512, 0.6 + R() * R() * 4, 0.6 + R() * 1.2); } const t = new THREE.CanvasTexture(cv); t.anisotropy = aniso; t.colorSpace = THREE.SRGBColorSpace; return { tex: t, uv };
}
