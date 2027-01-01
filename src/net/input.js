// One input layer for keyboard, gamepads and phones. Devices map to players; the simulation reads a merged state per player.
import { FIXED_DT } from '../core/config.js';
import { HELD, MODE, FLAG, VIEW, STALE_MS } from './protocol.js';
import { createPhones } from './phones.js';
import { createVideo } from './video.js';
import { createPilot } from './assist.js';
import { RESET } from '../physics/index.js';
import { revFraction, feelOf, damageOf, stuck } from './carinfo.js';
import { createHaptics } from '../controller/haptics.js';
import { visible } from '../ui/dom.js';

// Two sensible halves of one keyboard. Alone, a driver may use either half.
export const KEYS = [
  { left: ['KeyA'], right: ['KeyD'], throttle: ['KeyW'], brake: ['KeyS'], gearUp: ['KeyE'], gearDown: ['KeyQ'], drs: ['KeyF'], boost: ['ShiftLeft'], camera: ['KeyC'], look: ['KeyX'], auto: ['KeyT'], stream: ['KeyV'], reset: ['KeyR'] },
  { left: ['ArrowLeft'], right: ['ArrowRight'], throttle: ['ArrowUp'], brake: ['ArrowDown'], gearUp: ['Period'], gearDown: ['Comma'], drs: ['Slash'], boost: ['ShiftRight', 'Enter'], camera: ['KeyM'], look: ['KeyN'], auto: ['KeyL'], stream: ['KeyK'], reset: ['KeyJ'] },
];
const SOLO = { boost: 'Space', look: 'KeyB' }; // extra bindings when one person has the whole keyboard
const NAV = { ArrowUp: ['up', 1], ArrowDown: ['down', 1], ArrowLeft: ['left', 1], ArrowRight: ['right', 1], Enter: ['ok', 1], NumpadEnter: ['ok', 1], Backspace: ['back', 1], KeyW: ['up', 0], KeyS: ['down', 0], KeyA: ['left', 0], KeyD: ['right', 0], Space: ['ok', 0], Escape: ['back', 0] };
const EDGE = ['gearUp', 'gearDown', 'drs', 'boost'], PADS = 4;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), curve = (v, dz) => { const a = Math.abs(v); return a < dz ? 0 : Math.sign(v) * Math.pow((a - dz) / (1 - dz), 1.5); };

