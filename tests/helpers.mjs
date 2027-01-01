import { createTrack } from '../src/core/track.js';
import { DRIVERS, TEAMS, FIXED_DT } from '../src/core/config.js';
import { createCar, stepCars } from '../src/physics/index.js';
import { createDriverAI } from '../src/ai/index.js';
import { getLines } from '../src/ai/line.js';
import { createRace } from '../src/race/index.js';
export const DT = FIXED_DT, track = createTrack(), lines = getLines(track);
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const rng = (seed) => { let h = (seed * 9301 + 7) % 233280; return () => { h = (h * 9301 + 49297) % 233280; return h / 233280; }; };
/** A flat, endless test pad with the track interface. */
export const pad = (() => { const N = 4000, f = (v) => new Float32Array(N).fill(v), i = (z) => Math.max(0, Math.min(N - 1, Math.floor(z / 2))); return { N, length: 8000, half: f(1e4), wallL: f(1e5), wallR: f(1e5), kerbL: f(0), kerbR: f(0), x: f(0), y: f(0), z: f(0), tx: f(0), ty: f(0), tz: f(1), rx: f(-1), rz: f(0), curv: f(1), profile: () => 0, at: (a) => a[0], point: (s, l) => ({ x: -l, y: 0, z: s, rx: -1, rz: 0, tx: 0, ty: 0, tz: 1, yaw: 0 }), project: (x, z) => ({ i: i(z), f: 0, s: z, lateral: -x, dist: Math.abs(x) }), surfaceAt: (x, z, h, o = {}) => Object.assign(o, { y: 0, nx: 0, ny: 1, nz: 0, type: 'asphalt', i: i(z), s: z, lateral: -x }) }; })();
export const makeCar = (assists = {}, t = track, d = 0, id = 0) => createCar({ id, driver: DRIVERS[d], team: TEAMS[DRIVERS[d].team], track: t, assists: { abs: true, tc: true, steer: true, autoGear: true, ...assists } });
export function drive(car, seconds, controls, each) { const n = Math.round(seconds / DT); for (let i = 0; i < n; i++) { car.setControls(typeof controls === 'function' ? controls(i * DT) : controls); stepCars([car], DT, car.track); if (each && each(i * DT) === false) return i * DT; } return seconds; }
export const finite = (c) => Number.isFinite(c.pos.x + c.pos.y + c.pos.z + c.quat.x + c.quat.y + c.quat.z + c.quat.w + c.vel.x + c.vel.y + c.vel.z + c.rpm + c.gLat + c.gLong + c.gVert + c.tyreTemp + c.wheels.reduce((s, w) => s + w.spin + w.load + w.slip + w.y, 0));

