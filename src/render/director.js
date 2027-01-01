// Race director for the broadcast pane. Watches timing, race.events and contacts, scores stories across the whole field, and calls shots:
// a story (who and why) plus camera work (how, see film.js). No dependence on any one player; humans simply earn their share of airtime.
const MIN = 3.6, MAX = { battle: 15, overtake: 9, start: 11, finish: 16, incident: 7, leader: 8, player: 9, fastestLap: 7, lastLap: 8, field: 7 };
export function createDirector({ view, track, film }) {
  const shot = { kind: 'side', car: null, rival: null, reason: 'field', since: 0 }, L = track.length, seen = new Map(), total = new Map(), hot = []; let lastId = 0, think = 0, race = null, camT = 0, kinds = [], started = false, rnd = 7;
  const rand = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647, air = (c) => seen.get(c) ?? 0, worn = (c) => Math.min(3.2, Math.max(0, (total.get(c) ?? 0) - (race.time / race.order.length) * (c.isPlayer ? 2.4 : 1.6) - 9) / 7); // seconds on air beyond a fair share cost score
  const pickKind = (reason, rival, far) => { // weighted, never the same twice running unless it is a fresh trackside position
    const W = reason === 'battle' || reason === 'overtake' ? { side: 4, heli: 3, track: 2, board: 2, rear: 1.6 } : reason === 'incident' ? { side: 3, heli: 4 } : reason === 'finish' ? { side: 1 } : { side: 5, heli: 2.4, track: 2.2, board: 1.8, rear: 0.5 };
    let sum = 0; for (const k in W) { if (k === kinds[0] && k !== 'side') W[k] = 0; else if (k === kinds[1] || (k === kinds[0] && kinds[1] === k)) W[k] *= 0.35; if (!rival && k === 'rear') W[k] *= 0.3; if (rival && k === 'track' && far) W[k] = 0; sum += W[k]; } let x = rand() * sum; for (const k in W) if ((x -= W[k]) <= 0) return k; return 'side'; };
  const cut = (car, rival, reason, kind, opt) => { const k = kind || pickKind(reason, rival, rival && car.renderPos.distanceTo(rival.renderPos) > 13); kinds = [k, kinds[0]]; if (shot.car !== car || shot.reason !== reason || shot.rival !== rival) shot.since = 0; shot.kind = k; shot.car = car; shot.rival = rival; shot.reason = reason; camT = 0;
    let c = car, r = rival; if (rival) { const ahead = (rival.progress ?? 0) > (car.progress ?? 0); if (k === 'board' && !ahead) { c = rival; r = car; } if (k === 'rear' && ahead) { c = rival; r = car; } } film.start({ kind: k, car: c, rival: r, ...opt }); };
  const retell = () => cut(shot.car, shot.rival, shot.reason); // same story, new camera
  const lineCam = () => { const p = track.point(26, track.at(track.wallR, 26) - 0.8); return { s: 26, side: 1, h: 2.4, pos: view.camera.position.clone().set(p.x, p.y + 2.4, p.z) }; }, gridCam = () => { const at = 105, p = track.point(at, -(track.at(track.wallL, at) - 0.9)); return { s: at, side: -1, h: 1.5, clean: true, pos: view.camera.position.clone().set(p.x, p.y + 1.5, p.z) }; /* up the road and low: the field launches towards the lens, ahead of its own smoke */ };

  function stories(game, now) {
    const O = race.order, out = [], run = O.filter((c) => !c.finished), last = race.lastLap, add = (score, car, rival, reason) => out.push({ score, car, rival, reason });
    for (let i = 1; i < O.length; i++) { const a = O[i - 1], b = O[i], g = b.timing?.gapAhead ?? 9; if (a.finished || b.finished || g > 1.1 || now < 3) continue; const human = a.isPlayer || b.isPlayer; add(1.6 + (1.1 - g) * 2.6 + Math.max(0, 1.4 - i * 0.16) + (human ? 1.1 : 0) + (last ? 1 : 0) - Math.max(0, 6 - (now - Math.max(air(a), air(b)))) * 0.22 - Math.max(worn(a), worn(b)), b, a, last && i === 1 ? 'lastLap' : 'battle'); }
    if (run[0]) add(1.2 + Math.min(2.2, (now - air(run[0])) / 12) + (last ? 1.2 : 0), run[0], null, last ? 'lastLap' : 'leader');
    for (const c of run) if (c.isPlayer) add(1.5 + Math.min(3.2, (now - air(c)) / 9), c, null, 'player'); else add(0.6 + Math.min(2, (now - air(c)) / 45), c, null, 'field');
    for (const h of hot) if (!h.car.finished || h.reason === 'incident') add(h.score - (now - h.t) * h.fade, h.car, h.rival, h.reason);
    return out.sort((x, y) => y.score - x.score);
  }
  function listen(now) {
    for (const e of race.events) { if (e.id <= lastId) continue; lastId = e.id; const c = e.car; if (!c) continue;
      if (e.type === 'overtake') hot.push({ t: now, score: 5.2 + (c.isPlayer || e.other?.isPlayer ? 1 : 0) + (c.position < 4 ? 0.6 : 0), fade: 0.5, car: c, rival: e.other || null, reason: 'overtake' });
      else if (e.type === 'contact' && e.strength > 0.35) hot.push({ t: now, score: 4.6 + e.strength * 2.5 + (c.isPlayer ? 0.6 : 0), fade: 0.7, car: c, rival: e.other || null, reason: 'incident', urgent: e.strength > 0.6 });
      else if (e.type === 'yellow' && e.on) hot.push({ t: now, score: 5, fade: 0.5, car: c, rival: null, reason: 'incident' });
      else if (e.type === 'lastLap') hot.push({ t: now, score: 5.4, fade: 0.4, car: c, rival: null, reason: 'lastLap' });
      else if (e.type === 'fastestLap') hot.push({ t: now, score: 4.6, fade: 0.45, car: c, rival: null, reason: 'fastestLap' });
    }
    for (let i = hot.length - 1; i >= 0; i--) if (now - hot[i].t > 7 || hot[i].used) hot.splice(i, 1);
  }
  return {
    shot,
    update(dt, game) {
      if (game.race !== race) { race = game.race; seen.clear(); total.clear(); hot.length = 0; lastId = 0; kinds = []; shot.car = null; started = false; } if (!race) return;
      const now = race.time, O = race.order; shot.since += dt; camT += dt; think -= dt; listen(now);
      // --- fixed set pieces
      if (race.phase === 'grid') { if (!shot.car) cut(O[0], null, 'start', 'crane'); else if (race.lights >= 3 && shot.kind === 'crane') cut(O[0], O[1] || null, 'start', 'side', { station: gridCam() }); film.update(dt); return; }
      if (!started) { started = true; if (now < 2 && shot.reason === 'start') camT = 0; else shot.car = null; }
      if (shot.reason === 'start' && shot.car && now < 11) { if (shot.kind === 'side' && (now > 4.6 || film.done) && camT > 2.5) cut(O[0], O[1] || null, 'start', 'heli', { high: false }); film.update(dt); return; }
      const lead = O.find((c) => !c.finished), toLine = lead ? race.laps * L - (lead.progress ?? 0) : 1e9;
      if (race.phase === 'finished' || (race.flag === 'chequered' && shot.reason === 'finish')) { const c = shot.car; // the line camera takes the first cars home, then a lap of honour with the winner
        if (race.flag === 'chequered' && shot.kind === 'side' && !shot.honour) { const next = O.find((x) => !x.finished && race.laps * L - (x.progress ?? 0) < 260); if (c.finished && camT > 2.4) { if (next && shot.since < MAX.finish) { shot.car = next; shot.rival = null; camT = 0; film.start({ kind: 'side', car: next, station: lineCam() }); } else { shot.honour = true; cut(O[0], null, 'finish', 'heli'); } } }
        else if (camT > 9 || film.done) cut(O[Math.floor(rand() * Math.min(3, O.length))], null, 'finish', kinds[0] === 'heli' ? 'side' : 'heli'); film.update(dt); return; }
      if (lead && race.lastLap && toLine < 230 && toLine > 0 && lead === O[0]) { if (shot.reason !== 'finish') { shot.honour = false; const r = O[1] && !O[1].finished && (O[1].timing?.gapAhead ?? 9) < 0.9 ? O[1] : null; cut(lead, r, 'finish', 'side', { station: lineCam() }); } film.update(dt); return; }
      // --- storytelling
      for (const c of [shot.car, shot.rival]) if (c) { seen.set(c, now); total.set(c, (total.get(c) ?? 0) + dt); }
      if (!shot.car || think <= 0) {
        think = 0.25; const S = stories(game, now), best = S[0], cur = S.find((x) => x.car === shot.car && x.rival === shot.rival) || S.find((x) => shot.rival && x.car === shot.rival && x.rival === shot.car), hottest = hot.find((h) => best && h.car === best.car && h.reason === best.reason);
        if (best) {
          const same = shot.car && (best.car === shot.car || best.car === shot.rival) && (!best.rival || best.rival === shot.rival || best.rival === shot.car), tight = shot.rival && (shot.car.timing?.gapAhead ?? 9) < 0.28 && shot.since < MAX.battle, settling = shot.reason === 'overtake' && shot.since < 4;
          if (!shot.car) cut(best.car, best.rival, best.reason);
          else if (same) { if (hottest) { hottest.used = true; shot.reason = best.reason; shot.since = 0; } } // already watching it: let it play, only the caption changes
          else if (hottest?.urgent && camT > 1.6) { hottest.used = true; cut(best.car, best.rival, best.reason); }
          else if (camT >= MIN && !tight && !settling && (shot.since > (MAX[shot.reason] || 8) || film.done || best.score > (cur?.score ?? 0) + 1.1)) { if (hottest) hottest.used = true; cut(best.car, best.rival, best.reason); }
          else if (camT >= MIN && (film.done || (camT > 8 && !tight))) { if (shot.since > (MAX[shot.reason] || 8)) { const o = S.find((x) => x.car !== shot.car && x.car !== shot.rival); o ? cut(o.car, o.rival, o.reason) : retell(); } else retell(); }
        }
      }
      if (film.done && camT >= 2.2 && shot.car) retell(); // the car has gone by: pick it up with the next camera rather than film an empty road
      film.update(dt);
    },
  };
}
