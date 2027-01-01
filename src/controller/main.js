// Halcyon GP phone controller: a full-screen landscape gamepad.
import '../ui/tokens.css'; import './style.css';
import { COUNTERS, HELD, MODE, FLAG, VIEW, INPUT_SIZE, encodeInput } from '../net/protocol.js';
import { createLink } from './link.js'; import { createFrame } from './frame.js'; import { createMotion, shape, REASON } from './motion.js'; import { createHaptics } from './haptics.js';
import { PRESETS, ABOUT, FIRST, ARC, html } from './screens.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const app = $('#app'), hash = location.hash.slice(1), [hashCode, ...hashOpts] = hash.split('&');
const SEAT = ['#ff7a3d', '#35c6d6'], can = 'vibrate' in navigator; app.innerHTML = html;
const load = () => { try { return JSON.parse(localStorage.getItem('hgp.padcfg')) || {}; } catch { return {}; } }, old = load();
const cfg = { preset: '', motion: { easy: false, pro: old.steer === 'tilt' }, help: { easy: true, tilt: true, touch: true, pro: false }, sens: 50, dead: 4, curve: 35, centre: 0, autoc: true, haptic: true, power: 1, edges: !can, swapPedals: false, full: true, ...old };
const save = () => { try { localStorage.setItem('hgp.padcfg', JSON.stringify(cfg)); } catch { /* private mode */ } };

/* ---------- screen, sensors, haptics ---------- */
let ready = false; // the frame reports its first size before the rest exists
const motion = createMotion({ angle: () => frame.angle(), onChange: (s) => { sensor(s); } });
const frame = createFrame(app, { down: () => (motion.state === 'on' ? motion.down : null), onChange: () => { motion.history.length = 0; if (ready) { clearTimeout(sizeT); sizeT = setTimeout(report, 300); paint(); } } });
/** Does this preset want the phone turned like a wheel, and can it have it? */
const wants = (k = cfg.preset) => k === 'tilt' || !!cfg.motion[k], steering = () => (wants() && !REASON[motion.state] ? 'tilt' : 'touch');
if (!PRESETS.includes(cfg.preset)) cfg.preset = motion.possible ? 'tilt' : 'touch';
let flashed = -1e9; const edgeL = $('#edge .l'), edgeR = $('#edge .r'), edgeAll = $('#edge b');
const haptics = createHaptics({
  play: can ? (p) => navigator.vibrate(p) : null,
  edge({ hue, level, side }) { const t = performance.now(); if (t - flashed < 350) return; flashed = t; for (const [el, off] of [[edgeL, side > 0.35], [edgeR, side < -0.35]]) if (!off) { el.style.setProperty('--hue', `var(--${hue})`); el.animate([{ opacity: 0 }, { opacity: 0.25 + level * 0.45, offset: 0.2 }, { opacity: 0 }], { duration: 240 + level * 220 }); } }, // at most three a second
  glow(hue, v) { if (hue) edgeAll.style.setProperty('--hue', `var(--${hue})`); edgeAll.style.opacity = v.toFixed(2); },
});
const feel = () => haptics.set({ on: cfg.haptic && can, power: cfg.power, edges: cfg.edges });
const pad = (window.__pad = { video: null }), buzz = () => { if (entered) haptics.tap(); };

const input = { seq: 0, time: 0, rtt: 0, steer: 0, throttle: 0, brake: 0, held: 0, frames: 0, counts: new Uint8Array(COUNTERS.length) };
let entered = false, mode = -1, seat = 0, touchSteer = 0, wake = null, info = {};
const show = (id, on) => { $(id).hidden = !on; };

