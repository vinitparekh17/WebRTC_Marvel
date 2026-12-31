// Halcyon GP phone controller: a full-screen landscape gamepad.
import '../ui/tokens.css'; import './style.css';
import { MARK, WORDMARK, ICON } from '../ui/brand.js';
import { COUNTERS, HELD, MODE, FLAG, encodeInput } from '../net/protocol.js';
import { createLink } from './link.js'; import { tiltAngle, shape } from './steering.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const app = $('#app'), hash = location.hash.slice(1), [hashCode, ...hashOpts] = hash.split('&');
const SEAT = ['#ff7a3d', '#35c6d6'];
const load = () => { try { return JSON.parse(localStorage.getItem('hgp.padcfg')) || {}; } catch { return {}; } };
const cfg = { steer: 'touch', sens: 50, dead: 4, haptic: true, centre: 0, swapPedals: false, ...load() };
const save = () => { try { localStorage.setItem('hgp.padcfg', JSON.stringify(cfg)); } catch { /* private mode */ } };
const tiltPossible = window.isSecureContext && 'DeviceOrientationEvent' in window;
if (!tiltPossible) cfg.steer = 'touch';

const segs = Array.from({ length: 14 }, (_, i) => `<i class="${i < 6 ? 'a' : i < 11 ? 'b' : 'c'}"></i>`).join('');
// Steering dial: a shallow arc with the thumb marker riding on it. Geometry in a 300 x 150 box, centre of the arc far below.
const ARC = 44, RAD = 180, dial = () => { let t = ''; for (let i = -10; i <= 10; i++) { const a = (i / 10) * ARC * Math.PI / 180, r0 = RAD - (i % 5 ? 21 : 26), r1 = RAD - 14, p = (r) => `${(150 + Math.sin(a) * r).toFixed(1)} ${(RAD + 34 - Math.cos(a) * r).toFixed(1)}`; t += `M${p(r0)}L${p(r1)}`; } const e = (s) => `${(150 + s * Math.sin(ARC * Math.PI / 180) * RAD).toFixed(1)} ${(RAD + 34 - Math.cos(ARC * Math.PI / 180) * RAD).toFixed(1)}`; return `<svg class="dial" viewBox="0 0 300 150"><path class="ticks" d="${t}"/><path class="arc" d="M${e(-1)}A${RAD} ${RAD} 0 0 1 ${e(1)}"/><path class="lit" pathLength="2" d="M${e(-1)}A${RAD} ${RAD} 0 0 1 ${e(1)}"/></svg>`; };
app.innerHTML = `
<section id="join" class="panel" hidden>
  <div class="brand">${MARK}${WORDMARK}</div>
  <form id="codeform"><label for="code">Room code</label><input id="code" maxlength="6" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" inputmode="text" placeholder="- - - - - -"><button class="primary">Connect</button></form>
  <p id="joinmsg" role="status">The code is on the Controllers screen of the game.</p>
</section>
<section id="gate" class="panel" hidden>
  <div class="brand">${MARK}${WORDMARK}</div>
  <div class="gatebody"><div class="seatline"><b id="gateseat">Seat 1</b><span id="gatestate">Connected</span></div>
    <div class="modes"><button data-steer="tilt" class="mode"><strong>Tilt to steer</strong><span id="tiltnote">Hold the phone like a wheel</span></button><button data-steer="touch" class="mode"><strong>Touch to steer</strong><span>Slide your left thumb</span></button></div></div>
</section>
<section id="drive" hidden>
  <button class="paddle l" data-press="gearDown" aria-label="Gear down"><em>&minus;</em><span>Gear</span></button>
  <header id="dash"><div class="lights" id="lights">${segs}</div>
    <div class="read"><div class="cell pos"><b id="dpos">-</b><span id="dtot"></span></div><div class="cell gear"><b id="dgear">N</b></div><div class="cell spd"><b id="dspd">0</b><span id="dunit">km/h</span></div></div>
    <div class="sub"><span id="dlap"></span><span id="dgap"></span><b id="dflag"></b></div></header>
  <button class="paddle r" data-press="gearUp" aria-label="Gear up"><em>+</em><span>Gear</span></button>
  <div id="steer" class="zone" aria-label="Steering">${dial()}<div class="arm"><i class="knob"></i></div><span class="ident"><b id="dnum"></b><span id="dname">Steer</span></span></div>
  <div id="mid"><div class="wheelbar"><i class="fill"></i><i class="tick"></i></div><button id="boost" class="act" data-press="boost" data-hold="boost"><i class="ers"></i><span>Boost</span></button><button id="drs" class="act" data-press="drs" data-hold="drs"><span>DRS</span></button>
    <nav><button data-press="camera" aria-label="Change camera">${ICON.camera}</button><button data-hold="look" aria-label="Look back">${ICON.look}</button><button data-press="auto" id="auto" aria-label="Auto drive">${ICON.auto}</button><button data-press="pause" aria-label="Pause">${ICON.pause}</button></nav></div>
  <div id="brake" class="pedal zone" aria-label="Brake"><i class="fill"></i><span>Brake</span></div>
  <div id="throttle" class="pedal zone" aria-label="Throttle"><i class="fill"></i><span>Throttle</span></div>
  <div id="flag" role="status"></div>
</section>
<section id="menu" hidden>
  <div class="dpad"><button data-press="up" aria-label="Up">${ICON.up}</button><button data-press="left" aria-label="Left">${ICON.left}</button><button data-press="right" aria-label="Right">${ICON.right}</button><button data-press="down" aria-label="Down">${ICON.down}</button><i></i></div>
  <div class="who">${MARK}<b id="mseat"></b><span id="mname">Move through the menus from here</span></div>
  <div class="oks"><button data-press="back" class="bk">Back</button><button data-press="ok" class="ok">Select</button></div>
</section>
<footer id="bar" hidden><span id="link"><i></i><b></b></span><button id="cfgbtn" aria-label="Controller settings">${ICON.gear}</button></footer>
<section id="sheet" class="panel" hidden><header><h2>Controller settings</h2><button id="sheetclose" aria-label="Close">${ICON.close}</button></header><div class="opts">
  <div class="row"><span>Steering</span><div class="seg"><button data-steer="touch">Touch</button><button data-steer="tilt">Tilt</button></div></div>
  <label class="row"><span>Sensitivity<small id="vsens"></small></span><input type="range" id="sens" min="10" max="100"></label>
  <label class="row"><span>Dead zone<small id="vdead"></small></span><input type="range" id="dead" min="0" max="20"></label>
  <div class="row"><span>Tilt centre<small>Hold the phone straight, then set</small></span><button id="calib" class="btn">Set centre</button></div>
  <div class="row"><span>Pedals<small>Which side throttle sits on</small></span><div class="seg"><button data-swap="0">Right</button><button data-swap="1">Left</button></div></div>
  <div class="row" id="haprow"><span>Vibration</span><div class="seg"><button data-hap="1">On</button><button data-hap="0">Off</button></div></div>
  <div class="row"><span>Full screen</span><button id="fs" class="btn">Toggle</button></div>
  <div class="row"><span>Leave this seat</span><button id="leave" class="btn warn">Disconnect</button></div></div></section>
<div id="lost" hidden><b>Reconnecting</b><span>Your seat is held. Keep this page open.</span></div>
<div id="rotate"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.600"><rect x="20" y="8" width="24" height="44" rx="3" opacity=".35"/><rect x="8" y="24" width="46" height="24" rx="3"/></svg><b>Turn your phone sideways</b></div>`;

