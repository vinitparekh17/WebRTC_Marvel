// Six degree of freedom open-wheel car on four raycast wheels. Runs headless; no allocation in the hot path.
// Public car fields (see ARCHITECTURE.md). Internal sign: wheel steer angle > 0 = LEFT (rotation about +Y); controls/car.steer > 0 = RIGHT.
import * as THREE from 'three';
import { P, G, engineTorque, tyreCurve } from './params.js';
import { wallContacts, carContacts, addImpact } from './collide.js';
export { P as CAR, envelope } from './params.js';
const SUB = 2, WX = [0.8, -0.8, 0.78, -0.78], WZ = [1.75, 1.75, -1.75, -1.75], RPM = 30 / Math.PI;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), approach = (v, t, d) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));
const GRIP = { asphalt: 1, runoff: 0.98, kerb: 0.93, grass: 0.5, gravel: 0.56 }, ROLL = { asphalt: 0.012, runoff: 0.012, kerb: 0.02, grass: 0.13, gravel: 0.42 };
// static suspension compression that carries the weight with no aero: puts the car origin on the ground plane
const FS = [0, 1].map((a) => (P.mass * G * (a ? 0.5 - P.cgZ / 3.5 : 0.5 + P.cgZ / 3.5)) / 2), X0 = [FS[0] / (P.k[0]), FS[0] / P.k[0], FS[1] / P.k[2], FS[1] / P.k[2]];

/** On-demand reset: hold time, time held by the marshals, and the shortest time between two requests (s). */
export const RESET = { hold: 0.7, wait: 1.2, cooldown: 8 };

