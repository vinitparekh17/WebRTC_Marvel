// One input layer for keyboard, gamepads and phones. Devices map to players; the simulation reads a merged state per player.
import { FIXED_DT } from '../core/config.js';
import { HELD, MODE, FLAG, STALE_MS } from './protocol.js';
import { createPhones } from './phones.js';
import { revFraction, rumbleOf } from './carinfo.js';
import { visible } from '../ui/dom.js';

// Two sensible halves of one keyboard. Alone, a driver may use either half.
export const KEYS = [
  { left: ['KeyA'], right: ['KeyD'], throttle: ['KeyW'], brake: ['KeyS'], gearUp: ['KeyE'], gearDown: ['KeyQ'], drs: ['KeyF'], boost: ['ShiftLeft'], camera: ['KeyC'], look: ['KeyX'], auto: ['KeyT'] },
  { left: ['ArrowLeft'], right: ['ArrowRight'], throttle: ['ArrowUp'], brake: ['ArrowDown'], gearUp: ['Period'], gearDown: ['Comma'], drs: ['Slash'], boost: ['ShiftRight', 'Enter'], camera: ['KeyM'], look: ['KeyN'], auto: ['KeyL'] },
];
const SOLO = { boost: 'Space', look: 'KeyB' }; // extra bindings when one person has the whole keyboard
const NAV = { ArrowUp: ['up', 1], ArrowDown: ['down', 1], ArrowLeft: ['left', 1], ArrowRight: ['right', 1], Enter: ['ok', 1], NumpadEnter: ['ok', 1], Backspace: ['back', 1], KeyW: ['up', 0], KeyS: ['down', 0], KeyA: ['left', 0], KeyD: ['right', 0], Space: ['ok', 0], Escape: ['back', 0] };
const EDGE = ['gearUp', 'gearDown', 'drs', 'boost'], PADS = 4;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), curve = (v, dz) => { const a = Math.abs(v); return a < dz ? 0 : Math.sign(v) * Math.pow((a - dz) / (1 - dz), 1.5); };