const input = { seq: 0, time: 0, rtt: 0, steer: 0, throttle: 0, brake: 0, held: 0, counts: new Uint8Array(COUNTERS.length) };
let entered = false, mode = -1, seat = 0, tilt = 0, tiltSeen = 0, touchSteer = 0, wake = null, info = {};
const can = 'vibrate' in navigator; if (!can) $('#haprow').hidden = true;
const buzz = (p) => { if (cfg.haptic && can && entered) navigator.vibrate(p); };
const show = (id, on) => { $(id).hidden = !on; };

/* ---------- link ---------- */
const ERR = { 'no-room': 'No game has that code. Check the Controllers screen.', full: 'Both seats are taken.', 'slow-down': 'Too many attempts. Wait a minute, then try again.', removed: 'This phone was removed from the game.', replaced: 'This seat was opened in another tab.', 'host-gone': 'The game was closed.', busy: 'The server is busy.' };
const link = createLink({
  forceRelay: hashOpts.includes('relay'),
  onState(s, why) {
    if (s === 'on') { seat = link.seat; document.documentElement.style.setProperty('--seat', SEAT[seat]); $('#gateseat').textContent = $('#mseat').textContent = `Seat ${seat + 1}`; $('#gatestate').textContent = 'Connected'; $('#joinmsg').textContent = ''; history.replaceState(null, '', `#${[link.code, ...hashOpts].join('&')}`); link.sendInfo({ tilt: cfg.steer === 'tilt' }); }
    if (s === 'error') { entered = false; $('#joinmsg').textContent = ERR[why] || 'Connection failed.'; $('#joinmsg').className = 'err'; $('#code').value = why === 'no-room' ? '' : link.code; }
    if (s === 'connecting') { $('#joinmsg').textContent = 'Connecting'; $('#joinmsg').className = ''; }
    layout();
  },
  onTelemetry: telemetry,
  onInfo(d) { info = d; const c = /^#[0-9a-f]{6}$/i.test(d.color) ? d.color : ''; document.documentElement.style.setProperty('--team', c || SEAT[seat]); $('#dnum').textContent = d.number || ''; $('#dname').textContent = d.driver || 'Steer'; $('#mname').textContent = d.driver ? `${d.driver}, ${d.team}` : 'Move through the menus from here'; },
});
function layout() {
  const live = link.seat >= 0; document.body.classList.toggle('live', live && entered);
  show('#join', !live); show('#gate', live && !entered); const menu = mode !== MODE.race;
  show('#drive', live && entered && !menu); show('#menu', live && entered && menu); show('#bar', live && entered);
  show('#lost', live && link.state !== 'on'); if (!live) show('#sheet', false);
  if (menu) release();
}
/* ---------- press handling: every control captures its own pointer, so any number of fingers work together ---------- */
const COUNT = Object.fromEntries(COUNTERS.map((k, i) => [k, i]));
for (const b of $$('[data-press],[data-hold]')) {
  const ids = new Set(), up = (e) => { if (!ids.delete(e.pointerId)) return; if (!ids.size) { b.classList.remove('on'); if (b.dataset.hold) input.held &= ~HELD[b.dataset.hold]; } }; let rep = 0;
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); ids.add(e.pointerId); b.classList.add('on'); buzz(10); const k = COUNT[b.dataset.press]; if (k !== undefined) input.counts[k]++; if (b.dataset.hold) input.held |= HELD[b.dataset.hold];
    if (['up', 'down', 'left', 'right'].includes(b.dataset.press)) { clearInterval(rep); let n = 0; rep = setInterval(() => { if (!ids.size) return clearInterval(rep); if (++n > 3) { input.counts[k]++; } }, 120); } });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, up); b._release = () => { ids.clear(); b.classList.remove('on'); };
}
function zone(el, onMove, onEnd) {
  let id = null; const end = (e) => { if (id === null || (e && e.pointerId !== id)) return; id = null; el.classList.remove('on'); onEnd(); };
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); if (id !== null) return; id = e.pointerId; el.setPointerCapture(id); el.classList.add('on'); onMove(e, true); });
  el.addEventListener('pointermove', (e) => { if (e.pointerId === id) onMove(e, false); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, end); el._release = () => end();
}
function pedal(el, key) {
  const fill = $('.fill', el); let r = null; const set = (v) => { input[key] = v; fill.style.transform = `scaleY(${v.toFixed(3)})`; };
  zone(el, (e, first) => { if (first) { r = el.getBoundingClientRect(); buzz(8); } set(Math.max(0.12, Math.min(1, (r.bottom - e.clientY - r.height * 0.06) / (r.height * 0.62)))); }, () => set(0)); // the top third is always 100 %
}
pedal($('#brake'), 'brake'); pedal($('#throttle'), 'throttle');
{ const el = $('#steer'); let x0 = 0, w = 1; zone(el, (e, first) => { if (first) { const r = el.getBoundingClientRect(); w = r.width; const c = r.left + w / 2; x0 = e.clientX + (c - e.clientX) * 0.15; buzz(6); } touchSteer = (e.clientX - x0) / (w * 0.5); }, () => { touchSteer = 0; }); } // centre floats to where the thumb lands
function release() { for (const z of $$('.zone')) z._release?.(); for (const b of $$('[data-hold]')) b._release(); input.held = 0; touchSteer = 0; }