const plank = {};
export function createCar({ id, driver, team, track, assists }) {
  const car = {
    id, driver, team, assists: assists || { abs: true, tc: true, steer: true, autoGear: true }, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), vel: new THREE.Vector3(), angVel: new THREE.Vector3(), renderPos: new THREE.Vector3(), renderQuat: new THREE.Quaternion(), yaw: 0,
    speed: 0, forwardSpeed: 0, rpm: P.idle, maxRpm: P.maxRpm, rpmIdle: P.idle, gear: 1, shifting: 0, limiter: false, throttle: 0, brake: 0, steer: 0, drs: false, drsAvailable: false, boost: false, ers: 1, slipstream: 0, dirtyAir: 0, gLat: 0, gLong: 0, gVert: 1, damage: 0, tyreWear: 0, tyreTemp: 90, brakeTemp: 300,
    tcActive: false, absActive: false, downforce: 0, trackIndex: 0, s: 0, lateral: 0, headingError: 0, lateralSpeed: 0, lap: 0, position: id + 1, finished: false, impacts: [], controls: { steer: 0, throttle: 0, brake: 0 }, clock: 0, ghost: 0, resets: 0, lastHit: null, offTrack: false,
    wheels: WX.map((x, i) => ({ x, y: P.R, z: WZ[i], spin: 0, spinVel: 0, steer: 0, slip: 0, slipRatio: 0, slipAngle: 0, load: 1, surface: 'asphalt', contact: true, compression: 0, temp: 90, wear: 0, locked: false,
      sf: { y: 0, nx: 0, ny: 1, nz: 0, type: 'asphalt', i: 0, s: 0, lateral: 0 }, gx: 0, gz: 0, pen: 0, fz: 2000, fy: 0, fx: 0, mu: 1.7 })),
    body: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, ax: 0, ay: 0, az: 0 },
    /** What the driver would feel, refreshed every step; the source for phone and pad haptics. Levels are 0..1. Counters only grow, so a reader at any
     *  rate compares them with the last value it saw and misses nothing.
     *  lockup, wheelspin: worst wheel past its grip peak. abs, tc: the aid is cutting in. brakeG, accelG, cornerG: g, never negative.
     *  kerb, offRoad: per wheel [FL, FR, RL, RR], 1 while that wheel is touching a kerb / grass, gravel or run-off. rough: 0..1 vertical shake, scrape: 0..1 rubbing a wall.
     *  shifts: gear changes so far, shiftDir: +1 up, -1 down. hits: impacts so far; of the latest: hitStrength 0..1, hitSpeed m/s, hitKind 'wall'|'car', hitSide -1 left..+1 right, hitFront -1 rear..+1 nose. */
    feel: { lockup: 0, wheelspin: 0, abs: 0, tc: 0, brakeG: 0, accelG: 0, cornerG: 0, kerb: [0, 0, 0, 0], offRoad: [0, 0, 0, 0], rough: 0, scrape: 0, shifts: 0, shiftDir: 0, hits: 0, hitStrength: 0, hitSpeed: 0, hitKind: '', hitSide: 0, hitFront: 0, hitT: -9, ay0: 1 },
    track, prevUp: false, prevDown: false, prevDrs: false, shiftT: 0, shiftWait: 0, revT: 0, stuckT: 0, flipT: 0, delta: 0, clutch: 0, tcCut: 1, betaF: 0, betaR: 0, needReset: false, resetT: 0, resetWait: 0, resetCool: 0, stuck: false, tryT: 0, safeS: undefined,
  };
  const b = car.body, pp = new THREE.Vector3(), pq = new THREE.Quaternion();
  const place = (g, v = 0) => {
    // sit on the local ground plane
    const f = new THREE.Vector3(g.tx, g.ty, g.tz).normalize(), sl = (track.profile(g.s, g.lat + 0.8) - track.profile(g.s, g.lat - 0.8)) / 1.6, r = new THREE.Vector3(g.rx, sl, g.rz).normalize(), u = new THREE.Vector3().crossVectors(r, f).normalize(), x = new THREE.Vector3().crossVectors(u, f).normalize();
    car.quat.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, u, f)); car.pos.set(g.x, g.y, g.z); car.yaw = g.yaw;
    b.x = g.x + u.x * P.cgH + f.x * P.cgZ; b.y = g.y + u.y * P.cgH + f.y * P.cgZ; b.z = g.z + u.z * P.cgH + f.z * P.cgZ; b.vx = f.x * v; b.vy = f.y * v; b.vz = f.z * v; b.wx = b.wy = b.wz = b.ax = b.ay = b.az = 0;
    car.vel.set(b.vx, b.vy, b.vz); car.angVel.set(0, 0, 0); car.speed = v; car.forwardSpeed = v; car.s = g.s; car.lateral = g.lat; car.trackIndex = track.project(g.x, g.z).i; car.headingError = 0;
    for (const w of car.wheels) { w.spinVel = v / P.R; w.sf.i = car.trackIndex; w.pen = 0; w.fy = w.fx = 0; w.slip = 0; }
    car.gear = 1; while (car.gear < 8 && v * 3.6 > P.topKmh[car.gear - 1] * 0.92) car.gear++;
    car.delta = 0; car.steer = 0; car.shiftT = 0; car.stuckT = car.flipT = 0; car.needReset = false; car.gLat = car.gLong = 0; car.gVert = 1; car.rpm = P.idle; car.drs = false;
    car.savePrev(); car.interpolate(1);
  };
  /** Put the car at arc length s and lateral offset, moving at v m/s along the track. */
  car.placeAt = (s, lateral = 0, v = 0) => { const g = track.point(s, lateral); g.s = ((s % track.length) + track.length) % track.length; g.lat = lateral; place(g, v); };
  car.placeOnGrid = (k) => { const g = track.gridSlot(k); const p = track.project(g.x, g.z); g.s = p.s; g.lat = p.lateral; place(g, 0); };
  /** 0 clean, 1 light, 2 heavy, 3 severe. */
  Object.defineProperty(car, 'damageState', { enumerable: true, get: () => (car.damage < 0.08 ? 0 : car.damage < 0.3 ? 1 : car.damage < 0.6 ? 2 : 3) });
  /** Marshals put the car back where it left the road, at rest and facing the right way, hold it while they patch half the damage, then let it go.
   *  It cannot be hit until it is moving and clear. Players ask with controls.reset held RESET.hold seconds; about 5 s lost in all. */
  car.reset = (cars) => {
    const back = car.safeS === undefined ? 0 : (car.s - car.safeS + track.length) % track.length, s = back < 200 ? car.safeS ?? car.s : car.s; car.s = s; // no ground gained by leaving the road
    const lim = track.at(track.half, car.s) - 1.6; let best = clamp(car.lateral, -lim, lim), score = -1;
    if (cars) for (const l of [best, 0, -lim, lim]) { let m = 1e9; for (const o of cars) if (o !== car) { let d = o.s - car.s; if (d > track.length / 2) d -= track.length; else if (d < -track.length / 2) d += track.length; m = Math.min(m, Math.hypot(d * 0.4, o.lateral - l)); } if (m > score + 0.5) { score = m; best = l; } }
    car.placeAt(car.s, best, 0); car.ghost = RESET.wait + 2.5; car.resetWait = RESET.wait; car.resetCool = RESET.cooldown; car.resetT = 0; car.stuck = false; car.tryT = 0; car.damage = Math.max(0, car.damage * 0.5 - 0.02); car.resets++;
  };
  car.setControls = (c) => { car.controls = c; };
  car.savePrev = () => { pp.copy(car.pos); pq.copy(car.quat); };
  car.interpolate = (a) => { car.renderPos.lerpVectors(pp, car.pos, a); car.renderQuat.slerpQuaternions(pq, car.quat, a); };
  return car;
}

/** Largest lateral acceleration right now, from the live wheel loads. */
const latCap = (car) => { let f = 0; for (const w of car.wheels) f += w.fz * w.mu; return f / P.mass; };

