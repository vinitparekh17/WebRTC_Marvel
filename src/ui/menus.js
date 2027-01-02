// All menu screens. Each factory returns {el, focus?, nav?(e), tick?(dt), enter?, leave?, hints?}.
import { h, lapTime, visible, onColor } from './dom.js'; import { MARK, WORDMARK, ICON } from './brand.js'; import { trackSvg, trackShape } from './trackmap.js'; import { btn, stepper, toggle, slider, qrSvg } from './widgets.js'; import { viewingPanel } from './viewing.js'; import { CREDITS, LICENCES } from './credits.js';

const CIRCUIT = 'Costa Halcyon';
export const LEVELS = [[0.1, 'Beginner', 'Opponents lap in about 1:35, and wait if you are slower. For a first race.'], [0.35, 'Casual', 'Laps of about 1:26. They brake early and leave you room.'], [0.6, 'Club', 'Laps of about 1:23. Clean laps are enough to win.'], [0.8, 'Pro', 'Laps of about 1:20. Quick to attack: you need the racing line, boost and DRS.'], [1, 'Elite', 'Laps of about 1:17, near the limit of the car all the way round.']];
/** Brake help follows the difficulty until the player has switched it: on at Beginner, off above. */
export const brakeOn = (prefs, p) => prefs.assists[p].brake ?? prefs.level <= LEVELS[0][0];
const BRAKE_NOTE = 'Slows the car enough for each corner. On at Beginner unless you change it. Good drivers are quicker without it. Phones have their own switch.';
const ASSISTS = [['abs', 'Anti-lock brakes'], ['tc', 'Traction control'], ['steer', 'Steering help'], ['autoGear', 'Automatic gears'], ['lift', 'Ease off for corners'], ['brake', 'Brake help'], ['line', 'Racing line']];
const MODES = { single: 'Single race', versus: 'Two players', auto: 'Auto drive' };
const head = (title, sub) => h('header.top', null, h('h1', null, title), sub ? h('p', null, sub) : null);

