// Race control: start lights, timing, order, gaps, DRS permission, flags, track limits, finish. Pure logic, runs headless.
// race.events holds recent {id, type, car, time, ...}; ids only grow, so several consumers can each remember the last id they handled.
// Types: light {n}, lightsOut, jumpStart, sector {index, sectorTime, best}, lap {lap, lapTime, valid, personalBest}, fastestLap {lapTime}, overtake {other, position},
//        trackLimits {warnings, max, counts} (lap time deleted; counts: it also moved the driver nearer a penalty), penalty {seconds, reason}, contact {strength, other, kind}, drsEnabled, drs {open}, yellow {on}, wrongWay {on}, reset, lastLap, chequered, finish {position}, classified.
const SECTORS = [0, 1 / 3, 2 / 3];
/** detect: where the gap to the car ahead is measured; start..end: where the flap may open (metres from the line). */
export const DRS_ZONES = [{ name: 'Main straight', detect: 3405, start: 3595, end: 392 }, { name: 'Descent', detect: 2765, start: 3022, end: 3108 }];
/** After the flag: longest wait for a human still driving, longest wait after the first human finishes, and how long parked counts as retired (s). */
export const CLOSE = { flag: 120, human: 45, parked: 10 };
const CELL = 20;
/** Track limits by difficulty. max: warnings before each 5 s penalty, 0 = the lap time is deleted and nothing more; gain: a warning counts only when the trip off the road saved time. */
export const limitsFor = (difficulty = 1) => (difficulty < 0.25 ? { max: 0, gain: true, seconds: 0 } : difficulty < 0.5 ? { max: 6, gain: true, seconds: 5 } : { max: 3, gain: false, seconds: 5 });