function driverInputs(car, dt) {
  const c = car.controls, v = car.speed, grid = c.revs !== undefined, ai = c.steerAngle !== undefined, help = car.assists.steer !== false;
  let thr = clamp(c.throttle || 0, 0, 1), brk = clamp(c.brake || 0, 0, 1), st = clamp(c.steer || 0, -1, 1);
  // reset on request: progress of the hold is car.resetT / RESET.hold
  car.resetCool = Math.max(0, car.resetCool - dt); car.resetT = c.reset && !grid && !car.finished && car.resetCool <= 0 ? car.resetT + dt : 0; if (car.resetT >= RESET.hold) car.needReset = true;
  if (car.resetWait > 0) { car.resetWait -= dt; thr = 0; brk = 1; }
  if (!(thr >= 0)) thr = 0; if (!(brk >= 0)) brk = 0; if (!(st >= -1)) st = 0;
  // reverse gear: hold the brake at a standstill
  if (car.resetWait > 0) { car.revT = 0; car.gear = 1; brk = 1; }
  else if (ai && c.reverse && !grid) { if (car.forwardSpeed < 1.5) car.gear = -1; }
  else if (!grid && !ai) {
    if (car.gear > 0) { car.revT = v < 0.8 && brk > 0.5 && thr < 0.1 ? car.revT + dt : 0; if (car.revT > 0.35) { car.gear = -1; car.revT = 0; } }
    else if (thr > 0.1 && car.forwardSpeed > -1.2) car.gear = 1;
  } else if (car.gear < 1 && car.forwardSpeed > -2) car.gear = 1;
  if (car.gear < 0) { const q = thr; thr = brk * 0.8 * clamp((13 + car.forwardSpeed) / 4, 0, 1); brk = q; }
  // pedals: quick but not instantaneous, so digital buttons still give usable modulation
  car.throttle = approach(car.throttle, thr, dt * (thr > car.throttle ? (ai ? 9 : 5.5) : 14)); car.brake = approach(car.brake, brk, dt * (brk > car.brake ? (ai ? 14 : 9) : 14));
  // steering
  const cap = Math.max(12, latCap(car)), vv = Math.max(v, 3);
  if (ai) {
    car.steer = approach(car.steer, st, dt * 6);
    car.delta += clamp((clamp(c.steerAngle, -0.42, 0.42) - car.delta) * 0.35, -dt * 2.6, dt * 2.6);
  } else {
    const back = Math.abs(st) < Math.abs(car.steer) || st * car.steer < 0, rate = help ? (back ? 6.5 : clamp(5 - v * 0.033, 2.2, 5)) : 9;
    car.steer = approach(car.steer, car.steer + (st - car.steer) * Math.min(1, dt * 22), dt * rate);
    const s = -car.steer, geo = Math.atan(3.5 * cap / (vv * vv)), fwd = car.forwardSpeed;
    let target;
    if (help && fwd > 2) {
      // Input asks for front grip: full lock sits at the tyre's peak whatever the speed or slide angle, and the
      // front wheels otherwise follow the direction of travel, which is an automatic counter-steer.
      const k = clamp((fwd - 4) / 8, 0, 1), follow = clamp(car.betaF, -0.36, 0.36);
      // ...and it gives way when more lock would only feed a slide or an excessive yaw rate.
      const slide = clamp((Math.abs(car.betaR) - 0.09) / 0.08, 0, 1), rr = car.body.wy * Math.sign(s) * vv / cap, ask = s * (s * car.betaR < 0 ? 1 - slide : 1) * clamp(1 - (rr - 1.15) * 1.6, 0, 1);
      target = (1 - k) * s * 0.36 + k * (follow + ask * P.aPk[0] * 1.02);
      if (Math.abs(target) > 0.4) target = Math.sign(target) * 0.4;
          // hands off on a straight: settle parallel to the road instead of drifting off heading
      if (Math.abs(car.steer) < 0.05 && fwd > 15 && Math.abs(car.headingError) < 0.12 && Math.abs(car.track.curv[car.trackIndex]) < 0.003) target += clamp(-car.headingError * 0.5, -0.02, 0.02);
    } else target = s * (s * car.betaF > 0.02 ? clamp(geo + P.aPk[0] + Math.abs(car.betaF) * 1.2, 0.15, 0.4) : clamp((geo + P.aPk[0]) * 1.05, 0.13, 0.36)); // extra lock is there for counter-steering
    car.delta += clamp((target - car.delta) * 0.4, -dt * 3.2, dt * 3.2);
  }
  // DRS opens on request inside a zone and closes on the brakes or at the end of the zone
  const dp = !!c.drs && !car.prevDrs; car.prevDrs = !!c.drs;
  if (dp && car.drs) car.drs = false; else if ((ai ? c.drs : dp || car.drsWant > 0) && car.drsAvailable && car.throttle > 0.5) { car.drs = true; car.drsWant = 0; } else if (dp) car.drsWant = 1.5; // a slightly early press still counts
  car.drsWant = Math.max(0, (car.drsWant || 0) - dt);
  if (!car.drsAvailable || car.brake > 0.05 || car.throttle < 0.2) car.drs = false;
  // Boost: hold the button, or tap it to latch until the next tap, the brakes or an empty battery
  let bo = !!c.boost;
  if (c.boostHeld !== undefined) {
    const held = !!c.boostHeld; if (c.boost && car.boostLatch) { car.boostLatch = false; car.boostT = 9; } else if (c.boost) car.boostT = 0;
    if (held) car.boostT = (car.boostT || 0) + dt; else { if (car.boostWas && car.boostT < 0.25) car.boostLatch = true; }
    if (c.boost && !held) car.boostLatch = true;
    car.boostWas = held || !!c.boost; if (car.brake > 0.1 || car.ers < 0.005) car.boostLatch = false; bo = held || car.boostLatch;
  }
  car.boost = bo && car.ers > 0.004 && car.throttle > 0.4 && car.gear > 0 && v > 15;
  // gearbox
  const auto = ai || car.assists.autoGear !== false, up = !!c.gearUp, down = !!c.gearDown;
  car.shiftT = Math.max(0, car.shiftT - dt); car.shiftWait = Math.max(0, car.shiftWait - dt); car.shifting = car.shiftT;
  if (car.gear > 0 && car.shiftT <= 0 && !grid) {
    const rg = (g) => Math.max(0, car.forwardSpeed) / P.R * P.ratio[g - 1] * RPM, r = rg(car.gear);
    if (auto && car.shiftWait <= 0) {
      if (r > P.shiftRpm && car.gear < 8 && car.throttle > 0.1) shift(car, 1);
      else if (car.gear > 1 && rg(car.gear - 1) < (car.brake > 0.1 ? 10900 : car.throttle > 0.7 ? 10100 : 9300)) shift(car, -1);
    } else if (!auto || (up && !car.prevUp) || (down && !car.prevDown)) {
      if (up && !car.prevUp && car.gear < 8) shift(car, 1); else if (down && !car.prevDown && car.gear > 1 && rg(car.gear - 1) < 12700) shift(car, -1);
    }
  }
  car.prevUp = up; car.prevDown = down;
  if (grid) { car.hold = true; car.revs = clamp(c.revs || 0, 0, 1); } else if (car.hold) { car.hold = false; car.clutch = 0; car.launchQ = ai ? 1 : car.revs < 0.05 ? 0.8 : 1 - 0.55 * Math.min(1, Math.abs(car.revs - 0.7) * 1.3) ** 1.5; }
}
function shift(car, d) { car.gear += d; car.shiftT = d > 0 ? P.shiftTime : P.downTime; car.shiftWait = d > 0 ? 0.16 : 0.11; car.shiftDir = d; car.feel.shifts++; car.feel.shiftDir = d; }