/* ---------- link ---------- */
const ERR = { 'no-room': 'No game has that code. Check the Controllers screen.', full: 'Both seats are taken.', 'slow-down': 'Too many attempts. Wait a minute, then try again.', removed: 'This phone was removed from the game.', replaced: 'This seat was opened in another tab.', 'host-gone': 'The game was closed.', busy: 'The server is busy.' };
const link = createLink({
  forceRelay: hashOpts.includes('relay'),
  onState(s, why) {
    if (s === 'on') { seat = link.seat; joinedAt = performance.now(); document.documentElement.style.setProperty('--seat', SEAT[seat]); $('#gateseat').textContent = $('#mseat').textContent = `Seat ${seat + 1}`; $('#gatestate').textContent = 'Connected'; $('#joinmsg').textContent = ''; history.replaceState(null, '', `#${[link.code, ...hashOpts].join('&')}`); report(); }
    if (s === 'error') { entered = false; $('#joinmsg').textContent = ERR[why] || 'Connection failed.'; $('#joinmsg').className = 'err'; $('#code').value = why === 'no-room' ? '' : link.code; }
    if (s === 'connecting') { $('#joinmsg').textContent = 'Connecting'; $('#joinmsg').className = ''; }
    layout();
  },
  onTelemetry: telemetry,
  onTrack(track) { const v = $('#pic'); v.srcObject = new MediaStream([track]); v.play().catch(() => {}); stuckAt = performance.now(); },
  onInfo(d) { if ('say' in d) return say(d.say, d.tone, d.secs); if ('encodeMs' in d) { encodeMs = d.encodeMs; return; } info = d; const c = /^#[0-9a-f]{6}$/i.test(d.color) ? d.color : ''; document.documentElement.style.setProperty('--team', c || SEAT[seat]); $('#dnum').textContent = d.number || ''; $('#dname').textContent = d.driver || 'Steer'; $('#mname').textContent = d.driver ? `${d.driver}, ${d.team}` : 'Move through the menus from here'; },
});
let sizeT = 0;
/** What the game needs to know about this phone. Pixels are always given for landscape. */
function report() { if (link.state !== 'on') return; const k = Math.min(3, devicePixelRatio || 1); link.sendInfo({ tilt: steering() === 'tilt', help: !!cfg.help[cfg.preset], preset: cfg.preset, w: Math.round(frame.w * k), h: Math.round(frame.h * k) }); }

/* ---------- picture ---------- */
let encodeMs = 0, stuckAt = 0, renewed = 0, view = 0, shownAt = -1e9, fps = 0, fpsN = 0, fpsT = performance.now(), delay = 0; const pic = $('#pic');
function framed(now, m) { input.frames = (input.frames + 1) & 255; shownAt = performance.now(); renewed = 0; fpsN++; if (m?.receiveTime) { const d = Math.max(0, (m.expectedDisplayTime || now) - m.receiveTime); delay = delay ? delay * 0.9 + d * 0.1 : d; } pic.requestVideoFrameCallback(framed); }
if (pic.requestVideoFrameCallback) pic.requestVideoFrameCallback(framed); else { let n = 0; setInterval(() => { const q = pic.getVideoPlaybackQuality?.().totalVideoFrames || 0; if (q !== n) { n = q; framed2(); } }, 33); }
function framed2() { input.frames = (input.frames + 1) & 255; shownAt = performance.now(); fpsN++; }
setInterval(() => {
  gateText(); const now = performance.now(); fps = (fpsN * 1000) / (now - fpsT); fpsN = 0; fpsT = now; const want = view & VIEW.individual, live = view & VIEW.picture;
  const ms = Math.round(encodeMs + link.rtt / 2 + delay); pad.video = { w: pic.videoWidth, h: pic.videoHeight, fps: Math.round(fps), ms, live: !!live };
  if (!$('#sheet').hidden) $('#picstat').textContent = !want ? 'Off. This game is in Shared view.' : link.via !== 'rtc' ? 'None. Individual needs a direct connection, and this phone is on the relay. Your view stays on the PC.' : live ? `${pic.videoWidth} \u00d7 ${pic.videoHeight}, ${Math.round(fps)} fps, about ${ms} ms behind the PC` : 'Ready. It starts with the race.';
  if (want && link.via === 'rtc' && !document.hidden && now - Math.max(shownAt, stuckAt) > 8000 && renewed < 2) { renewed++; stuckAt = now; link.renew(); } // connected but nothing arrives: set the link up again
}, 1000);
let picOn = false, noneT = 0;
function picture() {
  const on = !!(view & VIEW.picture) && performance.now() - shownAt < 1500 && mode !== MODE.menu; if (on !== picOn) { picOn = on; document.body.classList.toggle('pic', on); }
  const need = !on && !!(view & VIEW.individual) && mode === MODE.race; noneT = need ? noneT + 1 : 0; const t = noneT > 60 ? (!noLink() ? 'Your picture is starting. Watch the PC for now.' : 'No direct link to the PC, so your view stays there.') : ''; if (last.none !== t) { last.none = t; $('#nopic').textContent = t; $('#nopic').className = t ? 'show' : ''; }
}
let sayT = 0; function say(text, tone = '', secs = 3) { const e = $('#say'); clearTimeout(sayT); if (!text) { if (e.classList.contains('tip')) e.className = ''; return; } e.textContent = text; e.className = `show ${/^[a-z]{1,8}$/.test(tone) ? tone : ''}`; sayT = setTimeout(() => { e.className = ''; }, Math.min(30, +secs || 3) * 1000); }
$('#say').addEventListener('pointerdown', () => { $('#say').className = ''; });
function firstTime() { const k = 'hgp.tip.' + cfg.preset; try { if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); } catch { /* private mode */ } say(FIRST[cfg.preset], 'tip', 9); }

