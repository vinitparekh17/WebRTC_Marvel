// What the phone page is made of: words, drawings and markup. No behaviour here.
import { MARK, WORDMARK, ICON } from '../ui/brand.js';
export const PRESETS = ['easy', 'tilt', 'touch', 'pro'], KEYS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ABOUT = { easy: ['Easy', 'The car steers itself. Boost, brake and change lanes to gain speed.'], tilt: ['Tilt', 'Turn the phone like a wheel. The throttle is automatic.'], touch: ['Touch', 'Steer with your left thumb. The throttle is automatic.'], pro: ['Pro', 'Your own throttle, brake, gears and DRS.'] };
export const FIRST = { easy: 'Swipe the left side to change lane. Hold Brake or Boost on the right.', tilt: 'Turn the phone like a wheel. Hold the left half to brake, the right half to boost.', touch: 'Slide your left thumb to steer. Hold Brake or Boost on the right.', pro: 'Left thumb steers. Right thumb works the throttle and brake.' };
// Preset drawings: a phone seen from the front, with what each hand does on it.
const P0 = '<rect x="6" y="9" width="108" height="52" rx="5" fill="#0a1319" stroke="currentColor" stroke-width="2.4"/>', ART = {
  easy: `${P0}<path d="M52 16h16l20 38H32z" fill="#21343f"/><path d="M57.500 16 48 54M62.500 16 72 54" stroke="#0a1319" stroke-width="2"/><path d="M53 36h14l3.500 12h-21z" fill="#35c6d6"/><path d="m26 28-9 7 9 7M94 28l9 7-9 7" fill="none" stroke="#35c6d6" stroke-width="3.400"/>`,
  tilt: `<g transform="translate(8 5) scale(.86) rotate(-13 60 35)">${P0}<path d="M12 30h34L36 56H12z" fill="#f0442f"/><path d="M108 30H74l10 26h24z" fill="#35c6d6"/></g><path d="M18 66c12 4 24 5 36 3" fill="none" stroke="#ffc04a" stroke-width="3"/><path d="m16 72-4-9 10-1z" fill="#ffc04a"/>`,
  touch: `${P0}<path d="M16 42a26 26 0 0 1 38 0" fill="none" stroke="#21343f" stroke-width="5"/><circle cx="41" cy="36" r="7.500" fill="#f5efe4"/><path d="M68 40h17l-5 16H68z" fill="#f0442f"/><path d="M108 24H92L84 56h24z" fill="#35c6d6"/>`,
  pro: `${P0}<path d="M12 15h20v9H12zM88 15h20v9H88z" fill="#21343f"/><circle cx="28" cy="42" r="10" fill="none" stroke="#f5efe4" stroke-width="3.400"/><path d="M45 46h13v10H45zM61 46h10v10H61z" fill="#ffc04a"/><path d="M77 30h12v26H77z" fill="#f0442f"/><path d="M94 30h14v26H94z" fill="#35c6d6"/>` };
const art = (k) => `<svg viewBox="0 0 120 74" aria-hidden="true">${ART[k]}</svg>`;