function aeroFactors(car, cars, L) {
  let tow = 0, dirty = 0;
  for (const o of cars) {
    if (o === car) continue;
    let ds = o.s - car.s; if (ds > L / 2) ds -= L; else if (ds < -L / 2) ds += L;
    if (ds < 3 || ds > 110 || o.speed < 20) continue;
    const g = ds - 5.4, dl = Math.abs(o.lateral - car.lateral), wake = 1.5 + ds * 0.03, side = clamp(1.35 - dl / wake, 0, 1); if (!side) continue;
    const near = Math.exp(-Math.max(0, g) / 44) * side * clamp(o.speed / 50, 0, 1); tow = Math.max(tow, near); dirty = Math.max(dirty, Math.exp(-Math.max(0, g) / 17) * side);
  }
  car.slipTarget = tow; car.dirtyTarget = dirty;
}

function stepCar(car, dt, track) {
  const b = car.body, W = car.wheels, q = car.quat, as = car.assists, ai = car.controls.steerAngle !== undefined;
  driverInputs(car, dt);
  car.clock += dt; car.ghost = Math.max(0, car.ghost - dt);
  for (let i = car.impacts.length - 1; i >= 0; i--) { const m = car.impacts[i]; m.age = car.clock - m.born; if (m.age > 0.055) car.impacts.splice(i, 1); }
  car.slipstream += ((car.slipTarget || 0) - car.slipstream) * Math.min(1, dt * 5); car.dirtyAir += ((car.dirtyTarget || 0) - car.dirtyAir) * Math.min(1, dt * 7);
  const h = dt / SUB, IM = 1 / P.mass, v2 = car.speed * car.speed, tc = ai || as.tc !== false, abs = ai || as.abs !== false, stab = ai || as.steer !== false;
  const aeroDamage = 1 - 0.1 * car.damage, dragK = P.drag * (car.drs ? P.drsDrag : 1) * (1 - 0.42 * car.slipstream) * (1 + 0.05 * car.damage);
  const g = car.gear, ratio = g > 0 ? P.ratio[g - 1] : -P.revRatio, aRatio = Math.abs(ratio);
  const tempF = (t) => { const d = t - 98; return 1 - (d < 0 ? 0.000022 : 0.00003) * d * d; };
  // surface under each wheel, sampled once per step; substeps use its tangent plane
  let qx = q.x, qy = q.y, qz = q.z, qw = q.w;
  let m00 = 1 - 2 * (qy * qy + qz * qz), m01 = 2 * (qx * qy - qz * qw), m02 = 2 * (qx * qz + qy * qw), m10 = 2 * (qx * qy + qz * qw), m11 = 1 - 2 * (qx * qx + qz * qz), m12 = 2 * (qy * qz - qx * qw), m20 = 2 * (qx * qz - qy * qw), m21 = 2 * (qy * qz + qx * qw), m22 = 1 - 2 * (qx * qx + qy * qy);
  let off = 0;
  for (let i = 0; i < 4; i++) {
    const w = W[i], lx = WX[i], ly = -P.cgH, lz = WZ[i] - P.cgZ, x = b.x + m00 * lx + m01 * ly + m02 * lz, z = b.z + m20 * lx + m21 * ly + m22 * lz, sf = track.surfaceAt(x, z, w.sf.i, w.sf);
    w.gx = x; w.gz = z; w.surface = sf.type; w.gy = sf.y;
    if (sf.type === 'kerb') w.gy += 0.007 * Math.sin(sf.s * 2.6); else if (sf.type === 'grass') { w.gy += 0.012 * Math.sin(sf.s * 1.3 + sf.lateral) + 0.007 * Math.sin(sf.s * 0.57 - sf.lateral * 1.7); off++; } else if (sf.type === 'gravel') { w.gy += 0.018 * Math.sin(sf.s * 1.1 + sf.lateral * 2) - 0.03; off++; } else if (sf.type === 'runoff') off++;
    w.mu0 = P.mu[i] * GRIP[sf.type] * tempF(w.temp) * (1 - 0.09 * w.wear);
  }
  car.wheelsOff = off; car.offTrack = off === 4;
  const thr = car.throttle, yawCap = Math.max(12, latCap(car)); let tcOn = false, absOn = false, flatN = 0, sideF = 0, sideR = 0;
  const vx0 = b.vx, vy0 = b.vy, vz0 = b.vz;
  for (let n = 0; n < SUB; n++) {
    if (n) { qx = q.x; qy = q.y; qz = q.z; qw = q.w; m00 = 1 - 2 * (qy * qy + qz * qz); m01 = 2 * (qx * qy - qz * qw); m02 = 2 * (qx * qz + qy * qw); m10 = 2 * (qx * qy + qz * qw); m11 = 1 - 2 * (qx * qx + qz * qz); m12 = 2 * (qy * qz - qx * qw); m20 = 2 * (qx * qz - qy * qw); m21 = 2 * (qy * qz + qx * qw); m22 = 1 - 2 * (qx * qx + qy * qy); }
    const vf = b.vx * m02 + b.vy * m12 + b.vz * m22, vf2 = vf * vf;
    // ---- aero
    const ride = clamp(1.08 - (W[2].pen + W[3].pen) * -1.1 - Math.abs(car.betaR) * 0.9, 0.7, 1.1); // sealed floor works harder near the ground, stalls sideways
    const DF = P.down * vf2 * aeroDamage * ride, dfF = DF * P.aeroBal * (1 - 0.15 * car.dirtyAir), dfR = DF * (1 - P.aeroBal) * (car.drs ? P.drsRear : 1) * (1 - 0.07 * car.dirtyAir), vl = Math.hypot(b.vx, b.vy, b.vz), dr = dragK * vl;
    car.downforce = dfF + dfR;
    let Fx = -m01 * (dfF + dfR) - b.vx * dr, Fy = -m11 * (dfF + dfR) - b.vy * dr - P.mass * G, Fz = -m21 * (dfF + dfR) - b.vz * dr;
    // body-frame torques: pitch (about left axis), yaw, roll
    let Tx = 0, Ty = 0, Tz = 0;
    Tx += dfF * (P.aeroZf - P.cgZ) + dfR * (P.aeroZr - P.cgZ); // y force -DF at z: torque_x = -z * Fy = z*DF
    Tx += -dr * vf * (P.aeroH - P.cgH);
    // ---- drivetrain
    const wheelRpm = Math.abs((W[2].spinVel + W[3].spinVel) / 2 * aRatio * RPM); let eT = 0, engaged = true;
    if (car.hold) { car.rpm += (P.idle + car.revs * 7300 - car.rpm) * Math.min(1, h * 9); engaged = false; }
    else {
      let rpm = wheelRpm;
      const want = P.idle + (P.launchRpm - P.idle) * thr;
      if (g < 2 && rpm < want) { rpm = want; engaged = false; }
      car.rpm += (clamp(rpm, P.idle, 12600) - car.rpm) * Math.min(1, h * (engaged ? 60 : 18));
      car.limiter = wheelRpm > P.maxRpm;
      if (car.shiftT > 0) eT = car.shiftDir < 0 ? 40 : 0;
      else if (!car.limiter) {
        const map = g > 0 ? P.torqueMap[g - 1] : 0.35, full = engineTorque(rpm) * map, dragT = 25 + rpm * 0.0075, k = thr ** 1.25;
        eT = full * k - dragT * (1 - k) * (rpm > P.idle + 300 ? 1 : 0);
        if (car.boost) eT += P.boostPower * map / Math.max(700, rpm / RPM);
      } else eT = -60;
      if (g === 1 && car.forwardSpeed < 14 && thr > 0.5) eT *= 0.35 + 0.65 * (car.launchQ ?? 1);
    }
    let Td = eT * ratio * P.eff;
    if (tc && eT > 0 && g > 0) {
      // grip left in the rear tyres after cornering; the limiter keeps drive just below it
      let cap = 0, worst = 0; for (let i = 2; i < 4; i++) { const w = W[i], m = w.mu * w.fz, r = clamp(w.fy / Math.max(1, m), -0.985, 0.985); cap += m * Math.sqrt(1 - r * r); worst = Math.max(worst, w.slipRatio); }
      const lim = cap * P.R * 0.96 + P.Iw[2] * 2 * 12 / P.R; let T1 = Math.min(Td, lim);
      if (worst > P.kPk * 1.05) T1 *= clamp(1 - (worst - P.kPk * 1.05) * 9, 0.05, 1);
      if (T1 < Td * 0.97) tcOn = true; Td = T1;
    }
    const dW = W[2].spinVel - W[3].spinVel, lsdMax = 90 + 0.32 * Math.abs(Td), lsd = clamp(dW * 110, -lsdMax, lsdMax);
    // off the road at walking pace the differential locks: drive goes to whichever rear wheel has the ground
    const lock = off ? clamp(1.6 - Math.abs(vf) / 10, 0, 1) : 0, m2 = W[2].mu * W[2].fz, m3 = W[3].mu * W[3].fz, share = 0.5 + lock * (m2 / Math.max(1, m2 + m3) - 0.5);
    // ---- wheels
    for (let i = 0; i < 4; i++) {
      const w = W[i], sf = w.sf, front = i < 2, lx = WX[i], ly = -P.cgH, lz = WZ[i] - P.cgZ;
      const ox = m00 * lx + m01 * ly + m02 * lz, oy = m10 * lx + m11 * ly + m12 * lz, oz = m20 * lx + m21 * ly + m22 * lz, px = b.x + ox, py = b.y + oy, pz = b.z + oz;
      const pen = (w.gy - (sf.nx * (px - w.gx) + sf.nz * (pz - w.gz)) / sf.ny - py) * sf.ny; w.pen = pen;
      const vx = b.vx + b.wy * oz - b.wz * oy, vy = b.vy + b.wz * ox - b.wx * oz, vz = b.vz + b.wx * oy - b.wy * ox, vn = vx * sf.nx + vy * sf.ny + vz * sf.nz;
      const x = X0[i] + pen; let N = 0;
      if (x > 0 && m11 > 0.2) {
        const mate = W[i ^ 1].pen, avg = (pen + mate) / 2;
        N = P.k[i] * x + P.arb[i] * (pen - mate) * 0.5 + P.heave[i] * Math.max(0, avg) - (vn < 0 ? P.cBump[i] : P.cReb[i]) * vn;
        if (avg > P.packer) { N += P.packerK * (avg - P.packer); flatN = Math.max(flatN, avg - P.packer); }
        if (pen > P.stop) N += P.stopK * (pen - P.stop);
        N = clamp(N, 0, 26000);
      }
      w.fz = N; w.contact = N > 0; w.compression = pen;
      const hasN = N > 1;
      // wheel heading on the surface
      const d = front ? car.delta : 0, cd = Math.cos(d), sd = Math.sin(d); let fx = m02 * cd + m00 * sd, fy = m12 * cd + m10 * sd, fz = m22 * cd + m20 * sd; const fn = fx * sf.nx + fy * sf.ny + fz * sf.nz; fx -= fn * sf.nx; fy -= fn * sf.ny; fz -= fn * sf.nz; const fl = 1 / Math.max(1e-6, Math.hypot(fx, fy, fz)); fx *= fl; fy *= fl; fz *= fl;
      const sx = sf.ny * fz - sf.nz * fy, sy = sf.nz * fx - sf.nx * fz, sz = sf.nx * fy - sf.ny * fx; // left
      const vlong = vx * fx + vy * fy + vz * fz, vlat = vx * sx + vy * sy + vz * sz;
      const mu = w.mu0 * Math.max(0.6, 1 - P.sens * (N / P.fz0 - 1)); w.mu = mu;
      const den = Math.max(3.2, Math.abs(vlong), Math.abs(w.spinVel * P.R) * 0.6), ka = (w.spinVel * P.R - vlong) / den, al = -vlat / den, kr = ka / P.kPk, ar = al / P.aPk[i], rho = Math.hypot(kr, ar);
      const mag = hasN ? mu * N * (rho > 1e-3 ? tyreCurve(rho) / rho : P.B * P.C) : 0; // force per unit of normalised slip
      const Gk = mag / (P.kPk * den); // N per m/s of longitudinal slip speed
      // spin, implicit in the tyre force, so it is stable at any speed
      let I = P.Iw[i], T = 0; if (!front) { T = Td * (i === 2 ? share : 1 - share) + (i === 2 ? -lsd : lsd); if (engaged && car.shiftT <= 0) I += P.Ie * ratio * ratio * 0.5; }
      const dn = I + h * Gk * P.R * P.R; let om = (I * w.spinVel + h * (T + Gk * P.R * vlong)) / dn;
      let Tb = car.brake * P.brakeT * (front ? P.bias : 1 - P.bias) * 0.5; if (!abs) Tb *= 0.62 + 0.38 * Math.min(1, car.speed / 65); if (car.hold) Tb = 4000;
      if (Tb > 0) {
        if (abs && !car.hold && Math.abs(vlong) > 2.5) { const m = mu * N, r = clamp(w.fy / Math.max(1, m), -0.98, 0.98); let lim = m * Math.sqrt(1 - r * r) * P.R * 0.97 + 15; if (ka < -P.kPk) lim *= clamp(1 + (ka + P.kPk) * 10, 0, 1); if (lim < Tb) { Tb = lim; absOn = true; } }
        const db = h * Tb / dn; om = Math.abs(om) <= db ? 0 : om - Math.sign(om) * db;
      }
      const roll = ROLL[w.surface] * N * clamp(vlong * 0.5, -1, 1) * (w.surface === 'gravel' ? 0.2 + Math.min(1, car.speed / 14) * 0.55 + car.speed * 0.012 : w.surface === 'grass' ? 0.5 + Math.min(0.5, car.speed / 20) : 1);
      w.spinVel = om; let FX = clamp(Gk * (om * P.R - vlong), -mu * N, mu * N), FY = mag * ar; const tot = Math.hypot(FX, FY), mx = mu * N; if (tot > mx && tot > 0) { FX *= mx / tot; FY *= mx / tot; }
      w.fx = FX; w.fy = FY; w.slipRatio = ka; w.slipAngle = Math.atan(al); w.rho = rho; w.slideV = Math.hypot(om * P.R - vlong, vlat); w.locked = Math.abs(om) < 0.5 && Math.abs(vlong) > 5;
      FX -= roll;
      const wx = sf.nx * N + fx * FX + sx * FY, wy = sf.ny * N + fy * FX + sy * FY, wz = sf.nz * N + fz * FX + sz * FY; Fx += wx; Fy += wy; Fz += wz;
      const tx = oy * wz - oz * wy, ty = oz * wx - ox * wz, tz = ox * wy - oy * wx; Tx += m00 * tx + m10 * ty + m20 * tz; Ty += m01 * tx + m11 * ty + m21 * tz; Tz += m02 * tx + m12 * ty + m22 * tz;
    }
    // ---- slide angles and stability control
    const vL = b.vx * m00 + b.vy * m10 + b.vz * m20, r = b.wx * m01 + b.wy * m11 + b.wz * m21, vd = Math.max(4, Math.abs(vf));
    sideF = Math.atan2(vL + r * (1.75 - P.cgZ), vd); sideR = Math.atan2(vL + r * (-1.75 - P.cgZ), vd); car.betaF = sideF; car.betaR = sideR;
    if (stab && vf > 6) { const e = Math.abs(sideR) - P.aPk[2] * 0.85; if (e > 0) Ty += clamp(Math.sign(sideR) * e * 60000 - r * 1500, -8000, 8000); else Ty -= clamp(r * 250, -500, 500); const lim = 1.3 * yawCap / vf, over = r - clamp(r, -lim, lim); Ty -= clamp(over * 14000, -9000, 9000); } else Ty -= r * 700;
    // ---- integrate
    const bx = b.wx * m00 + b.wy * m10 + b.wz * m20 + Tx / P.Ix * h, by = r + Ty / P.Iy * h, bz = b.wx * m02 + b.wy * m12 + b.wz * m22 + Tz / P.Iz * h;
    b.wx = clamp(m00 * bx + m01 * by + m02 * bz, -7, 7); b.wy = clamp(m10 * bx + m11 * by + m12 * bz, -7, 7); b.wz = clamp(m20 * bx + m21 * by + m22 * bz, -7, 7);
    b.vx += Fx * IM * h; b.vy += Fy * IM * h; b.vz += Fz * IM * h;
    if (car.hold || (thr < 0.02 && b.vx * b.vx + b.vz * b.vz < 0.06 && m11 > 0.9)) { b.vx = b.vz = 0; b.wy = 0; for (const w of W) w.spinVel = 0; }
    b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
    const hx = b.wx * h * 0.5, hy = b.wy * h * 0.5, hz = b.wz * h * 0.5; let nx = qx + hx * qw + hy * qz - hz * qy, ny = qy + hy * qw + hz * qx - hx * qz, nz = qz + hz * qw + hx * qy - hy * qx, nw = qw - hx * qx - hy * qy - hz * qz; const il = 1 / Math.hypot(nx, ny, nz, nw); q.set(nx * il, ny * il, nz * il, nw * il);
  }
  // ---- hard floor: the car can never sink through the road, upright or not
  qx = q.x; qy = q.y; qz = q.z; qw = q.w; m01 = 2 * (qx * qy - qz * qw); m11 = 1 - 2 * (qx * qx + qz * qz); m21 = 2 * (qy * qz + qx * qw); m02 = 2 * (qx * qz + qy * qw); m12 = 2 * (qy * qz - qx * qw); m22 = 1 - 2 * (qx * qx + qy * qy);
  const gy = (W[0].gy + W[1].gy + W[2].gy + W[3].gy) / 4, floor = m11 > 0.7 ? P.cgH - P.maxPen : 0.42, low = gy + floor - b.y;
  if (low > 0) { b.y += low; if (b.vy < 0) b.vy *= -0.1; if (m11 <= 0.7) { b.vx *= 0.985; b.vz *= 0.985; b.wx *= 0.96; b.wz *= 0.96; b.wy *= 0.97; } }
  // a raised kerb between the wheels: the plank rides over it instead of sinking in
  if (m11 > 0.9 && Math.abs(car.lateral) > track.half[car.trackIndex] - 1.3 && Math.abs(car.lateral) < track.half[car.trackIndex] + 2.6) {
    const lx = m11 * m22 - m12 * m21, ly = m21 * m02 - m22 * m01, lz = m01 * m12 - m02 * m11; let need = 0;
    for (let k = -1; k < 2; k++) { const d = 0.55 * k, sf = track.surfaceAt(b.x - m01 * P.cgH + lx * d, b.z - m21 * P.cgH + lz * d, car.trackIndex, plank); need = Math.max(need, sf.y - P.plank - (b.y - m11 * P.cgH + ly * d)); }
    if (need > 0) { b.y += Math.min(need, 0.25 * dt); if (b.vy < 0 && need > 0.004) b.vy *= 0.8; }
  }
  // ---- published state
  car.pos.set(b.x - m01 * P.cgH - m02 * P.cgZ, b.y - m11 * P.cgH - m12 * P.cgZ, b.z - m21 * P.cgH - m22 * P.cgZ); car.yaw = Math.atan2(m02, m22);
  const ax = (b.vx - vx0) / dt, ay = (b.vy - vy0) / dt + G, az = (b.vz - vz0) / dt, kf = Math.min(1, dt * 22);
  const Lx = m11 * m22 - m12 * m21, Ly = m21 * m02 - m22 * m01, Lz = m01 * m12 - m02 * m11; // left = up x forward
  car.gLong += ((ax * m02 + (ay - G) * m12 + az * m22) / G - car.gLong) * kf; car.gLat += (-(ax * Lx + (ay - G) * Ly + az * Lz) / G - car.gLat) * kf; car.gVert += ((ax * m01 + ay * m11 + az * m21) / G - car.gVert) * kf;
  car.speed = Math.hypot(b.vx, b.vy, b.vz); car.forwardSpeed = b.vx * m02 + b.vy * m12 + b.vz * m22; car.tcActive = tcOn; car.absActive = absOn; car.up = m11;
  // ---- what the driver feels
  const F = car.feel; let lk = 0, sp = 0; for (let i = 0; i < 4; i++) { const w = W[i], t = w.contact; if (t && car.speed > 3) lk = Math.max(lk, clamp((-w.slipRatio - P.kPk * 1.3) * 2.5, 0, 1)); if (t && i > 1) sp = Math.max(sp, clamp((w.slipRatio - P.kPk * 1.3) * 2, 0, 1)); F.kerb[i] = t && w.surface === 'kerb' ? 1 : 0; F.offRoad[i] = t && (w.surface === 'grass' || w.surface === 'gravel' || w.surface === 'runoff') ? 1 : 0; }
  F.lockup = lk; F.wheelspin = sp; F.abs = absOn ? 1 : 0; F.tc = tcOn ? 1 : 0; F.brakeG = Math.max(0, -car.gLong); F.accelG = Math.max(0, car.gLong); F.cornerG = Math.abs(car.gLat);
  F.rough += (clamp(Math.abs(ay / G - F.ay0) * 0.35, 0, 1) - F.rough) * Math.min(1, dt * 14); F.ay0 += (ay / G - F.ay0) * Math.min(1, dt * 6); F.scrape = Math.max(0, F.scrape - dt * 6);
  // ---- energy, tyres, brakes
  let slid = 0, tsum = 0, wsum = 0;
  for (let i = 0; i < 4; i++) {
    const w = W[i], pw = Math.hypot(w.fx, w.fy) * w.slideV / 1000; slid += pw; // kW into the contact patch
    w.temp += (pw * (i < 2 ? 0.52 : 0.4) + w.fz * car.speed * 2.6e-5 - (w.temp - 25) * (0.055 + car.speed * 0.0016)) * dt; w.temp = clamp(w.temp, 40, 170);
    w.wear = Math.min(1, w.wear + pw * dt * 2.6e-5 * (w.temp > 115 ? 1 + (w.temp - 115) * 0.03 : 1));
    tsum += w.temp; wsum += w.wear; w.spin = (w.spin + w.spinVel * dt) % (Math.PI * 200); w.load = w.fz / FS[i >> 1]; w.slip = clamp((w.rho - 1.05) * 0.55, 0, 1) * (w.contact ? 1 : 0) * clamp(w.slideV / 3, 0, 1); w.steer = i < 2 ? car.delta : 0; w.y = P.R + clamp(w.pen, -P.droop, P.maxPen);
  }
  car.tyreTemp = tsum / 4; car.tyreWear = wsum / 4;
  if (car.boost) car.ers = Math.max(0, car.ers - P.boostPower * dt / (P.ersMJ * 1e6));
  else { const hv = car.brake > 0.05 && car.speed > 12 ? P.harvestP * Math.min(1, car.brake * 2) : car.throttle < 0.6 && car.speed > 25 ? 45e3 : 9e3 * (car.speed > 10 ? 1 : 0); car.ers = Math.min(1, car.ers + hv * dt / (P.ersMJ * 1e6)); }
  car.brakeTemp += (car.brake * car.speed * 9 - (car.brakeTemp - 120) * (0.12 + car.speed * 0.004)) * dt; car.brakeTemp = clamp(car.brakeTemp, 80, 1150);
  if (flatN > 0.0045 && car.speed > 35) addImpact(car, car.pos.x - m02 * 0.9, car.pos.y + 0.02, car.pos.z - m22 * 0.9, 0, 1, 0, clamp(flatN * 60, 0.05, 0.6), 'floor');
  // ---- where are we
  const p = track.project(car.pos.x, car.pos.z, car.trackIndex); car.trackIndex = p.i; car.s = p.s; car.lateral = p.lateral;
  let he = car.yaw - Math.atan2(track.tx[p.i], track.tz[p.i]); he = Math.atan2(Math.sin(he), Math.cos(he)); car.headingError = he; car.lateralSpeed = b.vx * track.rx[p.i] + b.vz * track.rz[p.i];
  if (off < 4 && Math.abs(he) < 1.9 && Math.abs(car.lateral) < track.half[p.i] + 1.4) car.safeS = car.s;
  // ---- recovery
  car.flipT = m11 < 0.35 ? car.flipT + dt : 0;
  const trying = !car.hold && car.resetWait <= 0 && (car.controls.throttle > 0.3 || (car.controls.brake > 0.5 && car.gear < 0));
  car.stuckT = trying && car.speed < 1.6 && car.clock > 1 ? car.stuckT + dt : Math.max(0, car.stuckT - dt * 2);
  // prompt for the player: asking to move and not moving, or on the roof. Clears once the car is rolling.
  car.tryT = (trying && car.speed < 2.5) || car.flipT > 0.5 ? car.tryT + dt : car.speed > 5 || !trying ? 0 : car.tryT; car.stuck = car.tryT > 1.1;
  const bad = !(b.x + b.y + b.z + b.vx + b.vy + b.vz + b.wx + b.wy + b.wz + q.x + q.w < 1e12) || Math.abs(b.y - gy) > 12;
  if (bad) { b.x = track.x[p.i] || 0; if (!(car.s >= 0)) { car.s = car.lastS || 0; car.lateral = 0; } } else car.lastS = car.s;
  if (bad || car.flipT > 1.6 || car.stuckT > 3.5) car.needReset = true;
}

export function stepCars(cars, dt, track) {
  for (let i = 0; i < cars.length; i++) if (((cars[i].tickN = (cars[i].tickN || 0) + 1) + i) % 4 === 0) aeroFactors(cars[i], cars, track.length);
  for (const c of cars) stepCar(c, dt, track);
  carContacts(cars);
  for (const c of cars) {
    wallContacts(c, track, dt);
    c.vel.set(c.body.vx, c.body.vy, c.body.vz); c.angVel.set(c.body.wx, c.body.wy, c.body.wz);
    if (c.needReset) c.reset(cars);
  }
}