function layout() {
  const live = link.seat >= 0; document.body.classList.toggle('live', live && entered);
  show('#join', !live); show('#gate', live && !entered); const menu = mode !== MODE.race;
  document.body.classList.toggle('menu', menu); show('#drive', live && entered && !menu); show('#menu', live && entered && menu); show('#bar', live && entered);
  show('#lost', live && link.state !== 'on'); if (!live) show('#sheet', false);
  frame.play(live && entered && !menu); if (menu) release(); else if (live && entered) firstTime();
}
/* ---------- press handling: every control captures its own pointer, so any number of fingers work together ---------- */
const COUNT = Object.fromEntries(COUNTERS.map((k, i) => [k, i]));
for (const b of $$('[data-press],[data-hold]')) {
  const ids = new Set(), up = (e) => { if (!ids.delete(e.pointerId)) return; if (!ids.size) { b.classList.remove('on'); if (b.dataset.hold) input.held &= ~HELD[b.dataset.hold]; } }; let rep = 0;
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); ids.add(e.pointerId); b.classList.add('on'); buzz(); const k = COUNT[b.dataset.press]; if (k !== undefined) input.counts[k]++; if (b.dataset.hold) input.held |= HELD[b.dataset.hold];
    if (['up', 'down', 'left', 'right'].includes(b.dataset.press)) { clearInterval(rep); let n = 0; rep = setInterval(() => { if (!ids.size) return clearInterval(rep); if (++n > 3) { input.counts[k]++; } }, 120); } });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, up); b._release = () => { ids.clear(); b.classList.remove('on'); };
}
function zone(el, onMove, onEnd) {
  let id = null; const end = (e) => { if (id === null || (e && e.pointerId !== id)) return; id = null; el.classList.remove('on'); onEnd(e); };
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); if (id !== null) return; id = e.pointerId; el.setPointerCapture(id); el.classList.add('on'); onMove(e, true); });
  el.addEventListener('pointermove', (e) => { if (e.pointerId === id) onMove(e, false); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, end); el._release = () => end();
}
function pedal(el, key) {
  const fill = $('.fill', el); let r = null; const set = (v) => { input[key] = v; fill.style.transform = `scaleY(${v.toFixed(3)})`; el.style.setProperty('--v', v.toFixed(3)); };
  zone(el, (e, first) => { if (first) { r = frame.box(el); buzz(); } if (cfg.preset !== 'pro') return set(1); set(Math.max(0.12, Math.min(1, (r.bottom - frame.at(e).y - r.height * 0.06) / (r.height * 0.62)))); }, () => set(0)); // the top third is always 100 %
}
pedal($('#brake'), 'brake'); pedal($('#throttle'), 'throttle');
{ const el = $('#lanes'); let x0 = 0, done = false; const go = (d) => { done = true; buzz(); input.counts[COUNT[d < 0 ? 'laneL' : 'laneR']]++; }; zone(el, (e, first) => { if (first) { x0 = frame.at(e).x; done = false; } else if (!done && Math.abs(frame.at(e).x - x0) > 26) go(frame.at(e).x - x0); }, (e) => { if (!done && e?.type === 'pointerup') { const r = frame.box(el), f = (frame.at(e).x - r.left) / r.width; if (f < 0.4) go(-1); else if (f > 0.6) go(1); } }); } // swipe, or tap an arrow
{ const el = $('#steer'); let x0 = 0, w = 1; zone(el, (e, first) => { const x = frame.at(e).x; if (first) { const r = frame.box(el); w = r.width; const c = r.left + w / 2; x0 = x + (c - x) * 0.15; buzz(); } touchSteer = (x - x0) / (w * 0.5); }, () => { touchSteer = 0; }); } // centre floats to where the thumb lands
function release() { for (const z of $$('.zone')) z._release?.(); for (const b of $$('[data-hold]')) b._release(); input.held = 0; touchSteer = 0; }
frame.busy = () => !!$('.zone.on');