export function createMenus(ui) {
  const { game, prefs, save, track, input, TEAMS, DRIVERS } = ui, seat = (i) => ['var(--orange)', 'var(--teal)'][i];
  const S = {};

  S.main = () => {
    const note = h('p.note'), item = (label, text, ok, id) => { const b = btn(label, ok, { cls: 'big', id, note: text }); return b; };
    const go = (mode) => () => { prefs.mode = mode; save(); input.setPlayers(mode === 'versus' ? 2 : 1); ui.open('drivers'); };
    const cam = h('b'), camTeam = h('span'), onair = h('div.onair', null, h('i'), h('div', null, cam, camTeam)); let shown = null;
    return {
      el: h('div.screen.main.scrim', null, h('div.logo', { svg: MARK + WORDMARK }), h('nav.list', null,
        item('Single race', 'You against up to eleven AI drivers.', go('single'), 'm-single'), item('Two players', 'Race a friend on this screen, or each on your own phone.', go('versus'), 'm-versus'), item('Auto drive', 'An AI takes your car. Watch, or take the wheel whenever you like.', go('auto'), 'm-auto'), item('Controllers', 'Pair up to two phones by scanning a code.', () => ui.open('controllers'), 'm-pads'), item('Settings', 'Picture, sound, units and camera.', () => ui.open('settings'), 'm-settings'), item('Credits', 'The artists and recordists whose work is in the game.', () => ui.open('credits'), 'm-credits')), note, onair),
      onFocus: (el) => { note.textContent = el._note || ''; },
      tick() { const c = game.views[0]?.car; if (c && c !== shown && c.team) { shown = c; cam.textContent = c.driver.name; camTeam.textContent = c.team.name; onair.style.setProperty('--team', visible(c.team)); onair.classList.add('show'); } },
      enter() { input.setPlayers(1); }, hints: ['ok'],
    };
  };

  S.drivers = () => {
    const two = prefs.mode === 'versus', n = two ? 2 : 1, cur = Array.from({ length: n }, (_, i) => prefs.drivers[i] ?? i * 2), ready = Array(n).fill(false); if (two && cur[0] === cur[1]) cur[1] = (cur[0] + 2) % DRIVERS.length;
    const cells = DRIVERS.map((d, i) => { const t = TEAMS[d.team], b = h('button.dcell', { 'data-f': '', id: 'd' + i, style: { '--team': visible(t) }, tabIndex: -1, onclick: () => { const p = ready[0] && two ? 1 : 0; if (taken(i, p)) return; move(p, i); confirm(p); } }, h('i'), h('b', null, d.number), h('span', null, d.name)); b.addEventListener('pointermove', () => { const p = ready[0] && two ? 1 : 0; if (!ready[p] && cur[p] !== i && !taken(i, p)) move(p, i); }); return b; });
    const teams = TEAMS.map((t, k) => h('div.trowsel', null, h('h3', null, t.name), h('div.pair', null, cells.filter((_, i) => DRIVERS[i].team === k))));
    const how = (p) => { const l = input.devicesOf(p); return l[0].startsWith('Keyboard') ? (l[0].includes('arrows') ? 'Arrow keys, Enter to lock in' : 'W A S D, Space to lock in') : `${l[0]}, ${l[0] === 'Gamepad' ? 'A' : 'Select'} to lock in`; };
    const plates = cur.map((_, p) => h('div.plate', { style: { '--me': seat(p) } })), taken = (i, p) => two && cur[1 - p] === i && ready[1 - p]; let pend = 0;
    function paint() {
      cells.forEach((c, i) => { c.className = 'dcell' + cur.map((d, p) => (d === i ? ` c${p}${ready[p] ? ' r' + p : ''}` : '')).join(''); });
      cur.forEach((d, p) => { const D = DRIVERS[d], t = TEAMS[D.team], c = visible(t); plates[p].replaceChildren(h('b.no', { style: { background: c, color: onColor(c) } }, D.number), h('div', null, two ? h('em', null, `Player ${p + 1}${ready[p] ? ', ready' : ''}`) : null, h('strong', null, D.name), h('span', null, t.name)), two ? h('small', null, how(p)) : ''); plates[p].classList.toggle('ready', ready[p]); });
    }
    const preview = () => { pend = 0; cur.forEach((d, p) => ui.showroom.set(p, d)); };
    function move(p, i) { cur[p] = i; pend = performance.now() + 140; paint(); ui.sound('move'); }
    function step(p, dir) { // two columns, six team rows; skips a driver the other player has locked in
      let i = cur[p]; const col = i % 2, row = i >> 1; if (dir === 'left' || dir === 'right') i = row * 2 + (dir === 'right' ? 1 : 0); else i = ((row + (dir === 'down' ? 1 : 5)) % 6) * 2 + col; if (taken(i, p)) i = (i ^ 1); if (i !== cur[p]) move(p, i);
    }
    function confirm(p) { if (ready[p]) return; if (taken(cur[p], p)) return ui.sound('deny'); ready[p] = true; ui.sound('ok'); if (two && !ready[1 - p] && cur[1 - p] === cur[p]) step(1 - p, cur[p] % 2 ? 'left' : 'right'); paint(); if (ready.every(Boolean)) { prefs.drivers = [cur[0], cur[1] ?? prefs.drivers[1]]; save(); setTimeout(() => ui.isTop(self) && ui.open('setup'), 260); } }
    const self = {
      el: h('div.screen.drivers.scrim', null, head(two ? 'Choose your drivers' : 'Choose your driver', MODES[prefs.mode]), h('div.teams', null, teams), h('div.plates' + (two ? '.two' : ''), null, plates)),
      nav(e) { let p = two ? e.player : 0; if (two && ready[p] && !ready[1 - p] && e.action !== 'back' && input.players[1 - p].device === e.source && e.source !== 'keyboard') p = 1 - p; if (e.action === 'ok') confirm(p); else if (e.action === 'back') { const q = two ? [p, 1 - p].find((k) => ready[k]) : undefined; if (q === undefined) ui.back(); else { ready[q] = false; paint(); ui.sound('back'); } } else if (!ready[p]) step(p, e.action); return true; },
      enter() { ready.fill(false); input.setPlayers(n); ui.showroom.open(two); preview(); paint(); }, leave() { ui.showroom.close(); }, tick(dt) { if (pend && performance.now() > pend) preview(); ui.showroom.tick(dt); }, hints: two ? ['back'] : ['ok', 'back'],
    };
    paint(); return self;
  };

  S.setup = () => {
    const mode = prefs.mode, two = mode === 'versus', n = two ? 2 : 1, maxB = DRIVERS.length - n, shape = trackShape(track, 100, 60);
    const o = (k) => [() => prefs[k], (v) => { prefs[k] = v; save(); }], note = h('p.note'), view = viewingPanel(ui, { players: n }), start = btn('Start race', () => ui.launch(), { cls: 'go', id: 'start' });
    const assistPaint = [], isOn = (p, k) => (k === 'brake' ? brakeOn(prefs, p) : prefs.assists[p][k]), level = stepper('Difficulty', LEVELS, () => prefs.level, (v) => { prefs.level = v; save(); assistPaint.forEach((f) => f()); level._note = LEVELS.find((l) => l[0] === v)[2]; note.textContent = level._note; }, { note: LEVELS.find((l) => l[0] === prefs.level)?.[2] });
    const race = [stepper('Laps', [1, 2, 3, 5, 8, 12, 20].map((v) => [v, String(v)]), ...o('laps'), { note: `One lap is ${(track.length / 1000).toFixed(2)} km.` }), stepper('Opponents', Array.from({ length: maxB + 1 }, (_, i) => [i, i ? String(i) : 'None']), () => Math.min(prefs.bots, maxB), o('bots')[1], { note: 'Cars driven by the AI.' }), level, stepper('Grid position', [['front', 'Front row'], ['mid', 'Midfield'], ['back', 'Last row']], ...o('grid'), { note: 'Where you start.' })];
    const assistTable = h('div.assists', null, two ? h('div.ahead', null, h('span'), h('b', { style: { color: seat(0) } }, 'P1'), h('b', { style: { color: seat(1) } }, 'P2')) : null, ASSISTS.map(([k, label]) => {
      if (!two) { const row = toggle(label, () => isOn(0, k), (v) => { prefs.assists[0][k] = v; save(); }, k === 'brake' ? { note: BRAKE_NOTE } : undefined); if (k === 'brake') assistPaint.push(row._paint); return row; }
      return h('div.arow', null, h('span', null, label), [0, 1].map((p) => { const b = btn('', () => { prefs.assists[p][k] = !isOn(p, k); save(); paint(); }, { cls: 'tg' }), paint = () => { b.textContent = isOn(p, k) ? 'On' : 'Off'; b.classList.toggle('yes', isOn(p, k)); b.setAttribute('aria-label', `${label}, player ${p + 1}`); }; b.style.setProperty('--me', seat(p)); paint(); if (k === 'brake') { assistPaint.push(paint); b._note = BRAKE_NOTE; } return b; }));
    }));
    return {
      el: h('div.screen.setup.solid', null, head('Race setup', MODES[mode]), h('section.col', null, h('h2', null, 'Race'), race), h('section.col', null, h('h2', null, mode === 'auto' ? 'Assists when you take over' : 'Driving assists'), assistTable), h('section.col.vcol', null, h('h2', null, 'Viewing'), view.el), h('div.circuit', null, h('div', { svg: trackSvg(track, 300, 164) }), h('div', null, h('h2', null, CIRCUIT), h('p', null, `${(track.length / 1000).toFixed(2)} km, ${shape.turns} corners, ${Math.round(shape.climb)} m of climb`))), h('div.foot', null, start, note)),
      focus: start, onFocus: (el) => { note.textContent = el._note || ''; }, tick: view.paint, hints: ['ok', 'back', 'lr'],
    };
  };

  S.controllers = () => {
    let which = 0, sig = '', plain = false; const body = h('div.pair'), view = viewingPanel(ui, { players: 2, compact: true }), PRE = { easy: 'Easy', tilt: 'Tilt', touch: 'Touch', pro: 'Pro' };
    function seatCard(i) {
      const s = input.phones.seats[i], on = s.state === 'on', p = input.seatPlayer(i), live = h('i.steerdot'), thr = h('i'), brk = h('i'), lat = h('span.lat'); s._ui = { live, thr, brk, lat };
      return h('div.seat' + (on ? '.on' : s.state === 'lost' ? '.lost' : ''), { style: { '--me': seat(i) } }, h('span.pi', { svg: ICON.phone }), h('div.st', null, h('b', null, `Phone ${i + 1}`), h('span', null, on ? `Player ${p + 1}, ${PRE[s.preset] || (s.tilt ? 'Tilt' : 'Touch')} controls${prefs.display === 'individual' ? (s.video.picture ? ', picture ready' : s.link === 'relay' ? ', no picture on a relay link' : '') : ''}` : s.state === 'lost' ? 'Lost contact. Seat held.' : 'Free. Scan to join.')), on ? h('div.meter', null, h('div.sm', null, live), h('div.pm', null, brk, thr), lat) : '', s.state !== 'free' ? btn('Remove', () => input.phones.kick(i), { cls: 'sm' }) : '');
    }
    function paint() {
      const ph = input.phones, r = ph.room, pads = input.pads.filter((g) => g.on), key = JSON.stringify([ph.status, r?.code, which, plain, ph.seats.map((s) => [s.state, s.tilt, s.link, s.preset, s.video.picture]), prefs.display, pads.map((g) => g.player), input.swap, input.versus]); if (key === sig || (sig && body.querySelector('button:active'))) return; /* never swap a button out from under a press; the next tick redraws */ const had = document.activeElement?.id; sig = key; const canPlain = r?.secure && r.plain.length > 0, pick = plain && canPlain ? r.plain : r?.pads || [], safe = r?.secure && pick === r.pads; which = Math.max(0, Math.min(which, pick.length - 1));
      const url = pick[which]?.url || '', shortUrl = url.replace(/^https?:\/\//, '').replace(/#.*/, '');
      const qr = ph.status === 'ready' && r ? h('div.qrwrap', null, h('div.qr', { svg: qrSvg(pick[which].qr) }), h('div.code', null, h('span', null, 'Room code'), h('b', null, r.code)), canPlain ? btn(plain ? 'Use the secure code' : 'Use the plain code', () => { plain = !plain; paint(); }, { id: 'plain', cls: 'sm' }) : '', canPlain ? h('p.fine', null, plain ? 'No warning, but steering is by touch only, and the phone screen may dim.' : 'Secure, so motion steering works. The plain code skips the warning, but steers by touch only.') : '') : h('div.qrwrap', null, h('div.qr.none', null, ph.status === 'unavailable' ? 'Phone pairing needs the Halcyon GP server. Run npm run dev or npm start.' : ph.status === 'replaced' ? 'The game is open in another tab, which now owns the phones.' : 'Looking for the server'));
      body.replaceChildren(qr, h('div.right', null,
        h('ol.how', null, h('li', null, 'Join the same Wi-Fi as this computer.'), h('li', null, 'Scan the code with the phone camera', url ? h('span', null, `or open ${url.startsWith('https') ? 'https://' : ''}${shortUrl}`) : null),
          safe && canPlain ? h('li.cert', null, 'Let the phone past its warning, once', h('span', null, 'This computer made the certificate itself, so the phone cannot look it up. The link stays inside your network.'), h('dl', null, h('dt', null, 'Android, Chrome'), h('dd', null, h('b', null, 'Advanced'), h('b', null, 'Proceed')), h('dt', null, 'iPhone, Safari'), h('dd', null, h('b', null, 'Show Details'), h('b', null, 'visit this website'), h('b', null, 'Visit Website')))) : '', h('li', null, `Hold the phone sideways and choose ${r?.secure && safe ? 'Easy, Tilt, Touch or Pro' : 'Easy, Touch or Pro'}.`)),
        h('div.seats', null, seatCard(0), seatCard(1), pads.map((g, i) => h('div.seat.on', { style: { '--me': seat(g.player) } }, h('span.pi', { svg: ICON.pad }), h('div.st', null, h('b', null, pads.length > 1 ? `Gamepad ${i + 1}` : 'Gamepad'), h('span', null, `Player ${g.player + 1}`)))), h('div.seat.on.kb', null, h('span.pi', { svg: ICON.keys }), h('div.st', null, h('b', null, 'Keyboard'), h('span', null, 'Solo: arrows or W A S D. Two players: W A S D for P1, arrows for P2.')))), view.el,
        h('div.actions', null, btn(input.swap ? 'Swap players back' : 'Swap players', () => { input.setSwap(!input.swap); }, { id: 'swap' }), pick.length > 1 ? btn('Try another address', () => { which = (which + 1) % pick.length; paint(); }, { id: 'addr' }) : '', ph.status === 'replaced' ? btn('Use this tab', () => { ph.status = 'connecting'; ph.restart(); }) : '', btn('Done', () => ui.back(), { id: 'done', cls: 'go' })),
        r && !r.secure ? h('p.fine', null, 'Motion steering needs the secure address, which this server was started without.') : ''));
      if (ui.isTop(self)) ui.focus(body.querySelector('#' + (had || 'done')) || body.querySelector('#done'), true);
    }
    const self = { el: h('div.screen.controllers.solid', null, head('Controllers', 'Turn a phone into a gamepad'), body), enter() { sig = ''; paint(); }, tick() { view.paint(); paint(); for (const s of input.phones.seats) if (s._ui && s.state === 'on') { s._ui.live.style.transform = `translateX(${(s.steer * 100).toFixed(1)}%)`; s._ui.thr.style.transform = `scaleX(${s.throttle.toFixed(2)})`; s._ui.brk.style.transform = `scaleX(${s.brake.toFixed(2)})`; const t = !input.phones.fresh(s) ? 'No signal' : `${s.rtt} ms ${s.link === 'rtc' ? 'direct' : 'relay'}`; if (s._ui.t !== t) { s._ui.t = t; s._ui.lat.textContent = t; } } }, hints: ['ok', 'back'] };
    return self;
  };

  S.settings = () => {
    const now = game.gfx && localStorage.getItem('hgp.quality') || ui.quality.name, note = h('p.note'), reload = btn('Reload to apply', () => location.reload(), { cls: 'sm' }); reload.hidden = true; const v = (k) => [() => prefs.vol[k], (x) => { prefs.vol[k] = x; save(); ui.applyVolume(k); }]; let q = now;
    const p = (k, after) => [() => prefs[k], (x) => { prefs[k] = x; save(); after?.(x); }];
    return { el: h('div.screen.settings.solid', null, head('Settings'), h('section.col', null, h('h2', null, 'Picture and controls'), stepper('Quality', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']], () => q, (x) => { q = x; try { localStorage.setItem('hgp.quality', x); } catch { /* private mode */ } reload.hidden = x === ui.quality.name; }, { note: 'Takes effect after a reload. Two players draw the scene twice, so drop one step if it stutters.' }), stepper('Starting camera', ui.cameras.map((m) => [m, ui.cameraName(m)]), ...p('camera'), { note: 'Change it any time in the race with C.' }), stepper('Units', [['kph', 'km/h'], ['mph', 'mph']], ...p('units', (x) => { input.units = x; })), toggle('Gamepad vibration', ...p('rumble', (x) => input.setRumble(x)), { note: 'Each phone has its own vibration switch, in its settings.' }), toggle('Driving tips', () => prefs.tips, (x) => { prefs.tips = x; save(); if (x) ui.resetTips(); }, { note: 'Short prompts for the controls. Switching them on shows them all again.' }), note, reload),
      h('section.col', null, h('h2', null, 'Sound'), slider('Master', ...v('master')), slider('Engines', ...v('engine')), slider('Tyres and track', ...v('effects')), slider('Crowd and coast', ...v('ambience')), slider('Music', ...v('music')), slider('Menus', ...v('ui'))), h('section.col', null, h('h2', null, 'Keyboard'), h('table.keys', null, h('tr', null, h('th'), h('th', null, 'P1'), h('th', null, 'P2')), [['Drive', 'W A S D', 'Arrows'], ['Gears', 'Q  E', ',  .'], ['Boost', 'Left Shift', 'Right Shift'], ['Boost, solo', 'Space', ''], ['DRS', 'F', '/'], ['Camera', 'C', 'M'], ['Look back', 'X', 'N'], ['Auto drive', 'T', 'L'], ['Streaming View', 'V', 'K'], ['Reset car (hold)', 'R', 'J'], ['Reverse', 'Hold S', 'Hold \u2193']].map((r) => h('tr', null, r.map((c, i) => h(i ? 'td' : 'th', null, c))))))), onFocus: (el) => { note.textContent = el._note || ''; }, hints: ['back', 'lr'] };
  };

  S.credits = () => {
    const link = (page) => h('a', { href: 'https://' + page, target: '_blank', rel: 'noopener noreferrer', tabIndex: -1 }, page), back = btn('Back', () => ui.back(), { cls: 'sm', id: 'credits-back' }), T = CREDITS.textures;
    return { el: h('div.screen.credits.solid', null, head('Credits', CREDITS.intro),
      h('section.col', null, h('h2', null, 'Sound'), h('ul', null, CREDITS.sound.map((s) => h('li', null, h('b', null, s.name), h('em', null, s.by), h('span', null, link(s.page)), h('i', null, `${s.licence}${s.edited ? ', edited' : ''}`)))), h('h2', null, 'Licences'), Object.entries(LICENCES).map(([n, page]) => h('p', null, h('b', null, n), ' ', link(page))), back),
      h('section.col.tx', null, h('h2', null, `Textures, ${T.from}`), h('ul', null, T.items.map((t) => h('li', null, h('b', null, t.by), h('em', null, t.name)))), h('p', null, `${T.licence}, resized. `, link(T.page)))), focus: back, hints: ['back'] };
  };

  S.pause = () => {
    let line; const c = game.players[0], why = ui.pauseWhy, view = viewingPanel(ui, { players: game.players.length }); const resume = btn('Resume', () => ui.resume(), { cls: 'big', id: 'resume' });
    return { say(text) { line.textContent = text; }, el: h('div.screen.pause.scrim.dimall', null, h('header.top', null, h('h1', null, 'Paused'), line = h('p', null, why || `${CIRCUIT}, lap ${Math.max(1, Math.min(game.race?.laps || 1, c?.timing?.lap || 1))} of ${game.race?.laps || 1}`)), h('nav.list', null, resume, btn('Restart race', () => ui.launch(game.session), { cls: 'big' }), btn('Controllers', () => ui.open('controllers'), { cls: 'big' }), btn('Settings', () => ui.open('settings'), { cls: 'big' }), btn('Leave race', () => ui.quit(), { cls: 'big' })), h('section.pview', null, h('h2', null, 'Viewing'), view.el)), focus: resume, tick: view.paint, nav(e) { if (e.action === 'back' || e.action === 'pause') { ui.resume(); return true; } }, hints: ['ok', 'back'] };
  };

  S.results = () => {
    const rows = ui.classification(), fast = rows.reduce((a, r) => (r.best > 0 && (!a || r.best < a.best) ? r : a), null), humans = rows.filter((r) => r.car.isPlayer), pens = rows.some((r) => r.pen), again = btn('Race again', () => ui.launch(game.session), { cls: 'go', id: 'again' });
    const ord = (n) => n + (n > 3 && n < 21 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'), title = humans.length === 2 ? `${humans[0].car.driver.name} wins the duel` : humans[0].time === 'Not finished' ? 'Not finished' : humans[0].pos === 1 ? 'Race won' : `Finished ${ord(humans[0].pos)}`;
    const me = humans[0], road = [...rows].sort((a, b) => (a.car.timing.finishTime || 1e9) - (b.car.timing.finishTime || 1e9)).indexOf(me) + 1, sub = `${CIRCUIT}, ${game.race.laps} ${game.race.laps === 1 ? 'lap' : 'laps'}` + (humans.length === 1 && me.pen && road !== me.pos ? `. Crossed the line ${ord(road)}, dropped by a ${me.pen} second penalty` : '');
    // Last of several, alone: the next race may be one level easier. It is an offer, so "Race again" keeps the level.
    const at = LEVELS.findIndex((l) => l[0] === game.session.difficulty), down = humans.length === 1 && game.session.mode !== 'auto' && rows.length > 1 && me.pos === rows.length && at > 0 ? LEVELS[at - 1] : null;
    const easier = down && btn(`Race again at ${down[1]}`, () => { prefs.level = down[0]; save(); ui.launch({ ...game.session, difficulty: down[0], players: game.session.players.map((p, i) => ({ ...p, assists: { ...p.assists, brake: brakeOn(prefs, i) } })) }); }, { id: 'easier' });
    // Esc goes to the main menu. A press that began during the race, or a hurried second one, does not count.
    const born = performance.now();
    return { nav: (e) => { if (e.action !== 'back') return false; if (performance.now() - born > 700) ui.quit(); return true; }, el: h('div.screen.results.solid', null, head(title, sub), h('div.table' + (pens ? '' : '.nopen'), null, h('div.r.hd', null, h('span', null, 'Pos'), h('span'), h('span', null, 'Driver'), h('span.tm', null, 'Team'), h('span.n', null, 'Grid'), h('span.n', null, 'Best lap'), h('span.n.pn', null, 'Penalty'), h('span.n', null, 'Time')), rows.map((r) => h('div.r' + (r.car.isPlayer ? '.me' : ''), { style: { '--team': visible(r.car.team), '--me': r.car.isPlayer ? seat(r.car.playerIndex) : null } }, h('b', null, r.pos), h('i'), h('span.nm', null, r.car.driver.name, r.car.isPlayer && humans.length > 1 ? h('em', null, `P${r.car.playerIndex + 1}`) : ''), h('span.tm', null, r.car.team.name), h('span.n.gr', null, r.grid ? r.grid : '-', r.grid ? h('small' + (r.grid > r.pos ? '.gain' : ''), null, r.grid === r.pos ? '' : r.grid > r.pos ? `+${r.grid - r.pos}` : `\u2212${r.pos - r.grid}`) : ''), h('span.n' + (r === fast ? '.fast' : ''), null, r.best > 0 ? lapTime(r.best) : r.car.timing?.lapTimes?.length ? 'Deleted' : lapTime(r.best)), h('span.n.pn', null, r.pen ? `+${r.pen} s` : ''), h('span.n', null, r.time)))), h('div.actions.wide', null, again, easier || '', btn('Change setup', () => ui.quit('setup')), btn('Main menu', () => ui.quit()), fast ? h('p.fl', null, 'Fastest lap ', h('b', null, lapTime(fast.best)), ` ${fast.car.driver.name}`) : '')), focus: again, hints: ['ok', 'back'], backTo: 'Main menu' };
  };
  return S;
}
