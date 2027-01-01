// Halcyon GP phone controller: a full-screen landscape gamepad.
import '../ui/tokens.css'; import './style.css';
import { MARK, WORDMARK, ICON } from '../ui/brand.js';
import { COUNTERS, HELD, MODE, FLAG, VIEW, INPUT_SIZE, encodeInput } from '../net/protocol.js';
import { createLink } from './link.js'; import { tiltAngle, shape } from './steering.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const app = $('#app'), hash = location.hash.slice(1), [hashCode, ...hashOpts] = hash.split('&');
const SEAT = ['#ff7a3d', '#35c6d6'];
const load = () => { try { return JSON.parse(localStorage.getItem('hgp.padcfg')) || {}; } catch { return {}; } };
const cfg = { preset: '', steer: 'touch', sens: 50, dead: 4, haptic: true, centre: 0, swapPedals: false, ...load() };
const save = () => { try { localStorage.setItem('hgp.padcfg', JSON.stringify(cfg)); } catch { /* private mode */ } };
const tiltPossible = window.isSecureContext && 'DeviceOrientationEvent' in window;
const PRESETS = ['easy', 'tilt', 'touch', 'pro'];
if (!tiltPossible) { cfg.steer = 'touch'; if (cfg.preset === 'tilt') cfg.preset = 'touch'; } if (!PRESETS.includes(cfg.preset)) cfg.preset = tiltPossible ? 'tilt' : 'touch';
/** How this preset steers. */ const steering = () => (cfg.preset === 'pro' ? cfg.steer : cfg.preset === 'tilt' ? 'tilt' : 'touch');
const ABOUT = { easy: ['Easy', 'The car steers itself. Swipe to change lane, then brake and boost.'], tilt: ['Tilt', 'Turn the phone like a wheel. The throttle is automatic.'], touch: ['Touch', 'Steer with your left thumb. The throttle is automatic.'], pro: ['Pro', 'Your own throttle, brake, gears and DRS.'] };
const FIRST = { easy: 'Swipe the left side to change lane. Hold Brake or Boost on the right.', tilt: 'Tilt to steer. Hold the left half to brake, the right half to boost.', touch: 'Slide your left thumb to steer. Hold Brake or Boost on the right.', pro: 'Left thumb steers. Right thumb works the throttle and brake.' };
// Preset drawings: a phone seen from the front, with what each hand does on it.
const P0 = '<rect x="6" y="9" width="108" height="52" rx="5" fill="#0a1319" stroke="currentColor" stroke-width="2.4"/>', ART = {
  easy: `${P0}<path d="M52 16h16l20 38H32z" fill="#21343f"/><path d="M57.500 16 48 54M62.500 16 72 54" stroke="#0a1319" stroke-width="2"/><path d="M53 36h14l3.500 12h-21z" fill="#35c6d6"/><path d="m26 28-9 7 9 7M94 28l9 7-9 7" fill="none" stroke="#35c6d6" stroke-width="3.400"/>`,
  tilt: `<g transform="translate(8 5) scale(.86) rotate(-13 60 35)">${P0}<path d="M12 30h34L36 56H12z" fill="#f0442f"/><path d="M108 30H74l10 26h24z" fill="#35c6d6"/></g><path d="M18 66c12 4 24 5 36 3" fill="none" stroke="#ffc04a" stroke-width="3"/><path d="m16 72-4-9 10-1z" fill="#ffc04a"/>`,
  touch: `${P0}<path d="M16 42a26 26 0 0 1 38 0" fill="none" stroke="#21343f" stroke-width="5"/><circle cx="41" cy="36" r="7.500" fill="#f5efe4"/><path d="M68 40h17l-5 16H68z" fill="#f0442f"/><path d="M108 24H92L84 56h24z" fill="#35c6d6"/>`,
  pro: `${P0}<path d="M12 15h20v9H12zM88 15h20v9H88z" fill="#21343f"/><circle cx="28" cy="42" r="10" fill="none" stroke="#f5efe4" stroke-width="3.400"/><path d="M45 46h13v10H45zM61 46h10v10H61z" fill="#ffc04a"/><path d="M77 30h12v26H77z" fill="#f0442f"/><path d="M94 30h14v26H94z" fill="#35c6d6"/>` };
