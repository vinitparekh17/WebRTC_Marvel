// Live television graphics for the broadcast pane. No gauges: this pane tells the story of the whole race.
// Same interface as createHud: {el, view, layout, say, big, update, destroy}.
import { h, lapTime, visible, onColor } from './dom.js'; import { trackShape, trackSvg } from './trackmap.js'; import { MARK } from './brand.js'; import { P } from '../physics/params.js';
const SEAT = ['var(--orange)', 'var(--teal)'], ROW = 28; // the 134 in layout() is the lap line, the margins and the flag row under the list

export function createBroadcast({ root, track, view, game }) {
  const race = game.race, cars = game.cars, memo = new Map(), put = (n, v) => { if (memo.get(n) !== v) { memo.set(n, v); n.textContent = v; } }, on = (n, c, v) => { v = !!v; const k = n._k || (n._k = {}); if (k[c] !== v) { k[c] = v; n.classList.toggle(c, v); } };
  /* timing tower */
  const lap = h('b'), flag = h('div.tvflag'), rows = cars.map((c) => { const p = h('span.p'), a = h('i.mv'), g = h('span.g'), r = h('div.tvrow', { style: { '--team': visible(c.team), '--me': c.isPlayer ? SEAT[c.playerIndex] : null } }, p, h('i.bar'), h('span.n', null, c.driver.short), a, g); if (c.isPlayer) r.classList.add('human'); Object.assign(r, { _c: c, _p: p, _a: a, _g: g, _pos: 0, _t: 0 }); return r; });
  const mode = h('span', null, 'Gap ahead'), list = h('div.tvrows', null, rows), tower = h('div.tvtower', null, h('div.tvhead', null, h('span.live', null, h('i'), 'Live'), h('div.tvlap', null, h('em', null, 'Lap'), lap, h('span', null, '/' + race.laps))), h('div.tvsub', null, h('i', { svg: MARK }), mode), list, flag);
  /* lower third, battle, bugs, map, lights */
  const no = h('b.no'), name = h('strong'), team = h('span'), fact = h('span.fact'), lower = h('div.lower', null, no, h('div', null, name, h('div.ln', null, team, fact)));
  const side = () => { const n = h('span'), b = h('b'), p = h('em'); return Object.assign(h('div.side', null, p, h('i'), b, n), { _n: b, _p: p, _t: n }); }, A = side(), B = side(), gapN = h('b'), trend = h('span'), dots = [h('i.a'), h('i.b')], battle = h('div.battle', null, A, h('div.mid', null, gapN, h('div.road', null, dots), trend), B);
  const bug = h('div.bug'), mapEl = h('div.tvmap', { svg: trackSvg(track, 250, 138) }), pips = cars.map((c) => { const p = h('i', { style: { '--team': c.isPlayer ? SEAT[c.playerIndex] : visible(c.team) } }); if (c.isPlayer) p.className = 'human'; p._c = c; return p; }); mapEl.append(...pips); const shape = trackShape(track, 250, 138, 10);
  const lamps = [0, 1, 2, 3, 4].map(() => h('i')), gantry = h('div.gantry.tvg', null, lamps), big = h('div.big');
  const el = h('div.hud.tv', null, tower, lower, battle, mapEl, h('div.tc', null, gantry), bug, big); root.append(el);

  let slow = 9, feat = null, featT = 0, lowerT = 0, rival = null, rivalT = 0, hist = [], bugT = 0, queue = [], bigT = 0, small = false, swapT = 0, toLeader = false, u = 1, grid0 = race.phase === 'grid', winner = false;
  /** Real lengthwise overlap: at speed a gap of 0.2 s is still more than two car lengths. */
  const alongside = (a, b) => { let d = Math.abs(a.s - b.s); d = Math.min(d, track.length - d); return d < 2 * P.halfL - 0.4 && Math.abs(a.lateral - b.lateral) > 1; };
  const gapTo = (b) => b.timing?.gapAhead ?? NaN;
  function layout(W, H) { const [x, y, w, hh] = view.rect; el.style.cssText += `;left:${x * W}px;top:${y * H}px;width:${w * W}px;height:${hh * H}px`; small = hh < 0.9; u = small ? Math.max(0.6, Math.min((hh * H - 16) / (134 + cars.length * ROW), (w * W) / 1350)) : Math.max(0.62, Math.min((w * W) / 1500, (hh * H) / 860)); el.style.setProperty('--u', u + 'px'); el.classList.toggle('half', small); list.style.height = `calc(var(--u) * ${cars.length * ROW})`; }
  function say(text, kind = '', t = 4, team = '') { if (queue.length < 3) queue.push({ text, kind, t, team }); }
  const ord = (n) => 'P' + n, row = (c, k) => { put(k._p, ord(c.position)); put(k._n, names(c)); put(k._t, c.team.name); k.style.setProperty('--team', visible(c.team)); };
  function feature(c) { feat = c; featT = 0; lowerT = 6.5; const col = visible(c.team); put(no, c.driver.number); no.style.background = col; no.style.color = onColor(col); put(name, c.driver.name); put(team, c.team.name); }
  function slowTick(dt) {
    const order = race.order, grid = race.phase === 'grid'; swapT += dt; if (swapT > 14) { swapT = 0; toLeader = !toLeader; } put(mode, grid ? 'Starting order' : race.flag === 'chequered' ? 'Finish' : toLeader ? 'Gap to leader' : 'Gap ahead'); put(lap, Math.max(1, Math.min(race.laps, order[0].timing?.lap || 1)));
    order.forEach((c, i) => {
      const r = rows.find((q) => q._c === c); if (!r) return; if (r._i !== i) { r._i = i; r.style.transform = `translateY(calc(var(--u) * ${i * ROW}))`; } put(r._p, i + 1);
      if (r._pos && r._pos !== i + 1 && !grid && race.time > 2) { r._t = 4.5; r._up = i + 1 < r._pos; } r._pos = i + 1; if (r._t > 0) r._t -= dt; on(r, 'up', r._t > 0 && r._up); on(r, 'down', r._t > 0 && !r._up); on(r, 'on', c === view.shot?.car || c === view.shot?.rival);
      const T = c.timing || {}, g = toLeader ? T.gapLeader : T.gapAhead; put(r._g, grid ? '' : c.finished ? (i ? '+' + Math.max(0, T.finishTime - order[0].timing.finishTime).toFixed(1) : lapTime(T.finishTime).slice(0, -2)) : !i ? 'Leader' : T.lapsDown > 0 ? `+${T.lapsDown} lap${T.lapsDown > 1 ? 's' : ''}` : Number.isFinite(g) ? '+' + Math.abs(g).toFixed(1) : '');
      on(r, 'pen', T.penalties > 0);
    });
    const y = race.yellow; flag.className = `tvflag${y ? ' show yellow' : race.flag === 'chequered' ? ' show cheq' : race.lastLap ? ' show last' : ''}`; put(flag, y ? 'Yellow flag' : race.flag === 'chequered' ? 'Chequered flag' : race.lastLap ? 'Final lap' : '');
    /* who is on screen: wait until a shot has settled, so quick cuts do not flash names */
    const shot = view.shot, c = shot?.car || view.car, r = shot?.rival && !shot.rival.finished && !c.finished ? shot.rival : null; if (!c) return;
    if (c !== feat) { featT += dt; if (featT > 0.5) feature(c); } else { featT += dt; lowerT -= dt; if (lowerT < -16) lowerT = 6.5; }
    on(el, 'onb', shot?.kind === 'board' || shot?.kind === 'rear');
    if (r !== rival) { rival = r; rivalT = 0; hist = []; } else if (r) rivalT += dt;
    const fight = rival && rivalT > 0.6 && !grid && Math.abs(c.position - r.position) === 1;
    if (fight) {
      const [f, b] = c.position < r.position ? [c, r] : [r, c], g = gapTo(b); row(f, A); row(b, B); put(gapN, Number.isFinite(g) ? g.toFixed(2) : ''); hist.push([race.time, g]); while (hist.length > 2 && race.time - hist[0][0] > 6) hist.shift();
      const d = hist.length > 8 ? g - hist[0][1] : 0, s = alongside(f, b) ? 'Side by side' : g < 0.25 ? 'Nose to tail' : d < -0.06 ? 'Closing' : d > 0.06 ? 'Pulling away' : 'Holding'; put(trend, s); trend.className = s === 'Closing' || s === 'Side by side' || s === 'Nose to tail' ? 'hot' : ''; battle.style.setProperty('--gap', Math.min(1, Math.max(0.06, g / 1.6)).toFixed(3));
    }
    on(battle, 'show', fight && !winner); on(lower, 'show', feat && lowerT > 0 && !fight);
    if (feat) put(fact, feat.finished ? `Finished ${ord(feat.position)}` : grid ? `Starts ${ord(feat.position)}` : feat.position === 1 ? 'Race leader' : `${ord(feat.position)}, ${Number.isFinite(feat.timing?.gapAhead) ? Math.abs(feat.timing?.gapAhead).toFixed(1) : '-'} s behind ${race.order[feat.position - 2]?.driver.short || ''}`);
  }
  const names = (c) => c.driver.name.split(' ').pop();
  return {
    el, view, layout, say, big(text, sub, t = 3) { big.replaceChildren(h('b', null, text), sub ? h('span', null, sub) : ''); big.classList.add('show'); bigT = t; },
    /** Race events become on-screen bugs. */
    event(e) {
      const c = e.car; if (e.type === 'fastestLap') say(`Fastest lap: ${names(c)}, ${lapTime(e.lapTime)}`, 'teal', 5, c); else if (e.type === 'penalty') say(`${names(c)}: ${e.seconds} second penalty, ${String(e.reason).toLowerCase()}`, 'amber', 5, c);
      else if (e.type === 'overtake' && (e.position <= 6 || c.isPlayer || e.other?.isPlayer)) say(`${names(c)} passes ${names(e.other)} for ${ord(e.position)}`, '', 3.6, c); else if (e.type === 'lastLap') say('Final lap', 'orange', 4); else if (e.type === 'drsEnabled') say('DRS enabled', 'teal', 3);
      else if (e.type === 'chequered') { winner = true; feature(c); say(`${c.driver.name} wins at Costa Halcyon`, 'orange', 7, c); } else if (e.type === 'yellow' && e.on && c) say(`${names(c)} has stopped on the circuit`, 'amber', 4, c);
    },
    update(dt) {
      if ((slow += dt) > 0.12) { slowTick(Math.min(1, slow)); slow = 0; }
      const grid = race.phase === 'grid'; on(gantry, 'show', grid); if (grid) { grid0 = true; lamps.forEach((l, i) => on(l, 'on', i < race.lights)); } else if (grid0) { grid0 = false; if (race.time < 3) say('Lights out', 'teal', 2.4); }
      if (bugT > 0) { bugT -= dt; if (bugT <= 0) bug.classList.remove('show'); } else if (bugT > -0.35) bugT -= dt; else if (queue.length) { const q = queue.shift(); bug.textContent = q.text; bug.style.setProperty('--team', q.team ? visible(q.team.team) : 'transparent'); bug.className = 'bug show ' + q.kind; bugT = q.t; }
      if (bigT > 0 && (bigT -= dt) <= 0) big.classList.remove('show');
      for (const p of pips) p.style.transform = `translate(calc(var(--u) * ${shape.X(p._c.renderPos.x).toFixed(1)}), calc(var(--u) * ${shape.Y(p._c.renderPos.z).toFixed(1)}))`;
    },
    destroy() { el.remove(); },
  };
}
