// Simulated people for whole races: what an untouched, an attentive and a good player send to the car, through the same helpers as net/input.js.
import { DRIVERS } from '../src/core/config.js';
import { stepCars } from '../src/physics/index.js';
import { createDriverAI } from '../src/ai/index.js';
import { drawGrid, seedFor } from '../src/ai/form.js';
import { createRace } from '../src/race/index.js';
import { createPilot } from '../src/net/assist.js';
import { makeCar, track, lines, DT, rng, wrap } from './helpers.mjs';
const N = track.N;

/** Easy preset. boost/brake/lane: whether this player uses it. Reactions are `late` seconds behind, and `miss` of the corners are missed. */
function easyPlayer(car, { boost = false, brake = false, lane = false, mash = false, late = 0.35, miss = 0.25, seed = 1, level, help = true }) {
  const pilot = createPilot(), r = rng(seed), q = []; let t = 0, want = { boost: false, brake: false }, now = want, skip = false, near = false, held = 0;
  const step = (dt, cars) => {
    t += dt; const v = car.speed, i = car.trackIndex, far = lines.toBrake[i] / Math.max(15, v), zone = far < 0.75 && v > 30;
    if (zone && !near) { skip = r() < miss; held = 0; } near = zone; if (zone) held += dt;
    want = { boost: boost && (mash || (far > 1.2 && Math.abs(track.curv[i]) < 0.006 && car.ers > 0.05)), brake: brake && zone && !skip && held < 0.3 }; q.push([t + (mash ? 0 : late), want]); while (q.length && q[0][0] <= t) now = q.shift()[1];
    if (lane && (step.look = (step.look || 0) - dt) <= 0) { // pick the clear side of a car ahead, go back to the line when it is open
      step.look = 0.5; const side = (l) => track.at(l < 0 ? lines.left.lateral : l > 0 ? lines.right.lateral : lines.race.lateral, car.s + 25), busy = (l) => cars.some((c) => { const g = (c.s - car.s + track.length) % track.length, b = track.length - g; return c !== car && Math.abs(c.lateral - side(l)) < 2.2 && ((g > 0 && g < 10 + v * 0.6 && c.speed < v + 1.5) || b < 9); });
      if (busy(pilot.lane)) { const to = [0, -1, 1].find((l) => Math.abs(l - pilot.lane) === 1 && !busy(l)); if (to !== undefined) pilot.setLane(to - pilot.lane); } else if (pilot.lane && !busy(0)) pilot.setLane(-pilot.lane);
    }
    const o = { steer: 0, throttle: 0, brake: now.brake ? 1 : 0, boostHeld: now.boost }; pilot.easy(car, cars, track, o, dt, help, level); return o;
  }; step.pilot = pilot; return step;
}
const blocked = (car, cars) => cars.some((o) => { const d = (o.s - car.s + track.length) % track.length; return o !== car && d > 3 && d < 7 + Math.max(0, car.speed - o.speed) * 1.3 && Math.abs(o.lateral - car.lateral) < 2.1; });
/** Where the car will be after the driver's reaction time, and the steering that bends it back to the line. On a straight people look far ahead and barely steer. */
function aim(car, late, err, side = 0) {
  const v = Math.max(car.speed, 1), yr = car.angVel.y; let va = v > 5 ? Math.atan2(car.vel.x, car.vel.z) : car.yaw; const h = va + yr * late / 2, x = car.pos.x + Math.sin(h) * v * late, z = car.pos.z + Math.cos(h) * v * late; va += yr * late;
  const Ld = 7 + v * 0.43 + Math.min(v * 0.6, lines.turnIn[car.trackIndex] * 0.5), s = track.project(x, z, car.trackIndex).s + Ld, p = track.point(s, Math.max(-track.at(track.half, s) + 1.2, Math.min(track.at(track.half, s) - 1.2, track.at(lines.race.lateral, s) + side))), k = 2 * Math.sin(wrap(Math.atan2(p.x - x, p.z - z) - va) + err * 0.3) / Ld; let cap = 0; for (const w of car.wheels) cap += w.fz * w.mu;
  return Math.max(-1, Math.min(1, -k * v * v / (Math.max(8, cap / 800) * 0.95) * (1 + err)));
}
/** How far off the line to drive to get round a slower car: towards the side with more road, 2.6 m clear of it, and back when nobody is near. */
function around(car, cars, was) {
  let best = null, bd = 1e9; for (const o of cars) { if (o === car) continue; let d = o.s - car.s; if (d > track.length / 2) d -= track.length; else if (d < -track.length / 2) d += track.length; if (d > -6 && d < 9 + Math.max(0, car.speed - o.speed) * 1.6 && Math.abs(o.lateral - car.lateral) < 4 && (d < 2 || o.speed < car.speed + 1) && Math.abs(d) < bd) { bd = Math.abs(d); best = o; } }
  if (!best) return 0; const base = track.at(lines.race.lateral, car.s), half = track.at(track.half, car.s), dir = Math.abs(best.lateral - car.lateral) > 1 ? Math.sign(car.lateral - best.lateral) : was ? Math.sign(was) : best.lateral > 0 ? -1 : 1, y = best.lateral + dir * 2.6; return Math.abs(y) > half - 1 ? best.lateral - dir * 2.6 - base : y - base;
}
/** Touch and Tilt: smooth steering, automatic throttle, Brake help. `own` brakes for corners too. */
function thumbPlayer(car, { late = 0.2, err = 0.08, own = false, boost = false, help = true, drs = false, pass = false, seed = 1, level }) {
  const pilot = createPilot(), r = rng(seed + 9), q = []; let t = 0, n = 0, nt = 0, cur = { u: 0, b: 0 }, sm = 0, off = 0, to = 0, look = 0;
  const step = (dt, cars) => {
    t += dt; nt -= dt; if (nt <= 0) { nt = 0.9; n = (r() - 0.5) * 2 * err; } const v = car.speed, i = car.trackIndex; if (pass && (look -= dt) <= 0) { look = 0.2; to = around(car, cars, to); } off += Math.max(-dt * 3, Math.min(dt * 3, to - off)); q.push([t + late, { u: aim(car, late, n, off), b: own && v - (cur.b ? 28 * late : 0) > lines.race.vb[(i + Math.round(v * late / 2) + 3) % N] * (0.95 + 0.03 * Math.max(0, Math.min(1, (level - 0.6) / 0.25))) ? 0.9 : 0 }]); while (q.length && q[0][0] <= t) cur = q.shift()[1]; sm += (cur.u - sm) * Math.min(1, dt * 14);
    const wait = blocked(car, cars), o = { steer: sm, brake: wait ? 1 : cur.b, throttle: 0, boostHeld: boost && v > 30 && lines.toBrake[i] > v && Math.abs(sm) < 0.3 }; o.throttle = o.brake ? 0 : pilot.autoThrottle(car, track, true, level); o.drs = drs && car.drsAvailable && !car.drs; if (help) pilot.brakeHelp(car, track, o, dt, level); return o;
  }; step.pilot = pilot; return step;
}
/** On/off keys with a reaction time and misjudged braking. */
function keyPlayer(car, { late = 0.2, err = 0.06, brakeErr = 0.06, pace = 0.9, boost = false, help = false, seed = 1 }) {
  const pilot = createPilot(), r = rng(seed + 3), q = []; let t = 0, tick = 0, nt = 0, n = 0, be = 1, kb = 0, c = { s: 0, g: 0, b: 0 };
  const step = (dt, cars) => {
    t += dt; tick -= dt; nt -= dt; if (nt <= 0) { nt = 1.2; n = (r() - 0.5) * 2 * err; be = 1 + (r() - 0.5) * 2 * brakeErr; }
    if (tick <= 0) {
      tick = 1 / 12; const v = Math.max(1, car.speed), u = aim(car, late, n), last = q.length ? q[q.length - 1][1].s : c.s, kp = kb + Math.max(-0.72, Math.min(0.72, last - kb)); let key = Math.abs(u) > 0.12 && (Math.abs(u) > 0.85 || Math.sign(u) * (u - kp) > 0.05) ? Math.sign(u) : 0;
      const vt = lines.race.vb[(car.trackIndex + Math.round(v * (0.05 + late) / 2)) % N] * pace * be, wait = blocked(car, cars); let g = v < vt && !wait ? 1 : 0, b = v > vt + 2 || wait ? 1 : 0; if (Math.abs(car.headingError) > 1.6 && v < 6) { key = car.headingError > 0 ? 1 : -1; g = 1; b = 0; } q.push([t + late, { s: key, g, b }]);
    }
    while (q.length && q[0][0] <= t) c = q.shift()[1]; const rate = (c.s === 0 ? 7 : c.s * kb < 0 ? 9 : 3.6) * dt; kb += Math.max(-rate, Math.min(rate, c.s - kb));
    const o = { steer: kb, throttle: c.g, brake: c.b, boostHeld: boost && car.speed > 30 && Math.abs(kb) < 0.3 && !c.b }; if (help) pilot.brakeHelp(car, track, o, dt); return o;
  }; step.pilot = pilot; return step;
}
export const PEOPLE = {
  untouched: [easyPlayer, {}], boostOnly: [easyPlayer, { boost: true }], masher: [easyPlayer, { boost: true, mash: true }], brakeOnly: [easyPlayer, { brake: true }], attentive: [easyPlayer, { boost: true, brake: true, lane: true }], good: [easyPlayer, { boost: true, brake: true, lane: true, late: 0.22, miss: 0.05 }],
  touchRelaxed: [thumbPlayer, { late: 0.22, err: 0.1 }], touchAttentive: [thumbPlayer, { late: 0.2, err: 0.08, boost: true, pass: true }], touchGood: [thumbPlayer, { late: 0.16, err: 0.04, own: true, boost: true, drs: true, pass: true }],
  keysFirst: [keyPlayer, { late: 0.3, err: 0.14, brakeErr: 0.1, pace: 0.72 }], keysFirstHelp: [keyPlayer, { late: 0.3, err: 0.14, brakeErr: 0.1, pace: 0.85, help: true }], keysDecent: [keyPlayer, { late: 0.19, err: 0.05, brakeErr: 0.05, pace: 0.9 }], keysGood: [keyPlayer, { late: 0.17, err: 0.03, brakeErr: 0.03, pace: 0.97, boost: true }],
};
/** A race set up like core/main.js: seeded grid and form, players from the middle of the grid. Returns one row per player. */
export function raceWith(people, { level = 0.35, laps = 3, bots = 11, seed = 1, slot, over = {} } = {}) {
  people = [].concat(people); const used = people.map((_, k) => [0, 2][k]), order = drawGrid(DRIVERS, DRIVERS.map((_, k) => k).filter((k) => !used.includes(k)), Math.min(bots, 12 - used.length), seed).map((d) => ({ d }));
  const at = slot ?? Math.floor(order.length / 2); people.forEach((who, k) => order.splice(Math.min(order.length, at + k), 0, { d: used[k], who }));
  const cars = order.map((e, k) => { const c = makeCar({}, track, e.d, k); c.placeOnGrid(k); c.isPlayer = !!e.who; c.ai = createDriverAI({ car: c, track, driver: DRIVERS[e.d], difficulty: e.who ? 0.9 : level, seed: seedFor(seed, e.d) }); return c; });
  let draws = 5000; const race = createRace({ cars, track, laps, session: { difficulty: level }, random: () => seedFor(seed, draws++) / 0x7fffffff }), rows = [];
  order.forEach((e, k) => { if (!e.who) return; const [make, opt] = PEOPLE[e.who]; rows.push({ who: e.who, car: cars[k], drive: make(cars[k], { ...opt, seed: seed * 31 + k, level, ...over }), walls: 0, last: 0, stuck: 0 }); });
  const finished = () => rows.every((r) => r.car.finished); let id = 0;
  for (let t = 0; t < laps * 150 + 30 && !finished(); t += DT) {
    race.step(DT);
    for (const c of cars) { const r = rows.find((x) => x.car === c); let u = r && !c.finished ? r.drive(DT, cars) : c.ai.update(DT, cars, race); if (r && !c.finished) { r.stuck = race.phase === 'racing' && (c.speed < 4 || Math.abs(c.headingError) > 1.4) ? r.stuck + DT : 0; if (r.stuck > 2.5) u = { ...u, reset: true }; } c.setControls(race.phase === 'grid' ? { ...u, throttle: 0, brake: 1, revs: u.throttle } : u); }
    stepCars(cars, DT, track); for (const e of race.events) if (e.id > id) { id = e.id; if (e.type === 'contact' && !e.other) { const r = rows.find((x) => x.car === e.car); if (r) r.walls++; } }
  }
  const res = race.classify(); return rows.map((r) => { const row = res.find((x) => x.car === r.car), lead = res.find((x) => x.car !== r.car); return { who: r.who, pos: row.position, pen: r.car.timing.penalties, laps: r.car.timing.lapTimes.slice(), walls: r.walls, resets: r.car.resets || 0, gap: row.position === 1 ? -(lead?.gap || 0) : row.gap || 0, pilot: r.drive.pilot, cars }; });
}