const art = (k) => `<svg viewBox="0 0 120 74" aria-hidden="true">${ART[k]}</svg>`;

const segs = Array.from({ length: 14 }, (_, i) => `<i class="${i < 6 ? 'a' : i < 11 ? 'b' : 'c'}"></i>`).join('');
// Steering dial: a shallow arc with the thumb marker riding on it. Geometry in a 300 x 150 box, centre of the arc far below.
const ARC = 44, RAD = 180, dial = () => { let t = ''; for (let i = -10; i <= 10; i++) { const a = (i / 10) * ARC * Math.PI / 180, r0 = RAD - (i % 5 ? 21 : 26), r1 = RAD - 14, p = (r) => `${(150 + Math.sin(a) * r).toFixed(1)} ${(RAD + 34 - Math.cos(a) * r).toFixed(1)}`; t += `M${p(r0)}L${p(r1)}`; } const e = (s) => `${(150 + s * Math.sin(ARC * Math.PI / 180) * RAD).toFixed(1)} ${(RAD + 34 - Math.cos(ARC * Math.PI / 180) * RAD).toFixed(1)}`; return `<svg class="dial" viewBox="0 0 300 150"><path class="ticks" d="${t}"/><path class="arc" d="M${e(-1)}A${RAD} ${RAD} 0 0 1 ${e(1)}"/><path class="lit" pathLength="2" d="M${e(-1)}A${RAD} ${RAD} 0 0 1 ${e(1)}"/></svg>`; };
app.innerHTML = `
<video id="pic" muted playsinline autoplay disablepictureinpicture></video>
<section id="join" class="panel" hidden>
  <div class="brand">${MARK}${WORDMARK}</div>
  <form id="codeform"><label for="code">Room code</label><input id="code" maxlength="6" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" inputmode="text" placeholder="- - - - - -"><button class="primary">Connect</button></form>
  <p id="joinmsg" role="status">The code is on the Controllers screen of the game.</p>
</section>
<section id="gate" class="panel" hidden>
  <div class="brand">${MARK}${WORDMARK}</div>
  <div class="gatebody"><div class="seatline"><b id="gateseat">Seat 1</b><span id="gatestate">Connected</span></div>
    <div class="modes">${PRESETS.map((k) => `<button class="mode" data-preset="${k}">${art(k)}<strong>${ABOUT[k][0]}</strong><span${k === 'tilt' ? ' id="tiltnote"' : ''}>${ABOUT[k][1]}</span></button>`).join('')}</div><p id="gateview"></p></div>
</section>
<section id="drive" hidden>
  <button class="paddle l" data-press="gearDown" aria-label="Gear down"><em>&minus;</em><span>Gear</span></button>
  <header id="dash"><div class="lights" id="lights">${segs}</div>
    <div class="read"><div class="cell pos"><b id="dpos">-</b><span id="dtot"></span></div><div class="cell gear"><b id="dgear">N</b></div><div class="cell spd"><b id="dspd">0</b><span id="dunit">km/h</span></div></div>
    <div class="sub"><span id="dlap"></span><span id="dgap"></span><b id="dflag"></b></div></header>
  <button class="paddle r" data-press="gearUp" aria-label="Gear up"><em>+</em><span>Gear</span></button>
  <div id="steer" class="zone" aria-label="Steering">${dial()}<div class="arm"><i class="knob"></i></div><span class="ident"><b id="dnum"></b><span id="dname">Steer</span></span></div>
  <div id="mid"><div class="wheelbar"><i class="fill"></i><i class="tick"></i></div><button id="boost" class="act" data-press="boost" data-hold="boost"><i class="plate"><i class="ers"></i></i><span>Boost</span></button><button id="drs" class="act" data-press="drs" data-hold="drs"><span>DRS</span></button>
    <nav id="tools"><button id="stream" data-press="stream" role="switch" aria-label="Streaming View">${ICON.live}<span>Streaming<br>View</span><i class="sw"><i></i></i></button><button data-hold="reset" id="reset" aria-label="Hold to reset the car">${ICON.reset}</button><button data-press="auto" id="auto" aria-label="Auto drive">${ICON.auto}</button><button data-press="camera" id="cam" aria-label="Change camera">${ICON.camera}</button><button data-hold="look" id="look" aria-label="Look back">${ICON.look}</button><button data-press="pause" id="pause" aria-label="Pause">${ICON.pause}</button></nav></div>
  <div id="lanes" class="zone" aria-label="Lane"><svg viewBox="0 0 300 170"><g><path class="ln" data-l="-1" d="M118 20h18L96 150H22z"/><path class="ln" data-l="0" d="M141 20h18l38 130h-94z"/><path class="ln" data-l="1" d="M164 20h18l96 130h-74z"/></g><path class="ar" d="m34 62-22 20 22 20M266 62l22 20-22 20"/></svg><span>Swipe to change lane</span></div>
  <div id="brake" class="pedal zone" aria-label="Brake"><i class="plate"><i class="fill"></i></i><span>Brake</span></div>
  <div id="throttle" class="pedal zone" aria-label="Throttle"><i class="fill"></i><span>Throttle</span></div>
  <div id="nopic"></div>
</section>
<div id="say" role="status"></div>
<div id="flag" role="status"></div>
<section id="menu" hidden>
  <div class="dpad"><button data-press="up" aria-label="Up">${ICON.up}</button><button data-press="left" aria-label="Left">${ICON.left}</button><button data-press="right" aria-label="Right">${ICON.right}</button><button data-press="down" aria-label="Down">${ICON.down}</button><i></i></div>
  <div class="who">${MARK}<b id="mseat"></b><span id="mname">Move through the menus from here</span></div>
  <div class="oks"><div class="two"><button data-press="back" class="bk">Back</button><button id="mstream" data-press="stream" role="switch">${ICON.live}<span>Streaming View<small></small></span></button></div><button data-press="ok" class="ok">Select</button></div>
</section>
<footer id="bar" hidden><span id="link"><i></i><b></b></span><button id="chip" aria-label="Next control preset"></button><button id="cfgbtn" aria-label="Controller settings">${ICON.gear}</button></footer>
<section id="sheet" class="panel" hidden><header><h2>Controller settings</h2><button id="sheetclose" aria-label="Close">${ICON.close}</button></header><div class="opts">
  <div class="row wide"><span>Controls<small id="aboutp"></small></span><div class="seg">${PRESETS.map((k) => `<button data-preset="${k}">${ABOUT[k][0]}</button>`).join('')}</div></div>
  <div class="row" id="steerrow"><span>Pro steering</span><div class="seg"><button data-steer="touch">Touch</button><button data-steer="tilt">Tilt</button></div></div>
  <label class="row"><span>Sensitivity<small id="vsens"></small></span><input type="range" id="sens" min="10" max="100"></label>
  <label class="row"><span>Dead zone<small id="vdead"></small></span><input type="range" id="dead" min="0" max="20"></label>
  <div class="row"><span>Tilt centre<small>Hold the phone straight, then set</small></span><button id="calib" class="btn">Set centre</button></div>
  <div class="row"><span>Hands<small>Which hand brakes and boosts</small></span><div class="seg"><button data-swap="0">Right</button><button data-swap="1">Left</button></div></div>
  <div class="row" id="haprow"><span>Vibration</span><div class="seg"><button data-hap="1">On</button><button data-hap="0">Off</button></div></div>
  <div class="row"><span>Phone picture<small id="picstat">Off</small></span></div>
  <div class="row"><span>Full screen</span><button id="fs" class="btn">Toggle</button></div>
  <div class="row"><span>Leave this seat</span><button id="leave" class="btn warn">Disconnect</button></div></div></section>
<div id="lost" hidden><b>Reconnecting</b><span>Your seat is held. Keep this page open.</span></div>
<div id="rotate"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.600"><rect x="20" y="8" width="24" height="44" rx="3" opacity=".35"/><rect x="8" y="24" width="46" height="24" rx="3"/></svg><b>Turn your phone sideways</b></div>`;