export function createInput() {
  const down = new Set(), listeners = new Set();
  const player = (i) => ({ index: i, kb: 0, pend: { gearUp: 0, gearDown: 0, drs: 0, boost: 0 }, device: 'keyboard', look: false, lost: false, out: { steer: 0, throttle: 0, brake: 0, gearUp: false, gearDown: false, drs: false, boost: false } });
  const players = [player(0), player(1)];
  const pads = Array.from({ length: PADS }, () => ({ on: false, id: '', steer: 0, throttle: 0, brake: 0, boost: false, look: false, prev: new Uint8Array(24), player: 0, rep: 0, dir: '' }));
  let game = null, versus = false, swap = localStorage.getItem('hgp.swap') === '1', rumbleOn = localStorage.getItem('hgp.rumble') !== '0', tele = 0, padMode = '', epoch = null, wasPaused = false;
  const racing = () => game && game.state === 'race' && !game.session?.attract && !game.paused;
  const nav = (action, p, source) => { for (const f of listeners) f({ action, player: p, source }); };
  const seatPlayer = (seat) => (versus ? (swap ? 1 - seat : seat) : 0);
  const clearPending = () => { for (const p of players) for (const k of EDGE) p.pend[k] = 0; };

  /** A discrete press from any device. */
  function press(p, what, source) {
    const pl = players[p]; pl.device = source;
    if (EDGE.includes(what)) { if (racing()) pl.pend[what] = Math.min(3, pl.pend[what] + 1); return; }
    if (what === 'pause') return nav('pause', p, source);
    if (what === 'camera' || what === 'auto') { if (!racing()) return; const v = game.views[p]; if (!v) return; if (what === 'camera') { v.rig.next(); nav('camera', p, source); } else { v.car.assists.autoDrive = !v.car.assists.autoDrive; nav('auto', p, source); } return; }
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
    if (!racing()) return;
    KEYS.forEach((k, half) => { for (const a of ['gearUp', 'gearDown', 'drs', 'boost', 'camera', 'auto']) if (k[a].includes(e.code)) press(kbPlayer(half), a, 'keyboard'); if (['left', 'right', 'throttle', 'brake'].some((a) => k[a].includes(e.code))) players[kbPlayer(half)].device = 'keyboard'; });
    if (!versus && e.code === SOLO.boost) press(0, 'boost', 'keyboard');
  });
  addEventListener('keyup', (e) => down.delete(e.code)); addEventListener('blur', () => down.clear()); document.addEventListener('visibilitychange', () => { if (document.hidden) down.clear(); });
  const kbPlayer = (half) => (versus ? (swap ? 1 - half : half) : 0);

  const phones = createPhones({ onPress: (seat, what) => press(seatPlayer(seat), what, 'phone'), onChange: () => api.onDevices?.() });
  phones.onSeat = (s, state, was) => { api.onSeat?.(s, state, was); };

  function pollPads(dt) {
    const list = navigator.getGamepads?.() || []; let n = 0; const phoneOn = [0, 1].map((p) => phones.seats.some((s) => s.state === 'on' && seatPlayer(s.index) === p));
    const order = versus ? [0, 1].sort((a, b) => phoneOn[a] - phoneOn[b] || (swap ? b - a : a - b)) : [0, 0];
    for (let i = 0; i < PADS; i++) {
      const g = list[i], p = pads[i]; if (!g?.connected) { if (p.on) { p.on = false; p.steer = p.throttle = p.brake = 0; p.boost = p.look = false; if (racing() && players[p.player].device === 'gamepad') nav('lost', p.player, 'gamepad'); api.onDevices?.(); } continue; }
      if (!p.on) { p.on = true; p.id = g.id; p.prev.fill(1); api.onDevices?.(); }
      p.player = order[Math.min(n++, 1)]; p.index = i;
      const b = (k) => g.buttons[k]?.pressed || false, val = (k) => g.buttons[k]?.value || 0;
      p.steer = clamp(curve(g.axes[0] || 0, 0.08) + (b(15) ? 0.7 : 0) - (b(14) ? 0.7 : 0), -1, 1); p.throttle = val(7); p.brake = val(6); p.boost = b(0); p.look = b(1);
      if (Math.abs(p.steer) > 0.2 || p.throttle > 0.2) players[p.player].device = 'gamepad';
      const edge = (k) => b(k) && !p.prev[k];
      if (racing()) { if (edge(5)) press(p.player, 'gearUp', 'gamepad'); if (edge(4)) press(p.player, 'gearDown', 'gamepad'); if (edge(0)) press(p.player, 'boost', 'gamepad'); if (edge(2)) press(p.player, 'drs', 'gamepad'); if (edge(3)) press(p.player, 'camera', 'gamepad'); if (edge(8)) press(p.player, 'auto', 'gamepad'); }
      else {
        const who = versus ? p.player : 0; if (edge(0)) nav('ok', who, 'gamepad'); if (edge(1)) nav('back', who, 'gamepad');
        const y = g.axes[1] || 0, x = g.axes[0] || 0, dir = b(12) || y < -0.6 ? 'up' : b(13) || y > 0.6 ? 'down' : b(14) || x < -0.6 ? 'left' : b(15) || x > 0.6 ? 'right' : '';
        if (dir !== p.dir) { p.dir = dir; p.rep = 0.4; if (dir) nav(dir, who, 'gamepad'); } else if (dir && (p.rep -= dt) < 0) { p.rep = 0.11; nav(dir, who, 'gamepad'); }
      }
      if (edge(9)) nav('pause', p.player, 'gamepad');
      for (let k = 0; k < 17; k++) p.prev[k] = b(k) ? 1 : 0;
    }
  }
  /** Merged controls for one player. Called once per fixed 120 Hz step, so a press is true for exactly one step. */
  function read(id) {
    const p = players[id === 1 ? 1 : 0], o = p.out; let steer = 0, kbS = 0, thr = 0, brk = 0, boost = false, look = false;
    const on = (k, a) => k[a].some((c) => down.has(c));
    for (let h = 0; h < 2; h++) if (kbPlayer(h) === p.index) { const k = KEYS[h]; kbS += (on(k, 'right') ? 1 : 0) - (on(k, 'left') ? 1 : 0); if (on(k, 'throttle')) thr = 1; if (on(k, 'brake')) brk = 1; boost ||= on(k, 'boost'); look ||= on(k, 'look'); }
    if (!versus) { boost ||= down.has(SOLO.boost); look ||= down.has(SOLO.look); }
    kbS = clamp(kbS, -1, 1); const rate = (kbS === 0 ? 7 : kbS * p.kb < 0 ? 9 : 3.6) * FIXED_DT; p.kb += clamp(kbS - p.kb, -rate, rate); steer = p.kb; // digital keys ramp like a hand on a wheel
    for (const g of pads) if (g.on && g.player === p.index) { if (Math.abs(g.steer) > Math.abs(steer)) steer = g.steer; thr = Math.max(thr, g.throttle); brk = Math.max(brk, g.brake); boost ||= g.boost; look ||= g.look; }
    const now = performance.now();
    for (const s of phones.seats) if (s.state === 'on' && now - s.last < STALE_MS && seatPlayer(s.index) === p.index) { if (Math.abs(s.steer) > Math.abs(steer)) steer = s.steer; thr = Math.max(thr, s.throttle); brk = Math.max(brk, s.brake); boost ||= !!(s.held & HELD.boost); look ||= !!(s.held & HELD.look); if (s.throttle > 0.1 || s.brake > 0.1) p.device = 'phone'; }
    o.steer = steer; o.throttle = thr; o.brake = brk; p.look = look;
    for (const k of EDGE) { o[k] = p.pend[k] > 0; if (o[k]) p.pend[k]--; }
    o.boostHeld = boost; return o;
  }
  const T = { mode: 0, seq: 0, echo: 0, hold: 0, gear: 0, speed: 0, revs: 0, position: 0, total: 0, lap: 0, laps: 0, flags: 0, ers: 0, lights: 0, rumble: 0, hit: 0, lastLap: 0, gap: 0 };
  function feedback(dt) {
    tele += dt; const due = tele >= 0.045; if (due) tele = 0; T.seq = (T.seq + 1) & 0xffff;
    for (const s of phones.seats) {
      if (s.state !== 'on' || !due) continue; const p = seatPlayer(s.index), car = game.session?.attract ? null : game.views[p]?.car, tm = car?.timing, race = game.race;
      T.mode = !car || game.state !== 'race' ? MODE.menu : game.paused ? MODE.paused : car.finished ? MODE.wait : MODE.race;
      if (car) {
        const mph = api.units === 'mph', w = car.wheels; T.gear = car.gear; T.speed = Math.round(Math.abs(car.speed) * (mph ? 2.23694 : 3.6)); T.revs = revFraction(car); T.position = car.position; T.total = game.cars.length; T.lap = Math.max(1, Math.min(race.laps, tm?.lap ?? 1)); T.laps = race.laps; T.ers = car.ers ?? 0; T.lights = race.phase === 'grid' ? race.lights : 0;
        T.flags = (car.drsAvailable ? FLAG.drsAvail : 0) | (car.drs ? FLAG.drsOpen : 0) | (car.boost ? FLAG.boost : 0) | (car.assists.autoDrive ? FLAG.auto : 0) | (race.yellow || race.flag === 'yellow' ? FLAG.yellow : 0) | (car.wrongWay || tm?.wrongWay ? FLAG.wrongWay : 0) | (car.finished ? FLAG.finished : 0) | (mph ? FLAG.mph : 0);
        const r = rumbleOf(car); T.rumble = rumbleOn && !game.paused ? r.level : 0; if (rumbleOn) T.hit = r.hits & 255; T.lastLap = tm?.lastLap || 0; T.gap = Number.isFinite(tm?.gapAhead) ? tm.gapAhead : 0;
      } else { T.rumble = 0; T.flags = 0; }
      phones.sendTelemetry(s, T);
      const team = car?.team, info = car ? `${car.driver.name}|${car.driver.number}|${team.name}|${p}` : `|||${p}`; if (s.info !== info || s.infoFor !== s.base) { s.info = info; s.infoFor = s.base; phones.sendInfo(s, { driver: car?.driver.name || '', number: car?.driver.number || 0, color: team ? visible(team) : '', team: team?.name || '', player: p }); }
    }
    if (due && rumbleOn && racing()) for (const g of pads) if (g.on) { const car = game.views[g.player]?.car; if (!car || car.assists.autoDrive) continue; const r = rumbleOf(car), hit = r.hits !== g.hits; g.hits = r.hits; if (hit || r.level > 0.12) navigator.getGamepads()[g.index]?.vibrationActuator?.playEffect?.('dual-rumble', { duration: hit ? 180 : 70, strongMagnitude: hit ? 0.9 : r.level * 0.5, weakMagnitude: r.level * 0.8 })?.catch?.(() => {}); }
  }
  const api = {
    phones, players, pads, read, units: 'kph', seatPlayer, clearPending,
    get versus() { return versus; }, get swap() { return swap; },
    setSwap(v) { swap = v; localStorage.setItem('hgp.swap', v ? '1' : '0'); api.onDevices?.(); }, setRumble(v) { rumbleOn = v; localStorage.setItem('hgp.rumble', v ? '1' : '0'); },
    /** Which half of the devices belongs to whom depends on the player count: menus call this before a session exists. */
    setPlayers(n) { versus = n === 2; }, onNav(f) { listeners.add(f); return () => listeners.delete(f); },
    /** Human-readable devices for one player. */
    devicesOf(p) { const l = []; for (const s of phones.seats) if (s.state === 'on' && seatPlayer(s.index) === p) l.push('Phone ' + (s.index + 1)); for (const g of pads) if (g.on && g.player === p) l.push('Gamepad'); l.push(!versus ? 'Keyboard' : kbPlayer(0) === p ? 'Keyboard, W A S D' : 'Keyboard, arrows'); return l; },
    get devices() { return { phones: phones.seats, gamepads: pads.filter((g) => g.on), keyboard: true }; },
    update(dt, g) {
      game = g; const e = g.session; if (e !== epoch || g.paused !== wasPaused) { epoch = e; wasPaused = g.paused; clearPending(); }
      if (g.state === 'race' && !e?.attract) versus = g.views.length === 2;
      pollPads(dt); if (racing()) for (const v of g.views) { const l = players[v.index]?.look || false; v.lookBack = l; }
      feedback(dt);
    },
  };
  return api;
}