export function createInput(ctx = {}) {
  const down = new Set(), listeners = new Set();
  const player = (i) => ({ index: i, kb: 0, pend: { gearUp: 0, gearDown: 0, drs: 0, boost: 0 }, device: 'keyboard', look: false, lost: false, pilot: createPilot(), arcade: false, hold: 0, cool: 0, fired: false, out: { reset: false, steerAngle: undefined, steer: 0, throttle: 0, brake: 0, gearUp: false, gearDown: false, drs: false, boost: false } });
  const players = [player(0), player(1)];
  const pads = Array.from({ length: PADS }, () => ({ on: false, id: '', steer: 0, throttle: 0, brake: 0, boost: false, look: false, reset: false, prev: new Uint8Array(24), player: 0, rep: 0, dir: '' }));
  let game = null, versus = false, swap = localStorage.getItem('hgp.swap') === '1', rumbleOn = localStorage.getItem('hgp.rumble') !== '0', tele = 0, padMode = '', epoch = null, wasPaused = false;
  const racing = () => game && game.state === 'race' && !game.session?.attract && !game.paused;
  const nav = (action, p, source) => { for (const f of listeners) f({ action, player: p, source }); };
  const seatPlayer = (seat) => (versus ? (swap ? 1 - seat : seat) : 0);
  const clearPending = () => { for (const p of players) { p.hold = p.cool = 0; for (const k of EDGE) p.pend[k] = 0; } };
  const carOf = (p) => (game?.session?.attract ? null : game?.players?.[p] || null), arcade = (s) => s.held & (HELD.gas | HELD.easy);

  /** A discrete press from any device. */
  function press(p, what, source) {
    const pl = players[p]; pl.device = source;
    if (what === 'stream') return nav('stream', p, source);
    if (what === 'laneL' || what === 'laneR') { if (racing()) pl.pilot.setLane(what === 'laneL' ? -1 : 1); return; }
    if (racing() && carOf(p)?.finished && ['boost', 'ok'].includes(what)) return nav('ok', p, source); // the race is over for this player: offer the results
    if (EDGE.includes(what)) { if (racing()) pl.pend[what] = Math.min(3, pl.pend[what] + 1); return; }
    if (what === 'pause') return nav('pause', p, source);
    if (what === 'camera' || what === 'auto') { if (!racing()) return; const v = game.viewOf(p), car = carOf(p); if (!v || !car) return; if (what === 'camera') { v.rig.next(); nav('camera', p, source); } else { car.assists.autoDrive = !car.assists.autoDrive; nav('auto', p, source); } return; }
    nav(what, versus ? p : 0, source);
  }
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target?.isContentEditable) return;
    if (e.code === 'Tab') return; // keep native focus traversal
    const known = NAV[e.code] || KEYS.some((k) => Object.values(k).some((l) => l.includes(e.code))); if (known) e.preventDefault();
    if (e.code === 'Escape' && racing()) { if (!e.repeat) nav('pause', 0, 'keyboard'); return; }
    if (e.code === 'KeyP' && !e.repeat) nav('pause', 0, 'keyboard');
    const n = NAV[e.code]; if (n && !racing() && (!e.repeat || (n[0] !== 'ok' && n[0] !== 'back'))) nav(n[0], n[1], 'keyboard');
    if (e.repeat) return; down.add(e.code);
    KEYS.forEach((k, half) => { if (k.stream.includes(e.code)) press(kbPlayer(half), 'stream', 'keyboard'); });
    if (racing() && (e.code === 'Space' || e.code === 'Enter')) { const p = kbPlayer(e.code === 'Space' ? 0 : 1); if (carOf(p)?.finished) return nav('ok', p, 'keyboard'); }
    if (!racing()) return;
    KEYS.forEach((k, half) => { for (const a of ['gearUp', 'gearDown', 'drs', 'boost', 'camera', 'auto']) if (k[a].includes(e.code)) press(kbPlayer(half), a, 'keyboard'); if (['left', 'right', 'throttle', 'brake'].some((a) => k[a].includes(e.code))) players[kbPlayer(half)].device = 'keyboard'; });
    if (!versus && e.code === SOLO.boost) press(0, 'boost', 'keyboard');
  });
  addEventListener('keyup', (e) => down.delete(e.code)); addEventListener('blur', () => down.clear()); document.addEventListener('visibilitychange', () => { if (document.hidden) down.clear(); });
  const kbPlayer = (half) => (versus ? (swap ? 1 - half : half) : 0);

  const phones = createPhones({ onPress: (seat, what) => press(seatPlayer(seat), what, 'phone'), onChange: () => api.onDevices?.() });
  phones.onSeat = (s, state, was) => { api.onSeat?.(s, state, was); };
  const video = createVideo({ phones, quality: ctx.quality });

  function pollPads(dt) {
    const list = navigator.getGamepads?.() || []; let n = 0; const phoneOn = [0, 1].map((p) => phones.seats.some((s) => s.state === 'on' && seatPlayer(s.index) === p));
    const order = versus ? [0, 1].sort((a, b) => phoneOn[a] - phoneOn[b] || (swap ? b - a : a - b)) : [0, 0];
    for (let i = 0; i < PADS; i++) {
      const g = list[i], p = pads[i]; if (!g?.connected) { if (p.on) { p.on = false; p.steer = p.throttle = p.brake = 0; p.boost = p.look = p.reset = false; if (racing() && players[p.player].device === 'gamepad') nav('lost', p.player, 'gamepad'); api.onDevices?.(); } continue; }
      if (!p.on) { p.on = true; p.id = g.id; p.prev.fill(1); api.onDevices?.(); }
      p.player = order[Math.min(n++, 1)]; p.index = i;
      const b = (k) => g.buttons[k]?.pressed || false, val = (k) => g.buttons[k]?.value || 0;
      p.steer = clamp(curve(g.axes[0] || 0, 0.08) + (b(15) ? 0.7 : 0) - (b(14) ? 0.7 : 0), -1, 1); p.throttle = val(7); p.brake = val(6); p.boost = b(0); p.look = b(1); p.reset = b(13);
      if (Math.abs(p.steer) > 0.2 || p.throttle > 0.2) players[p.player].device = 'gamepad';
      const edge = (k) => b(k) && !p.prev[k];
      if (racing()) { if (edge(5)) press(p.player, 'gearUp', 'gamepad'); if (edge(4)) press(p.player, 'gearDown', 'gamepad'); if (edge(0)) press(p.player, 'boost', 'gamepad'); if (edge(2)) press(p.player, 'drs', 'gamepad'); if (edge(3)) press(p.player, 'camera', 'gamepad'); if (edge(8)) press(p.player, 'auto', 'gamepad'); }
      else {
        const who = versus ? p.player : 0; if (edge(0)) nav('ok', who, 'gamepad'); if (edge(1)) nav('back', who, 'gamepad');
        const y = g.axes[1] || 0, x = g.axes[0] || 0, dir = b(12) || y < -0.6 ? 'up' : b(13) || y > 0.6 ? 'down' : b(14) || x < -0.6 ? 'left' : b(15) || x > 0.6 ? 'right' : '';
        if (dir !== p.dir) { p.dir = dir; p.rep = 0.4; if (dir) nav(dir, who, 'gamepad'); } else if (dir && (p.rep -= dt) < 0) { p.rep = 0.11; nav(dir, who, 'gamepad'); }
      }
      if (edge(12) && racing()) press(p.player, 'stream', 'gamepad');
      if (edge(9)) nav('pause', p.player, 'gamepad');
      for (let k = 0; k < 17; k++) p.prev[k] = b(k) ? 1 : 0;
    }
  }
  /** Merged controls for one player. Called once per fixed 120 Hz step, so a press is true for exactly one step. */
  function read(id) {
    const p = players[id === 1 ? 1 : 0], o = p.out; let steer = 0, kbS = 0, thr = 0, brk = 0, boost = false, look = false, gas = false, easy = false, help = false, reset = false;
    const on = (k, a) => k[a].some((c) => down.has(c));
    for (let h = 0; h < 2; h++) if (kbPlayer(h) === p.index) { const k = KEYS[h]; kbS += (on(k, 'right') ? 1 : 0) - (on(k, 'left') ? 1 : 0); if (on(k, 'throttle')) thr = 1; if (on(k, 'brake')) brk = 1; boost ||= on(k, 'boost'); look ||= on(k, 'look'); reset ||= on(k, 'reset'); }
    if (!versus) { boost ||= down.has(SOLO.boost); look ||= down.has(SOLO.look); }
    kbS = clamp(kbS, -1, 1); const rate = (kbS === 0 ? 7 : kbS * p.kb < 0 ? 9 : 3.6) * FIXED_DT; p.kb += clamp(kbS - p.kb, -rate, rate); steer = p.kb; // digital keys ramp like a hand on a wheel
    for (const g of pads) if (g.on && g.player === p.index) { if (Math.abs(g.steer) > Math.abs(steer)) steer = g.steer; thr = Math.max(thr, g.throttle); brk = Math.max(brk, g.brake); boost ||= g.boost; look ||= g.look; reset ||= g.reset; }
    const now = performance.now(); p.phone = false;
    for (const s of phones.seats) if (s.state === 'on' && now - s.last < STALE_MS && seatPlayer(s.index) === p.index) { if (Math.abs(s.steer) > Math.abs(steer)) steer = s.steer; thr = Math.max(thr, s.throttle); brk = Math.max(brk, s.brake); boost ||= !!(s.held & HELD.boost); look ||= !!(s.held & HELD.look); reset ||= !!(s.held & HELD.reset); easy ||= !!(s.held & HELD.easy); gas ||= !!(s.held & HELD.gas); help ||= !!(s.held & HELD.help); p.phone = true; if (arcade(s) || s.throttle > 0.1 || s.brake > 0.1) p.device = 'phone'; }
    o.steer = steer; o.throttle = thr; o.brake = brk; p.look = look;
    for (const k of EDGE) { o[k] = p.pend[k] > 0; if (o[k]) p.pend[k]--; }
    o.boostHeld = boost; o.steerAngle = undefined; const car = carOf(p.index);
    if (car && !car.assists.autoDrive && !car.finished) { // arcade presets: the throttle is automatic, and in Easy the steering too
      if (easy && !(brk > 0.5 && (car.speed < 1 || car.gear < 0))) p.pilot.easy(car, game.cars, game.track, o, FIXED_DT, help, game.session?.difficulty); else if ((gas || easy) && !thr) o.throttle = brk > 0.05 ? 0 : p.pilot.autoThrottle(car, game.track, car.assists.lift !== false, game.session?.difficulty);
      if (!easy && (p.device === 'phone' && p.phone ? help : car.assists.brake) && !(brk > 0.5 && (car.speed < 1 || car.gear < 0))) p.pilot.brakeHelp(car, game.track, o, FIXED_DT, game.session?.difficulty); // each phone carries its own switch
    }
    // hold to reset: physics times the hold. Once the car has been put back, the button must come up before it counts again.
    if (!reset || !car) { p.fired = false; p.resets = car?.resets; } else if (!p.fired && car.resets !== p.resets) { p.fired = true; p.pilot.reset(); }
    o.reset = reset && !!car && !p.fired; p.hold = o.reset ? Math.min(1, (car.resetT || 0) / RESET.hold) : 0; p.cool = o.reset && car.resetCool > 0 ? car.resetCool : 0;
    return o;
  }
  const T = { mode: 0, seq: 0, echo: 0, hold: 0, gear: 0, speed: 0, revs: 0, position: 0, total: 0, lap: 0, laps: 0, flags: 0, ers: 0, lights: 0, hit: 0, hitLevel: 0, hitSide: 0, kerb: 0, gravel: 0, grass: 0, scrape: 0, lock: 0, spin: 0, slow: 0, push: 0, shifts: 0, shiftDir: 0, cool: 0, lastLap: 0, gap: 0, view: 0, lane: 0 };
  function feedback(dt) {
    tele += dt; const due = tele >= 0.045; if (due) tele = 0; T.seq = (T.seq + 1) & 0xffff;
    for (const p of players) { const F = carOf(p.index)?.feel, k = F ? F.hits * 1000 + F.shifts : 0; p.urgent = k !== p.felt; p.felt = k; } // impacts and gear changes do not wait for the next packet
    for (const s of phones.seats) {
      const p = seatPlayer(s.index); if (s.state !== 'on' || !(due || players[p].urgent)) continue; const car = carOf(p), tm = car?.timing, race = game.race;
      T.mode = !car || game.state !== 'race' ? MODE.menu : game.paused ? MODE.paused : car.finished ? MODE.wait : MODE.race;
      if (car) {
        const mph = api.units === 'mph', w = car.wheels; T.gear = car.gear; T.speed = Math.round(Math.abs(car.speed) * (mph ? 2.23694 : 3.6)); T.revs = revFraction(car); T.position = car.position; T.total = game.cars.length; T.lap = Math.max(1, Math.min(race.laps, tm?.lap ?? 1)); T.laps = race.laps; T.ers = car.ers ?? 0; T.lights = race.phase === 'grid' ? race.lights : 0;
        T.flags = (car.drsAvailable ? FLAG.drsAvail : 0) | (car.drs ? FLAG.drsOpen : 0) | (car.boost ? FLAG.boost : 0) | (car.assists.autoDrive ? FLAG.auto : 0) | (race.yellow || race.flag === 'yellow' ? FLAG.yellow : 0) | (car.wrongWay || tm?.wrongWay ? FLAG.wrongWay : 0) | (car.finished ? FLAG.finished : 0) | (mph ? FLAG.mph : 0);
        feelOf(car, T); T.cool = car.resetCool || 0; T.lastLap = tm?.lastLap || 0; T.gap = Number.isFinite(tm?.gapAhead) ? tm.gapAhead : 0;
      } else T.flags = 0;
      const S = game.session?.attract ? null : game.session, dmg = car ? damageOf(car) : 0; T.lane = players[p].pilot.lane; T.view = ((S?.display ?? api.display) === 'individual' ? VIEW.individual : 0) | ((S ? S.players[p]?.streaming : api.streaming[p]) ? VIEW.streaming : 0) | (s.video.picture && game.streams.some((v) => v.player === p) ? VIEW.picture : 0) | (car && car.assists.lift !== false ? VIEW.lift : 0) | (car && (stuck(car) || car.wrongWay) ? VIEW.stuck : 0) | (dmg > 1 ? VIEW.damaged : 0) | (versus ? VIEW.duo : 0);
      phones.sendTelemetry(s, T);
      const team = car?.team, info = car ? `${car.driver.name}|${car.driver.number}|${team.name}|${p}` : `|||${p}`; if (s.info !== info || s.infoFor !== s.base) { s.info = info; s.infoFor = s.base; phones.sendInfo(s, { driver: car?.driver.name || '', number: car?.driver.number || 0, color: team ? visible(team) : '', team: team?.name || '', player: p }); }
    }
    for (const g of pads) { // the same events as on the phones, as motor strength
      const car = g.on && rumbleOn ? carOf(g.player) : null; if (!car && !g.feel) continue; g.feel ||= createHaptics({ play: (ms, e) => motors(g, ms, e) }); g.feel.set({ on: rumbleOn });
      if (car) { const t = (g.t ||= {}); feelOf(car, t); t.mode = !racing() ? MODE.paused : car.finished ? MODE.wait : MODE.race; t.flags = (car.drsAvailable ? FLAG.drsAvail : 0) | (car.drs ? FLAG.drsOpen : 0) | (car.boost ? FLAG.boost : 0) | (car.assists.autoDrive ? FLAG.auto : 0) | (car.finished ? FLAG.finished : 0); t.lights = game.race.phase === 'grid' ? game.race.lights : 0; t.lap = car.timing?.lap ?? 1; g.feel.frame(t); } else g.feel.quiet();
      g.feel.tick();
    }
  }
  const motors = (g, ms, e) => { const m = navigator.getGamepads()[g.index]?.vibrationActuator; if (!ms) return m?.reset?.()?.catch?.(() => {}); m?.playEffect?.('dual-rumble', { duration: Math.max(40, typeof ms === 'number' ? ms * 2 : ms.reduce((a, b) => a + b, 0)), strongMagnitude: clamp(e.heavy * e.level, 0, 1), weakMagnitude: clamp((1 - e.heavy * 0.6) * e.level, 0, 1) })?.catch?.(() => {}); };
  const api = {
    phones, players, pads, read, display: 'shared', streaming: [false, false], units: 'kph', seatPlayer, clearPending,
    get versus() { return versus; }, get swap() { return swap; },
    setSwap(v) { swap = v; localStorage.setItem('hgp.swap', v ? '1' : '0'); api.onDevices?.(); }, setRumble(v) { rumbleOn = v; localStorage.setItem('hgp.rumble', v ? '1' : '0'); },
    /** Which half of the devices belongs to whom depends on the player count: menus call this before a session exists. */
    setPlayers(n) { versus = n === 2; }, onNav(f) { listeners.add(f); return () => listeners.delete(f); },
    /** Human-readable devices for one player. */
    devicesOf(p) { const l = []; for (const s of phones.seats) if (s.state === 'on' && seatPlayer(s.index) === p) l.push('Phone ' + (s.index + 1)); for (const g of pads) if (g.on && g.player === p) l.push('Gamepad'); l.push(!versus ? 'Keyboard' : kbPlayer(0) === p ? 'Keyboard, W A S D' : 'Keyboard, arrows'); return l; },
    get devices() { return { phones: phones.seats, gamepads: pads.filter((g) => g.on), keyboard: true }; },
    /** True only while a phone of this player is on a direct link and is really showing pictures. */
    hasPicture(id) { const p = id === 1 ? 1 : 0; return phones.seats.some((s) => s.state === 'on' && s.video.picture && seatPlayer(s.index) === p); },
    /** Why a player has no phone picture, for the menus: '', 'nophone', 'relay' or 'wait'. */
    pictureProblem(p) { if (api.hasPicture(p)) return ''; const l = phones.seats.filter((s) => s.state === 'on' && seatPlayer(s.index) === p); return !l.length ? 'nophone' : l.every((s) => s.link === 'relay' || !s.dc) ? 'relay' : 'wait'; },
    presetOf(p) { const s = phones.seats.find((s) => s.state === 'on' && seatPlayer(s.index) === p); return s ? s.preset || (s.tilt ? 'tilt' : 'touch') : ''; },
    /** A short line on this player's phone. */
    notice(p, text, kind = '', secs = 3) { for (const s of phones.seats) if (s.state === 'on' && seatPlayer(s.index) === p) phones.sendInfo(s, { say: String(text).slice(0, 110), tone: kind, secs }); },
    viewsChanged() { api.onDevices?.(); },
    update(dt, g) {
      game = g; const e = g.session; if (e !== epoch || g.paused !== wasPaused) { epoch = e; wasPaused = g.paused; clearPending(); }
      if (g.state === 'race' && !e?.attract) { versus = g.players.length === 2;
        g.players.forEach((c, i) => { const a = phones.seats.some((s) => s.state === 'on' && seatPlayer(s.index) === i && arcade(s)); if (a !== players[i].arcade || e !== api._e) { players[i].arcade = a; if (a) c.assists.autoGear = true; else if (e.players[i].assists) c.assists.autoGear = e.players[i].assists.autoGear !== false; } }); api._e = e; } // the arcade presets have no gear buttons
      pollPads(dt); if (racing()) g.players.forEach((c, i) => { const v = g.viewOf(i); for (const w of g.allViews) if (w.player === i) w.lookBack = w === v && players[i].look; });
      const S = g.state === 'race' && !e?.attract ? e : null; video.update((S ? S.display : api.display) === 'individual', (s) => g.streams.find((v) => v.player === seatPlayer(s.index)) || null);
      feedback(dt);
    },
  };
  return api;
}