const input = { seq: 0, time: 0, rtt: 0, steer: 0, throttle: 0, brake: 0, held: 0, frames: 0, counts: new Uint8Array(COUNTERS.length) };
let entered = false, mode = -1, seat = 0, tilt = 0, tiltSeen = 0, touchSteer = 0, wake = null, info = {};
const can = 'vibrate' in navigator; if (!can) $('#haprow').hidden = true;
const pad = (window.__pad = { video: null }); const buzz = (p) => { if (cfg.haptic && can && entered) navigator.vibrate(p); };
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
/** What the game needs to know about this phone. Pixels are always given for landscape. */
function report() { if (link.state !== 'on') return; const k = Math.min(3, devicePixelRatio || 1), a = Math.round(innerWidth * k), b = Math.round(innerHeight * k); link.sendInfo({ tilt: steering() === 'tilt', preset: cfg.preset, w: Math.max(a, b), h: Math.min(a, b) }); }
let sizeT = 0; addEventListener('resize', () => { clearTimeout(sizeT); sizeT = setTimeout(report, 300); });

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
  show('#drive', live && entered && !menu); show('#menu', live && entered && menu); show('#bar', live && entered);
  show('#lost', live && link.state !== 'on'); if (!live) show('#sheet', false);
  if (menu) release(); else if (live && entered) firstTime();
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
  let id = null; const end = (e) => { if (id === null || (e && e.pointerId !== id)) return; id = null; el.classList.remove('on'); onEnd(e); };
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); if (id !== null) return; id = e.pointerId; el.setPointerCapture(id); el.classList.add('on'); onMove(e, true); });
  el.addEventListener('pointermove', (e) => { if (e.pointerId === id) onMove(e, false); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, end); el._release = () => end();
}
function pedal(el, key) {
  const fill = $('.fill', el); let r = null; const set = (v) => { input[key] = v; fill.style.transform = `scaleY(${v.toFixed(3)})`; };
  zone(el, (e, first) => { if (first) { r = el.getBoundingClientRect(); buzz(8); } if (cfg.preset !== 'pro') return set(1); set(Math.max(0.12, Math.min(1, (r.bottom - e.clientY - r.height * 0.06) / (r.height * 0.62)))); }, () => set(0)); // the top third is always 100 %
}
pedal($('#brake'), 'brake'); pedal($('#throttle'), 'throttle');
{ const el = $('#lanes'); let x0 = 0, done = false; const go = (d) => { done = true; buzz(18); input.counts[COUNT[d < 0 ? 'laneL' : 'laneR']]++; }; zone(el, (e, first) => { if (first) { x0 = e.clientX; done = false; } else if (!done && Math.abs(e.clientX - x0) > 26) go(e.clientX - x0); }, (e) => { if (!done && e?.type === 'pointerup') { const r = el.getBoundingClientRect(), f = (e.clientX - r.left) / r.width; if (f < 0.4) go(-1); else if (f > 0.6) go(1); } }); } // swipe, or tap an arrow
{ const el = $('#steer'); let x0 = 0, w = 1; zone(el, (e, first) => { if (first) { const r = el.getBoundingClientRect(); w = r.width; const c = r.left + w / 2; x0 = e.clientX + (c - e.clientX) * 0.15; buzz(6); } touchSteer = (e.clientX - x0) / (w * 0.5); }, () => { touchSteer = 0; }); } // centre floats to where the thumb lands
function release() { for (const z of $$('.zone')) z._release?.(); for (const b of $$('[data-hold]')) b._release(); input.held = 0; touchSteer = 0; }

