// Halcyon GP interface: loading, menus over the live attract race, race HUD per view, pause and results.
import './tokens.css'; import './style.css'; import './hud.css';
import { h, lapTime } from './dom.js'; import { MARK, WORDMARK } from './brand.js'; import { trackSvg } from './trackmap.js'; import { neighbour } from './widgets.js';
import { createMenus } from './menus.js'; import { createHud } from './hud.js'; import { createShowroom } from './showroom.js'; import { MODES as CAMERAS } from '../render/cameras.js';

const KEY = 'hgp.settings', DEFAULT = { mode: 'single', drivers: [0, 2], laps: 3, bots: 11, level: 0.8, grid: 'mid', units: 'kph', camera: 'chase', rumble: true, assists: [0, 1].map(() => ({ abs: true, tc: true, steer: true, autoGear: true, line: false })), vol: { master: 0.8, engine: 0.9, effects: 0.9, ambience: 0.7, music: 0.6, ui: 0.6 } };
function loadPrefs() { // stored data is treated as untrusted too: only known keys of the right type survive
  const merge = (d, s) => { if (Array.isArray(d)) return d.map((v, i) => merge(v, s?.[i])); if (d && typeof d === 'object') { const o = {}; for (const k in d) o[k] = merge(d[k], s?.[k]); return o; } return typeof s === typeof d && s === s ? s : d; };
  let p; try { p = merge(DEFAULT, JSON.parse(localStorage.getItem(KEY))); } catch { p = merge(DEFAULT, null); } p.drivers = p.drivers.map((d, i) => (Number.isInteger(d) && d >= 0 && d < 12 ? d : i * 2)); if (!CAMERAS.includes(p.camera)) p.camera = 'chase'; for (const k in p.vol) p.vol[k] = Math.max(0, Math.min(1, p.vol[k])); return p;
}
export function createUI(ctx) {
  const { root, track, input, audio, quality } = ctx, prefs = loadPrefs(), save = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* private mode */ } };
  input.units = prefs.units; input.setRumble?.(prefs.rumble);
  const layers = { hud: h('div.layer.huds'), menu: h('div.layer.menus'), top: h('div.layer.tops') }, hints = h('div.hints'), toasts = h('div.toasts'), veil = h('div.veil'); root.append(layers.hud, layers.menu, layers.top); layers.top.append(hints, toasts, veil);
  let game = null, menus = null, stack = [], huds = [], loader = null, device = 'keyboard', endT = -1, seen = 0, count = null, fastest = 0, lastW = 0, lastH = 0, split = null;
  const top = () => stack[stack.length - 1], sound = (n) => { try { audio.ui?.(n); } catch { /* audio not ready */ } };
  const bind = () => { if (!menus && window.__game) { game = window.__game; ui.game = game; ui.showroom = createShowroom(game); menus = createMenus(ui); } };

  /* ---------- focus and navigation ---------- */
  let focused = null;
  function focus(el, quiet) { if (!el || el === focused) { el?.focus({ preventScroll: true }); return; } focused?.classList.remove('f'); focused = el; el.classList.add('f'); el.focus({ preventScroll: true }); top()?.onFocus?.(el); if (!quiet) sound('move'); }
  function nav(e) {
    bind(); if (e.source !== device) { device = e.source; paintHints(); }
    if (e.action === 'lost') { if (racing()) pause('Gamepad disconnected'); return; }
    if (count) return;
    const t = top();
    if (!t) { if (e.action === 'pause' && racing()) pause(''); if (e.action === 'camera') toastCam(e.player); return; }
    if (t.nav?.(e)) return; if (e.action === 'pause') e = { ...e, action: 'ok' };
    if (e.action === 'back') return stack.length > 1 ? ui.back() : undefined;
    const cur = focused && t.el.contains(focused) ? focused : t.el.querySelector('[data-f]'); if (!cur) return;
    if (e.action === 'ok') { if (cur._ok) { cur._ok(); sound('ok'); } else cur.click(); return; }
    if (e.action === 'left' && cur._left?.()) return sound('move'); if (e.action === 'right' && cur._right?.()) return sound('move');
    if (['up', 'down', 'left', 'right'].includes(e.action)) { const n = neighbour(t.el, cur, e.action); if (n) focus(n); }
  }
  input.onNav?.(nav);
  root.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) { if (device !== 'mouse') { device = 'mouse'; paintHints(); } const f = e.target.closest?.('[data-f]'); if (f && f !== focused && !f.classList.contains('off') && !f.classList.contains('dcell')) focus(f); } });
  root.addEventListener('click', (e) => { if (e.target.closest?.('button')) sound('ok'); }); root.addEventListener('focusin', (e) => { const f = e.target.closest?.('[data-f]'); if (f && f !== focused) focus(f, true); });
  for (const t of ['pointerdown', 'keydown']) addEventListener(t, () => { try { audio.unlock?.(); for (const k in prefs.vol) ui.applyVolume(k); } catch { /* no audio */ } }, { once: true });
  const HINT = { keyboard: { ok: 'Enter', back: 'Esc', lr: '\u2190 \u2192' }, mouse: { ok: 'Click', back: 'Esc', lr: '\u2190 \u2192' }, gamepad: { ok: 'A', back: 'B', lr: 'D-pad' }, phone: { ok: 'Select', back: 'Back', lr: 'Arrows' } }, WORD = { ok: 'Select', back: 'Back', lr: 'Change' };
  function paintHints() { const l = top()?.hints; hints.classList.toggle('show', !!l); if (l) hints.replaceChildren(...l.map((k) => { const kb = h('kbd', null, HINT[device][k]); return k === 'back' ? h('button', { onclick: () => nav({ action: 'back', player: 0, source: 'mouse' }) }, kb, WORD[k]) : h('span', null, kb, WORD[k]); })); }

  /* ---------- screen stack ---------- */
  function mount(s) { layers.menu.append(s.el); requestAnimationFrame(() => s.el.classList.add('in')); void s.el.offsetWidth; s.el.classList.add('in'); focused?.classList.remove('f'); focused = null; s.enter?.(); const f = s.last?.isConnected ? s.last : s.focus || s.el.querySelector('[data-f]'); if (f && !focused) focus(f, true); paintHints(); }
  function unmount(s) { if (!s) return; s.last = focused; s.leave?.(); s.el.classList.remove('in'); s.el.remove(); }
  const clearStack = () => { unmount(top()); stack = []; focused = null; paintHints(); };
  const racing = () => game && game.state === 'race' && !game.session?.attract && !stack.length && !count;

  /* ---------- race flow ---------- */
  function session() {
    const two = prefs.mode === 'versus', n = two ? 2 : 1, bots = Math.min(prefs.bots, ctx.DRIVERS.length - n);
    return { mode: prefs.mode, laps: prefs.laps, bots, difficulty: prefs.level, gridSlot: prefs.grid === 'front' ? 0 : prefs.grid === 'back' ? bots : undefined, players: Array.from({ length: n }, (_, i) => ({ driver: prefs.drivers[i], inputId: i, assists: { ...prefs.assists[i], autoDrive: prefs.mode === 'auto' } })) };
  }
  function pause(why) { ui.pauseWhy = why; game.setPaused(true); }
  function buildHuds() { huds.forEach((x) => x.destroy()); huds = game.views.map((v) => createHud({ root: layers.hud, track, view: v, game, prefs, split: game.views.length > 1 })); split?.remove(); split = huds.length > 1 ? h('div.split-line') : null; if (split) layers.hud.append(split); lastW = 0; seen = 0; fastest = 0; endT = -1; }
  const EVENTS = { // race module event -> [text, tone], shown to the car it concerns unless `all`
    fastestLap: (e, own) => [`Fastest lap ${lapTime(e.lapTime)}${own ? '' : ', ' + e.car.driver.short}`, 'teal', true], penalty: (e) => [`${e.seconds} second penalty: ${String(e.reason).toLowerCase()}`, 'amber'], trackLimits: (e) => [`Track limits, warning ${e.warnings} of ${e.max}`, 'amber'],
    drsEnabled: () => ['DRS enabled', 'teal', true], lastLap: () => ['Last lap', '', true], reset: () => ['Car returned to the track', 'quiet'],
  };
  let lastEvent = 0;
  function readEvents() { // ids only grow, so the queue may be trimmed at any time
    for (const e of game.race?.events || []) { if (!(e.id > lastEvent)) continue; lastEvent = e.id; const f = EVENTS[e.type]; if (!f) continue; for (const hud of huds) { const own = e.car === hud.view.car, [text, kind, all] = f(e, own); if (own || all) hud.say(text, kind); } }
  }
  const CAM = { chase: 'Chase', tcam: 'Roll hoop', cockpit: 'Cockpit', nose: 'Nose', tv: 'Trackside' };
  const ui = {
    ...ctx, prefs, save, sound, cameras: CAMERAS, input, quality, pauseWhy: '', focus, isTop: (s) => top() === s, cameraName: (m) => CAM[m] || m[0].toUpperCase() + m.slice(1),
    applyVolume(k) { try { audio.setVolume?.(k, prefs.vol[k]); } catch { /* bus unknown */ } },
    loading(label, p) {
      if (!loader) { const bar = h('div.lt', { svg: trackSvg(track, 560, 296, 'load') }), text = h('p'), pct = h('b'); loader = { el: h('div.loader', null, h('div.logo', { svg: MARK + WORDMARK }), bar, h('div.lrow', null, text, pct)), bar, text, pct }; layers.top.append(loader.el); }
      loader.text.textContent = label; loader.pct.textContent = Math.round(p * 100) + '%'; loader.el.style.setProperty('--p', p);
    },
    endLoading() { if (!loader) return; const l = loader; loader = null; l.el.style.setProperty('--p', 1); l.el.classList.add('out'); setTimeout(() => l.el.remove(), 700); },
    open(name, arg) { bind(); if (stack.length) unmount(top()); const s = menus[name](arg); s.name = name; stack.push(s); mount(s); },
    back() { if (stack.length < 2) return; sound('back'); unmount(stack.pop()); mount(top()); },
    show(screen, g) {
      game = g; bind();
      if (screen === 'menu') { ui.endLoading(); clearStack(); huds.forEach((x) => x.destroy()); huds = []; split?.remove(); split = null; root.classList.remove('racing'); ui.open('main'); if (ui.after) { const a = ui.after; ui.after = null; ui.open(a); } }
      else if (screen === 'race') { if (g.session?.attract) return; ui.endLoading(); clearStack(); count = null; lastEvent = 0; buildHuds(); g.views.forEach((v) => { if (prefs.camera !== v.rig.mode) v.rig.setMode(prefs.camera); }); root.classList.add('racing'); }
      else if (screen === 'results') { clearStack(); huds.forEach((x) => x.destroy()); huds = []; split?.remove(); split = null; ui.open('results'); }
      else ui.open(screen);
    },
    launch(s = null) { // paint the curtain first: building cars blocks the main thread for a moment
      s = s ? { ...s, players: s.players.map((p, i) => ({ ...p, assists: { ...p.assists, autoDrive: s.mode === 'auto' } })) } : session(); ui.curtain('Forming the grid', () => { game.setPaused(false); clearStack(); game.start(s); });
    },
    quit(to) { ui.after = to === 'setup' ? 'setup' : null; ui.curtain('', () => { game.setPaused(false); game.toMenu(); }); },
    curtain(text, fn) { veil.replaceChildren(h('div', { svg: MARK }), h('p', null, text)); veil.className = 'veil on'; setTimeout(() => { try { fn(); } finally { setTimeout(() => { veil.className = 'veil'; }, 120); } }, 240); },
    resume() { clearStack(); const n = h('b'); let k = 3; count = h('div.count', null, n); layers.top.append(count); const step = () => { if (!count) return; if (!k) { count.remove(); count = null; game.setPaused(false); return; } n.textContent = k--; n.classList.remove('pop'); void n.offsetWidth; n.classList.add('pop'); sound('move'); setTimeout(step, 480); }; step(); },
    setPaused(p) { if (!game) return; if (p) { if (!stack.length) ui.open('pause'); } else { count?.remove(); count = null; if (top()?.name === 'pause' || stack[0]?.name === 'pause') clearStack(); } },
    takeOver: (i) => { const d = input.players?.[i]?.device; return d === 'phone' ? 'Tap the wheel on your phone to take over' : d === 'gamepad' ? 'View button to take over' : `Press ${i && huds.length > 1 ? 'L' : 'T'} to take over`; },
    toast(text, kind = '') { const t = h('div.toast' + (kind ? '.' + kind : ''), null, text); toasts.append(t); void t.offsetWidth; t.classList.add('in'); setTimeout(() => { t.classList.remove('in'); setTimeout(() => t.remove(), 300); }, 3600); while (toasts.childElementCount > 3) toasts.firstChild.remove(); },
    classification() {
      const rows = game.race.results || game.race.classify();
      return rows.map((r, i) => ({ car: r.car, pos: i + 1, best: r.bestLap, pen: r.penalties, grid: r.grid, time: !r.finished && r.car.isPlayer ? 'Not finished' : !i ? lapTime(r.time) : r.lapsDown > 0 ? `+${r.lapsDown} lap${r.lapsDown > 1 ? 's' : ''}` : '+' + r.gap.toFixed(r.finished ? 3 : 1) }));
    },
    update(dt, g) {
      bind(); const W = root.clientWidth, H = root.clientHeight; if (W !== lastW || H !== lastH) { lastW = W; lastH = H; huds.forEach((x) => x.layout(W, H)); }
      top()?.tick?.(dt || 1 / 60);
      if (g.state === 'race' && huds.length) {
        if (!g.paused) { readEvents(); huds.forEach((x) => x.update(dt)); }
        else huds.forEach((x) => x.update(0));
        const players = huds.map((x) => x.view.car); for (const x of huds) if (x.view.car.finished && !x.done) { x.done = true; const p = g.race.order.indexOf(x.view.car) + 1; x.el.classList.add('done'); x.big('P' + p, p === 1 ? 'Winner' : 'Chequered flag', 60); }
        if ((players.every((c) => c.finished) || g.race.phase === 'finished') && endT < 0) { endT = 0; for (const x of huds) if (!x.done) { x.done = true; x.el.classList.add('done'); x.big('Time up', 'The race is over', 60); } } if (endT >= 0 && (endT += dt) > 5) { endT = -1; g.state = 'results'; ui.show('results', g); }
      }
    },
  };
  function toastCam(p) { const v = game.views[p]; if (v) huds[p]?.say(`${ui.cameraName(v.rig.mode)} camera`, 'quiet', 1.2); }
  input.onSeat = (s, state, was) => { const n = `Phone ${s.index + 1}`; if (state === 'on') ui.toast(was === 'lost' ? `${n} is back` : `${n} connected`, 'seat' + s.index); else if (state === 'lost') { ui.toast(`${n} lost contact`, 'warn'); if (racing() && input.players[input.seatPlayer(s.index)]?.device === 'phone') pause(`${n} disconnected. Its seat is held.`); } };
  addEventListener('blur', () => { if (racing() && !game.session.players.every((p, i) => game.views[i]?.car.assists.autoDrive) && !document.hasFocus() && document.hidden) pause(''); }); document.addEventListener('visibilitychange', () => { if (document.hidden && racing()) pause(''); });
  return ui;
}
