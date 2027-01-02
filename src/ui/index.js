// Halcyon GP interface: loading, menus over the live attract race, race HUD per view, pause and results.
import './tokens.css'; import './style.css'; import './hud.css';
import { h, lapTime } from './dom.js'; import { MARK, WORDMARK } from './brand.js'; import { trackSvg } from './trackmap.js'; import { neighbour } from './widgets.js';
import { createMenus, LEVELS, brakeOn } from './menus.js'; import { createHud } from './hud.js'; import { createBroadcast } from './broadcast.js'; import { createCoach, resetTips } from './coach.js'; import { createShowroom } from './showroom.js'; import { MODES as CAMERAS } from '../render/cameras.js';

const KEY = 'hgp.settings', DEFAULT = { mode: 'single', drivers: [0, 2], laps: 3, bots: 11, level: 0.35, rev: 3, display: 'shared', streaming: [true, true], tips: true, grid: 'mid', units: 'kph', camera: 'chase', rumble: true, assists: [0, 1].map(() => ({ abs: true, tc: true, steer: true, autoGear: true, lift: true, brake: null, line: true })), vol: { master: 0.8, engine: 0.9, effects: 0.9, ambience: 0.7, music: 0.6, ui: 0.6 } };
function loadPrefs() { // stored data is treated as untrusted too: only known keys of the right type survive
  const merge = (d, s) => { if (Array.isArray(d)) return d.map((v, i) => merge(v, s?.[i])); if (d && typeof d === 'object') { const o = {}; for (const k in d) o[k] = merge(d[k], s?.[k]); return o; } if (d === null) return typeof s === 'boolean' ? s : null; return typeof s === typeof d && s === s ? s : d; };
  let p, raw = null; try { raw = JSON.parse(localStorage.getItem(KEY)); } catch { /* unreadable: start fresh */ } p = merge(DEFAULT, raw); if (!raw) p.level = LEVELS[0][0]; // nobody has played here yet: start with the easiest opponents. A stored choice is never changed
  if (raw && !(raw.rev >= 2)) p.level = DEFAULT.level; // the difficulty scale changed
  if (raw && !(raw.rev >= 3)) for (const a of p.assists) if (!a.brake) a.brake = null; p.rev = 3; // Brake help now follows the difficulty until the player decides; off used to be the default
  if (!LEVELS.some((l) => l[0] === p.level)) p.level = DEFAULT.level; if (p.display !== 'individual') p.display = 'shared'; p.drivers = p.drivers.map((d, i) => (Number.isInteger(d) && d >= 0 && d < 12 ? d : i * 2)); if (!CAMERAS.includes(p.camera)) p.camera = 'chase'; for (const k in p.vol) p.vol[k] = Math.max(0, Math.min(1, p.vol[k])); return p;
}
export function createUI(ctx) {
  const { root, track, input, audio, quality } = ctx, prefs = loadPrefs(), save = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* private mode */ } };
  input.units = prefs.units; input.setRumble?.(prefs.rumble); input.display = prefs.display; input.streaming = prefs.streaming;
  const layers = { hud: h('div.layer.huds'), menu: h('div.layer.menus'), top: h('div.layer.tops') }, hints = h('div.hints'), toasts = h('div.toasts'), veil = h('div.veil'); root.append(layers.hud, layers.menu, layers.top); layers.top.append(hints, toasts, veil);
  let game = null, menus = null, stack = [], huds = [], loader = null, device = 'keyboard', endT = -1, seen = 0, count = null, coaches = [], done = [], wait = null, lastW = 0, lastH = 0, split = null;
  const top = () => stack[stack.length - 1], sound = (n) => { try { audio.ui?.(n); } catch { /* audio not ready */ } };
  const bind = () => { if (!menus && window.__game) { game = window.__game; ui.game = game; ui.showroom = createShowroom(game); menus = createMenus(ui); } };

  /* ---------- focus and navigation ---------- */
  let focused = null;
  function focus(el, quiet) { if (!el || el === focused) { el?.focus({ preventScroll: true }); return; } focused?.classList.remove('f'); focused = el; el.classList.add('f'); el.focus({ preventScroll: true }); top()?.onFocus?.(el); if (!quiet) sound('move'); }
  function nav(e) {
    bind(); if (e.source !== device) { device = e.source; paintHints(); }
    if (e.action === 'lost') { if (racing()) pause('Gamepad disconnected'); return; }
    if (e.action === 'stream') { const two = prefs.mode === 'versus', p = game?.session && !game.session.attract ? e.player : two ? e.player : 0; if (prefs.display !== 'individual') { sound('deny'); ui.toast('Streaming View needs Individual view'); } else ui.setStreaming(p, !prefs.streaming[p]); return; }
    if (count) return;
    const t = top();
    if (!t) { if (e.action === 'ok' && racing() && game.players[e.player]?.finished) return skip(e.player); if (e.action === 'pause' && racing()) pause(''); if (e.action === 'camera') toastCam(e.player); return; }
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
  function paintHints() { const l = top()?.hints; hints.classList.toggle('show', !!l); if (l) hints.replaceChildren(...l.map((k) => { const kb = h('kbd', null, HINT[device][k]); return k === 'back' ? h('button', { onclick: () => nav({ action: 'back', player: 0, source: 'mouse' }) }, kb, top().backTo || WORD[k]) : h('span', null, kb, WORD[k]); })); }

  /* ---------- screen stack ---------- */
  function mount(s) { layers.menu.append(s.el); requestAnimationFrame(() => s.el.classList.add('in')); void s.el.offsetWidth; s.el.classList.add('in'); focused?.classList.remove('f'); focused = null; s.enter?.(); const f = s.last?.isConnected ? s.last : s.focus || s.el.querySelector('[data-f]'); if (f && !focused) focus(f, true); paintHints(); }
  function unmount(s) { if (!s) return; s.last = focused; s.leave?.(); s.el.classList.remove('in'); s.el.remove(); }
  const clearStack = () => { unmount(top()); stack = []; focused = null; paintHints(); };
  const racing = () => game && game.state === 'race' && !game.session?.attract && !stack.length && !count;

  /* ---------- race flow ---------- */
  function session() {
    const two = prefs.mode === 'versus', n = two ? 2 : 1, bots = Math.min(prefs.bots, ctx.DRIVERS.length - n);
    return { mode: prefs.mode, laps: prefs.laps, bots, display: prefs.display, difficulty: prefs.level, gridSlot: prefs.grid === 'front' ? 0 : prefs.grid === 'back' ? bots : undefined, players: Array.from({ length: n }, (_, i) => ({ driver: prefs.drivers[i], inputId: i, streaming: prefs.streaming[i], assists: { ...prefs.assists[i], brake: brakeOn(prefs, i), autoDrive: prefs.mode === 'auto' } })) };
  }
  function pause(why) { ui.pauseWhy = why; game.setPaused(true); }
  /** One HUD per PC pane. Panes come and go while racing, so a HUD stays with its view and keeps its lap memory. */
  function syncHuds() {
    const V = game.views, multi = V.length > 1, old = huds; huds = V.map((v) => old.find((x) => x.view === v) || (v.kind === 'broadcast' ? createBroadcast({ root: layers.hud, track, view: v, game }) : createHud({ root: layers.hud, track, view: v, game, prefs, split: multi })));
    for (const x of old) if (!huds.includes(x)) x.destroy(); huds.forEach((x) => { x.setSplit?.(multi); if (x.view.player >= 0 && done[x.view.player] && !x.done) finishOn(x); });
    if (multi !== !!split) { split?.remove(); split = multi ? h('div.split-line') : null; if (split) layers.hud.append(split); } lastW = 0;
    for (const v of game.allViews) if (v.player >= 0 && !v.started) { v.started = true; const twin = game.allViews.find((o) => o !== v && o.player === v.player && o.started), m = twin?.rig.mode || prefs.camera; if (v.rig.mode !== m) v.rig.setMode(m); }
  }
  const dropHuds = () => { huds.forEach((x) => x.destroy()); huds = []; split?.remove(); split = null; coaches = []; wait = null; };
  function buildHuds() { dropHuds(); done = []; syncHuds(); coaches = game.players.map((car, i) => createCoach({ game, input, car, player: i, prefs })); endT = -1; }
  const hudsOf = (p) => huds.filter((x) => x.view.player === p);
  function finishOn(x) { x.done = true; x.el.classList.add('done'); const c = x.view.car, n = done[x.view.player]; c.finished ? x.big('P' + n, n === 1 ? 'Winner' : 'Chequered flag', 60) : x.big('Time up', 'The race is over', 60); }
  /* ---------- the end of the race: with two players, whoever finishes first is not held up for long ---------- */
  const WAIT = 45;
  function skip(p) { if (!wait) return; const other = game.players.find((c) => !c.finished); if (other && performance.now() > wait.arm) { wait.arm = performance.now() + 3500; wait.by = p; sound('ok'); return; } finalise(); }
  function finalise() { wait = null; if (game.race.finalise) game.race.finalise(); else endT = Math.max(endT, 0); }
  const armed = () => wait && performance.now() < wait.arm;
  function ending(dt) {
    const race = game.race, P = game.players; P.forEach((c, i) => { if (c.finished && !done[i]) { done[i] = race.order.indexOf(c) + 1; hudsOf(i).forEach(finishOn); tell(i, done[i] === 1 ? 'You win the race' : `Finished P${done[i]}`, 'teal', 6); } });
    const all = P.every((c) => c.finished);
    if (endT < 0 && (all || race.phase === 'finished')) { endT = 0; wait = null; P.forEach((c, i) => { if (!done[i]) { done[i] = race.order.indexOf(c) + 1; hudsOf(i).forEach(finishOn); } }); }
    else if (!all && endT < 0 && P.some((c) => c.finished)) { wait ||= { t: WAIT, arm: 0, last: -1 }; wait.t = Number.isFinite(game.race.closingIn) ? game.race.closingIn : wait.t - dt; if (wait.t <= 0) return finalise(); const n = Math.ceil(wait.t), a = armed(); if (n !== wait.last || a !== wait.a) { wait.last = n; wait.a = a; P.forEach((c, i) => { if (!c.finished) return; const left = P.findIndex((q) => !q.finished), key = okWord(i), line = a ? `${key} again to end the race for Player ${left + 1}` : `Results in ${n} s. ${key} to skip`; hudsOf(i).forEach((x) => x.foot(line)); if (n % 5 === 0 || a !== wait.b) tell(i, line, '', 6); }); wait.b = a; } }
    if (endT >= 0 && (endT += dt) > 5) { endT = -1; game.state = 'results'; ui.show('results', game); }
  }
  const okWord = (p) => { const d = input.players[p]?.device; return d === 'phone' ? 'Tap Select' : d === 'gamepad' ? 'Press A' : `Press ${p && input.versus ? 'Enter' : 'Space'}`; };
  /** A line on a player's own phone. Only needed when that is the screen they are watching. */
  const tell = (p, text, kind, secs) => { if (game.streams.some((v) => v.player === p)) input.notice?.(p, text, kind, secs); };
  const EVENTS = { // race module event -> [text, tone], shown to the car it concerns unless `all`
    fastestLap: (e, own) => [`Fastest lap ${lapTime(e.lapTime)}${own ? '' : ', ' + e.car.driver.short}`, 'teal', true], penalty: (e) => [`${e.seconds} second penalty: ${String(e.reason).toLowerCase()}`, 'amber'], trackLimits: (e) => [!e.counts || !e.max ? 'Lap time deleted' : `Lap time deleted, warning ${e.warnings} of ${e.max}`, 'amber'],
    drsEnabled: () => ['DRS enabled', 'teal', true], lastLap: () => ['Last lap', '', true], reset: () => ['Car returned to the track', 'quiet'],
  };
  /** The driver help noticed the player doing something well. Said a few times per race, so the lesson lands and then stays out of the way. */
  const PRAISE = { brake: (n) => (n.gain ? `Good braking: ${Math.round(n.gain * (prefs.units === 'mph' ? 2.23694 : 3.6))} ${prefs.units === 'mph' ? 'mph' : 'km/h'} faster through the corner` : 'Good braking: faster corners'), boost: () => 'Good boost: more power on the straights', lane: () => 'Clean move: more speed' };
  let praised = [];
  function praise() { game.players.forEach((c, i) => { const P = input.players[i].pilot, n = P.note; if (!n) return; P.note = null; const s = (praised[i] ||= { at: -99, n: {} }), now = game.race.time; if (c.finished || c.assists.autoDrive || now - s.at < 12 || (s.n[n.kind] || 0) >= 3) return; s.at = now; s.n[n.kind] = (s.n[n.kind] || 0) + 1; const text = PRAISE[n.kind](n); hudsOf(i).forEach((x) => x.say?.(text, 'teal', 1.8)); tell(i, text, 'teal', 1.8); }); }
  let lastEvent = 0;
  function readEvents() { // ids only grow, so the queue may be trimmed at any time
    for (const e of game.race?.events || []) { if (!(e.id > lastEvent)) continue; lastEvent = e.id; for (const x of huds) x.event?.(e); const f = EVENTS[e.type]; if (!f) continue; game.players.forEach((c, i) => { const own = e.car === c, [text, kind, all] = f(e, own); if (own || all) tell(i, text, kind, 3); }); for (const hud of huds) { if (hud.event) continue; const own = e.car === hud.view.car, [text, kind, all] = f(e, own); if (own || all) hud.say(text, kind); } }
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
      if (screen === 'menu') { ui.endLoading(); clearStack(); dropHuds(); root.classList.remove('racing'); ui.open('main'); if (ui.after) { const a = ui.after; ui.after = null; ui.open(a); } }
      else if (screen === 'race') { if (g.session?.attract) return; ui.endLoading(); clearStack(); count = null; lastEvent = 0; praised = []; buildHuds(); root.classList.add('racing'); }
      else if (screen === 'results') { clearStack(); dropHuds(); ui.open('results'); }
      else ui.open(screen);
    },
    launch(s = null) { // paint the curtain first: building cars blocks the main thread for a moment
      s = s ? { ...s, display: prefs.display, players: s.players.map((p, i) => ({ ...p, streaming: prefs.streaming[i], assists: { ...p.assists, autoDrive: s.mode === 'auto' } })) } : session(); ui.curtain('Forming the grid', () => { game.setPaused(false); clearStack(); game.start(s); });
    },
    quit(to) { ui.after = to === 'setup' ? 'setup' : null; ui.curtain('', () => { game.setPaused(false); game.toMenu(); }); },
    curtain(text, fn) { veil.replaceChildren(h('div', { svg: MARK }), h('p', null, text)); veil.className = 'veil on'; setTimeout(() => { try { fn(); } finally { setTimeout(() => { veil.className = 'veil'; }, 120); } }, 240); },
    resume() { game.players.forEach((c, i) => { if (input.players[i].device === 'phone' && missingPhone(i)) input.players[i].device = 'keyboard'; }); clearStack(); // resuming without the phone is a decision, not an accident
      const n = h('b'); let k = 3; count = h('div.count', null, n); layers.top.append(count); const step = () => { if (!count) return; if (!k) { count.remove(); count = null; const gone = missing(); if (gone) { ui.pauseWhy = gone; ui.open('pause'); sound('deny'); return; } game.setPaused(false); return; } n.textContent = k--; n.classList.remove('pop'); void n.offsetWidth; n.classList.add('pop'); sound('move'); setTimeout(step, 480); }; step(); },
    /** The layout in core/display.js changed: panes were added, removed or resized. */
    viewsChanged(g) { if (!menus || !g.race || g.session?.attract) return; if (g !== game) return; syncHuds(); },
    setDisplay(d) { prefs.display = input.display = d; save(); if (game?.session && !game.session.attract) game.setDisplay(d); },
    setStreaming(p, on) { prefs.streaming[p] = !!on; save(); sound('move'); if (game?.session && !game.session.attract) game.setStreaming(p, on); },
    resetTips, skipToResults: finalise, levels: LEVELS,
    setPaused(p) { if (!game) return; if (p) { if (!stack.length) ui.open('pause'); } else { count?.remove(); count = null; if (top()?.name === 'pause' || stack[0]?.name === 'pause') clearStack(); } },
    takeOver: (i) => { const d = input.players?.[i]?.device; return d === 'phone' ? 'Tap the wheel on your phone to take over' : d === 'gamepad' ? 'View button to take over' : `Press ${i && input.versus ? 'L' : 'T'} to take over`; },
    toast(text, kind = '') { const t = h('div.toast' + (kind ? '.' + kind : ''), null, text); toasts.append(t); void t.offsetWidth; t.classList.add('in'); setTimeout(() => { t.classList.remove('in'); setTimeout(() => t.remove(), 300); }, 3600); while (toasts.childElementCount > 3) toasts.firstChild.remove(); },
    classification() {
      const rows = game.race.results || game.race.classify();
      return rows.map((r, i) => ({ car: r.car, pos: i + 1, best: r.bestLap, pen: r.penalties, grid: r.grid, time: !r.finished && r.car.isPlayer ? 'Not finished' : !i ? lapTime(r.time) : r.lapsDown > 0 ? `+${r.lapsDown} lap${r.lapsDown > 1 ? 's' : ''}` : '+' + r.gap.toFixed(r.finished ? 3 : 1) }));
    },
    update(dt, g) {
      bind(); const W = root.clientWidth, H = root.clientHeight; if (W !== lastW || H !== lastH) { lastW = W; lastH = H; huds.forEach((x) => x.layout(W, H)); }
      top()?.tick?.(dt || 1 / 60);
      if (g.state === 'race' && huds.length) {
        if (!g.paused) { readEvents(); praise(); coaches.forEach((c, i) => { c.update(dt); const tip = c.alert || c.tip; if (tip !== c.sent) { c.sent = tip; if (tip) tell(i, tip, 'tip', c.alert ? 30 : 7); else tell(i, '', 'tip', 0); } hudsOf(i).forEach((x) => x.coach(c)); }); ending(dt); }
        huds.forEach((x) => x.update(g.paused ? 0 : dt));
      }
    },
  };
  function toastCam(p) { const v = game.viewOf(p), own = hudsOf(p); if (v && game.streams.includes(v)) { tell(p, `${ui.cameraName(v.rig.mode)} camera`, 'quiet', 1.2); return; } if (v) own[0]?.say(`${ui.cameraName(v.rig.mode)} camera`, 'quiet', 1.2); }
  const inRace = () => game && game.state === 'race' && !game.session?.attract;
  /** A player whose phone is gone and who has touched nothing else since. Returns the sentence for the pause screen. */
  const missingPhone = (p) => { const s = input.phones.seats.filter((q) => input.seatPlayer(q.index) === p); return s.some((q) => q.state === 'on') ? null : s.find((q) => q.state === 'lost') || s[0]; };
  function missing() { for (let p = 0; p < (game.players?.length || 0); p++) { const c = game.players[p]; if (c.finished || c.assists.autoDrive || input.players[p].device !== 'phone') continue; const l = missingPhone(p); if (l) return `Phone ${l.index + 1} is not connected. Its seat is held.`; } return ''; }
  input.onSeat = (s, state, was) => {
    const n = `Phone ${s.index + 1}`; if (state === 'on') ui.toast(was === 'lost' ? `${n} is back` : `${n} connected`, 'seat' + s.index); else if (state === 'lost') ui.toast(`${n} lost contact`, 'warn');
    const open = stack.find((q) => q.name === 'pause'); if (state === 'on' && open && ui.pauseWhy) open.say(ui.pauseWhy = missing() || `${n} is back. Resume when you are ready.`);
    if (state === 'on' || !inRace() || !missing()) return; const why = state === 'lost' ? `${n} disconnected. Its seat is held.` : `${n} left the game.`;
    if (count) { count.remove(); count = null; ui.pauseWhy = why; ui.open('pause'); } else if (racing()) pause(why); // also during the 3, 2, 1
  };
  addEventListener('keydown', (e) => { if (e.code === 'KeyH' && !e.repeat && !e.ctrlKey && !e.metaKey && inRace()) coaches.forEach((c) => c.dismiss()); });
  addEventListener('blur', () => { if (racing() && !game.players.every((c) => c.assists.autoDrive) && !document.hasFocus() && document.hidden) pause(''); }); document.addEventListener('visibilitychange', () => { if (document.hidden && racing()) pause(''); });
  return ui;
}