/** On/off key presses with a 12 Hz reaction and the ramp of net/input.js. */
export function keyboardDriver(car, pace = 0.92, cars = null) {
  let t = 0, c = { steer: 0, throttle: 0, brake: 0 }, kb = 0; const N = track.N;
  return (dt) => {
    t -= dt; if (t <= 0) { t = 1 / 12; const v = car.speed, s = car.s + 6 + v * 0.34, p = track.point(s, track.at(lines.race.lateral, s)), a = -(wrap(Math.atan2(p.x - car.pos.x, p.z - car.pos.z) - (v > 5 ? Math.atan2(car.vel.x, car.vel.z) : car.yaw)) - car.angVel.y * 0.28 * (v > 5)), vt = lines.race.vb[(car.trackIndex + Math.round(v * 0.03)) % N] * pace, wait = cars && cars.some((o) => { const d = (o.s - car.s + track.length) % track.length; return o !== car && d > 3 && d < 7 + Math.max(0, v - o.speed) * 1.2 && Math.abs(o.lateral - car.lateral) < 2.1; }); c = { steer: a > 0.03 ? 1 : a < -0.03 ? -1 : 0, throttle: v < vt && !wait ? 1 : 0, brake: v > vt + 1.5 || wait ? 1 : 0 }; }
    const r = (c.steer === 0 ? 7 : c.steer * kb < 0 ? 9 : 3.6) * dt; kb += Math.max(-r, Math.min(r, c.steer - kb)); return { ...c, steer: kb, boostHeld: false };
  };
}
/** A smooth thumb-stick driver. */
export function analogDriver(car, pace = 0.85) {
  let sm = 0; return (dt) => {
    const v = car.speed, s = car.s + 5 + v * 0.3, p = track.point(s, track.at(lines.race.lateral, s)), a = wrap(Math.atan2(p.x - car.pos.x, p.z - car.pos.z) - (v > 5 ? Math.atan2(car.vel.x, car.vel.z) : car.yaw)), slide = Math.max(0, Math.abs(car.betaR) - 0.1) * Math.sign(car.betaR), fast = Math.min(1, v / 45);
    const st = Math.max(-1, Math.min(1, -(a - car.angVel.y * 0.12) * 5 - slide * 5)); sm += (st - sm) * Math.min(1, dt * 12); const d = lines.race.vb[(car.trackIndex + Math.round(v * 0.03)) % track.N] * pace - v;
    return { steer: sm, throttle: d > 0 ? Math.max(0, Math.min(1 - Math.abs(sm) * 0.6 * (1 - fast * 0.5), d * 0.3 + 0.15) * (v < 35 ? 0.75 : 1)) : 0, brake: d < -0.4 ? Math.min(0.35 + 0.6 * fast, -d * 0.2) * (1 - Math.abs(sm) * 0.6) : 0 };
  };
}
/** Whole race, headless, the same loop as core/main.js. */
export function runRace({ seed = 1, laps = 5, difficulty = 0.8, shuffle = true, grid = null, slot = 0, cars: n = 12, onStep, maxTime } = {}) {
  const rnd = rng(seed), order = grid ? grid.slice() : DRIVERS.map((_, i) => i); if (shuffle && !grid) for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; } order.length = n;
  const cars = order.map((d, k) => { const c = makeCar({}, track, d, k + slot); c.placeOnGrid(k + slot); c.ai = createDriverAI({ car: c, track, driver: DRIVERS[d], difficulty: Array.isArray(difficulty) ? difficulty[k] : difficulty, seed: seed * 1000 + d }); return c; });
  const race = createRace({ cars, track, laps, session: {}, random: rnd }), st = { cars, race, overtakes: 0, contacts: 0, hardest: 0, off: 0, spins: 0, resets: 0, limits: 0, penalties: 0, nan: 0, top: 0, wallOver: 0, gBrake: 0, gLat: 0, events: {}, ms: 0, steps: 0, t: 0 }; let last = 0; const flags = new Map(cars.map((c) => [c, {}]));
  const limit = maxTime ?? laps * 110 + 40;
  while (st.t < limit) {
    const a = performance.now(); race.step(DT); for (const c of cars) { const u = c.ai.update(DT, cars, race); c.setControls(race.phase === 'grid' ? { ...u, throttle: 0, brake: 1, revs: u.throttle } : u); } stepCars(cars, DT, track); st.ms += performance.now() - a; st.steps++; st.t += DT;
    for (const e of race.events) if (e.id > last) { last = e.id; st.events[e.type] = (st.events[e.type] || 0) + 1; if (e.type === 'contact' && (e.other === null || e.car.id < e.other.id)) { st.contacts++; st.hardest = Math.max(st.hardest, e.strength); } }
    for (const c of cars) { const f = flags.get(c); if (!finite(c)) st.nan++; st.top = Math.max(st.top, c.speed * 3.6); st.gBrake = Math.min(st.gBrake, c.gLong); st.gLat = Math.max(st.gLat, Math.abs(c.gLat)); const w = c.lateral > 0 ? track.wallR[c.trackIndex] : track.wallL[c.trackIndex]; st.wallOver = Math.max(st.wallOver, Math.abs(c.lateral) + 0.9 - w); if (c.offTrack) { if (!f.o) st.off++; f.o = 1; } else if (!c.wheelsOff) f.o = 0; if (Math.abs(c.headingError) > 1.4) { if (!f.s) st.spins++; f.s = 1; } else if (Math.abs(c.headingError) < 0.3) f.s = 0; }
    onStep?.(st, st.t); if (cars.every((c) => c.finished)) break;
  }
  Object.assign(st, { overtakes: st.events.overtake || 0, resets: st.events.reset || 0, limits: st.events.trackLimits || 0, penalties: st.events.penalty || 0, results: race.classify(), msPerFrame: (st.ms / st.steps) * 2 }); return st;
}