/* ---------- tilt ---------- */
const angle = () => screen.orientation?.angle ?? ((window.orientation || 0) + 360) % 360;
const onTilt = (e) => { if (e.beta === null || e.gamma === null) return; tilt = tiltAngle(e.beta, e.gamma, angle()); tiltSeen = performance.now(); };
async function setSteer(m) {
  if (m === 'tilt') {
    if (!tiltPossible) { note('Tilt needs a secure page. Start the game server with --https and scan again.'); m = 'touch'; }
    else { try { if (DeviceOrientationEvent.requestPermission && (await DeviceOrientationEvent.requestPermission()) !== 'granted') { note('Motion access was declined, so steering stays on touch.'); m = 'touch'; } } catch { m = 'touch'; } }
    if (m === 'tilt') { removeEventListener('deviceorientation', onTilt); addEventListener('deviceorientation', onTilt); setTimeout(() => { if (cfg.steer === 'tilt' && !tiltSeen) { note('No motion sensor data arrived. Steering is back on touch.'); cfg.steer = 'touch'; paint(); } }, 1500); }
  }
  cfg.steer = m; save(); paint(); if (link.state === 'on') link.sendInfo({ tilt: m === 'tilt' });
}
let noteT = 0; function note(t) { const f = $('#flag'); $('#gatestate').textContent = t; f.textContent = t; f.className = 'note show'; clearTimeout(noteT); noteT = setTimeout(() => { f.className = ''; }, 3500); }

