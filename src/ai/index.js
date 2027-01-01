// Computer drivers. They steer the same physical car as the player through the same pedals; nothing here touches forces.
// Three precomputed lines (race, left corridor, right corridor) keep two cars apart through a corner:
// w = -1..0..+1 blends between them, and lateral bounds derived from neighbours keep a car's width of room.
import { P } from '../physics/params.js';
import { getLines, getRacingLine, easedSpeeds } from './line.js';
import { driverForm, tyreLife } from './form.js';
export { getRacingLine };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), wrap = (a) => (a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a);
const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const ERR = { cost: 0.1, wide: 1.2 }; // a scruffy corner: early on the brakes, off the line, late on the power. It costs about half a second and lets the next car in
const WAVE = 0.03; // how much a driver's effort swings through a race
const SEP0 = 2.45; // centre to centre room given to a car alongside
/** What difficulty 0..1 means at the wheel: corner speed, share of the car's braking used, and throttle opening. Same car, same grip, same power. */
/** Difficulty to bot pace. Straight through, except that Casual (0.35) sits a little nearer Club than its number says, so that a tidy driver has a race there. */
const CASUAL = 0.475, paceOf = (d) => (d <= 0.1 || d >= 0.6 ? d : d < 0.35 ? 0.1 + ((d - 0.1) / 0.25) * (CASUAL - 0.1) : CASUAL + ((d - 0.35) / 0.25) * (0.6 - CASUAL));
const ease = (d) => { const q = 1 - clamp(d, 0, 1); return { corner: 1 - 0.2 * q - 0.045 * q * q, brake: 1 - 0.42 * q - 0.18 * q * q, throttle: 1 - 0.2 * q - 0.1 * q * q }; };