const segs = Array.from({ length: 14 }, (_, i) => `<i class="${i < 6 ? 'a' : i < 11 ? 'b' : 'c'}"></i>`).join('');
// Steering dial: a shallow arc with the thumb marker riding on it. Geometry in a 300 x 150 box, centre of the arc far below.
export const ARC = 44; const RAD = 180, dial = () => { let t = ''; for (let i = -10; i <= 10; i++) { const a = (i / 10) * ARC * Math.PI / 180, r0 = RAD - (i % 5 ? 21 : 26), r1 = RAD - 14, p = (r) => `${(150 + Math.sin(a) * r).toFixed(1)} ${(RAD + 34 - Math.cos(a) * r).toFixed(1)}`; t += `M${p(r0)}L${p(r1)}`; } const e = (s) => `${(150 + s * Math.sin(ARC * Math.PI / 180) * RAD).toFixed(1)} ${(RAD + 34 - Math.cos(ARC * Math.PI / 180) * RAD).toFixed(1)}`; return `<svg class="dial" viewBox="0 0 300 150"><path class="ticks" d="${t}"/><path class="arc" d="M${e(-1)}A${RAD} ${RAD} 0 0 1 ${e(1)}"/><path class="lit" pathLength="2" d="M${e(-1)}A${RAD} ${RAD} 0 0 1 ${e(1)}"/></svg>`; };
const seg = (k) => `<div class="seg" data-opt="${k}"><button data-v="1">On</button><button data-v="0">Off</button></div>`;
const slider = (k, name, min, max) => `<div class="row"><span>${name}<small id="v${k}"></small></span><div class="slide" id="${k}" data-min="${min}" data-max="${max}" role="slider" aria-label="${name}"><i></i><b></b></div></div>`;
export const html = `
<video id="pic" muted playsinline autoplay disablepictureinpicture></video>
<section id="join" class="panel" hidden>
  <div class="joinside"><div class="brand">${MARK}${WORDMARK}</div>
    <form id="codeform"><label for="code">Room code</label><input id="code" maxlength="6" autocomplete="off" autocorrect="off" spellcheck="false" inputmode="none" placeholder="&middot; &middot; &middot; &middot; &middot; &middot;"><button class="primary">Connect</button></form>
    <p id="joinmsg" role="status">The code is on the Controllers screen of the game.</p></div>
  <div id="keys">${[...KEYS].map((k) => `<button data-key="${k}">${k}</button>`).join('')}<button data-key="" aria-label="Delete">${ICON.left}</button></div>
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
  <div id="mid"><div id="lean"><div class="wheelbar"><i class="fill"></i><i class="tick"></i></div><button id="centre" aria-label="Set the phone straight ahead here">${ICON.centre}</button></div><button id="boost" class="act" data-press="boost" data-hold="boost"><i class="plate"><i class="ers"></i></i><i class="gauge"><i></i></i><span>Boost</span></button><button id="drs" class="act" data-press="drs" data-hold="drs"><span>DRS</span></button>
    <nav id="tools"><button id="stream" data-press="stream" role="switch" aria-label="Streaming View">${ICON.live}<span>Streaming<br>View</span><i class="sw"><i></i></i></button><button data-hold="reset" id="reset" aria-label="Hold to reset the car">${ICON.reset}</button><button data-press="auto" id="auto" aria-label="Auto drive">${ICON.auto}</button><button data-press="camera" id="cam" aria-label="Change camera">${ICON.camera}</button><button data-hold="look" id="look" aria-label="Look back">${ICON.look}</button><button data-press="pause" id="pause" aria-label="Pause">${ICON.pause}</button></nav></div>
  <div id="lanes" class="zone" aria-label="Lane"><svg viewBox="0 0 300 170"><g><path class="ln" data-l="-1" d="M118 20h18L96 150H22z"/><path class="ln" data-l="0" d="M141 20h18l38 130h-94z"/><path class="ln" data-l="1" d="M164 20h18l96 130h-74z"/></g><path class="ar" d="m34 62-22 20 22 20M266 62l22 20-22 20"/></svg><span>Swipe to change lane</span></div>
  <div id="brake" class="pedal zone" aria-label="Brake"><i class="plate"><i class="fill"></i></i><i class="gauge"><i></i></i><span>Brake</span></div>
  <div id="throttle" class="pedal zone" aria-label="Throttle"><i class="fill"></i><i class="gauge"><i></i></i><span>Throttle</span></div>
  <div id="nopic"></div>
</section>
<div id="edge" aria-hidden="true"><i class="l"></i><i class="r"></i><b></b></div>
<div id="say" role="status"></div>
<div id="flag" role="status"></div>
<section id="menu" hidden>
  <div class="dpad"><button data-press="up" aria-label="Up">${ICON.up}</button><button data-press="left" aria-label="Left">${ICON.left}</button><button data-press="right" aria-label="Right">${ICON.right}</button><button data-press="down" aria-label="Down">${ICON.down}</button><i></i></div>
  <div class="who">${MARK}<b id="mseat"></b><span id="mname">Move through the menus from here</span><button id="quick" role="switch">${ICON.buzz}<span></span><i class="sw"><i></i></i></button></div>
  <div class="oks"><div class="two"><button data-press="back" class="bk">Back</button><button id="mstream" data-press="stream" role="switch">${ICON.live}<span>Streaming View<small></small></span></button></div><button data-press="ok" class="ok">Select</button></div>
</section>
<footer id="bar" hidden><span id="link"><i></i><b></b></span><button id="chip" aria-label="Next control preset"></button><button id="cfgbtn" aria-label="Controller settings">${ICON.gear}</button></footer>
<section id="sheet" class="panel" hidden><header><nav class="tabs" role="tablist">${[['controls', 'Controls'], ['steering', 'Steering'], ['feel', 'Feel'], ['phone', 'Phone']].map(([k, n]) => `<button role="tab" data-tab="${k}">${n}</button>`).join('')}</nav><button id="sheetclose">Done</button></header>
  <div class="opts" data-page="controls">
    <div class="row wide"><span>Preset<small id="aboutp"></small></span><div class="seg">${PRESETS.map((k) => `<button data-preset="${k}">${ABOUT[k][0]}</button>`).join('')}</div></div>
    <div class="row"><span>Motion steering<small id="motionnote"></small></span>${seg('motion')}</div>
    <div class="row"><span>Brake help<small>Brakes for corners. Your own braking is quicker</small></span>${seg('help')}</div>
    <div class="row"><span>Hands<small>Which hand brakes and boosts</small></span><div class="seg"><button data-swap="0">Right</button><button data-swap="1">Left</button></div></div>
  </div>
  <div class="opts steer" data-page="steering">
    <div id="preview"><svg viewBox="-110 -66 220 132" aria-hidden="true"><path class="guide" d="M-98 0h24M74 0h24"/><g id="ghost"><rect x="-68" y="-34" width="136" height="68" rx="8"/><path d="M-38 24 -9-16H9L38 24"/><path d="M0-16v8M0-1v9M0 15v9"/></g></svg>
      <div class="scale"><i class="dz"></i><i class="out"></i></div><p id="sensor" role="status"></p><div class="two"><button id="allow" class="btn hot">Turn on motion</button><button id="calib" class="btn">Set centre</button></div></div>
    <div class="col">${slider('sens', 'Sensitivity', 0, 100)}${slider('dead', 'Dead zone', 0, 20)}${slider('curve', 'Steering curve', 0, 100)}<div class="row"><span>Centre at the start<small>Takes the way you hold it as straight ahead</small></span>${seg('autoc')}</div></div>
  </div>
  <div class="opts" data-page="feel">
    <div class="row"><span>Vibration<small id="hapnote">Kerbs, contact, gears, braking and more</small></span>${seg('haptic')}</div>
    <div class="row"><span>Strength</span><div class="seg"><button data-power="0">Light</button><button data-power="1">Medium</button><button data-power="2">Strong</button></div></div>
    <div class="row"><span>Screen-edge pulses<small>The same events as light at the edges</small></span>${seg('edges')}</div>
    <div class="row wide"><span>Try it<small>Plays one example of each</small></span><div class="tests">${[['hit', 'Contact'], ['kerb', 'Kerb'], ['gravel', 'Gravel'], ['lock', 'Locking'], ['up', 'Gear'], ['boost', 'Boost']].map(([k, n]) => `<button class="btn" data-test="${k}">${n}</button>`).join('')}</div></div>
  </div>
  <div class="opts" data-page="phone">
    <div class="row wide"><span>Phone picture<small id="picstat">Off</small></span></div>
    <div class="row wide"><span>Screen<small id="lockstat"></small></span><button id="fs" class="btn">Full screen</button></div>
    <div class="row wide"><span>Connection<small id="linkstat"></small></span><button id="leave" class="btn warn">Leave this seat</button></div>
  </div></section>
<div id="lost" hidden><b>Reconnecting</b><span>Your seat is held. Keep this page open.</span></div>`;