/* ---------- dash ---------- */
const last = {}, put = (id, v) => { if (last[id] !== v) { last[id] = v; $(id).textContent = v; } }, cls = (el, c, on) => { const k = c + el.id; if (last[k] !== on) { last[k] = on; el.classList.toggle(c, on); } };
const lights = $$('#lights i'), fmt = (t) => { const m = Math.floor(t / 60), s = (t - m * 60).toFixed(3); return `${m}:${s.padStart(6, '0')}`; };
let lit = -1, hits = -1, rumT = 0;
function telemetry(t) {
  if (t.mode !== mode) { mode = t.mode; layout(); }
  if (mode === MODE.race) {
    const grid = t.lights > 0, n = grid ? Math.round((t.lights / 5) * 14) : Math.round(t.revs * 14), key = n + (grid ? 100 : 0); if (key !== lit) { lit = key; lights.forEach((l, i) => l.classList.toggle('on', i < n)); $('#lights').className = `lights${grid ? ' grid' : ''}${!grid && t.revs > 0.965 ? ' cut' : ''}`; }
    put('#dgear', t.gear > 0 ? t.gear : t.gear < 0 ? 'R' : 'N'); put('#dspd', t.speed); put('#dunit', t.flags & FLAG.mph ? 'mph' : 'km/h'); put('#dpos', t.position || '-'); put('#dtot', t.total ? `/${t.total}` : ''); put('#dlap', `Lap ${t.lap}/${t.laps}`); put('#dgap', t.lastLap ? `Last ${fmt(t.lastLap)}` : t.gap ? `Ahead ${Math.abs(t.gap).toFixed(1)}s` : '');
    const drs = $('#drs'), b = $('#boost'); cls(drs, 'ready', !!(t.flags & FLAG.drsAvail)); cls(drs, 'open', !!(t.flags & FLAG.drsOpen)); cls(b, 'open', !!(t.flags & FLAG.boost)); cls($('#auto'), 'open', !!(t.flags & FLAG.auto));
    const e = t.ers.toFixed(2); if (last.ers !== e) { last.ers = e; $('.ers').style.transform = `scaleX(${e})`; }
    const f = t.flags & FLAG.wrongWay ? 'Wrong way' : t.flags & FLAG.yellow ? 'Yellow flag' : ''; if (last.flag !== f) { last.flag = f; const el = $('#dflag'); if (f) el.textContent = f; el.className = f ? (f[0] === 'W' ? 'show wrong' : 'show') : ''; }
  }
  const now = performance.now(); if (hits >= 0 && t.hit !== hits) { buzz(110); rumT = now + 140; } hits = t.hit;
  if (t.rumble > 0.1 && now > rumT) { rumT = now + 90; buzz(Math.round(10 + t.rumble * 55)); } // short pulses: phones only offer on/off
}
/* ---------- 60 Hz send loop ---------- */
const buf = new ArrayBuffer(14 + COUNTERS.length), arm = $('#steer .arm'), litArc = $('#steer .lit'), bar = $('.wheelbar .fill'); let shown = 9;
setInterval(() => {
  if (link.seat < 0 || document.hidden) return; const lock = cfg.steer === 'tilt' ? 58 - cfg.sens * 0.42 : 1.25 - cfg.sens * 0.0085;
  input.steer = !entered || mode !== MODE.race ? 0 : shape(cfg.steer === 'tilt' ? tilt - cfg.centre : touchSteer, lock, cfg.dead / 100);
  input.seq = (input.seq + 1) & 0xffff; input.time = performance.now() >>> 0; input.rtt = Math.round(link.rtt); link.sendInput(encodeInput(input, buf));
  if (Math.abs(shown - input.steer) > 0.004) { shown = input.steer; arm.style.transform = `rotate(${(shown * ARC).toFixed(2)}deg)`; const m = Math.abs(shown).toFixed(3); litArc.style.strokeDasharray = `${m} 9`; litArc.style.strokeDashoffset = shown < 0 ? -(1 - m) : -1; bar.style.transform = `scaleX(${shown.toFixed(3)})`; }
}, 1000 / 60);
setInterval(() => { if (!entered) return; const ok = link.state === 'on' && link.hostOn && link.quiet() < 1500, el = $('#link'); el.className = !ok ? 'bad' : link.rtt > 60 ? 'slow' : 'good'; $('b', el).textContent = !link.hostOn ? 'Waiting for the game' : !ok ? 'No signal' : `${Math.round(link.rtt)} ms ${link.via === 'rtc' ? 'direct' : 'relay'}`; }, 400);
const neutral = () => { release(); input.throttle = input.brake = input.steer = 0; if (link.seat >= 0) { input.seq = (input.seq + 1) & 0xffff; link.sendInput(encodeInput(input, buf)); } };
document.addEventListener('visibilitychange', () => { if (document.hidden) neutral(); else keepAwake(); }); addEventListener('pagehide', neutral); addEventListener('blur', () => release());

