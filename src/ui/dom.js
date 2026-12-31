// Tiny DOM helpers. Text always goes through textContent, so remote strings can never become markup.
export function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split('.'), el = document.createElement(name || 'div'); if (cls.length) el.className = cls.join(' ');
  if (name === 'button') el.type = 'button';
  for (const k in props || {}) { const v = props[k]; if (v == null || v === false) continue; if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'style') for (const s in v) el.style.setProperty(s, v[s]); else if (k === 'svg') el.innerHTML = v; /* trusted constants only */ else if (k in el && k !== 'list') el[k] = v; else el.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : String(c));
  return el;
}
export function lapTime(t) { if (!Number.isFinite(t) || t <= 0) return '-:--.---'; const ms = Math.round(t * 1000), m = Math.floor(ms / 60000), s = Math.floor(ms / 1000) % 60; return `${m}:${String(s).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`; }
export const secs = (t, d = 3) => (Number.isFinite(t) ? t.toFixed(d) : '-');
export const delta = (t, d = 3) => (Number.isFinite(t) ? (t < 0 ? '\u2212' : '+') + Math.abs(t).toFixed(d) : '');
/** Relative luminance decides whether ink or paper text sits on a team colour. */
export function onColor(hex) { const n = parseInt(hex.slice(1), 16), f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255) > 0.3 ? '#0a1319' : '#f5efe4'; }
/** The livery colour that stays visible on dark ink. */
export const visible = (team) => { const L = (h) => { const n = parseInt(h.slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255; }; return L(team.colors[0]) > 0.27 ? team.colors[0] : L(team.colors[1]) > 0.27 ? team.colors[1] : team.colors[2]; };