/* ---------- motion steering ---------- */
let held = null, leanArmed = true, blind = 0; const lean = () => motion.wheel - cfg.centre;
function recentre(a = motion.steady(250, 40) ?? motion.wheel) { cfg.centre = clamp(a, -60, 60); save(); }
/** Something changed about the sensors: fall back to touch with the reason, never silently. */
function sensor(s) { if (!ready) return; if (REASON[s] && entered && wants()) { if (cfg.preset === 'tilt') cfg.preset = 'touch'; else cfg.motion[cfg.preset] = false; note(REASON[s], 7); save(); } paint(); report(); }
/** Call straight from the tap. Resolves to true when the phone may steer. */
async function useMotion() { const s = await motion.enable(); if (s !== 'on') { note(REASON[s] || REASON.silent, 7); return false; } setTimeout(() => { const a = motion.steady(400, 20); if (a !== null && Math.abs(a - cfg.centre) > 8 && Math.abs(a) < 40) recentre(a); }, 450); return true; }
async function setPreset(k) {
  const need = wants(k), ok = need ? useMotion() : true; release(); input.throttle = input.brake = 0; const was = cfg.preset; if (!need || motion.state === 'on') cfg.preset = k;
  if (!(await ok)) { if (k === 'tilt') cfg.preset = was === 'tilt' ? 'touch' : was; else { cfg.motion[k] = false; cfg.preset = k; } } else cfg.preset = k;
  save(); paint(); report(); if (entered && mode === MODE.race) firstTime(); return cfg.preset === k;
}
async function setMotion(on) {
  const k = cfg.preset; if (k === 'tilt' || k === 'touch') return setPreset(on ? 'tilt' : 'touch'); // those two are the same controls, steered differently
  if (on && !(await useMotion())) on = false; release(); cfg.motion[k] = on; save(); paint(); report(); return on;
}
let noteT = 0; function note(t, secs = 3.5) { const f = $('#flag'); $('#gatestate').textContent = t; f.textContent = t; f.className = 'note show'; clearTimeout(noteT); noteT = setTimeout(() => { f.className = ''; }, secs * 1000); }