/* ---------- system niceties ---------- */
async function keepAwake() { if (!entered || !navigator.wakeLock || wake) return; try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch { wake = null; } }
async function fullscreen(force) { try { if (document.fullscreenElement && !force) return await document.exitFullscreen(); await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }); await screen.orientation?.lock?.('landscape'); } catch { /* unsupported: iPhone Safari */ } }
for (const t of ['touchstart', 'touchmove', 'gesturestart', 'dblclick', 'contextmenu', 'selectstart']) document.addEventListener(t, (e) => { if (!e.target.closest?.('.panel')) e.preventDefault(); }, { passive: false });

/* ---------- settings and entry ---------- */
function paint() {
  document.body.dataset.steer = cfg.steer; document.body.classList.toggle('swap', cfg.swapPedals);
  for (const b of $$('.seg [data-steer], .mode')) b.classList.toggle('sel', b.dataset.steer === cfg.steer); for (const b of $$('[data-swap]')) b.classList.toggle('sel', !!+b.dataset.swap === cfg.swapPedals); for (const b of $$('[data-hap]')) b.classList.toggle('sel', !!+b.dataset.hap === cfg.haptic);
  $('#sens').value = cfg.sens; $('#dead').value = cfg.dead; $('#vsens').textContent = cfg.steer === 'tilt' ? `Full lock at ${Math.round(58 - cfg.sens * 0.42)}°` : `${cfg.sens} %`; $('#vdead').textContent = `${cfg.dead} %`;
  if (!tiltPossible) { $('#tiltnote').textContent = 'Needs the --https server option'; $$('[data-steer=tilt]').forEach((b) => b.classList.add('na')); }
}
for (const b of $$('.mode')) b.addEventListener('click', async () => { fullscreen(true); await setSteer(b.dataset.steer); if (b.dataset.steer !== cfg.steer) return; entered = true; keepAwake(); buzz(20); layout(); });
for (const b of $$('.seg [data-steer]')) b.addEventListener('click', () => setSteer(b.dataset.steer));
for (const b of $$('[data-swap]')) b.addEventListener('click', () => { cfg.swapPedals = !!+b.dataset.swap; save(); paint(); }); for (const b of $$('[data-hap]')) b.addEventListener('click', () => { cfg.haptic = !!+b.dataset.hap; save(); paint(); buzz(30); });
for (const k of ['sens', 'dead']) $(`#${k}`).addEventListener('input', (e) => { cfg[k] = +e.target.value; save(); paint(); });
$('#calib').addEventListener('click', () => { cfg.centre = Math.max(-25, Math.min(25, tilt)); save(); $('#calib').textContent = `Centre set (${cfg.centre.toFixed(0)}°)`; setTimeout(() => { $('#calib').textContent = 'Set centre'; }, 1600); });
$('#cfgbtn').addEventListener('click', () => { release(); show('#sheet', true); }); $('#sheetclose').addEventListener('click', () => show('#sheet', false)); $('#fs').addEventListener('click', () => fullscreen(false));
$('#leave').addEventListener('click', () => { link.leave(); link.seat = -1; entered = false; mode = -1; history.replaceState(null, '', location.pathname); $('#joinmsg').textContent = 'You left the game. Enter a code to join again.'; layout(); });
$('#codeform').addEventListener('submit', (e) => { e.preventDefault(); const c = $('#code').value.toUpperCase().replace(/[^A-Z0-9]/g, ''); $('#code').value = c; if (c.length === 6) link.join(c); else { $('#joinmsg').textContent = 'The code has six characters.'; $('#joinmsg').className = 'err'; } });
$('#code').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
paint(); layout();
const code = /^[A-Za-z0-9]{6}$/.test(hashCode) ? hashCode.toUpperCase() : link.saved?.code; if (code) { $('#code').value = code; link.join(code); }
window.__pad = { link, input, cfg, get mode() { return mode; }, get tilt() { return tilt; } };
