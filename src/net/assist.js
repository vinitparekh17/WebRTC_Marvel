// Driver help for the arcade presets: automatic throttle, and the "Easy" preset that steers along the circuit.
// It only produces ordinary controls; the car it drives obeys the same physics as every other.
import { P } from '../physics/params.js';
import { getLines } from '../ai/line.js';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), wrap = (a) => (a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a);

/** One per player. lane: -1 left corridor, 0 racing line, 1 right corridor. */
export function createPilot() {
  const pilot = { lane: 0, w: 0, eI: 0, shift: 0, car: null, autoThrottle, easy, setLane(d) { pilot.lane = clamp(pilot.lane + d, -1, 1); }, reset() { pilot.lane = pilot.w = pilot.eI = pilot.shift = 0; } };
  const setup = (car) => { if (pilot.car !== car) { pilot.reset(); pilot.car = car; } };

  /** Throttle 0..1. With `lift` it eases off where the corner ahead needs it; without, it is simply held open. */
  function autoThrottle(car, track, lift) {
    if (!lift) return 1; const L = getLines(track), v = car.speed, N = track.N, i = car.trackIndex; if (Math.abs(car.headingError) > 1.2) return 0.35;
    let d = 99; for (let k = 2; k <= 6 + v * 0.22; k += 3) d = Math.min(d, L.race.vb[(i + k) % N] * 0.94 - v); // looks about half a second ahead
    let t = d > 3 ? 1 : clamp(0.25 + d * 0.25, 0, 1); if (car.wheelsOff > 1) t = Math.min(t, 0.6); return t;
  }
  /** Steers, throttles and brakes into `o`. The player's own brake only adds to it. */
  function easy(car, cars, track, o, dt) {
    setup(car); const L = getLines(track), N = track.N, v = car.speed, pos = ((car.s / track.length) * N + v * 0.016 / (track.length / N) + N) % N, i = Math.floor(pos), f = pos - i;
    pilot.w += clamp(pilot.lane - pilot.w, -dt * 0.9, dt * 0.9);
    const w = pilot.w, aw = Math.abs(w), R = L.race, S = w < 0 ? L.left : L.right, at = (a, n = i) => a[n] + (a[(n + 1) % N] - a[n]) * f, mix = (k, n) => at(R[k], n) + (at(S[k], n) - at(R[k], n)) * aw, ang = (A) => A.psi[i] + wrap(A.psi[(i + 1) % N] - A.psi[i]) * f;
    const base = mix('lateral'), e = clamp(car.lateral - base, -3, 3); pilot.eI = clamp(pilot.eI + e * dt * 1.4, -1.2, 1.2) * (1 - dt * 0.7);
    const sv = clamp(pilot.lane - w, -1, 1) * 0.9 * (at(S.lateral) - at(R.lateral)) * Math.sign(w || 1) * (aw > 0 ? 1 : 0), psiR = ang(R), psi = psiR + wrap(ang(S) - psiR) * aw, psiV = v > 3 ? Math.atan2(car.vel.x, car.vel.z) : car.yaw, th = wrap(psi - Math.atan2(clamp(sv, -5, 5), Math.max(v, 8)) - psiV);
    const Ld = Math.max(7, v * 0.42), kc = mix('curv') + clamp(1.7 * (e + pilot.eI) / (Ld * Ld), -0.03, 0.03) + 1.8 * clamp(th, -0.5, 0.5) / Ld;
    let cap = 0; for (const q of car.wheels) cap += (q.fz || 0) * (q.mu || 1.6); cap = Math.max(8, cap / P.mass) * 0.97;
    const u = clamp((kc * v * v) / cap, -0.985, 0.985), al = Math.sign(u) * Math.tan(Math.asin(Math.abs(u)) / P.C) / P.B * P.aPk[0]; let d = v > 6 ? clamp(car.betaF, -0.3, 0.3) + al : clamp(Math.atan(3.5 * kc) + th * 0.6, -0.36, 0.36);
    // speed: the line's profile, a little inside the limit, and never into the back of a car in the same lane
    let vT = mix('vb') * 0.915 * (1 - 0.05 * (car.tyreWear || 0) - 0.05 * (car.damage || 0)); const vN = mix('vb', (i + Math.round(v * 0.05)) % N) * 0.915;
    for (const c of cars) { if (c === car || c.ghost > 0) continue; let g = c.s - car.s; if (g < -track.length / 2) g += track.length; if (g > 1 && g < 60 && Math.abs(c.lateral - car.lateral) < 2.2) vT = Math.min(vT, c.speed + (g - 6.5 - v * 0.05) * 1.1); }
    const dv = vT - v, slope = clamp((vT - vN) * 10, 0, 60); let thr = clamp(0.3 + dv * 0.5 + v * v * 6e-5, 0, 1), brk = 0;
    if (dv < 0.3 && (slope > 6 || dv < -0.8)) { const need = slope + clamp(-dv, -1, 9) * 7 - 2 - (P.drag * v * v) / P.mass; brk = clamp((need / 48) * (1 + 12 / Math.max(12, v)), 0, 1); if (brk > 0.03) thr = 0; else brk = 0; }
    if (car.wheelsOff > 1 && v > 15) thr = Math.min(thr, 0.55); if (Math.abs(car.betaR) > 0.2 && v > 8) thr *= 0.35;
    const he = car.headingError; if (Math.abs(he) > 1 && v < 16) { d = clamp(-he, -1, 1) * 0.4; thr = v < 7 ? 0.5 : 0.1; brk = car.forwardSpeed < -1 ? 0.6 : 0; } else if (Math.abs(he) > 1.2) { thr = 0; brk = 0.7; }
    o.steerAngle = d; o.steer = clamp(-al * 6 - 7 * mix('curv'), -1, 1); o.brake = Math.max(o.brake, brk); o.throttle = o.brake > 0.05 ? 0 : thr;
  }
  return pilot;
}