/* ---------- dash ---------- */
const last = {}, put = (id, v) => { if (last[id] !== v) { last[id] = v; $(id).textContent = v; } }, cls = (el, c, on) => { const k = c + el.id; if (last[k] !== on) { last[k] = on; el.classList.toggle(c, on); } };
const lights = $$('#lights i'), fmt = (t) => { const m = Math.floor(t / 60), s = (t - m * 60).toFixed(3); return `${m}:${s.padStart(6, '0')}`; };
let joinedAt = 0; const noLink = () => link.via !== 'rtc' && performance.now() - joinedAt > 5000;
function gateText() { $('#gateview').textContent = !(view & VIEW.individual) ? 'Shared view: watch the PC screen and drive from here.' : noLink() ? 'Individual view needs a direct connection, which this network does not allow. Your view stays on the PC.' : 'Individual view: your own camera appears on this phone in the race.'; }
function viewed() {
  const ind = !!(view & VIEW.individual), on = ind && !!(view & VIEW.streaming); for (const b of [$('#stream'), $('#mstream')]) { b.classList.toggle('open', on); b.classList.toggle('dis', !ind); b.setAttribute('aria-checked', on); } $('#mstream small').textContent = !ind ? 'Needs Individual view' : on ? 'On: the PC shows the broadcast' : 'Off: the PC shows your view';
  gateText(); $('#reset').classList.toggle('need', !!(view & VIEW.stuck));
}
let lit = -1, grid = false;
function telemetry(t) {
  haptics.frame(t); if (t.mode !== mode) { mode = t.mode; layout(); } if (t.view !== view) { view = t.view; viewed(); } picture();
  if (mode === MODE.race) {
    if (grid && !t.lights && cfg.autoc && steering() === 'tilt' && held !== null && Math.abs(held) < 40) recentre(held); grid = t.lights > 0; const n = grid ? Math.round((t.lights / 5) * 14) : Math.round(t.revs * 14), key = n + (grid ? 100 : 0); if (key !== lit) { lit = key; lights.forEach((l, i) => l.classList.toggle('on', i < n)); $('#lights').className = `lights${grid ? ' grid' : ''}${!grid && t.revs > 0.965 ? ' cut' : ''}`; }
    put('#dgear', t.gear > 0 ? t.gear : t.gear < 0 ? 'R' : 'N'); put('#dspd', t.speed); put('#dunit', t.flags & FLAG.mph ? 'mph' : 'km/h'); put('#dpos', t.position || '-'); put('#dtot', t.total ? `/${t.total}` : ''); put('#dlap', `Lap ${t.lap}/${t.laps}`); put('#dgap', t.lastLap ? `Last ${fmt(t.lastLap)}` : t.gap ? `Ahead ${Math.abs(t.gap).toFixed(1)}s` : '');
    const drs = $('#drs'), b = $('#boost'); cls(drs, 'ready', !!(t.flags & FLAG.drsAvail)); cls(drs, 'open', !!(t.flags & FLAG.drsOpen)); cls(b, 'open', !!(t.flags & FLAG.boost)); cls($('#auto'), 'open', !!(t.flags & FLAG.auto));
    const e = t.ers.toFixed(2); if (last.ers !== e) { last.ers = e; $('#boost').style.setProperty('--e', e); }
    if (last.lane !== t.lane) { last.lane = t.lane; for (const l of $$('.ln')) l.classList.toggle('on', +l.dataset.l === t.lane); }
    const c = t.cool > 0 ? String(Math.ceil(t.cool)) : ''; if (last.cool !== c) { last.cool = c; if (c) $('#reset').dataset.cool = c; else delete $('#reset').dataset.cool; }
    const f = t.flags & FLAG.wrongWay ? 'Wrong way' : t.flags & FLAG.yellow ? 'Yellow flag' : ''; if (last.flag !== f) { last.flag = f; const el = $('#dflag'); if (f) el.textContent = f; el.className = f ? (f[0] === 'W' ? 'show wrong' : 'show') : ''; }
  }
}
/* ---------- 60 Hz send loop ---------- */
const buf = new ArrayBuffer(INPUT_SIZE), arm = $('#steer .arm'), litArc = $('#steer .lit'), bar = $('.wheelbar .fill'), ghost = $('#ghost'), outBar = $('.scale .out'); let shown = 9;
const lock = (tl) => (tl ? 58 - cfg.sens * 0.42 : 1.25 - cfg.sens * 0.0085), aim = (tl) => shape(tl ? lean() : touchSteer, lock(tl), cfg.dead / 100, cfg.curve / 100);
setInterval(() => {
  haptics.tick(); if (!$('#sheet').hidden && page === 'steering') preview();
  if (link.seat < 0 || document.hidden) return; const tl = steering() === 'tilt', race = entered && mode === MODE.race, k = cfg.preset; if (grid && tl) held = motion.steady(500) ?? held; else if (!grid) held = null;
  if (race && tl && !motion.ready) { if (++blind > 90) { blind = 0; motion.state = 'silent'; sensor('silent'); } } else blind = 0;
  input.steer = !race || k === 'easy' || (tl && !motion.ready) ? 0 : aim(tl);
  if (race && k === 'easy' && tl) { const a = lean(), n = lock(true) * 0.42; if (Math.abs(a) < n * 0.5) leanArmed = true; else if (leanArmed && Math.abs(a) > n) { leanArmed = false; input.counts[COUNT[a < 0 ? 'laneL' : 'laneR']]++; buzz(); } }
  input.held = (input.held & ~(HELD.gas | HELD.easy | HELD.help)) | (!race ? 0 : (k === 'easy' ? HELD.easy : k === 'pro' ? 0 : HELD.gas) | (cfg.help[k] ? HELD.help : 0));
  input.seq = (input.seq + 1) & 0xffff; input.time = performance.now() >>> 0; input.rtt = Math.round(link.rtt); link.sendInput(encodeInput(input, buf));
  if (Math.abs(shown - input.steer) > 0.004) { shown = input.steer; arm.style.transform = `rotate(${(shown * ARC).toFixed(2)}deg)`; const m = Math.abs(shown).toFixed(3); litArc.style.strokeDasharray = `${m} 9`; litArc.style.strokeDashoffset = shown < 0 ? -(1 - m) : -1; bar.style.transform = `scaleX(${shown.toFixed(3)})`; }
}, 1000 / 60);
setInterval(() => { if (!entered) return; const ok = link.state === 'on' && link.hostOn && link.quiet() < 1500, el = $('#link'); el.className = !ok ? 'bad' : link.rtt > 60 ? 'slow' : 'good'; const t = $('b', el).textContent = !link.hostOn ? 'Waiting for the game' : !ok ? 'No signal' : `${Math.round(link.rtt)} ms ${link.via === 'rtc' ? 'direct' : 'relay'}`; if (!$('#sheet').hidden) { $('#linkstat').textContent = `${t}. ${window.isSecureContext ? 'Secure address' : 'Plain address'}`; $('#lockstat').textContent = !frame.canLock ? 'This browser cannot lock the screen. Held upright, the picture is turned for you, so it is always landscape.' : frame.locked ? 'Locked to landscape while you race.' : 'Locks to landscape while you race, and lets go afterwards.'; } }, 400);
const neutral = () => { release(); input.throttle = input.brake = input.steer = 0; if (link.seat >= 0) { input.seq = (input.seq + 1) & 0xffff; link.sendInput(encodeInput(input, buf)); } };
document.addEventListener('visibilitychange', () => { if (document.hidden) { neutral(); haptics.quiet(); } else keepAwake(); }); addEventListener('pagehide', neutral); addEventListener('blur', () => release());

