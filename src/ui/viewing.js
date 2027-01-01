// Shared or Individual, and the Streaming View switch per player. Used by race setup, Controllers and the pause menu.
import { h } from './dom.js'; import { btn } from './widgets.js';
// Drawings: a screen with two phones in front of it. In Individual the phones carry the picture.
const road = (x, y, w, hh, c = '#35c6d6') => `<path fill="#16303b" d="M${x} ${y}h${w}v${hh}h-${w}z"/><path fill="#2c4d5a" d="M${x} ${y}h${w}v${hh * 0.45}h-${w}z"/><path fill="#0a1319" d="M${x + w * 0.44} ${y + hh * 0.45}h${w * 0.12}L${x + w * 0.9} ${y + hh}H${x + w * 0.1}z"/><path fill="${c}" d="M${x + w * 0.4} ${y + hh * 0.72}h${w * 0.2}v${hh * 0.14}h-${w * 0.2}z"/>`;
const phone = (x, c, pic) => `<g><path fill="#0a1319" stroke="currentColor" stroke-width="2" d="M${x} 72h46v24H${x}z"/>${pic ? road(x + 4, 75, 38, 18, c) : `<circle cx="${x + 11}" cy="84" r="5" fill="none" stroke="${c}" stroke-width="2.4"/><path fill="${c}" d="M${x + 31} 78h8v12h-8z"/>`}</g>`;
const ART = {
  shared: `<svg viewBox="0 0 160 104" aria-hidden="true"><path fill="#0a1319" stroke="currentColor" stroke-width="2" d="M28 5h104v58H28z"/>${road(32, 9, 96, 24, '#ff7a3d')}${road(32, 35, 96, 24)}${phone(24, '#ff7a3d')}${phone(90, '#35c6d6')}</svg>`,
  individual: `<svg viewBox="0 0 160 104" aria-hidden="true"><path fill="#0a1319" stroke="currentColor" stroke-width="2" d="M28 5h104v58H28z"/>${road(32, 9, 96, 50, '#ffc04a')}<path fill="#f5efe4" d="M36 13h16v3H36zM36 18h16v3H36zM36 23h16v3H36zM36 28h16v3H36zM36 33h16v3H36z"/>${phone(24, '#ff7a3d', 1)}${phone(90, '#35c6d6', 1)}</svg>`,
};
const TEXT = { shared: ['Shared', 'Everyone watches this screen. Phones are controllers.'], individual: ['Individual', 'Each phone shows its own driver. This screen shows the main view.'] };
export const WHY = { shared: 'Streaming View needs Individual', nophone: 'Needs a phone for this player', relay: 'This phone has no direct link, so its picture stays here', wait: 'Waiting for the phone picture' };
export function whyNot(ui, p) { return ui.prefs.display !== 'individual' ? 'shared' : ui.input.pictureProblem(p); }

export function viewingPanel(ui, { players, compact = false } = {}) {
  const cards = ['shared', 'individual'].map((k) => { const b = btn('', () => { ui.setDisplay(k); paint(); }, { cls: 'vcard', id: 'v-' + k, note: TEXT[k][1] }); b.append(h('span.art', { svg: ART[k] }), h('span.vt', null, h('b', null, TEXT[k][0]), compact ? null : h('small', null, TEXT[k][1]))); b._k = k; return b; });
  const rows = Array.from({ length: players }, (_, p) => {
    const state = h('span.sw', null, h('i')), why = h('small'), b = btn('', () => { if (whyNot(ui, p) === 'shared') { ui.sound('deny'); return; } ui.setStreaming(p, !ui.prefs.streaming[p]); paint(); }, { cls: 'stream', id: 's-' + p, note: 'On: this screen shows the live broadcast and your view moves to your phone. Off: your view stays here too.' });
    b.style.setProperty('--me', ['var(--orange)', 'var(--teal)'][p]); b.setAttribute('role', 'switch'); b.append(h('span.sl2', null, h('b', null, players > 1 ? `Streaming View, P${p + 1}` : 'Streaming View'), why), state); b._why = why; return b;
  });
  let sig = ''; function paint() {
    const s = JSON.stringify([ui.prefs.display, ui.prefs.streaming, rows.map((_, p) => whyNot(ui, p))]); if (s === sig) return; sig = s;
    cards.forEach((c) => { const on = c._k === ui.prefs.display; c.classList.toggle('sel', on); c.setAttribute('aria-pressed', on); });
    rows.forEach((r, p) => { const w = whyNot(ui, p), on = ui.prefs.streaming[p]; r.classList.toggle('dis', w === 'shared'); r.classList.toggle('on', on && w !== 'shared'); r.setAttribute('aria-checked', !!on); r._why.textContent = w ? WHY[w] : on ? 'The live broadcast is on this screen' : 'This player\u2019s view stays on this screen'; });
  }
  paint(); return { el: h('div.viewing', null, h('div.vcards', null, cards), rows), paint };
}
