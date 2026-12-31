// Focusable controls shared by all menu screens. Every focusable has data-f and may define _left, _right (return true when handled) and _ok.
import { h } from './dom.js';
export const btn = (label, ok, o = {}) => { const b = h('button.b' + (o.cls ? '.' + o.cls : ''), { 'data-f': '', id: o.id || null, onclick: () => { if (!b.classList.contains('off')) ok(); } }, label); if (o.off) b.classList.add('off'); b._note = o.note; return b; };
/** A labelled value with previous/next. values: [[value, text], ...] */
export function stepper(label, values, get, set, o = {}) {
  const val = h('span.v'), list = () => (typeof values === 'function' ? values() : values), idx = () => Math.max(0, list().findIndex((v) => v[0] === get()));
  const paint = () => { const i = idx(), l = list(); val.textContent = l[i]?.[1] ?? ''; row.classList.toggle('min', i <= 0); row.classList.toggle('max', i >= l.length - 1); };
  const step = (d, wrap) => { const l = list(); let i = idx() + d; if (wrap) i = (i + l.length) % l.length; if (i < 0 || i >= l.length || i === idx()) return true; set(l[i][0]); paint(); row._changed?.(); return true; };
  const row = h('div.opt', { 'data-f': '', tabIndex: 0, role: 'spinbutton', 'aria-label': label }, h('span.l', null, label), h('span.ctl', null, h('button.ar', { tabIndex: -1, 'aria-label': 'Previous', onclick: (e) => { e.stopPropagation(); step(-1); } }, h('i')), val, h('button.ar.nx', { tabIndex: -1, 'aria-label': 'Next', onclick: (e) => { e.stopPropagation(); step(1); } }, h('i'))));
  row._left = () => step(-1); row._right = () => step(1); row._ok = () => step(1, true); row._note = o.note; row._paint = paint; paint(); return row;
}
export const toggle = (label, get, set, o) => stepper(label, [[false, 'Off'], [true, 'On']], get, set, o);
export function slider(label, get, set, o = {}) {
  const fill = h('i'), val = h('span.v'), track = h('span.sl', null, fill), paint = () => { fill.style.transform = `scaleX(${get()})`; val.textContent = Math.round(get() * 100); };
  const row = h('div.opt.slide', { 'data-f': '', tabIndex: 0, role: 'slider', 'aria-label': label }, h('span.l', null, label), h('span.ctl', null, track, val)), put = (v) => { set(Math.round(Math.max(0, Math.min(1, v)) * 20) / 20); paint(); return true; };
  const at = (e) => { const r = track.getBoundingClientRect(); put((e.clientX - r.left) / r.width); }; track.addEventListener('pointerdown', (e) => { track.setPointerCapture(e.pointerId); at(e); }); track.addEventListener('pointermove', (e) => { if (track.hasPointerCapture(e.pointerId)) at(e); });
  row._left = () => put(get() - 0.05); row._right = () => put(get() + 0.05); row._note = o.note; paint(); return row;
}
/** Nearest focusable in a direction: distance along the axis plus a penalty for being off it. */
export function neighbour(root, from, dir) {
  const a = from.getBoundingClientRect(), ax = (a.left + a.right) / 2, ay = (a.top + a.bottom) / 2, vert = dir === 'up' || dir === 'down', sign = dir === 'down' || dir === 'right' ? 1 : -1; let best = null, bs = Infinity;
  for (const el of root.querySelectorAll('[data-f]')) {
    if (el === from || el.classList.contains('off') || !el.offsetParent) continue; const b = el.getBoundingClientRect(), bx = (b.left + b.right) / 2, by = (b.top + b.bottom) / 2, main = ((vert ? by - ay : bx - ax)) * sign; if (main < 4) continue;
    const gap = vert ? Math.max(0, b.left - a.right, a.left - b.right) : Math.max(0, b.top - a.bottom, a.top - b.bottom), off = vert ? Math.abs(bx - ax) : Math.abs(by - ay); if (!vert && gap > 2) continue; const s = main + gap * 3 + off * 0.2; if (s < bs) { bs = s; best = el; }
  }
  return best;
}
/** QR matrix from the server drawn as SVG modules (no markup from the network is used). */
export function qrSvg({ size, bits }) {
  const raw = atob(bits), n = size | 0, q = 3; if (n < 21 || n > 80) return ''; let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x; if (raw.charCodeAt(i >> 3) & (128 >> (i & 7))) { let w = 1; while (x + w < n && raw.charCodeAt((i + w) >> 3) & (128 >> ((i + w) & 7))) w++; d += `M${x + q} ${y + q}h${w}v1h-${w}z`; x += w; } }
  return `<svg viewBox="0 0 ${n + q * 2} ${n + q * 2}" shape-rendering="crispEdges" role="img" aria-label="Pairing code"><rect width="100%" height="100%" fill="#f5efe4"/><path fill="#0a1319" d="${d}"/></svg>`;
}