export function createDriverAI({ car, track, driver, difficulty = 0.8, seed = (Math.random() * 1e9) | 0 }) {
  const L = getLines(track), N = track.N, len = track.length, rnd = mulberry(seed ^ (driver.number * 7919)), out = { steer: 0, throttle: 0, brake: 0, gearUp: false, gearDown: false, drs: false, boost: false, steerAngle: 0, reverse: false, reset: false };
  const skill = driver.skill ?? 0.93, form = driverForm(driver, seed, car.id), aggr = form.aggression; // some days are better than others
  const Q = ease(Math.round(paceOf(difficulty) * 40) / 40), E = easedSpeeds(track, Q.corner, Q.brake), own = 0.981 + (skill - 0.93) * 0.16 + form.pace, pace = Q.corner * own;
  const reaction = 0.24 + rnd() * 0.12 + (1 - skill) * 0.6 + (1 - difficulty) * 0.15 - form.start * 0.14;
  const ai = {
    w: 0, wT: 0, shift: 0, lastClock: -1, tick: (rnd() * 6) | 0, target: null, side: 0, attackT: 0, defended: false, defendT: 0, state: 'race', lo: -99, hi: 99, vCap: 999, wob: 0, wobT: 0, noise: 0, mistake: 0, mistakeKind: 0, nextMistake: 20 + rnd() * 60, arcAt: -1, life: 0, capDec: 0, ease: 0, slip: 0, rate: own, press: 0, concede: false, giveT: 0, giveSide: 0, startT: 0, followT: 0, pace, yieldT: 0, by: null, byY: 0, byLo: -99, byHi: 99, wave: rnd() - 0.5, waveT: 12 + rnd() * 30, push: 0, jamT: 0, jamN: 0, revT: 0, lostT: 0, gapF: 99, gapB: 99, band: 1,
  };
  const at = (arr, i, f) => arr[i] + (arr[(i + 1) % N] - arr[i]) * f;
  const angAt = (arr, i, f) => { const a = arr[i]; return a + wrap(arr[(i + 1) % N] - a) * f; };
  const lineAt = (arrName, i, f, w) => { const r = at(L.race[arrName], i, f); if (!w) return r; const o = at((w < 0 ? L.left : L.right)[arrName], i, f); return r + (o - r) * Math.abs(w); };
  const vbAt = (i, f, w) => { const r = at(E.race, i, f); return w ? r + (at(w < 0 ? E.left : E.right, i, f) - r) * Math.abs(w) : r; };
  const gapTo = (o) => { let d = o.s - car.s; if (d > len / 2) d -= len; else if (d < -len / 2) d += len; return d; };
  const half = len / N;

  /** Room on one side: is the lane at lateral y clear of cars from just behind to a little ahead of the target? */
  function laneClear(cars, y, dMax, ignore) {
    for (const o of cars) { if (o === car || o === ignore) continue; const d = gapTo(o); if (d < -9 - Math.max(0, o.speed - car.speed) * 0.7 || d > dMax) continue; if (Math.abs(o.lateral - y) < 2.3 && !(d > 7 && o.speed > car.speed + 1)) return false; }
    return true;
  }

  /** Stopped or crawling where cars should be racing: something to drive around, not to follow. */
  const isObstacle = (o, race) => !o.hold && !(race && race.phase === 'grid') && (race && race.time < 3.5 ? race.time > 0.75 && o.speed < 1 && car.speed > 1.5 || race.time > 1.5 && o.speed < 2 : o.speed < Math.max(7, L.race.speed[o.trackIndex] * 0.3));
  const girth = (o) => 0.98 * Math.abs(Math.cos(o.headingError)) + 2.72 * Math.abs(Math.sin(o.headingError)); // half the width it blocks
  const obs = [];
  /** Find the gap past stopped cars, hold it, and only slow as much as the sidestep needs. */
  function bypass(cars, v, i) {
    let first = null; for (const q of obs) if (q.d > -6.4 && (!first || q.d < first.d)) first = q;
    if (!first) { ai.by = null; return; }
    const k = (i + Math.round(Math.max(0, first.d) / half) + N) % N, reach = (m) => obs.filter((q) => q.d > -6.4 && q.d < first.d + m), edge = track.half[k] - 0.9, wide = Math.min(edge + 1.6, Math.min(track.wallL[k], track.wallR[k]) - 1.5), y0 = lineAt('lateral', k, 0, 0);
    let near = reach(13 + v * 1.1); const gapIn = (w) => near.some((q) => [q.y - q.sep, q.y + q.sep].some((y) => Math.abs(y) < w && free(y)));
    const free = (y) => near.every((q) => Math.abs(y - q.y) >= q.sep - 0.01);
    let best = null, bc = 1e9; const grass = Math.min(track.half[k] + 5, Math.min(track.wallL[k], track.wallR[k]) - 1.6);
    if (!free(y0) && !gapIn(wide)) near = reach(13); // no single lane past everyone: take them one at a time
    // cars already moving beside us, or about to be, own their lane: we slot in behind them
    let lo = -99, hi = 99; for (const o of cars) { if (o === car || o.ghost > 0 || obs.some((q) => q.o === o)) continue; const d = gapTo(o); if (d < 6.5 && (d > -5.8 || (o.speed > 6 && o.speed > v + 3 && d > -5.8 - clamp(o.speed - v, 0, 12) * 0.9))) { if (o.lateral > car.lateral) hi = Math.min(hi, Math.max(car.lateral - 0.3, o.lateral - 2.5)); else lo = Math.max(lo, Math.min(car.lateral + 0.3, o.lateral + 2.5)); } }
    ai.byLo = lo; ai.byHi = hi;
    for (let n = -2; n < near.length * 2; n++) {
      const y = n < 0 ? clamp(n < -1 ? car.lateral : y0, -edge, edge) : near[n >> 1].y + (n & 1 ? 1 : -1) * near[n >> 1].sep; if (Math.abs(y) > grass || !free(y)) continue;
      let c = Math.abs(y - car.lateral) + Math.abs(y - y0) * 0.25 + (Math.abs(y) > edge ? 2 : 0) + (Math.abs(y) > wide ? 12 : 0) - (ai.by && (y - first.y) * (ai.byY - first.y) > 0 ? 1.5 : 0);
      if (y > hi + 0.2 || y < lo - 0.2) c += 4;
      for (const q of near) if (q.d < 12 && (q.y - car.lateral) * (q.y - y) < 0) c += 5; // the far side of a car that is right in front
      if (c < bc) { bc = c; best = y; }
    }
    if (best === null) best = car.lateral >= first.y ? edge : -edge;
    ai.by = first.o; ai.byY = best; for (const q of near) if (q.y <= best) ai.lo = Math.max(ai.lo, Math.min(q.y + q.sep, best)); else ai.hi = Math.min(ai.hi, Math.max(q.y - q.sep, best));
    for (const q of obs) { // arrive only when the sidestep is done; a speed we could still stop from is always fine
      const room = q.d - 5.7, lean = clamp(-Math.sign(best - q.y) * Math.tan(clamp(car.headingError, -0.7, 0.7)) * (room + 0.8), -0.3, 1.2); // ground the nose will still gain on the way there
      const now = q.sep - 0.5 - Math.sign(best - q.y) * (car.lateral - q.y) - lean, then = q.sep - 0.45 - Math.abs(q.y - best); if (q.d < 0 || (now <= 0 && then <= 0)) continue;
      const vo = Math.max(0, q.o.forwardSpeed - 1), side = Math.max(0, now + 0.3), wait = best > hi + 0.2 || best < lo - 0.2;
      const stop = Math.sqrt(vo * vo + 2 * 13 * Math.max(0, room - 2)), go = then > 0 || wait ? 0 : vo + room / (side / (1 + Math.min(4, v * 0.07)) + 0.3);
      ai.vCap = Math.min(ai.vCap, room < 0.9 && now > 0.15 ? Math.min(vo, 2) : Math.max(2.6, go, stop)); if (now > 0) ai.gapF = Math.min(ai.gapF, room);
    }
  }

  const isSlow = (o) => o.speed < L.race.speed[o.trackIndex] * 0.55 && !(o.hold);

  function think(cars, race, dt) {
    const v = car.speed, i = car.trackIndex, toBrake = L.toBrake[i], turn = L.turnIn[i], ins = L.inside[i], corner = Math.abs(track.curv[i]) > 0.006, lap1 = race && race.phase === 'racing' && race.time < 14, cool = car.finished;
    ai.lo = -99; ai.hi = 99; ai.vCap = 999; ai.capDec = 0; let ahead = null, dA = 1e9, behind = null, dB = 1e9, sideL = null, sideR = null, dSide = 0, nose = false, attack = false, defend = false;
    const myPath = (d) => { const k = (i + Math.round(d / half) + N) % N; return lineAt('lateral', k, 0, ai.w) + ai.shift; };
    // turning cars are effectively wider: tails and noses swing out
    const kNear = Math.max(Math.abs(track.curv[i]), Math.abs(track.curv[(i + 6) % N])), SEP = SEP0 + Math.min(1, kNear / 0.03) * 1.05, tight = corner || turn < v * 0.5;
    obs.length = 0; ai.gapF = ai.gapB = 99;
    for (const o of cars) {
      if (o === car || o.ghost > 0) continue; let d = gapTo(o); if (d > 30 + v * 2.2 && d > 160 || d < -60) continue;
      if (d < 0 && Math.abs(o.lateral - car.lateral) < 1.9) ai.gapB = Math.min(ai.gapB, -d - 5.6);
      if (isObstacle(o, race)) { if (d > -7) obs.push({ o, d, y: o.lateral + clamp(o.lateralSpeed, -2, 2) * 0.6, sep: girth(o) + 1.6 }); if (ai.target === o) ai.target = null; continue; }
      if (d > 160) continue;
      if (kNear > 0.004 && Math.abs(d) < 25) d *= clamp(1 + track.curv[i] * (o.lateral + car.lateral) * 0.5, 0.6, 1.3); // arc length shrinks on the inside of a bend
      const dl = o.lateral - car.lateral;
      if (Math.abs(d) < 6.3 && Math.abs(dl) < 8.5) { // alongside: leave a car's width
        if (dl >= 0) { ai.hi = Math.min(ai.hi, o.lateral + clamp(o.lateralSpeed, -4, 0.5) * 0.35 - SEP); if (!sideR || Math.abs(d) < Math.abs(dSide)) sideR = o; } else { ai.lo = Math.max(ai.lo, o.lateral + clamp(o.lateralSpeed, -0.5, 4) * 0.35 + SEP); if (!sideL) sideL = o; } dSide = d;
        if (tight && d > 2.2) ai.vCap = Math.min(ai.vCap, o.speed - 1.2); // not far enough alongside at turn-in: concede the corner
        // tangled nose to tail: whoever is behind lifts
        if (Math.abs(dl) < 1.9 && d > 3) nose = true, ai.vCap = Math.min(ai.vCap, o.speed - 0.8);
        continue;
      }
      if (d < 0 && d > -13 && o.speed > v - 1) { if (dl > 1.6) ai.hi = Math.min(ai.hi, Math.max(car.lateral + 0.2, o.lateral - SEP)); else if (dl < -1.6) ai.lo = Math.max(ai.lo, Math.min(car.lateral - 0.2, o.lateral + SEP)); } // do not chop across a nose
      if (d > 0) {
        const y = d < 25 ? (myPath(d * 0.5) + car.lateral) / 2 : myPath(d), ol = Math.min(Math.abs(o.lateral - y), Math.abs(o.lateral - myPath(d)) + (d < 25 ? 0.15 : 0)), hazard = isSlow(o) && o.speed < v * 0.75;
        const dOther = Math.abs(o.lateral - car.lateral);
        const drift = Math.abs(o.lateral + clamp(o.lateralSpeed, -5, 5) * 0.5 - y);
        if (d < 8 && ol < 2) nose = true;
        // every line meets at the apex, so on the way in a car ahead blocks the road unless we are committed beside it
        const funnel = d < 32 && turn < v * 1.1 && !(ai.target === o && Math.abs(ai.w) > 0.6 && d < 8.5 + (ai.adv || 0) * 130 && dOther > 2.4);
        if (funnel || ol < (hazard ? 3 : 2.25) || (d < 25 && drift < 2.1) || (d < 14 && dOther < (tight || turn < v * 0.9 ? 3.2 : turn < v * 1.8 ? 2.65 : 2.1))) {
          const gap = d - 5.6, room = lap1 ? 2.2 + v * 0.05 : cool ? 7 : 0.7 + v * (o.isPlayer ? 0.04 : 0.028) + (tight ? 0.8 : 0), dec = lap1 ? 9 : 14;
          const os = o.speed - clamp((car.gLong - o.gLong) * 3.2, 0, 7) - (o.isPlayer ? 0.6 : 0); // they are slowing harder than we are: expect more of it
          const brakeSafe = Math.sqrt(Math.max(0, os * os + (gap > room ? 2 * dec * (gap - room) : (cool ? -6 : -30) * (room - gap)))), chase = !lap1 && !cool && toBrake > v * 0.7 && !corner ? os + (gap - room - 0.15 * v * clamp(1.35 - toBrake / (2 * v), 0, 1)) * 0.95 : 0;
          // a car driving normally brakes and turns where we will: keep a time gap to it rather than fearing its lower speed
          const oi = o.trackIndex, dRace = o.lateral - L.race.lateral[oi], blend = clamp((Math.abs(dRace) - 0.5) / 2.5, 0, 1), side = (dRace < 0 ? L.left : L.right).speed, me = (i + Math.round(v * 0.08 / half)) % N; // a car off the racing line will be slower at the apex
          const his = L.race.speed[oi] + Math.min(0, side[oi] - L.race.speed[oi]) * blend, mine = L.race.speed[me] + Math.min(0, side[me] - L.race.speed[me]) * blend;
          const ratio = o.speed / his, tau = (gap - 0.5) / Math.max(8, v), normal = ratio > 0.8 && !cool && tau > 0.11 ? mine * Math.min(1.0, ratio) * (1 + clamp((tau - (o.isPlayer ? 0.24 : lap1 ? 0.24 : 0.17)) * 0.9, -0.3, 0.08)) : 0;
          // going for a pass on a straight: run up as fast as the closing speed can still be shed
          const run = ai.target === o && !lap1 && toBrake > v * 0.6 && !corner ? os + 0.7 * Math.sqrt(20 * Math.max(0, gap - (dOther < 2.2 ? 3.5 : 1.5))) : 0;
          const reach = Math.sqrt(os * os + 2 * (10.5 + 0.22 * v) * (turn < v * 0.6 ? 0.9 : 1) * Math.max(0, gap - (dOther < 2.2 && toBrake < v * 0.7 ? 2.4 : ai.target === o ? 0.2 : 0.5))); // whatever else, never a speed that full braking could not undo
          const capTo = Math.max(brakeSafe, Math.min(reach, Math.max(chase, normal, run))); if (capTo < ai.vCap) { ai.vCap = capTo; ai.capDec = gap < 12 ? clamp(-o.gLong * 9.81, 0, 48) : 0; }
        }
        if (d < dA && (ol < 3.2 || dOther < 3)) { dA = d; ahead = o; }
      } else if (-d < dB) { dB = -d; behind = o; }
    }
    const slowAhead = ahead && ahead.speed < v * 0.75 && isSlow(ahead);
    ai.followT = ahead && dA < 9 + v * 0.6 ? ai.followT + dt : Math.max(0, ai.followT - dt * 2);
    ai.behindGap = dB; ai.aheadGap = dA;
    // how much quicker than the car ahead are we through the corners?
    if (ahead) { if (ai.estFor !== ahead) { ai.estFor = ahead; ai.est = ai.pace; } const oi = ahead.trackIndex; if (Math.abs(track.curv[oi]) > 0.01) ai.est += (Math.min(1.05, ahead.speed / L.race.vc[oi]) - ai.est) * dt * 0.35; }
    const adv = ahead && ai.estFor === ahead ? clamp(ai.pace - ai.est - 0.03, 0, 0.12) : 0; ai.adv = adv;
    // ---- attack
    if (ai.target) {
      const o = ai.target, d = gapTo(o); ai.attackT += dt; attack = true;
      const done = d < -7.5, lost = d > 8 + v * 0.75 || o.finished, late = d > 4.6 + aggr * 3 + adv * 90 && turn < v * 0.35 && !corner && toBrake < 5, stale = ai.attackT > 9 && d > 5, crowd = d > 1 && turn < v * 1.3 && cars.some((c) => c !== o && c !== car && Math.abs(gapTo(c) - d) < 6.5);
      const shut = d > 5.8 && Math.abs(o.lateral - (ai.side < 0 ? L.left : L.right).lateral[(i + Math.round(d / half)) % N]) < 2.2 && Math.abs(o.lateral - car.lateral) < 2.4; // the door closed
      if (shut && !ai.swapped && turn > v * 1.4 && laneClear(cars, (ai.side > 0 ? L.left : L.right).lateral[i], d + 8, o)) { ai.side = -ai.side; ai.swapped = true; } // go the other way round
      else if (shut && turn < v * 1.2) ai.attackT = 99;
      if (done || lost || late || stale || crowd || cool) { ai.why = done ? 'done' : lost ? 'lost' : late ? 'late' : crowd ? 'crowd' : ai.attackT >= 99 ? 'shut' : 'stale'; ai.target = null; ai.side = 0; ai.attackWait = done ? 0.3 : 1.2 + rnd(); attack = false; }
    }
    ai.attackWait = Math.max(0, (ai.attackWait || 0) - dt);
    if (!ai.target && ahead && !cool && ai.attackWait <= 0 && !(lap1 && race.time < 5)) {
      const closing = v - ahead.speed, range = slowAhead ? 140 : 7 + v * (0.22 + aggr * 0.14) + closing * 1.6, faster = closing > 0.6 || adv > 0.02 || (ai.followT > 1.2 - aggr * 0.8 && dA < 6 + v * 0.35);
      const chance = slowAhead || (!corner && turn > v * 0.9 && toBrake > v * (0.6 - aggr * 0.3));
      if (dA < range && faster && chance) {
        const o = ahead, prefer = ins || (o.lateral > 0 ? -1 : 1); let best = 0, bs = 0;
        for (const sd of [-1, 1]) {
          const lane = (sd < 0 ? L.left : L.right).lateral[(i + Math.round(dA / half)) % N], edge = track.half[i] - 1.1, room = sd < 0 ? o.lateral + edge : edge - o.lateral; if (room < SEP0 - 0.1) continue;
          if (!laneClear(cars, lane, dA + 12, o)) continue;
          const sc = 1 + (sd === prefer ? 0.9 : 0) + room * 0.12 - Math.abs(car.lateral - lane) * 0.06 + (slowAhead ? room * 0.3 : 0); if (sc > bs) { bs = sc; best = sd; }
        }
        // on the outside the move needs a real speed advantage
        if (best && (slowAhead || best === prefer || closing > 2.5 || aggr > 0.8 || adv > 0.03)) { ai.target = o; ai.side = best; ai.attackT = 0; ai.swapped = false; attack = true; }
      }
    }
    // ---- defend: one move to the inside, early, never once the other car has a nose alongside
    if (!ai.target && behind && !cool && !lap1 && !corner && !ai.defended && dB > 8 && dB < 8 + v * 0.22 && toBrake > 40 && toBrake < 260 && behind.speed > v - 0.3 && ins && aggr > 0.45 && race && (car.position < behind.position)) {
      if (Math.abs(behind.lateral - car.lateral) < 3.4) { ai.defended = true; ai.defendT = 5; ai.defSide = ins; }
    }
    if (corner) { ai.defended = false; }
    ai.defendT = Math.max(0, ai.defendT - dt); defend = ai.defendT > 0;
    if (corner && defend && turn < 1) ai.defendT = Math.min(ai.defendT, 0.6);
    // ---- held up someone quicker for a while: fighting on only costs both of them time. Leave the inside alone and breathe off the throttle on a straight, once
    const rival = behind && !behind.isPlayer && behind.ai ? behind.ai.debug : null, edgeOn = rival ? rival.rate - ai.rate : 0;
    ai.press = rival && dB < 9 + v * 0.3 && edgeOn > 0.009 && !lap1 && !cool ? ai.press + dt * (1 + Math.min(3, edgeOn * 70)) : Math.max(0, ai.press - dt * 2);
    const concede = !!rival && ai.press > 8 + aggr * 6 && !corner && turn > v * 0.5 && v > 45; if (concede) { defend = false; ai.defendT = 0; ai.target = null; ai.side = 0; attack = false; ai.attackWait = 5; if (dB < 20 || !ai.giveSide) ai.giveSide = -((rival.target === car ? rival.side : ins) || 1); ai.giveT = 2.5; }
    ai.giveT = behind && dB < 22 ? Math.max(0, ai.giveT - dt) : 0; if (!ai.giveT) ai.giveSide = 0; ai.concede = concede; // having opened the door, do not swing back across it at the corner
    // ---- choose the lane
    let wT = 0;
    if (ai.target) { const d = gapTo(ai.target); wT = ai.side; if (dA > 30 && !slowAhead) wT *= 0.4; if (toBrake > 230 && d > 15 + Math.max(0, v - ai.target.speed) * 3 && !slowAhead && v > 50) wT = 0; } // sit in the tow until it is worth pulling out
    else if (ai.giveSide) wT = ai.giveSide * 0.7;
    else if (defend) wT = ai.defSide * 0.75;
    if (sideL && sideR && turn < v * 1.8) { const dl = gapTo(sideL), dr = gapTo(sideR); if (dl > -1 || dr > -1) ai.vCap = Math.min(ai.vCap, (dl > dr ? sideL : sideR).speed - 1.8); } // three wide into a corner never works: the middle car backs out unless it leads
    if (sideL && sideR) wT = clamp((sideL.lateral + sideR.lateral) / 2 / 4, -0.6, 0.6); else if (sideR) wT = Math.min(wT, corner || turn < v * 2.2 || v < 62 ? -1 : -0.5); else if (sideL) wT = Math.max(wT, corner || turn < v * 2.2 || v < 62 ? 1 : 0.5);
    ai.wT = wT;
    // squeezed for room: the one further back gives way
    const lane = track.half[i] - 0.9; if ((ai.lo > lane || ai.hi < -lane || ai.lo > ai.hi) && dSide > -1.5) { ai.yieldT = 0.5; }
    if (ai.yieldT > 0) { ai.yieldT -= dt; const o = sideR || sideL; if (o) ai.vCap = Math.min(ai.vCap, o.speed - 2.5); }
    if (!nose || car.speed < 3) ai.vCap = Math.max(ai.vCap, nose ? 2.5 : 8); // never talk each other to a standstill
    if (obs.length) bypass(cars, v, i); else ai.by = null;
    if (ai.by) ai.wT = ai.w; // one sideways plan at a time: no changing lanes for a fight while going round a stopped car
    ai.arcAt = race && race.laps ? clamp(((car.progress || 0) / (Math.min(race.laps, 20) * len)) * 2 - 1, -1, 1) : 0; ai.life = race && race.laps ? tyreLife((ai.arcAt + 1) / 2) : 0;
    pacing(cars, race);
    ai.attack = attack || (ahead && dA < 62); ai.defend = defend || dB < 22; ai.lap1 = lap1; ai.side2 = !!(sideL || sideR);
    ai.state = cool ? 'cooldown' : ai.target ? 'attack' : defend ? 'defend' : sideL || sideR ? 'sideBySide' : ai.followT > 0.5 ? 'follow' : 'race';
  }

  /** Below difficulty 0.5 only, and only through how hard the driver tries: cars ahead of the nearest human ease off, the further ahead the more, so a slower player is not simply streamed past and left;
   *  cars more than 4 s behind push, by up to 12 % at 0.1 and 1 % at 0.35, so a tidy driver is chased home rather than left alone. At 0.1 (Beginner) that is up to 18 % of corner speed, at 0.35 (Casual) 2 %, from 0.5 up nothing. Grip and power are never touched,
   *  a car that is fighting another keeps its pace, and the change comes in over several seconds so nobody is seen to brake for the player. */
  function pacing(cars, race) {
    const amount = clamp(1 - difficulty / 0.5, 0, 1); let to = 1;
    if (amount && race && race.phase === 'racing' && race.time > 12 && !car.isPlayer) {
      let near = 1e9; for (const o of cars) if (o.isPlayer && !o.finished) { const g = ((car.progress || 0) - (o.progress || 0)) / 48; if (Math.abs(g) < Math.abs(near)) near = g; }
      if (near < 1e8) to = near > -0.5 ? 1 - 0.29 * amount ** 2.2 * clamp((near + 0.5) / 5, 0, 1) : 1 + 0.22 * amount ** 2.8 * clamp((-near - 4) / 5, 0, 1);
    }
    ai.band += clamp(to - ai.band, -0.0008, 0.0008);
  }

  function update(dt, cars, race) {
    const v = car.speed, i0 = car.trackIndex;
    if (ai.lastClock < 0 || car.clock - ai.lastClock > 0.06) { // (re)taking the wheel: start from where the car is
      ai.w = ai.wT = 0; ai.shift = car.lateral - at(L.race.lateral, i0, 0); ai.shiftV = 0; ai.target = null; ai.vb = 0;
    }
    ai.lastClock = car.clock;
    if ((ai.tick = (ai.tick + 1) % 6) === 0) think(cars, race, dt * 6);
    const racing = !race || race.phase !== 'grid';
    // ---- small human variation
    ai.wobT -= dt; if (ai.wobT <= 0) { ai.wobT = 0.8 + rnd() * 1.6; ai.wob = (rnd() - 0.5) * 2; } ai.noise += (ai.wob - ai.noise) * dt * 1.2;
    ai.nextMistake -= dt; if (ai.nextMistake <= 0) { ai.nextMistake = (40 + rnd() * 90) * (0.7 + (skill - 0.88) * 4) / form.errors; ai.mistake = 1.6 + rnd(); ai.mistakeKind = rnd() < 0.5 ? 1 : 2; } ai.mistake = Math.max(0, ai.mistake - dt);
    // ---- lateral plan
    const maxLat = 1.2 + Math.min(4.2, v * 0.075), inCorner = Math.abs(track.curv[i0]) > 0.008;
    const wr = ai.side2 ? 1.1 : inCorner ? 0.35 : ai.target ? 1.15 : 0.75; ai.w += clamp(ai.wT - ai.w, -dt * wr, dt * wr);
    const s = car.s, look = 0.09, pos = ((s + v * look) / len) * N, i = Math.floor(pos) % N, f = pos - Math.floor(pos);
    const f0 = (s / len) * N - Math.floor((s / len) * N), ii = Math.floor((s / len) * N) % N, base = lineAt('lateral', ii, f0, ai.w), lim = at(track.half, ii, f0) - 0.95 + 0.6 * Math.min(1, track.kerbL[ii]);
    let want = base - (ai.mistake > 0 && ai.mistakeKind === 1 && !ai.side2 && inCorner ? Math.sign(-track.curv[i0]) * ERR.wide * Math.min(1, ai.mistake) : 0) + ai.noise * (0.1 + (1 - skill) * 1.5) * (inCorner ? 0.5 : 1); want = clamp(want, Math.max(-lim, Math.min(ai.lo, lim)), Math.min(lim, Math.max(ai.hi, -lim))); if (ai.lo > ai.hi) want = clamp((ai.lo + ai.hi) / 2, -lim, lim);
    if (race && race.time < 2.5 && race.phase === 'racing' && v < 45) want = car.lateral; // hold the grid column off the line
    const sT = want - base, urgent = ai.lo > -90 || ai.hi < 90, rate = maxLat * (urgent ? 1.2 : 0.55), s0 = ai.shift; ai.shift += clamp((sT - ai.shift) * dt * (urgent ? 7 : 3.5), -rate * dt, rate * dt); const sv = (ai.shift - s0) / dt; ai.shiftV += (sv - ai.shiftV) * Math.min(1, dt * 6);
    const e = car.lateral - base - ai.shift; ai.err = e; ai.eI = clamp((ai.eI || 0) + e * dt * 1.4, -1.2, 1.2) * (1 - dt * 0.7);
    // ---- steering: curvature feed-forward plus path feedback, turned into a slip angle for the front tyres
    const kLine = lineAt('curv', i, f, ai.w), psiR = angAt(L.race.psi, i, f), psi = ai.w ? psiR + wrap(angAt((ai.w < 0 ? L.left : L.right).psi, i, f) - psiR) * Math.abs(ai.w) : psiR;
    const vel = car.vel, psiV = v > 3 ? Math.atan2(vel.x, vel.z) : car.yaw, th = wrap(psi - Math.atan2(clamp(ai.shiftV, -5, 5), Math.max(v, 8)) - psiV);
    const Ld = Math.max(7, v * 0.42), kc = kLine + clamp(1.7 * (clamp(e, -3, 3) + ai.eI) / (Ld * Ld), -0.03, 0.03) + 1.8 * clamp(th, -0.5, 0.5) / Ld;
    let cap = 0; for (const w of car.wheels) { cap += w.fz * w.mu; } cap = Math.max(8, cap / P.mass) * 0.97;
    const u = clamp((kc * v * v) / cap, -0.985, 0.985), al = Math.sign(u) * Math.tan(Math.asin(Math.abs(u)) / P.C) / P.B * P.aPk[0];
    let delta = v > 6 ? clamp(car.betaF, -0.3, 0.3) + al : clamp(Math.atan(3.5 * kc) + th * 0.6, -0.36, 0.36); if (v > 4 && v < 9) { const q = (v - 4) / 5; delta = delta * q + (1 - q) * clamp(Math.atan(3.5 * kc) + th * 0.3, -0.36, 0.36); }
    // ---- speed
    // a race is run in waves: push for a while, then look after the tyres. Two cars out of step is what makes a fight
    ai.waveT -= dt; if (ai.waveT <= 0) { ai.wave = ai.wave > 0 ? -(0.3 + rnd() * 0.7) : 0.3 + rnd() * 0.7; ai.waveT = 18 + rnd() * 34; } ai.push += (ai.wave - ai.push) * dt * 0.5;
    let pf0 = 1; // leading with nobody close behind: win at the slowest speed that will do and save the tyres, whoever is second
    const lone = race && race.time > 25 && car.position === 1 && ai.behindGap > 50 && !car.isPlayer; ai.ease += ((lone ? 1 : 0) - ai.ease) * dt * 0.3; pf0 = 1 - 0.035 * ai.ease;
    ai.rate = own * (1 + WAVE * ai.push) * (1 + form.arc * ai.arcAt + form.tyre * ai.life);
    let pf = pf0 * own * (1 + WAVE * ai.push) * ai.band * (1 + ai.noise * 0.004) * (car.finished ? 0.62 : 1); if (ai.lap1) pf *= 0.96 + form.start * 0.02; pf *= 1 + form.arc * ai.arcAt + form.tyre * ai.life; ai.slip += ((ai.mistake > 0 && ai.mistakeKind === 1 ? 1 : 0) - ai.slip) * dt * 2.2; pf *= 1 - ERR.cost * ai.slip; if (ai.side2) pf *= 0.985; else if (ai.target && L.turnIn[i0] > 0) pf *= 1.024 + aggr * 0.016;
    if (race && race.yellow && race.yellowNear && race.yellowNear(car)) pf *= 0.93;
    const wear = 1 - 0.045 * car.tyreWear - Math.min(0.05, Math.abs(car.tyreTemp - 98) * 0.0006) - 0.05 * car.damage; pf *= wear;
    pf *= 1 - 0.012 * car.dirtyAir - clamp(Math.abs(e) - 0.8, 0, 2) * 0.03;
    if (ai.by) pf *= 0.95;
    const vLim = vbAt(i, f, ai.w) * pf, vNext = vbAt((i + Math.round(v * 0.1 / half)) % N, f, ai.w) * pf; let vT = Math.min(vLim, ai.vCap);
    const lateBrake = ai.mistake > 0 && ai.mistakeKind === 2 ? 1.012 : 1; vT *= lateBrake;
    if (car.finished) vT = Math.min(vT, Math.max(62, v - 1)); // roll out of it after the flag: cars behind are still racing
    let thr = 0, brk = 0; const dv = vT - v, slope = clamp((vLim - vNext) / 0.1, 0, 60);
    const zone = slope > 8 || (ai.braking && slope > 3); if (zone ? dv < (ai.braking ? 1.4 : 0.2) : dv < -0.6) { const dragA = 2 + P.drag * v * v / P.mass, need = (vT < vLim - 0.5 ? (dv < 0 ? ai.capDec : 0) : Math.min(slope, 60)) + clamp(-dv, -1.4, 9) * 7 - dragA; brk = clamp(need / 48 * (1 + 12 / Math.max(12, v)) * 1.05, 0, 1); if (brk < 0.03) brk = 0; ai.braking = zone; } else ai.braking = false;
    if (!brk && !ai.braking) thr = dv > 1.2 ? 1 : clamp(0.32 + dv * 0.55 + v * v * 0.00006, 0, 1);
    if (thr > Q.throttle) thr = Q.throttle + (1 - Q.throttle) * clamp((v - 45) / 25, 0, 1); // timid on the way out, flat out once it is straight
    if (ai.concede && thr > 0.72) thr = 0.72;
    // on the grass or sliding: be gentle
    if (car.wheelsOff > 1 && v > 15) { thr = Math.min(thr, 0.55); if (track.half[i0] < Math.abs(car.lateral) - 1) brk = Math.min(brk, 0.35); }
    if (Math.abs(car.betaR) > 0.2 && v > 8) { thr *= 0.35; }
    // ---- off the line, spun, or facing the wrong way
    const he = car.headingError;
    if (Math.abs(he) > 1.0 && v < 16) { delta = clamp(-he, -1, 1) * 0.4; thr = v < 7 ? 0.5 : 0.1; brk = car.forwardSpeed < -1 ? 0.6 : 0; }
    else if (Math.abs(he) > 1.2) { thr = 0; brk = 0.7; }
    if (racing && race) { ai.startT += dt; if (race.time !== undefined && race.phase === 'racing' && race.time < reaction && v < 1) { thr = 0; brk = 1; } else if (race.time < 5 && race.phase === 'racing') thr = Math.min(thr, 0.9 + form.start * 0.16); } // a good or a poor getaway
    // ---- threading past a stopped car at walking pace, and backing off when there is no room to turn
    const live = racing && (!race || race.time === undefined || race.time > reaction + 0.7) && !car.finished; out.reverse = false; out.reset = false;
    if (ai.by && v < 12 && Math.abs(he) < 1.2) {
      const by = clamp(ai.byY, Math.min(ai.byLo, ai.byHi), Math.max(ai.byLo, ai.byHi)), y = by + Math.sign(by - car.lateral) * Math.min(0.5, Math.abs(by - car.lateral)), ld = clamp(Math.min(6 + v * 0.35, ai.gapF + 2), 3.6, 11), p = track.point(s + ld, y), a = wrap(Math.atan2(p.x - car.pos.x, p.z - car.pos.z) - car.yaw), d2 = clamp(Math.atan(7 * Math.sin(a) / ld) * 1.25, -0.4, 0.4), q = clamp((v - 8) / 4, 0, 1); delta = d2 + (delta - d2) * q;
      if (v < 9 && !brk) thr = Math.min(thr, 0.7);
    }
    if (live) {
      ai.lostT = v < 3 ? ai.lostT + dt : Math.max(0, ai.lostT - dt * 3); if (v > 14 || !ai.by) ai.jamN = 0;
      if (ai.revT <= 0) { ai.jamT = v < 1.3 ? ai.jamT + dt : 0; if (ai.jamT > (ai.gapF < 2 ? 0.25 : 0.8) && ai.gapB > 1) { ai.revT = 1.5 + Math.min(1.5, ai.jamN * 0.5); ai.jamT = 0; ai.jamN++; } }
      if (ai.revT > 0) {
        ai.revT -= dt; const aim = ai.by ? clamp((car.lateral - ai.byY) * 0.35, -0.6, 0.6) * (ai.jamN > 2 ? -0.5 : 1) : 0, /* backing out along the way in only repeats it: from the third try, reverse across to the open side */ turned = Math.abs(wrap(he - aim)) < 0.12;
        if (ai.gapB < 0.8 || (ai.by && ai.gapF > (turned ? 4 : 6.5) + Math.min(ai.jamN - 1, 3) * 2)) ai.revT = 0;
        out.reverse = true; thr = 0; brk = car.forwardSpeed > -5 ? 1 : 0; delta = clamp(wrap(he - aim) * 1.4, -0.4, 0.4);
      }
      if (ai.lostT > 8) out.reset = true; // out of ideas: ask the marshals, like anyone else
    } else { ai.jamT = ai.revT = ai.lostT = 0; }
    // ---- energy and drag reduction
    const straight = L.toBrake[i0];
    // the battery is for passing. A chaser spends it on the longest straight in reach; a car being chased mostly saves it to answer back later, and only sometimes covers
    if (brk) ai.cover = undefined; else if (ai.cover === undefined) { ai.cover = !ai.concede && rnd() < 0.12 + aggr * 0.3; ai.strike = car.ers > 0.45 && rnd() < 0.3 + aggr * 0.35; }
    const chasing = ai.target || (ai.aheadGap < 62 && ai.attack), chased = !chasing && ai.behindGap < 50, enough = chasing ? (ai.strike ? 0.1 : ai.behindGap < 50 ? 2 : 0.95) : chased ? (ai.cover ? 0.5 : 2) : 0.8;
    if (!ai.boosting) ai.boosting = !car.finished && !ai.concede && straight > 130 && v > 36 && !brk && car.ers > enough && (straight > 260 || car.ers > 0.92);
    else if (straight < 40 || brk || car.ers < 0.03 || (!chasing && car.ers < 0.3)) ai.boosting = false;
    out.boost = ai.boosting; out.drs = car.drsAvailable && !brk && straight > 30 && !car.finished;
    out.steerAngle = delta; out.steer = clamp(-(al * 6 + 3.5 * kLine * 2), -1, 1); out.throttle = thr; out.brake = brk;
    return out;
  }
  return { update, debug: ai, line: L };
}