export function createRace({ cars, track, laps = 3, session = {}, random = Math.random }) {
  const L = track.length, NC = Math.floor(L / CELL), cs = L / NC, state = new Map(), sectorS = SECTORS.map((f) => f * L); let t = 0, eid = 0, yellowT = 0, finishers = 0;
  const limits = limitsFor(session.difficulty), fieldT = new Float64Array(NC).fill(Infinity);
  const hold = 0.4 + random() * 2.2, FIRST = 1.2;
  const r = {
    phase: 'grid', lights: 0, lightsOut: false, laps, time: 0, order: cars.slice(), events: [], flag: 'none', yellow: false, yellowS: -1, drsEnabled: false, drsZones: DRS_ZONES, fastestLap: null, bestSectors: [Infinity, Infinity, Infinity], results: null, leaderLap: 1, lastLap: false, trackLimits: limits,
    skipCountdown() { if (r.phase === 'grid') go(); }, step, gapBetween, gapTo: (a, b) => gapBetween(a, b),
    /** Classify right now (skip to results). Cars still running are placed by projection. Returns the rows. */
    finalise() { if (r.phase !== 'finished') { if (r.phase === 'grid') go(); r.flag = 'chequered'; r.yellow = false; conclude(); } return r.results; },
    /** Seconds until the race is closed for humans still out, or null while nothing is counting. */
    closingIn: null,
    /** True when a yellow flag is out within the next 260 m. */
    yellowNear(car) { if (!r.yellow) return false; const d = (r.yellowS - car.s + L) % L; return d < 260 || d > L - 30; },
  };
  for (const c of cars) {
    c.timing = { lap: 1, lapTime: 0, lastLap: 0, bestLap: 0, sector: 1, sectors: [0, 0, 0], bestSectors: [0, 0, 0], lastSectors: [0, 0, 0], gapAhead: 0, gapBehind: 0, gapLeader: 0, lapsDown: 0, penalties: 0, warnings: 0, valid: true, finishTime: 0, totalTime: 0, wrongWay: false, gridPosition: c.id + 1, lapTimes: [] };
    c.finished = false; c.lap = 1; c.wrongWay = false; c.drsAvailable = false;
    state.set(c, { prog: c.s > L / 2 ? c.s - L : c.s, lastS: c.s, done: 0, lapStart: 0, sectorStart: 0, sector: 0, pass: new Float64Array(NC).fill(-1), passN: new Float64Array(NC).fill(-1e9), cell: -1e9, own: new Float64Array(NC).fill(Infinity), dirty: 0, check: null, armed: [false, false], offT: 0, offV: 0, offPushed: false, wrongT: 0, hit: null, resets: c.resets || 0, slowT: 0, idleT: 0, pos: c.position, pend: null, x0: c.pos.x, z0: c.pos.z, drs: false });
  }
  const emit = (type, car = null, extra) => { const e = { id: ++eid, type, car, time: r.time, raceTime: r.time, ...extra }; r.events.push(e); if (r.events.length > 80) r.events.splice(0, r.events.length - 60); return e; };
  const penalise = (c, seconds, reason) => { c.timing.penalties += seconds; emit('penalty', c, { seconds, reason }); };
  r.penalise = penalise;
  function warn(c, late) { const T = c.timing; if (T.warnings > limits.max) { penalise(c, limits.seconds, 'Track limits'); T.warnings = 0; } else emit('trackLimits', c, { warnings: T.warnings, max: limits.max, counts: true, late }); }
  /** Seconds won between cells a and b against this car's own best clean run there, or the field's where it has none yet. */
  function savedTime(q, a, b) {
    const i = ((a % NC) + NC) % NC, j = ((b % NC) + NC) % NC; if (q.passN[i] !== a || q.passN[j] !== b) return 0; let ref = 0;
    for (let n = a; n < b; n++) { const k = ((n % NC) + NC) % NC; ref += Number.isFinite(q.own[k]) ? q.own[k] : fieldT[k]; } return Number.isFinite(ref) ? ref - (q.pass[j] - q.pass[i]) : 0;
  }
  function go() { r.phase = 'racing'; r.lightsOut = true; r.lights = 0; r.time = 0; r.flag = 'green'; for (const c of cars) { const q = state.get(c); q.x0 = c.pos.x; q.z0 = c.pos.z; } emit('lightsOut'); }

  /** Seconds between b and the car a ahead of it on the road: when did a pass where b is now? */
  function gapBetween(a, b) {
    const A = state.get(a), B = state.get(b), d = A.prog - B.prog; if (d <= 0) return 0;
    const q = B.prog / cs, n = Math.floor(q), f = q - n, i = ((n % NC) + NC) % NC, j = (i + 1) % NC;
    if (A.passN[i] === n && A.passN[j] === n + 1) return Math.max(0, r.time - (A.pass[i] + (A.pass[j] - A.pass[i]) * f));
    return d / Math.max(12, (a.speed + b.speed) / 2); // same cell, or more than a lap apart
  }
  const inZone = (z, s) => (z.start < z.end ? s >= z.start && s <= z.end : s >= z.start || s <= z.end);
  const zoneT = DRS_ZONES.map(() => -1e9);

  function lapDone(c, q, tc) {
    const T = c.timing; closeSector(c, q, 2, tc);
    const lapTime = tc - q.lapStart; q.done++; q.lapStart = tc; T.lastLap = lapTime; T.lapTimes.push(lapTime); T.lastSectors = T.sectors.slice(); const pb = T.valid && (!T.bestLap || lapTime < T.bestLap); if (pb) T.bestLap = lapTime;
    emit('lap', c, { lap: q.done, lapTime, valid: T.valid, personalBest: pb });
    if (T.valid && (!r.fastestLap || lapTime < r.fastestLap.lapTime)) { const first = !r.fastestLap; r.fastestLap = { car: c, lapTime, lap: q.done }; if (!first) emit('fastestLap', c, { lapTime, lap: q.done }); }
    T.valid = true;
    if (q.done >= laps || (r.flag === 'chequered' && !c.finished)) {
      c.finished = true; T.finishTime = tc; T.totalTime = tc + T.penalties; finishers++; q.finishOrder = finishers;
      if (r.flag !== 'chequered') { r.flag = 'chequered'; r.yellow = false; emit('chequered', c); }
      emit('finish', c, { position: finishers, totalTime: tc });
    } else {
      T.lap = q.done + 1; c.lap = T.lap; T.sectors = [0, 0, 0];
      if (q.done + 1 > r.leaderLap) { r.leaderLap = q.done + 1; if (r.leaderLap >= 2 && !r.drsEnabled) { r.drsEnabled = true; emit('drsEnabled'); } if (r.leaderLap === laps && laps > 1) { r.lastLap = true; emit('lastLap', c); } }
    }
  }
  function closeSector(c, q, k, tc) {
    const T = c.timing, st = tc - q.sectorStart; T.sectors[k] = st; q.sectorStart = tc; let best = null;
    if (!T.bestSectors[k] || st < T.bestSectors[k]) { T.bestSectors[k] = st; best = 'personal'; } if (st < r.bestSectors[k]) { r.bestSectors[k] = st; best = 'overall'; }
    q.sector = (k + 1) % 3; T.sector = q.sector + 1; emit('sector', c, { index: k, sectorTime: st, best });
  }

  function step(dt) {
    t += dt;
    if (r.phase === 'grid') {
      const n = t < FIRST ? 0 : Math.min(5, 1 + Math.floor(t - FIRST)); if (n > r.lights) { r.lights = n; emit('light', null, { n }); }
      for (const c of cars) { const q = state.get(c); if (!q.jumped && Math.hypot(c.pos.x - q.x0, c.pos.z - q.z0) > 0.35) { q.jumped = true; emit('jumpStart', c); penalise(c, 5, 'Jump start'); } }
      if (t > FIRST + 4 + hold) go();
      return;
    }
    r.time += dt; const now = r.time;
    for (const c of cars) {
      const q = state.get(c), T = c.timing; let d = c.s - q.lastS; if (d > L / 2) d -= L; else if (d < -L / 2) d += L; q.lastS = c.s; q.prog += d; c.progress = q.prog;
      const when = (target) => now - dt * Math.min(1, Math.max(0, (q.prog - target) / Math.max(1e-6, d)));
      // time stamps along the lap: the source of every gap
      if (d > 0) { const n = Math.floor(q.prog / cs); if (n > q.cell) { const i = ((n % NC) + NC) % NC; q.pass[i] = when(n * cs); q.passN[i] = n; q.cell = n;
        const h = (i + NC - 1) % NC; if (q.passN[h] === n - 1) { const dur = q.pass[i] - q.pass[h]; if (!q.offT && n > q.dirty) { q.own[h] = Math.min(q.own[h], dur); fieldT[h] = Math.min(fieldT[h], dur); } }
        if (q.check && n >= q.check.b) { const k = q.check; q.check = null; if (!c.finished && savedTime(q, k.a, n) > 0.05) { T.warnings++; warn(c, true); } }
      } }
      if (!c.finished) {
        T.lapTime = now - q.lapStart;
        // sector lines, then the finish line; only in order and only forwards
        const base = q.done * L;
        if (q.sector < 2 && q.prog >= base + sectorS[q.sector + 1] && q.prog < base + sectorS[q.sector + 1] + L * 0.3) closeSector(c, q, q.sector, when(base + sectorS[q.sector + 1]));
        if (q.prog >= base + L) lapDone(c, q, when(base + L));
      }
      // DRS
      let avail = false;
      for (let z = 0; z < DRS_ZONES.length; z++) {
        const Z = DRS_ZONES[z], s1 = c.s, s0 = s1 - d;
        if (d > 0 && s0 < Z.detect && s1 >= Z.detect) { q.armed[z] = r.drsEnabled && !r.yellow && r.flag !== 'chequered' && now - zoneT[z] <= 1.0; zoneT[z] = now; }
        const inside = inZone(Z, c.s); if (inside && q.armed[z]) { avail = true; q.wasIn = z; } else if (q.wasIn === z && !inside && q.armed[z]) { q.armed[z] = false; q.wasIn = -1; }
      }
      c.drsAvailable = avail && !c.finished; if (c.drs !== q.drs) { q.drs = c.drs; emit('drs', c, { open: c.drs }); }
      // track limits: the whole car well beyond the white line, judged when the car comes back
      const half = track.half[c.trackIndex], over = Math.abs(c.lateral) - half > 1.35;
      if (c.lastHit && c.lastHit !== q.hit) { q.hit = c.lastHit; q.hitT = now; emit('contact', c, { strength: c.lastHit.strength, kind: c.lastHit.kind, other: cars.find((o) => o.id === c.lastHit.other) || null }); }
      if (over) { if (!q.offT) { q.offV = c.speed; q.offPushed = now - (q.hitT ?? -9) < 2.5; q.offMax = 0; q.offProg = q.prog; } q.offT += dt; q.offMax = Math.max(q.offMax, Math.abs(c.lateral) - half); }
      else if (q.offT) {
        if (q.offT > 0.12 && c.speed > q.offV * 0.72 && c.speed > 18 && !q.offPushed && !c.finished && now > 6 && c.resets === q.resets) {
          T.valid = false; if (limits.gain) { if (limits.max) q.check = { a: Math.floor(q.offProg / cs) - 1, b: Math.floor(q.prog / cs) + 4 }; emit('trackLimits', c, { warnings: T.warnings, max: limits.max, counts: false }); } else { T.warnings++; warn(c, false); }
        }
        q.offT = 0; q.dirty = Math.floor(q.prog / cs) + 4;
      }
      if (c.resets !== q.resets) { q.resets = c.resets; T.valid = false; emit('reset', c); }
      // wrong way
      const bad = Math.abs(c.headingError) > 1.9 && c.forwardSpeed > 2.5; q.wrongT = bad ? q.wrongT + dt : Math.max(0, q.wrongT - dt * 3); const ww = c.wrongWay ? q.wrongT > 0 : q.wrongT > 0.8; if (ww !== c.wrongWay) { c.wrongWay = T.wrongWay = ww; emit('wrongWay', c, { on: ww }); }
      if (c.speed > 4) q.idleT = 0; else q.idleT += dt;
      q.slowT = c.speed < 9 && now > 9 && !c.finished ? q.slowT + dt : 0;
    }
    // yellow flag for a car stopped on the circuit
    let slow = null; if (r.flag !== 'chequered') for (const c of cars) if (state.get(c).slowT > 1.2) slow = c;
    if (slow) { yellowT = 1.5; r.yellowS = slow.s; } else yellowT -= dt; const y = yellowT > 0 && r.flag !== 'chequered'; if (y !== r.yellow) { r.yellow = y; r.flag = r.flag === 'chequered' ? r.flag : y ? 'yellow' : 'green'; emit('yellow', slow, { on: y, s: r.yellowS }); }
    // order: insertion sort, the list is nearly always sorted already
    const O = r.order; for (let i = 1; i < O.length; i++) { const c = O[i]; let j = i - 1; while (j >= 0 && ahead(c, O[j])) { O[j + 1] = O[j]; j--; } O[j + 1] = c; }
    const lead = O[0], lq = state.get(lead);
    for (let i = 0; i < O.length; i++) {
      const c = O[i], q = state.get(c), T = c.timing; c.position = i + 1;
      if (!c.finished) {
        T.gapAhead = i ? gapOf(O[i - 1], c, now) : 0; T.gapLeader = i ? gapOf(lead, c, now) : 0; T.lapsDown = i ? Math.max(0, Math.floor((lq.prog - q.prog) / L)) : 0; if (i) O[i - 1].timing.gapBehind = T.gapAhead; if (i === O.length - 1) T.gapBehind = 0;
        // a pass counts once it has stuck for a moment
        if (c.position !== q.pos) { if (!q.pend || q.pend.p !== c.position) q.pend = { p: c.position, t: 0 }; q.pend.t += dt; if (q.pend.t > 0.6) { if (c.position < q.pos && now > 4) { const other = O[i + 1]; if (other && !other.finished && Math.abs(state.get(other).prog - q.prog) < 150) emit('overtake', c, { other, position: c.position }); } q.pos = c.position; q.pend = null; } } else q.pend = null;
      } else if (i && T.gapLeader === undefined) T.gapLeader = 0;
    }
    // the race closes once every human is home. Anyone still out gets the lap they are on, unless they have parked or the first human home has waited long enough.
    if (finishers && r.phase !== 'finished') {
      if (r.chequeredAt === undefined) r.chequeredAt = now;
      let out = 0, moving = 0, humans = 0, first = 1e9; for (const c of cars) if (c.isPlayer) { humans++; if (c.finished) first = Math.min(first, c.timing.finishTime); else { out++; if (state.get(c).idleT < CLOSE.parked) moving++; } }
      if (!humans) for (const c of cars) if (!c.finished) { out++; moving++; }
      const end = Math.min(r.chequeredAt + CLOSE.flag, first + CLOSE.human); r.closingIn = out ? Math.max(0, end - now) : 0;
      if (!out || !moving || now >= end) conclude();
    }
    if (r.phase === 'finished' && finishers !== r.classified) { r.classified = finishers; r.results = classify(); }
  }
  function conclude() { r.phase = 'finished'; r.closingIn = null; r.results = classify(); emit('classified'); }
  const gapOf = (a, b, now) => (a.finished ? Math.max(0, now - a.timing.finishTime) + Math.max(0, (state.get(b).done + 1) * L - state.get(b).prog) / Math.max(20, b.speed) : gapBetween(a, b));
  function ahead(a, b) { if (a.finished !== b.finished) return a.finished; const A = state.get(a), B = state.get(b); return a.finished ? A.finishOrder < B.finishOrder : A.prog > B.prog + 1e-6; }
  /** Final classification: laps first, then time including penalties. Cars still running are placed by projection. */
  function classify() {
    const rows = cars.map((c) => { const q = state.get(c), T = c.timing, left = c.finished ? 0 : Math.max(0, laps * L - q.prog), est = r.time + left / Math.max(35, L / (T.bestLap || 85)); return { car: c, driver: c.driver, team: c.team, laps: c.finished ? q.done : laps, finished: c.finished, time: (c.finished ? T.finishTime : est) + T.penalties, penalties: T.penalties, bestLap: T.bestLap, grid: T.gridPosition }; });
    rows.sort((a, b) => b.laps - a.laps || a.time - b.time); const w = rows[0]; rows.forEach((x, i) => { x.position = i + 1; x.gap = x.time - w.time; x.lapsDown = w.laps - x.laps; if (x.car.finished) x.car.timing.gapLeader = x.gap; });
    if (r.phase === 'finished') { rows.forEach((x) => { x.car.finalPosition = x.position; }); }
    return rows;
  }
  r.classify = classify;
  return r;
}