/* ---------- tilt ---------- */
const angle = () => screen.orientation?.angle ?? ((window.orientation || 0) + 360) % 360;
const onTilt = (e) => { if (e.beta === null || e.gamma === null) return; tilt = tiltAngle(e.beta, e.gamma, angle()); tiltSeen = performance.now(); };
async function setSteer(m) {
  if (m === 'tilt') {
    if (!tiltPossible) { note('Tilt needs a secure page. Start the game server with --https and scan again.'); m = 'touch'; }
    else { try { if (DeviceOrientationEvent.requestPermission && (await DeviceOrientationEvent.requestPermission()) !== 'granted') { note('Motion access was declined, so steering stays on touch.'); m = 'touch'; } } catch { m = 'touch'; } }
    if (m === 'tilt') { removeEventListener('deviceorientation', onTilt); addEventListener('deviceorientation', onTilt); setTimeout(() => { if (steering() === 'tilt' && !tiltSeen) { note('No motion sensor data arrived. Steering is back on touch.'); cfg.steer = 'touch'; if (cfg.preset === 'tilt') cfg.preset = 'touch'; save(); paint(); report(); } }, 1500); }
  }
  if (cfg.preset === 'pro') cfg.steer = m; save(); paint(); report(); return m;
}
async function setPreset(k) {
  if (k === 'tilt' && !tiltPossible) { note('Tilt needs a secure page. Start the game server with --https and scan again.'); return false; }
  release(); const was = cfg.preset; cfg.preset = k; if (steering() === 'tilt' && (await setSteer('tilt')) !== 'tilt' && k === 'tilt') cfg.preset = was === 'tilt' ? 'touch' : was;
  input.throttle = input.brake = 0; save(); paint(); report(); if (entered && mode === MODE.race) firstTime(); return cfg.preset === k;
}
let noteT = 0; function note(t) { const f = $('#flag'); $('#gatestate').textContent = t; f.textContent = t; f.className = 'note show'; clearTimeout(noteT); noteT = setTimeout(() => { f.className = ''; }, 3500); }