/* ---------- system niceties ---------- */
async function keepAwake() { if (!entered || !navigator.wakeLock || wake) return; try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch { wake = null; } }
for (const t of ['touchstart', 'touchmove', 'gesturestart', 'dblclick', 'contextmenu', 'selectstart']) document.addEventListener(t, (e) => { if (!e.target.closest?.('.panel, #bar, #centre, #quick')) e.preventDefault(); }, { passive: false });

/* ---------- settings and entry ---------- */
let page = 'controls'; const opt = (k) => (k === 'motion' ? steering() === 'tilt' : k === 'help' ? !!cfg.help[cfg.preset] : !!cfg[k]), label = { sens: () => (steering() === 'tilt' ? `Full steering at ${Math.round(lock(true))}\u00b0` : `${cfg.sens} %`), dead: () => `${cfg.dead} %`, curve: () => (cfg.curve < 12 ? 'Straight' : cfg.curve < 60 ? 'Calm in the middle' : 'Very calm in the middle') };
function paint() {
  const S = steering(), B = document.body; B.dataset.steer = S; B.dataset.preset = cfg.preset; B.classList.toggle('arcade', cfg.preset !== 'pro'); B.classList.toggle('pro', cfg.preset === 'pro'); B.classList.toggle('lean', S === 'tilt'); B.classList.toggle('swap', cfg.swapPedals); $('#chip').textContent = ABOUT[cfg.preset][0]; $('#aboutp').textContent = ABOUT[cfg.preset][1];
  for (const b of $$('[data-preset]')) if (b !== B) b.classList.toggle('sel', b.dataset.preset === cfg.preset); for (const b of $$('[data-swap]')) b.classList.toggle('sel', !!+b.dataset.swap === cfg.swapPedals); for (const b of $$('[data-power]')) b.classList.toggle('sel', +b.dataset.power === cfg.power);
  for (const g of $$('[data-opt]')) for (const b of $$('button', g)) b.classList.toggle('sel', !!+b.dataset.v === opt(g.dataset.opt)); for (const e of $$('.slide')) { const k = e.id, f = (cfg[k] - e.dataset.min) / (e.dataset.max - e.dataset.min); e.style.setProperty('--f', f); $('#v' + k).textContent = label[k](); } $('.scale').style.setProperty('--dz', cfg.dead / 100);
  const why = REASON[motion.state] || (!window.isSecureContext ? REASON.insecure : ''); for (const b of $$('button[data-preset=tilt]')) b.classList.toggle('na', !!why && motion.state !== 'silent'); $('#tiltnote').textContent = why && !window.isSecureContext ? 'Needs the secure code. Scan it on the PC.' : motion.state === 'denied' ? 'Motion access was declined.' : motion.state === 'absent' ? 'No motion sensors here.' : ABOUT.tilt[1];
  $('#motionnote').textContent = why && steering() !== 'tilt' ? why.split('. ')[0] + '.' : cfg.preset === 'easy' ? 'Lean the phone to change lane' : 'Turn the phone like a wheel'; $('#sensor').textContent = why || (motion.state !== 'on' ? 'Turn on motion to see it here.' : { fused: 'Gyroscope and accelerometer', motion: 'Accelerometer only', orientation: 'Tilt sensor' }[motion.source] || ''); $('#allow').hidden = motion.state === 'on' || !motion.possible; $('#calib').hidden = motion.state !== 'on';
  if (!can) { $('#hapnote').textContent = 'Not possible here. iPhones do not let web pages vibrate'; $('[data-opt=haptic]').classList.add('na'); for (const b of $$('[data-power]')) b.classList.add('na'); }
  const q = can ? cfg.haptic : cfg.edges; $('#quick').classList.toggle('open', q); $('#quick').setAttribute('aria-checked', q); $('#quick span').textContent = can ? 'Vibration' : 'Edge pulses'; feel();
}
function preview() { const on = motion.ready, a = on ? clamp(lean(), -75, 75) : 0, v = on ? shape(a, lock(true), cfg.dead / 100, cfg.curve / 100) : 0; ghost.style.transform = `rotate(${a.toFixed(1)}deg)`; outBar.style.transform = `scaleX(${v.toFixed(3)})`; }
function turnPage(p) { page = p; for (const b of $$('[data-tab]')) b.classList.toggle('sel', b.dataset.tab === p); for (const e of $$('[data-page]')) e.hidden = e.dataset.page !== p; paint(); }
/** Plays one sample through the same engine as the race. */
let demoT = 0; function demo(k) {
  clearInterval(demoT); haptics.quiet(); const t = { mode: MODE.race, flags: 0, hit: 0, shifts: 0, lights: 0, lap: 1, shiftDir: 1, hitLevel: 0.75, hitSide: 0 }, D = createHaptics({ play: can ? (p) => navigator.vibrate(p) : null, edge: haptics.out.edge, glow: haptics.out.glow }); D.set({ on: cfg.haptic && can, power: cfg.power, edges: cfg.edges }); D.frame(t); let n = 0;
  const u = { ...t }; if (k === 'hit') u.hit = 1; else if (k === 'up') u.shifts = 1; else if (k === 'boost') u.flags = FLAG.boost; else u[k] = 0.8; demoT = setInterval(() => { if (++n > 65) { clearInterval(demoT); D.quiet(); return; } D.frame(u); D.tick(); }, 16);
}
for (const b of $$('.mode')) b.addEventListener('click', async () => { const k = b.dataset.preset, ok = setPreset(k); if (cfg.full) frame.enter(); if (!(await ok)) return; entered = true; pic.play().catch(() => {}); keepAwake(); buzz(); layout(); }); // sensors are asked for first: iPhones only accept that straight from the tap
for (const b of $$('.seg [data-preset]')) b.addEventListener('click', () => { buzz(); setPreset(b.dataset.preset); });
for (const b of [$('#stream'), $('#mstream')]) b.addEventListener('pointerdown', () => { if (!(view & VIEW.individual)) note('Streaming View needs Individual view. This game is in Shared view.'); });
$('#chip').addEventListener('click', async () => { buzz(); const L = PRESETS.filter((k) => !wants(k) || (motion.possible && !['denied', 'absent'].includes(motion.state))); await setPreset(L[(L.indexOf(cfg.preset) + 1) % L.length]); });
for (const g of $$('[data-opt]')) for (const b of $$('button', g)) b.addEventListener('click', async () => { const k = g.dataset.opt, on = !!+b.dataset.v; if (k === 'motion') { await setMotion(on); return buzz(); } if (k === 'help') cfg.help = { ...cfg.help, [cfg.preset]: on }; else cfg[k] = on; save(); paint(); report(); buzz(); });
for (const b of $$('[data-swap]')) b.addEventListener('click', () => { cfg.swapPedals = !!+b.dataset.swap; save(); paint(); buzz(); }); for (const b of $$('[data-power]')) b.addEventListener('click', () => { cfg.power = +b.dataset.power; save(); paint(); demo('hit'); }); for (const b of $$('[data-test]')) b.addEventListener('click', () => demo(b.dataset.test)); for (const b of $$('[data-tab]')) b.addEventListener('click', () => { buzz(); turnPage(b.dataset.tab); });
$('#quick').addEventListener('click', () => { const k = can ? 'haptic' : 'edges'; cfg[k] = !cfg[k]; save(); paint(); if (cfg[k]) demo('hit'); });
for (const e of $$('.slide')) { const k = e.id, a = +e.dataset.min, b = +e.dataset.max; zone(e, (ev) => { const r = frame.box(e); cfg[k] = Math.round(a + (b - a) * clamp((frame.at(ev).x - r.left - 14) / (r.width - 28), 0, 1)); paint(); }, save); }
for (const b of [$('#calib'), $('#centre')]) b.addEventListener('click', () => { recentre(); buzz(); say('Centre set', 'quiet', 1.2); }); $('#allow').addEventListener('click', async () => { await useMotion(); paint(); });
$('#cfgbtn').addEventListener('click', () => { release(); turnPage(page); show('#sheet', true); }); $('#sheetclose').addEventListener('click', () => show('#sheet', false)); $('#fs').addEventListener('click', () => { cfg.full = !frame.full(); frame.wantFull = cfg.full; save(); if (cfg.full) frame.enter(); else frame.leave(); });
$('#leave').addEventListener('click', () => { link.leave(); link.seat = -1; entered = false; mode = -1; haptics.quiet(); document.body.classList.remove('pic'); picOn = false; history.replaceState(null, '', location.pathname); $('#joinmsg').textContent = 'You left the game. Enter a code to join again.'; layout(); });
$('#codeform').addEventListener('submit', (e) => { e.preventDefault(); const c = $('#code').value.toUpperCase().replace(/[^A-Z0-9]/g, ''); $('#code').value = c; if (c.length === 6) link.join(c); else { $('#joinmsg').textContent = 'The code has six characters.'; $('#joinmsg').className = 'err'; } });
$('#code').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
for (const b of $$('[data-key]')) b.addEventListener('click', () => { const c = $('#code'); c.value = b.dataset.key ? (c.value + b.dataset.key).slice(0, 6) : c.value.slice(0, -1); if (b.dataset.key && c.value.length === 6) $('#codeform').requestSubmit(); }); // our own keys: the system keyboard would cover a landscape screen
ready = true; frame.wantFull = cfg.full; turnPage('controls'); viewed(); layout(); motion.early();
const code = /^[A-Za-z0-9]{6}$/.test(hashCode) ? hashCode.toUpperCase() : link.saved?.code; if (code) { $('#code').value = code; link.join(code); }
Object.assign(pad, { link, input, cfg, setPreset, setMotion, motion, frame, haptics, recentre });
Object.defineProperties(pad, { mode: { get: () => mode }, tilt: { get: () => lean() }, view: { get: () => view }, picOn: { get: () => picOn }, steering: { get: steering } });
