// Race HUD, one instance per view. DOM text changes only when its value changes; the dash and map are small canvases.
import { h, lapTime, delta, visible } from './dom.js'; import { trackShape } from './trackmap.js'; import { revFraction, damageOf } from '../net/carinfo.js';

const C = { ink: '#0a1319', paper: '#f5efe4', dim: 'rgba(245,239,228,.66)', faint: 'rgba(245,239,228,.2)', teal: '#35c6d6', orange: '#ff7a3d', amber: '#ffc04a', red: '#f0442f', plate: 'rgba(10,19,25,.66)' };
const F = (w, px) => `${w} ${px}px "Archivo Variable", Archivo, sans-serif`;
const SEAT = [C.orange, C.teal], DW = 346, DH = 148, MW = 236, MH = 128;

const DAMAGE = ['', 'Light damage', 'Car damaged: less grip and speed', 'Heavy damage: the car is badly slowed'], DMG = ['', 'Light', 'Medium', 'Heavy'];
const pt = {};
export function createHud({ root, track, view, game, prefs, split }) {
  const car = view.car, cars = game.cars, race = game.race, accent = SEAT[view.player] || SEAT[0], me = car.timing || {};
  const el = h('div.hud' + (split ? '.split' : ''), { style: { '--accent': accent } });
  const memo = new Map(), put = (n, v) => { if (memo.get(n) !== v) { memo.set(n, v); n.textContent = v; } }, cls = (n, c, on) => { const k = c; let m = memo.get(n + k + n._id); on = !!on; if (m !== on) { memo.set(n + k + n._id, on); n.classList.toggle(c, on); } };
  let ids = 0; const T = (tag, ...a) => { const n = h(tag, ...a); n._id = ++ids; return n; };

  /* position, laps, tower */
  const pos = T('b'), tot = T('span', null, '/' + cars.length), lap = T('b'), laps = T('span', null, '/' + race.laps), who = T('div.who', null, h('i'), `P${view.player + 1}`, h('span', null, car.driver.name));
  const rows = cars.map((c) => { const p = T('span.p'), g = T('span.g'), r = T('div.trow', { style: { '--team': visible(c.team) } }, p, h('i'), h('span.n', null, c.driver.short), g); r._p = p; r._g = g; r._c = c; if (c.isPlayer) { r.classList.add('human'); r.style.setProperty('--me', SEAT[c.playerIndex]); } if (c === car) r.classList.add('me'); return r; });
  const tower = T('div.tower', null, rows), tl = h('div.tl', null, h('div.poslap', null, h('div.pos', null, pos, tot), h('div.lap', null, h('em', null, 'Lap'), lap, laps)), tower);
  let visibleRows = split ? 5 : cars.length;
  /* lap times */
  const cur = T('b.cur'), dl = T('span.delta'), sec = [0, 1, 2].map(() => T('i')), lastT = T('b'), bestT = T('b'), penT = T('b'), penRow = h('div.pen', { hidden: true }, h('dt', null, 'Penalty'), h('dd', null, penT)), tr = h('div.tr', null, who, h('div.now', null, dl, cur), h('div.secs', null, sec), h('dl', null, h('div', null, h('dt', null, 'Last'), h('dd', null, lastT)), h('div', null, h('dt', null, 'Best'), h('dd', null, bestT)), penRow));
  /* centre */
  const lamps = [0, 1, 2, 3, 4].map(() => T('i')), gantry = T('div.gantry', null, lamps), notice = T('div.notice'), flag = T('div.flag'), wrong = T('div.wrong', null, 'Wrong way'), big = T('div.big'), badge = T('div.badge', null, h('b', null, 'Auto drive'), T('span'));
  const mapC = h('canvas.map'), dashC = h('canvas.dash'); const m2 = mapC.getContext('2d'), d2 = dashC.getContext('2d'); let base = null, shape = null, scale = 0;
  /* driving tips and the hold-to-reset ring */
  const foot = T('div.skip'), card = T('div.coach'), tip = T('div.tip'), ring = T('div.hold', { svg: '<svg viewBox="0 0 40 40"><circle class="b" cx="20" cy="20" r="16"/><circle class="f" pathLength="1" cx="20" cy="20" r="16"/></svg>' }, T('span', null, 'Reset')), ringText = ring.lastChild; let cardKind = null, dmg = 0;
  el.append(tl, tr, mapC, dashC, h('div.tc', null, gantry, flag, notice), wrong, big, foot, badge, card, tip, ring); root.append(el);

  let autoT = 0, autoWas = false, prevLap = 1, prevBest = 0, lapDelta = NaN, u = 1, slow = 9, noticeT = 0, queue = [], lastLapSeen = me.lastLap || 0, holdT = 0, goT = 0, wasGrid = race.phase === 'grid', bigT = 0;
  function layout(W, H) {
    const [x, y, w, hh] = view.rect; el.style.cssText += `;left:${x * W}px;top:${y * H}px;width:${w * W}px;height:${hh * H}px`;
    u = Math.max(0.62, Math.min((w * W) / 1500, split ? (hh * H) / 420 : (hh * H) / 860)); el.style.setProperty('--u', u + 'px');
    scale = u * Math.min(2, devicePixelRatio || 1); dashC.width = Math.round(DW * scale); dashC.height = Math.round(DH * scale); mapC.width = Math.round(MW * scale); mapC.height = Math.round(MH * scale);
    shape = trackShape(track, MW, MH, 11); base = document.createElement('canvas'); base.width = mapC.width; base.height = mapC.height; const b = base.getContext('2d'); b.scale(scale, scale); b.lineJoin = 'round';
    const trace = () => { b.beginPath(); for (let i = 0; i < track.N; i += 3) b.lineTo(shape.X(track.x[i]), shape.Y(track.z[i])); b.closePath(); };
    trace(); b.lineWidth = 7; b.strokeStyle = 'rgba(10,19,25,.62)'; b.stroke(); trace(); b.lineWidth = 2.6; b.strokeStyle = 'rgba(245,239,228,.88)'; b.stroke();
    b.lineWidth = 3.4; b.strokeStyle = C.teal; for (const z of race.drsZones || []) { b.beginPath(); const L = track.length, d = (z.end - z.start + L) % L; for (let q = 0; q <= d; q += 12) { const P = track.point((z.start + q) % L, 0, pt); b.lineTo(shape.X(P.x), shape.Y(P.z)); } b.stroke(); }
    b.fillStyle = C.paper; const sx = shape.X(track.x[0]), sy = shape.Y(track.z[0]); b.fillRect(sx - 1.2, sy - 6.5, 2.4, 13);
  }
  /* live delta: time at every 1/256th of this lap against the same point of the best lap */
  const NB = 256, trace0 = new Float64Array(NB), ref = new Float64Array(NB); let refOk = false, bin = -1, live = NaN, lapNo = 1;
  function deltaTick(t) {
    if (t.lap !== lapNo) { lapNo = t.lap; if (t.lastLap && t.lastLap === t.bestLap) { ref.set(trace0); refOk = true; } bin = -1; live = NaN; }
    const b = Math.min(NB - 1, Math.floor((car.s / track.length) * NB)); if (b > bin && b - bin < 40) { for (let i = bin + 1; i <= b; i++) trace0[i] = t.lapTime; bin = b; if (refOk && t.lapTime > 2) live = t.lapTime - ref[b]; }
  }
  const say = (text, kind = '', t = 3.2) => { if (queue.length < 4) queue.push({ text, kind, t }); };
  function map() {
    m2.setTransform(1, 0, 0, 1, 0, 0); m2.clearRect(0, 0, mapC.width, mapC.height); m2.drawImage(base, 0, 0); m2.setTransform(scale, 0, 0, scale, 0, 0);
    for (let pass = 0; pass < 3; pass++) for (const c of cars) { const human = c.isPlayer; if (pass !== (c === car ? 2 : human ? 1 : 0)) continue; const X = shape.X(c.renderPos.x), Y = shape.Y(c.renderPos.z), r = human ? 5.4 : 3.5; m2.beginPath(); m2.arc(X, Y, r + 1.4, 0, 7); m2.fillStyle = C.ink; m2.fill(); m2.beginPath(); m2.arc(X, Y, r, 0, 7); m2.fillStyle = human ? SEAT[c.playerIndex] : visible(c.team); m2.fill(); if (c === car) { m2.lineWidth = 1.8; m2.strokeStyle = C.paper; m2.stroke(); } }
  }
  function tyre(x, y, w, temp, wear) { // outline = fitted tyre, height of fill = tread left, colour = temperature window
    const left = Math.max(0.06, 1 - wear), col = temp < 72 ? C.teal : temp < 112 ? C.paper : temp < 126 ? C.amber : C.red; d2.fillStyle = C.faint; d2.fillRect(x, y, 10, 21); d2.fillStyle = col; d2.fillRect(x, y + 21 * (1 - left), 10, 21 * left);
  }
  let cutPhase = 0;
  function dash(dt) {
    const g = d2, mph = prefs.units === 'mph', rev = revFraction(car); g.setTransform(scale, 0, 0, scale, 0, 0); g.clearRect(0, 0, DW, DH);
    g.fillStyle = C.plate; g.beginPath(); g.roundRect(0, 0, DW, DH, 5); g.fill();
    const n = 15, on = Math.round(Math.max(0, (rev - 0.35) / 0.63) * n), cut = rev > 0.985 || car.limiter; cutPhase = (cutPhase + dt * 14) % 2; const sw = (DW - 28 - (n - 1) * 3) / n;
    for (let i = 0; i < n; i++) { g.fillStyle = cut ? (cutPhase < 1 ? C.paper : C.faint) : i < on ? (i < 7 ? C.teal : i < 12 ? C.amber : C.red) : C.faint; g.fillRect(14 + i * (sw + 3), 13, sw, 7); }
    g.textBaseline = 'alphabetic'; g.fillStyle = C.paper; g.fontStretch = 'normal'; g.textAlign = 'center'; g.font = F(760, 76); g.fillText(car.gear > 0 ? car.gear : car.gear < 0 ? 'R' : 'N', 44, 92);
    g.textAlign = 'right'; g.font = F(640, 58); g.fontVariantCaps = 'normal'; g.fillText(Math.round(Math.abs(car.speed) * (mph ? 2.23694 : 3.6)), 196, 86); g.textAlign = 'left'; g.font = F(500, 15); g.fillStyle = C.dim; g.fillText(mph ? 'mph' : 'km/h', 203, 86);
    // pedals
    const ph = 62, py = 32; g.fillStyle = C.faint; g.fillRect(247, py, 5, ph); g.fillRect(256, py, 5, ph); g.fillStyle = C.red; g.fillRect(247, py + ph * (1 - car.brake), 5, ph * car.brake); g.fillStyle = C.teal; g.fillRect(256, py + ph * (1 - car.throttle), 5, ph * car.throttle);
    // tyres
    const w = car.wheels, wt = (i) => w[i].temp ?? car.tyreTemp ?? 90, ww = (i) => w[i].wear ?? car.tyreWear ?? 0; tyre(286, 35, 0, wt(0), ww(0)); tyre(318, 35, 0, wt(1), ww(1)); tyre(286, 70, 0, wt(2), ww(2)); tyre(318, 70, 0, wt(3), ww(3)); const D = damageOf(car); g.fillStyle = D > 2 ? C.red : D ? C.amber : C.faint; g.beginPath(); g.moveTo(307, 34); g.lineTo(312, 62); g.lineTo(312, 90); g.lineTo(302, 90); g.lineTo(302, 62); g.closePath(); g.fill(); if (D) { g.fillStyle = D > 2 ? C.red : C.amber; g.fillRect(278, 30, 58, 64); g.fillStyle = D > 2 ? C.paper : C.ink; g.textAlign = 'center'; g.font = F(560, 13); g.fillText('Damage', 307, 56); g.font = F(740, 14.5); g.fillText(DMG[D], 307, 76); g.textAlign = 'left'; }
    // energy and DRS
    const bx = 14, by = 120, bw = 222; g.fillStyle = C.dim; g.font = F(600, 14.5); g.fillText(car.boost ? 'Boost' : 'Energy', bx, by - 7); g.textAlign = 'right'; g.fillText(Math.round((car.ers || 0) * 100) + '%', bx + bw, by - 7); g.fillStyle = C.faint; g.fillRect(bx, by, bw, 9); g.fillStyle = car.boost ? C.orange : C.teal; g.fillRect(bx, by, bw * (car.ers || 0), 9);
    const dx = 252, dy = 105, dw = 80, dh = 27; g.textAlign = 'center'; g.font = F(720, 16); if (car.drs) { g.fillStyle = C.teal; g.fillRect(dx, dy, dw, dh); g.fillStyle = C.ink; } else if (car.drsAvailable) { g.strokeStyle = C.teal; g.lineWidth = 2; g.strokeRect(dx + 1, dy + 1, dw - 2, dh - 2); g.fillStyle = C.paper; } else { g.fillStyle = 'rgba(245,239,228,.12)'; g.fillRect(dx, dy, dw, dh); g.fillStyle = 'rgba(245,239,228,.42)'; } g.fillText('DRS', dx + dw / 2, dy + 19.5);
  }
  const order0 = () => race.order[0], gapText = (c, i) => { if (c.finished) return i ? '+' + (c.timing.finishTime - order0().timing.finishTime).toFixed(1) : 'Winner'; if (race.phase === 'grid') return ''; if (!i) return 'Leader'; const g = c.timing?.gapAhead; return Number.isFinite(g) ? '+' + Math.abs(g).toFixed(1) : ''; };
  function update5Hz() {
    const order = race.order, myI = Math.max(0, order.indexOf(car)), first = split ? Math.max(0, Math.min(order.length - visibleRows, myI - 2)) : 0; put(pos, myI + 1);
    order.forEach((c, i) => { const r = rows.find((q) => q._c === c); if (!r) return; const k = i - first, vis = k >= 0 && k < visibleRows; if (r._k !== k) { r._k = k; r.style.transform = `translateY(calc(var(--u) * ${k * 27}))`; r.style.opacity = vis ? 1 : 0; } put(r._p, i + 1); put(r._g, gapText(c, i)); });
    const t = car.timing || {}; put(lap, Math.max(1, Math.min(race.laps, t.lap || 1))); put(lastT, lapTime(t.lastLap)); put(bestT, lapTime(t.bestLap)); if (penRow.hidden === !!t.penalties) penRow.hidden = !t.penalties; put(penT, `+${t.penalties || 0} s`); cls(lastT, 'none', !t.lastLap); cls(bestT, 'none', !t.bestLap); cls(bestT, 'fast', t.bestLap > 0 && race.fastestLap?.car === car);
    const S = t.sectors, B = t.bestSectors, prev = t.lastSectors, s = (t.sector || 1) - 1;
    sec.forEach((n, i) => { const done = i < s && S[i] > 0, v = done ? S[i] : holdT > 0 ? prev[i] : 0, ref = B[i]; const col = v > 0 ? (!(ref > 0) || v <= ref + 1e-4 ? C.teal : C.amber) : i === s && race.phase === 'racing' ? 'rgba(245,239,228,.62)' : ''; if (n._c !== col) { n._c = col; n.style.background = col; } });
    const a = car.assists.autoDrive && !car.finished; if (a && !autoWas) autoT = 6; autoWas = a; if (autoT > 0) autoT -= 0.18; cls(badge, 'show', a); cls(badge, 'brief', autoT <= 0); if (a) put(badge.lastChild, game.ui.takeOver?.(view.player) || ''); cls(wrong, 'show', (car.wrongWay || t.wrongWay) && !car.finished);
    const fl = race.yellow && race.yellowNear?.(car) ? 'yellow' : ''; if (flag._f !== fl) { flag._f = fl; flag.className = 'flag' + (fl ? ' show ' + fl : ''); if (fl) flag.textContent = 'Yellow flag'; }
  }
  return {
    el, layout, say, view, foot(text) { put(foot, text); cls(foot, 'show', !!text); }, setSplit(s) { split = s; visibleRows = s ? 5 : cars.length; el.classList.toggle('split', s); rows.forEach((r) => { r._k = NaN; }); slow = 9; },
    /** c: this player's coach. */
    coach(c) {
      const g = c.grid; if (g !== cardKind) { cardKind = g; if (g) card.replaceChildren(h('b', null, g.name), ...g.grid.map(([k, w]) => h('div', null, h('kbd', null, k), h('span', null, w))), h('small', null, 'H hides driving tips')); } cls(card, 'show', !!g);
      const t = c.alert || c.tip; if (t) put(tip, t); const me = game.input.players[view.player], cool = me?.cool || 0, k = cool ? cool / 8 : me?.hold || 0; put(ringText, cool ? `Wait ${Math.ceil(cool)}` : 'Reset'); cls(ring, 'cool', !!cool); cls(tip, 'show', !!t && k < 0.05); cls(tip, 'urgent', !!c.alert); cls(ring, 'show', k > 0.05); if (k > 0) ring.style.setProperty('--k', k.toFixed(3));
      const d = damageOf(car); if (d !== dmg) { if (d > dmg) say(DAMAGE[d], d > 2 ? 'red' : 'amber', 3); dmg = d; }
    },
    big(text, sub, t = 3) { big.replaceChildren(h('b', null, text), sub ? h('span', null, sub) : ''); big.classList.add('show'); bigT = t; },
    update(dt) {
      if ((slow += dt) > 0.18) { slow = 0; update5Hz(); }
      const t = car.timing || {}, grid = race.phase === 'grid'; if (t.lastLap && t.lastLap !== lastLapSeen) { lastLapSeen = t.lastLap; holdT = 5; } holdT = Math.max(0, holdT - dt);
      put(cur, holdT > 0 ? lapTime(t.lastLap) : grid ? '0:00.0' : lapTime(t.lapTime || 0.001).slice(0, -2)); if (race.phase === 'racing' && !car.finished) deltaTick(t); if (t.lap !== prevLap) { prevLap = t.lap; lapDelta = prevBest ? t.lastLap - prevBest : NaN; prevBest = t.bestLap; } const dv = holdT > 0 ? lapDelta : live; const ds = Number.isFinite(dv) && Math.abs(dv) > 0.0005 ? delta(dv, holdT > 0 ? 3 : 2) : ''; put(dl, ds); cls(dl, 'up', dv < 0); cls(cur, 'hold', holdT > 0);
      cls(gantry, 'show', grid || goT > 0); if (grid) { wasGrid = true; const n = race.lights || 0; lamps.forEach((l, i) => cls(l, 'on', i < n)); } else if (wasGrid) { wasGrid = false; goT = 0.9; lamps.forEach((l) => cls(l, 'on', false)); if (race.time < 3) this.big('Go', '', 0.9); } goT = Math.max(0, goT - dt);
      if (noticeT > 0) { noticeT -= dt; if (noticeT <= 0) notice.className = 'notice'; } else if (noticeT > -0.25) noticeT -= dt; else if (queue.length) { const q = queue.shift(); notice.textContent = q.text; notice.className = 'notice show ' + q.kind; noticeT = q.t; }
      if (bigT > 0 && (bigT -= dt) <= 0) big.classList.remove('show');
      dash(dt); map();
    },
    destroy() { el.remove(); },
  };
}