/* ---------- dash ---------- */
const last = {}, put = (id, v) => { if (last[id] !== v) { last[id] = v; $(id).textContent = v; } }, cls = (el, c, on) => { const k = c + el.id; if (last[k] !== on) { last[k] = on; el.classList.toggle(c, on); } };
const lights = $$('#lights i'), fmt = (t) => { const m = Math.floor(t / 60), s = (t - m * 60).toFixed(3); return `${m}:${s.padStart(6, '0')}`; };
let joinedAt = 0; const noLink = () => link.via !== 'rtc' && performance.now() - joinedAt > 5000;
function gateText() { $('#gateview').textContent = !(view & VIEW.individual) ? 'Shared view: watch the PC screen and drive from here.' : noLink() ? 'Individual view needs a direct connection, which this network does not allow. Your view stays on the PC.' : 'Individual view: your own camera appears on this phone in the race.'; }
function viewed() {
  const ind = !!(view & VIEW.individual), on = ind && !!(view & VIEW.streaming); for (const b of [$('#stream'), $('#mstream')]) { b.classList.toggle('open', on); b.classList.toggle('dis', !ind); b.setAttribute('aria-checked', on); } $('#mstream small').textContent = !ind ? 'Needs Individual view' : on ? 'On: the PC shows the broadcast' : 'Off: the PC shows your view';
  gateText(); $('#reset').classList.toggle('need', !!(view & VIEW.stuck));
}
let lit = -1, hits = -1, rumT = 0;
function telemetry(t) {
  if (t.mode !== mode) { mode = t.mode; layout(); } if (t.view !== view) { view = t.view; viewed(); } picture();
  if (mode === MODE.race) {
    const grid = t.lights > 0, n = grid ? Math.round((t.lights / 5) * 14) : Math.round(t.revs * 14), key = n + (grid ? 100 : 0); if (key !== lit) { lit = key; lights.forEach((l, i) => l.classList.toggle('on', i < n)); $('#lights').className = `lights${grid ? ' grid' : ''}${!grid && t.revs > 0.965 ? ' cut' : ''}`; }
    put('#dgear', t.gear > 0 ? t.gear : t.gear < 0 ? 'R' : 'N'); put('#dspd', t.speed); put('#dunit', t.flags & FLAG.mph ? 'mph' : 'km/h'); put('#dpos', t.position || '-'); put('#dtot', t.total ? `/${t.total}` : ''); put('#dlap', `Lap ${t.lap}/${t.laps}`); put('#dgap', t.lastLap ? `Last ${fmt(t.lastLap)}` : t.gap ? `Ahead ${Math.abs(t.gap).toFixed(1)}s` : '');
    const drs = $('#drs'), b = $('#boost'); cls(drs, 'ready', !!(t.flags & FLAG.drsAvail)); cls(drs, 'open', !!(t.flags & FLAG.drsOpen)); cls(b, 'open', !!(t.flags & FLAG.boost)); cls($('#auto'), 'open', !!(t.flags & FLAG.auto));
    const e = t.ers.toFixed(2); if (last.ers !== e) { last.ers = e; $('#boost').style.setProperty('--e', e); }
    if (last.lane !== t.lane) { last.lane = t.lane; for (const l of $$('.ln')) l.classList.toggle('on', +l.dataset.l === t.lane); } const av = !!(t.flags & FLAG.drsAvail); if (av && !last.av) buzz([14, 50, 14]); last.av = av;
    const f = t.flags & FLAG.wrongWay ? 'Wrong way' : t.flags & FLAG.yellow ? 'Yellow flag' : ''; if (last.flag !== f) { last.flag = f; const el = $('#dflag'); if (f) el.textContent = f; el.className = f ? (f[0] === 'W' ? 'show wrong' : 'show') : ''; }
  }
  const now = performance.now(); if (hits >= 0 && t.hit !== hits) { buzz(110); rumT = now + 140; } hits = t.hit;
  if (t.rumble > 0.1 && now > rumT) { rumT = now + 90; buzz(Math.round(10 + t.rumble * 55)); } // short pulses: phones only offer on/off
}
/* ---------- 60 Hz send loop ---------- */
const buf = new ArrayBuffer(INPUT_SIZE), arm = $('#steer .arm'), litArc = $('#steer .lit'), bar = $('.wheelbar .fill'); let shown = 9;
setInterval(() => {
  if (link.seat < 0 || document.hidden) return; const tl = steering() === 'tilt', lock = tl ? 58 - cfg.sens * 0.42 : 1.25 - cfg.sens * 0.0085;
  input.steer = !entered || mode !== MODE.race ? 0 : cfg.preset === 'easy' ? 0 : shape(tl ? tilt - cfg.centre : touchSteer, lock, cfg.dead / 100);
  input.held = (input.held & ~(HELD.gas | HELD.easy)) | (!entered || mode !== MODE.race ? 0 : cfg.preset === 'easy' ? HELD.easy : cfg.preset === 'pro' ? 0 : HELD.gas);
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
  document.body.dataset.steer = steering(); document.body.dataset.preset = cfg.preset; document.body.classList.toggle('arcade', cfg.preset !== 'pro'); $('#chip').textContent = ABOUT[cfg.preset][0]; $('#aboutp').textContent = ABOUT[cfg.preset][1]; $('#steerrow').hidden = cfg.preset !== 'pro'; for (const b of $$('[data-preset]')) b.classList.toggle('sel', b.dataset.preset === cfg.preset); document.body.classList.toggle('swap', cfg.swapPedals);
  for (const b of $$('.seg [data-steer]')) b.classList.toggle('sel', b.dataset.steer === cfg.steer); for (const b of $$('[data-swap]')) b.classList.toggle('sel', !!+b.dataset.swap === cfg.swapPedals); for (const b of $$('[data-hap]')) b.classList.toggle('sel', !!+b.dataset.hap === cfg.haptic);
  $('#sens').value = cfg.sens; $('#dead').value = cfg.dead; $('#vsens').textContent = steering() === 'tilt' ? `Full lock at ${Math.round(58 - cfg.sens * 0.42)}°` : `${cfg.sens} %`; $('#vdead').textContent = `${cfg.dead} %`;
  if (!tiltPossible) { $('#tiltnote').textContent = 'Needs the --https server option'; $$('button[data-steer=tilt], [data-preset=tilt]').forEach((b) => b.classList.add('na')); }
}
for (const b of $$('.mode')) b.addEventListener('click', async () => { if (b.dataset.preset === 'tilt' && !tiltPossible) return setPreset('tilt'); fullscreen(true); if (!(await setPreset(b.dataset.preset))) return; entered = true; pic.play().catch(() => {}); keepAwake(); buzz(20); layout(); });
for (const b of $$('.seg [data-preset]')) b.addEventListener('click', () => setPreset(b.dataset.preset));
for (const b of [$('#stream'), $('#mstream')]) b.addEventListener('pointerdown', () => { if (!(view & VIEW.individual)) note('Streaming View needs Individual view. This game is in Shared view.'); });
$('#chip').addEventListener('click', async () => { const L = PRESETS.filter((k) => k !== 'tilt' || tiltPossible); await setPreset(L[(L.indexOf(cfg.preset) + 1) % L.length]); buzz(15); });
for (const b of $$('.seg [data-steer]')) b.addEventListener('click', () => setSteer(b.dataset.steer));
for (const b of $$('[data-swap]')) b.addEventListener('click', () => { cfg.swapPedals = !!+b.dataset.swap; save(); paint(); }); for (const b of $$('[data-hap]')) b.addEventListener('click', () => { cfg.haptic = !!+b.dataset.hap; save(); paint(); buzz(30); });
for (const k of ['sens', 'dead']) $(`#${k}`).addEventListener('input', (e) => { cfg[k] = +e.target.value; save(); paint(); });
$('#calib').addEventListener('click', () => { cfg.centre = Math.max(-25, Math.min(25, tilt)); save(); $('#calib').textContent = `Centre set (${cfg.centre.toFixed(0)}°)`; setTimeout(() => { $('#calib').textContent = 'Set centre'; }, 1600); });
$('#cfgbtn').addEventListener('click', () => { release(); show('#sheet', true); }); $('#sheetclose').addEventListener('click', () => show('#sheet', false)); $('#fs').addEventListener('click', () => fullscreen(false));
$('#leave').addEventListener('click', () => { link.leave(); link.seat = -1; entered = false; mode = -1; history.replaceState(null, '', location.pathname); $('#joinmsg').textContent = 'You left the game. Enter a code to join again.'; layout(); });
$('#codeform').addEventListener('submit', (e) => { e.preventDefault(); const c = $('#code').value.toUpperCase().replace(/[^A-Z0-9]/g, ''); $('#code').value = c; if (c.length === 6) link.join(c); else { $('#joinmsg').textContent = 'The code has six characters.'; $('#joinmsg').className = 'err'; } });
$('#code').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
paint(); viewed(); layout();
const code = /^[A-Za-z0-9]{6}$/.test(hashCode) ? hashCode.toUpperCase() : link.saved?.code; if (code) { $('#code').value = code; link.join(code); }
Object.assign(pad, { link, input, cfg, setPreset });
Object.defineProperties(pad, { mode: { get: () => mode }, tilt: { get: () => tilt }, view: { get: () => view }, picOn: { get: () => picOn } });
