// Computer drivers. They steer the same physical car as the player through the same pedals; nothing here touches forces.
// Three precomputed lines (race, left corridor, right corridor) keep two cars apart through a corner:
// w = -1..0..+1 blends between them, and lateral bounds derived from neighbours keep a car's width of room.
import { P } from '../physics/params.js';
import { getLines, getRacingLine } from './line.js';
export { getRacingLine };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), wrap = (a) => (a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a);
const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const SEP0 = 2.45; // centre to centre room given to a car alongside

export function createDriverAI({ car, track, driver, difficulty = 0.8, seed = (Math.random() * 1e9) | 0 }) {
  const L = getLines(track), N = track.N, len = track.length, rnd = mulberry(seed ^ (driver.number * 7919)), out = { steer: 0, throttle: 0, brake: 0, gearUp: false, gearDown: false, drs: false, boost: false, steerAngle: 0 };
  const skill = driver.skill ?? 0.93, aggr = driver.aggression ?? 0.6, form = (rnd() - 0.5) * 0.008; // some days are better than others
  const pace = 1.0 - (1 - difficulty) * 0.15 - (1 - skill) * 0.3 + form;
  const reaction = 0.17 + rnd() * 0.12 + (1 - skill) * 0.6 + (1 - difficulty) * 0.15;
  const ai = {
    w: 0, wT: 0, shift: 0, lastClock: -1, tick: (rnd() * 6) | 0, target: null, side: 0, attackT: 0, defended: false, defendT: 0, state: 'race', lo: -99, hi: 99, vCap: 999, wob: 0, wobT: 0, noise: 0, mistake: 0, mistakeKind: 0, nextMistake: 15 + rnd() * 60, startT: 0, followT: 0, pace, blocked: 0, yieldT: 0, wideT: 0,
  };
  const at = (arr, i, f) => arr[i] + (arr[(i + 1) % N] - arr[i]) * f;
  const angAt = (arr, i, f) => { const a = arr[i]; return a + wrap(arr[(i + 1) % N] - a) * f; };
  const lineAt = (arrName, i, f, w) => { const r = at(L.race[arrName], i, f); if (!w) return r; const o = at((w < 0 ? L.left : L.right)[arrName], i, f); return r + (o - r) * Math.abs(w); };
  const gapTo = (o) => { let d = o.s - car.s; if (d > len / 2) d -= len; else if (d < -len / 2) d += len; return d; };
  const half = len / N;

  /** Room on one side: is the lane at lateral y clear of cars from just behind to a little ahead of the target? */
  function laneClear(cars, y, dMax, ignore) {
    for (const o of cars) { if (o === car || o === ignore) continue; const d = gapTo(o); if (d < -9 - Math.max(0, o.speed - car.speed) * 0.7 || d > dMax) continue; if (Math.abs(o.lateral - y) < 2.3 && !(d > 7 && o.speed > car.speed + 1)) return false; }
    return true;
  }

  const isSlow = (o) => o.speed < L.race.speed[o.trackIndex] * 0.55 && !(o.hold);

  function think(cars, race, dt) {
    const v = car.speed, i = car.trackIndex, toBrake = L.toBrake[i], turn = L.turnIn[i], ins = L.inside[i], corner = Math.abs(track.curv[i]) > 0.006, lap1 = race && race.phase === 'racing' && race.time < 14, cool = car.finished;
    ai.lo = -99; ai.hi = 99; ai.vCap = 999; let ahead = null, dA = 1e9, behind = null, dB = 1e9, sideL = null, sideR = null, dSide = 0, nose = false, attack = false, defend = false;
    const myPath = (d) => { const k = (i + Math.round(d / half) + N) % N; return lineAt('lateral', k, 0, ai.w) + ai.shift; };
    // turning cars are effectively wider: tails and noses swing out
    const kNear = Math.max(Math.abs(track.curv[i]), Math.abs(track.curv[(i + 6) % N])), SEP = SEP0 + Math.min(1, kNear / 0.03) * 0.75, tight = corner || turn < v * 0.5;
    for (const o of cars) {
      if (o === car || o.ghost > 0) continue; let d = gapTo(o); if (d > 160 || d < -60) continue;
      if (kNear > 0.004 && Math.abs(d) < 25) d *= clamp(1 + track.curv[i] * (o.lateral + car.lateral) * 0.5, 0.6, 1.3); // arc length shrinks on the inside of a bend
      const dl = o.lateral - car.lateral;
      if (Math.abs(d) < 6.3 && Math.abs(dl) < 8.5) { // alongside: leave a car's width
        if (dl >= 0) { ai.hi = Math.min(ai.hi, o.lateral + clamp(o.lateralSpeed, -4, 0.5) * 0.35 - SEP); if (!sideR || Math.abs(d) < Math.abs(dSide)) sideR = o; } else { ai.lo = Math.max(ai.lo, o.lateral + clamp(o.lateralSpeed, -0.5, 4) * 0.35 + SEP); if (!sideL) sideL = o; } dSide = d;
        if (tight && d > 3.3) ai.vCap = Math.min(ai.vCap, o.speed - 1.2); // not far enough alongside at turn-in: concede the corner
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
          const gap = d - 5.6, room = lap1 ? 2.2 + v * 0.05 : cool ? 14 : 0.7 + v * (o.isPlayer ? 0.04 : 0.028) + (tight ? 0.8 : 0), dec = lap1 ? 9 : 14;
          const os = o.speed - clamp((car.gLong - o.gLong) * 3.2, 0, 7) - (o.isPlayer ? 0.6 : 0); // they are slowing harder than we are: expect more of it
          const brakeSafe = Math.sqrt(Math.max(0, os * os + (gap > room ? 2 * dec * (gap - room) : -30 * (room - gap)))), chase = !lap1 && !cool && toBrake > v * 0.7 && !corner ? os + (gap - room - 0.15 * v * clamp(1.35 - toBrake / (2 * v), 0, 1)) * 0.95 : 0;
          // a car driving normally brakes and turns where we will: keep a time gap to it rather than fearing its lower speed
          const oi = o.trackIndex, dRace = o.lateral - L.race.lateral[oi], blend = clamp((Math.abs(dRace) - 0.5) / 2.5, 0, 1), side = (dRace < 0 ? L.left : L.right).speed, me = (i + Math.round(v * 0.08 / half)) % N; // a car off the racing line will be slower at the apex
          const his = L.race.speed[oi] + Math.min(0, side[oi] - L.race.speed[oi]) * blend, mine = L.race.speed[me] + Math.min(0, side[me] - L.race.speed[me]) * blend;
          const ratio = o.speed / his, tau = (gap - 0.5) / Math.max(8, v), normal = ratio > 0.8 && !cool && tau > 0.11 ? mine * Math.min(1.0, ratio) * (1 + clamp((tau - (o.isPlayer ? 0.24 : lap1 ? 0.24 : 0.19)) * 0.9, -0.3, 0.07)) : 0;
          ai.vCap = Math.min(ai.vCap, Math.max(brakeSafe, chase, normal));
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
      if (done || lost || late || stale || crowd || cool) { ai.why = done ? 'done' : lost ? 'lost' : late ? 'late' : 'stale'; ai.target = null; ai.side = 0; ai.attackWait = done ? 0.3 : 1.2 + rnd(); attack = false; }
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
    // ---- choose the lane
    let wT = 0;
    if (ai.target) { const d = gapTo(ai.target); wT = ai.side; if (dA > 30 && !slowAhead) wT *= 0.4; if (toBrake > 230 && d > 11 + Math.max(0, v - ai.target.speed) * 1.5 && !slowAhead && v > 50) wT = 0; } // sit in the tow until it is worth pulling out
    else if (defend) wT = ai.defSide * 0.75;
    if (sideL && sideR && turn < v * 1.8) { const dl = gapTo(sideL), dr = gapTo(sideR); if (dl > -1 || dr > -1) ai.vCap = Math.min(ai.vCap, (dl > dr ? sideL : sideR).speed - 1.8); } // three wide into a corner never works: the middle car backs out unless it leads
    if (sideL && sideR) wT = clamp((sideL.lateral + sideR.lateral) / 2 / 4, -0.6, 0.6); else if (sideR) wT = Math.min(wT, corner || turn < v * 2.2 ? -1 : -0.5); else if (sideL) wT = Math.max(wT, corner || turn < v * 2.2 ? 1 : 0.5);
    ai.wT = wT;
    // squeezed for room: the one further back gives way
    const lane = track.half[i] - 0.9; if ((ai.lo > lane || ai.hi < -lane || ai.lo > ai.hi) && dSide > -1.5) { ai.yieldT = 0.5; }
    if (ai.yieldT > 0) { ai.yieldT -= dt; const o = sideR || sideL; if (o) ai.vCap = Math.min(ai.vCap, o.speed - 2.5); }
    if (!nose) ai.vCap = Math.max(ai.vCap, 8); // never talk each other to a standstill
    ai.attack = attack || (ahead && dA < 45); ai.defend = defend || dB < 22; ai.lap1 = lap1; ai.side2 = !!(sideL || sideR);
    ai.state = cool ? 'cooldown' : ai.target ? 'attack' : defend ? 'defend' : sideL || sideR ? 'sideBySide' : ai.followT > 0.5 ? 'follow' : 'race';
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
    ai.nextMistake -= dt; if (ai.nextMistake <= 0) { ai.nextMistake = (45 + rnd() * 120) * (0.5 + (skill - 0.85) * 5) * (0.5 + difficulty * 0.6); ai.mistake = 1.2 + rnd(); ai.mistakeKind = rnd() < 0.5 ? 1 : 2; } ai.mistake = Math.max(0, ai.mistake - dt);
    // ---- lateral plan
    const maxLat = 1.2 + Math.min(4.2, v * 0.075), inCorner = Math.abs(track.curv[i0]) > 0.008;
    const wr = ai.side2 ? 1.1 : inCorner ? 0.35 : 0.75; ai.w += clamp(ai.wT - ai.w, -dt * wr, dt * wr);
    const s = car.s, look = 0.09, pos = ((s + v * look) / len) * N, i = Math.floor(pos) % N, f = pos - Math.floor(pos);
    const f0 = (s / len) * N - Math.floor((s / len) * N), ii = Math.floor((s / len) * N) % N, base = lineAt('lateral', ii, f0, ai.w), lim = at(track.half, ii, f0) - 0.95 + 0.6 * Math.min(1, track.kerbL[ii]);
    let want = base + ai.noise * (0.1 + (1 - skill) * 1.5) * (inCorner ? 0.5 : 1); want = clamp(want, Math.max(-lim, Math.min(ai.lo, lim)), Math.min(lim, Math.max(ai.hi, -lim))); if (ai.lo > ai.hi) want = clamp((ai.lo + ai.hi) / 2, -lim, lim);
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
    let pf = ai.pace * (1 + ai.noise * 0.004) * (car.finished ? 0.62 : 1); if (ai.lap1) pf *= 0.955; if (ai.mistake > 0 && ai.mistakeKind === 1) pf *= 1 + 0.035 * (1.4 - skill); if (ai.side2) pf *= 0.985; else if (ai.target && L.turnIn[i0] > 0) pf *= 1.024 + aggr * 0.016;
    if (race && race.yellow && race.yellowNear && race.yellowNear(car)) pf *= 0.93;
    const wear = 1 - 0.045 * car.tyreWear - Math.min(0.05, Math.abs(car.tyreTemp - 98) * 0.0006) - 0.05 * car.damage; pf *= wear;
    pf *= 1 - 0.022 * car.dirtyAir - clamp(Math.abs(e) - 0.8, 0, 2) * 0.03;
    const vLim = lineAt('vb', i, f, ai.w) * pf, vNext = lineAt('vb', (i + Math.round(v * 0.1 / half)) % N, f, ai.w) * pf; let vT = Math.min(vLim, ai.vCap);
    const lateBrake = ai.mistake > 0 && ai.mistakeKind === 2 ? 1.012 : 1; vT *= lateBrake;
    if (car.finished) vT = Math.min(vT, 62);
    let thr = 0, brk = 0; const dv = vT - v, slope = clamp((vLim - vNext) / 0.1, 0, 60);
    const zone = slope > 8 || (ai.braking && slope > 3); if (zone ? dv < (ai.braking ? 1.4 : 0.2) : dv < -0.6) { const dragA = 2 + P.drag * v * v / P.mass, need = Math.min(slope, vT < vLim - 0.5 ? 0 : 60) + clamp(-dv, -1.4, 9) * 7 - dragA; brk = clamp(need / 48 * (1 + 12 / Math.max(12, v)) * 1.05, 0, 1); if (brk < 0.03) brk = 0; ai.braking = zone; } else ai.braking = false;
    if (!brk && !ai.braking) thr = dv > 1.2 ? 1 : clamp(0.32 + dv * 0.55 + v * v * 0.00006, 0, 1);
    if (difficulty < 0.6 && thr > 0.92) thr = 0.92 + difficulty * 0.13;
    // on the grass or sliding: be gentle
    if (car.wheelsOff > 1 && v > 15) { thr = Math.min(thr, 0.55); if (track.half[i0] < Math.abs(car.lateral) - 1) brk = Math.min(brk, 0.35); }
    if (Math.abs(car.betaR) > 0.2 && v > 8) { thr *= 0.35; }
    // ---- off the line, spun, or facing the wrong way
    const he = car.headingError;
    if (Math.abs(he) > 1.0 && v < 16) { delta = clamp(-he, -1, 1) * 0.4; thr = v < 7 ? 0.5 : 0.1; brk = car.forwardSpeed < -1 ? 0.6 : 0; }
    else if (Math.abs(he) > 1.2) { thr = 0; brk = 0.7; }
    if (racing && race) { ai.startT += dt; if (race.time !== undefined && race.phase === 'racing' && race.time < reaction && v < 1) { thr = 0; brk = 1; } }
    // ---- energy and drag reduction
    const straight = L.toBrake[i0];
    if (!ai.boosting) ai.boosting = !car.finished && straight > 130 && v > 36 && !brk && car.ers > (ai.target ? 0.1 : ai.attack ? 0.4 : ai.defend ? 0.5 - aggr * 0.25 : 0.8) && (straight > 260 || ai.target || car.ers > 0.92);
    else if (straight < 40 || brk || car.ers < 0.03 || (!ai.target && car.ers < 0.3)) ai.boosting = false;
    out.boost = ai.boosting; out.drs = car.drsAvailable && !brk && straight > 30 && !car.finished;
    out.steerAngle = delta; out.steer = clamp(-(al * 6 + 3.5 * kLine * 2), -1, 1); out.throttle = thr; out.brake = brk;
    return out;
  }
  return { update, debug: ai, line: L };
}
