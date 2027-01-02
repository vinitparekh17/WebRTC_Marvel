// Driver help for the arcade presets: automatic throttle, and the "Easy" preset that steers along the circuit.
// It only produces ordinary controls; the car it drives obeys the same physics as every other.
import { P } from '../physics/params.js';
import { getLines } from '../ai/line.js';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), wrap = (a) => (a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a);

/** Brake help for Touch, Tilt and keys: share of the line's speed it allows by itself, and after the player has braked for the corner. Both rise above Club, where the opponents are quick, the second one more, and `free` also lets the throttle stay open longer then: with little margin left in the help itself, that is what keeps braking yourself worth about half a second a lap. */
export const HELP = { cautious: 0.9, trusted: 0.955, more: 0.05, trustedMore: 0.1, lift: 0.94, look: 0.22, less: 0.025, free: 0.06 };
/** 1 up to Casual, 0 from Club: there the help alone must not win, so it holds a little more back. */
const below = (level) => clamp((0.6 - level) / 0.25, 0, 1);
const above = (level) => clamp((level - 0.6) / 0.25, 0, 1);
/** Easy on its own laps a little slower than the opponents of that difficulty. What the player does well buys the pace back: `power` (boost on the straights) opens the
 *  throttle further, `grip` (braking for corners) carries more speed through them, and a clean move around a car adds to both. Each is 0..1 and fades. */
export function easyPace(level, power, grip) {
  const q = 1 - clamp(level, 0, 1), h = above(level), k0 = 0.893 - 0.165 * q - 0.085 * q * q - 0.03 * h, k1 = 0.975 - 0.12 * q - 0.075 * h - 0.01 * below(level), t0 = 0.815 - 0.06 * q - 0.13 * q * q, t1 = 1 - 0.1 * q - 0.2 * h * (1 - grip); // above Club, boost alone is not enough
  return { k: k0 + (k1 - k0) * grip, thr: t0 + (t1 - t0) * power, top: 1 - 0.14 * h * (1 - grip) };
}
const IDLE = 15;
const EARN = { boost: 0.2, brake: 0.36, lane: 0.25, fade: 0.05 }; // per second of boost on a straight, per well-timed stop, per move; lost per second
/** One per player. lane: -1 left corridor, 0 racing line, 1 right corridor. */
export function createPilot() {
  const pilot = { lane: 0, power: 0, grip: 0, slack: 0, still: 0, pressed: false, credit: 0, note: null, trust: 0, care: 0, extra: 0, brk: 0, w: 0, eI: 0, shift: 0, car: null, autoThrottle, easy, brakeHelp, setLane(d) { pilot.lane = clamp(pilot.lane + d, -1, 1); }, reset() { pilot.lane = pilot.w = pilot.eI = pilot.shift = pilot.power = pilot.grip = pilot.slack = pilot.still = pilot.credit = 0; } };
  const setup = (car) => { if (pilot.car !== car) { pilot.reset(); pilot.car = car; } };

  /** Throttle 0..1. With `lift` it eases off where the corner ahead needs it; without, it is simply held open. */
  function autoThrottle(car, track, lift, level = 0.35) {
    if (!lift) return 1; const free = pilot.trust > 0 ? HELP.free * above(level) : 0, L = getLines(track), v = car.speed, N = track.N, i = car.trackIndex; if (Math.abs(car.headingError) > 1.2) return 0.35;
    let d = 99; for (let k = 2; k <= 6 + v * HELP.look * (1 - 0.7 * above(level)); k += 3) d = Math.min(d, L.race.vb[(i + k) % N] * (HELP.lift + 0.055 * above(level) + free) - v); // looks about half a second ahead, less above Club
    let t = d > 3 ? 1 : clamp(0.25 + d * 0.25, 0, 1); if (car.wheelsOff > 1) t = Math.min(t, 0.6); return t;
  }
  /** Brakes enough to make the corner ahead, from wherever the car is, and never helps the throttle past that speed.
   *  It is cautious by choice. A player who brakes for a corner is trusted with more speed through it, so braking yourself is quicker. */
  function brakeHelp(car, track, o, dt, level = 0.35) {
    const L = getLines(track), N = track.N, v = car.speed, i = car.trackIndex; let free = true;
    if (car.lastHit !== pilot.hit) { pilot.hit = car.lastHit; if (car.lastHit) pilot.care = 1; } pilot.care = clamp(pilot.care + (car.wheelsOff > 1 && v > 15 ? dt * 0.35 : -dt / 30), 0, 1); const more = above(level), shy = HELP.cautious - HELP.less * below(level) + HELP.more * more - 0.05 * pilot.care;
    // after running wide or a knock it leaves more margin for a while
    for (let n = 1; n <= 3 + v * 0.07; n++) free &&= v < L.race.vb[(i + n) % N] * shy - 1; // trust lasts until the corner is over
    pilot.trust = o.brake > 0.3 && v > 15 ? 1.2 : free ? Math.max(0, pilot.trust - dt) : pilot.trust;
    if (pilot.trust > 0 && Math.abs(track.curv[i]) > 0.006 && car.wheelsOff < 2) pilot.extra = Math.max(pilot.extra, v - L.race.vb[i] * shy); else if (!pilot.trust) { if (pilot.extra > 1.6) pilot.note = { kind: 'brake', gain: pilot.extra }; pilot.extra = 0; } // what the player's own braking was worth in this corner
    if (v < 12 || car.gear < 0 || Math.abs(car.headingError) > 1.2) { pilot.brk = 0; return; }
    const k = (pilot.trust > 0 ? HELP.trusted + HELP.trustedMore * more - 0.035 * pilot.care : shy) * (1 - 0.05 * (car.damage || 0)) * (car.wheelsOff > 1 ? 0.9 : 1), r = (n) => L.race.vb[(i + n) % N] * k; let t = 1e9; for (let n = 1; n <= 3 + v * 0.07; n++) t = Math.min(t, r(n)); // vb already holds the braking zone before each corner
    const over = v - t; let b = 0; if (over > 0.4) b = clamp(0.25 + over * 0.16, 0, 1) * (1 - 0.35 * Math.min(1, Math.abs(car.steer))); pilot.brk += clamp(b - pilot.brk, -dt * 9, dt * 7);
    if (pilot.brk > 0.04) { o.brake = Math.max(o.brake, pilot.brk); o.throttle = 0; } else if (over > -2.5) o.throttle = Math.min(o.throttle, clamp(0.3 - over * 0.28, 0, 1));
  }
  /** What the player adds in Easy. Boost counts on a straight, a brake press just before a corner counts once for that corner, and so does a lane change around a car in the way. */
  function earning(car, cars, track, L, o, dt) {
    const v = car.speed, i = car.trackIndex, far = L.toBrake[i] / Math.max(15, v), press = o.brake > 0.3, lane = pilot.lane; let pw = -EARN.fade * dt, gr = pw;
    if (car.boost && car.ers > 0.03 && far > 0.6 && Math.abs(track.curv[i]) < 0.006) pw += EARN.boost * dt;
    pilot.credit = Math.max(0, pilot.credit - dt); if (press && !pilot.pressed && v > 25 && far < 1.1 && !pilot.credit) { gr += EARN.brake; pilot.credit = 2.5; pilot.note = { kind: 'brake' }; } pilot.pressed = press;
    if (lane !== pilot.was) { // was there someone ahead in the old lane, and is the new one free?
      const side = (l) => track.at(l < 0 ? L.left.lateral : l > 0 ? L.right.lateral : L.race.lateral, car.s + 25); let block = false, free = true;
      for (const c of cars) { if (c === car) continue; const g = (c.s - car.s + track.length) % track.length; if (g < 3 || g > 12 + v * 0.7) continue; if (Math.abs(c.lateral - side(pilot.was || 0)) < 2) block = true; if (Math.abs(c.lateral - side(lane)) < 2) free = false; }
      if (block && free && !pilot.moved) { pw += EARN.lane; gr += EARN.lane; pilot.note = { kind: 'lane' }; pilot.moved = 4; } pilot.was = lane;
    }
    // Nobody should win by watching: with no input of any kind for IDLE seconds, a car near the front slowly goes off the boil. Any press ends that at once, whether or not it earned anything.
    pilot.still = press || o.boostHeld || o.boost || o.drs || lane !== pilot.lane0 ? 0 : v > 15 ? pilot.still + dt : pilot.still; pilot.lane0 = lane;
    pilot.slack = pilot.still === 0 ? 0 : clamp(pilot.slack + dt * (pilot.still > IDLE && cars.length > 3 && v > 15 && car.position <= cars.length * 0.42 ? 0.004 : -0.005), 0, 0.14);
    pilot.moved = Math.max(0, (pilot.moved || 0) - dt); const was = pilot.power; pilot.power = clamp(was + pw, 0, 1); if (was < 0.7 && pilot.power >= 0.7) pilot.note = { kind: 'boost' }; pilot.grip = clamp(pilot.grip + gr, 0, 1);
  }
  /** Steers, throttles and, with `help`, brakes into `o`. `level` is the race difficulty. The player's own brake only adds to it. */
  function easy(car, cars, track, o, dt, help = true, level = 0.35) {
    setup(car); const L = getLines(track); earning(car, cars, track, L, o, dt); const duel = cars.reduce((n, c) => n + (c.isPlayer ? 1 : 0), 0) > 1, E = easyPace(duel ? Math.min(level, 0.2) : level, pilot.power, pilot.grip), idle = pilot.slack; E.k *= 1 - idle; E.thr *= 1 - idle; E.top *= 1 - idle; const N = track.N, v = car.speed, pos = ((car.s / track.length) * N + v * 0.016 / (track.length / N) + N) % N, i = Math.floor(pos), f = pos - i;
    pilot.w += clamp(pilot.lane - pilot.w, -dt * 0.9, dt * 0.9);
    const w = pilot.w, aw = Math.abs(w), R = L.race, S = w < 0 ? L.left : L.right, at = (a, n = i) => a[n] + (a[(n + 1) % N] - a[n]) * f, mix = (k, n) => at(R[k], n) + (at(S[k], n) - at(R[k], n)) * aw, ang = (A) => A.psi[i] + wrap(A.psi[(i + 1) % N] - A.psi[i]) * f;
    const base = mix('lateral'), e = clamp(car.lateral - base, -3, 3); pilot.eI = clamp(pilot.eI + e * dt * 1.4, -1.2, 1.2) * (1 - dt * 0.7);
    const sv = clamp(pilot.lane - w, -1, 1) * 0.9 * (at(S.lateral) - at(R.lateral)) * Math.sign(w || 1) * (aw > 0 ? 1 : 0), psiR = ang(R), psi = psiR + wrap(ang(S) - psiR) * aw, psiV = v > 3 ? Math.atan2(car.vel.x, car.vel.z) : car.yaw, th = wrap(psi - Math.atan2(clamp(sv, -5, 5), Math.max(v, 8)) - psiV);
    const Ld = Math.max(7, v * 0.42), kc = mix('curv') + clamp(1.7 * (e + pilot.eI) / (Ld * Ld), -0.03, 0.03) + 1.8 * clamp(th, -0.5, 0.5) / Ld;
    let cap = 0; for (const q of car.wheels) cap += (q.fz || 0) * (q.mu || 1.6); cap = Math.max(8, cap / P.mass) * 0.97;
    const u = clamp((kc * v * v) / cap, -0.985, 0.985), al = Math.sign(u) * Math.tan(Math.asin(Math.abs(u)) / P.C) / P.B * P.aPk[0]; let d = v > 6 ? clamp(car.betaF, -0.3, 0.3) + al : clamp(Math.atan(3.5 * kc) + th * 0.6, -0.36, 0.36);
    // speed: the line's profile, a little inside the limit, and never into the back of a car in the same lane
    let vT = mix('vb') * E.k * (1 - 0.05 * (car.tyreWear || 0) - 0.05 * (car.damage || 0)); const vN = mix('vb', (i + Math.round(v * 0.05)) % N) * E.k;
    for (const c of cars) { if (c === car || c.ghost > 0) continue; let g = c.s - car.s; if (g < -track.length / 2) g += track.length; if (g > 1 && g < 60 && Math.abs(c.lateral - car.lateral) < 2.2) vT = Math.min(vT, c.speed + (g - 6.5 - v * 0.05) * 1.1); }
    const dv = vT - v, slope = clamp((vT - vN) * 10, 0, 60); let thr = clamp(0.3 + dv * 0.5 + v * v * 6e-5, 0, v > 30 && !o.boostHeld && !car.boost ? E.thr : v > 30 ? E.top : 1), brk = 0;
    if (dv < 0.3 && (slope > 6 || dv < -0.8)) { const need = slope + clamp(-dv, -1, 9) * 7 - 2 - (P.drag * v * v) / P.mass; brk = clamp((need / 48) * (1 + 12 / Math.max(12, v)), 0, 1); if (brk > 0.03) thr = 0; else brk = 0; } if (!help) brk = 0;
    if (car.wheelsOff > 1 && v > 15) thr = Math.min(thr, 0.55); if (Math.abs(car.betaR) > 0.2 && v > 8) thr *= 0.35;
    const he = car.headingError; if (Math.abs(he) > 1 && v < 16) { d = clamp(-he, -1, 1) * 0.4; thr = v < 7 ? 0.5 : 0.1; brk = car.forwardSpeed < -1 ? 0.6 : 0; } else if (Math.abs(he) > 1.2) { thr = 0; brk = 0.7; }
    o.steerAngle = d; o.steer = clamp(-al * 6 - 7 * mix('curv'), -1, 1); o.brake = Math.max(o.brake, brk); o.throttle = o.brake > 0.05 ? 0 : thr;
  }
  return pilot;
}
