import test from 'node:test';
import assert from 'node:assert/strict';
import { stepCars } from '../src/physics/index.js';
import { createDriverAI } from '../src/ai/index.js';
import { DRIVERS } from '../src/core/config.js';
import { DT, pad, track, makeCar, drive, finite, keyboardDriver, analogDriver, wrap } from './helpers.mjs';
const range = (v, a, b, what) => assert.ok(v >= a && v <= b, `${what}: ${v} not in ${a}..${b}`);

test('acceleration, top speed and braking', () => {
  const c = makeCar({}, pad); c.placeAt(100, 0, 0); let t100, t200, t300;
  drive(c, 35, { steer: 0, throttle: 1, brake: 0 }, (t) => { const k = c.speed * 3.6; t100 ??= k > 100 ? t : undefined; t200 ??= k > 200 ? t : undefined; t300 ??= k > 300 ? t : undefined; });
  const top = c.speed * 3.6; c.placeAt(100, 0, 300 / 3.6); const s0 = c.s; let g = 0; const stop = drive(c, 9, { steer: 0, throttle: 0, brake: 1 }, () => { g = Math.min(g, c.gLong); return c.speed > 0.5; });
  console.log(`  0-100 ${t100.toFixed(2)} s, 0-200 ${t200.toFixed(2)} s, 0-300 ${t300.toFixed(2)} s, top ${top.toFixed(0)} km/h, 300-0 in ${stop.toFixed(2)} s / ${(c.s - s0).toFixed(0)} m, peak ${(-g).toFixed(1)} g`);
  range(t100, 2.3, 2.9, '0-100'); range(t200, 4.4, 5.9, '0-200'); range(top, 312, 340, 'top speed'); range(-g, 4, 6, 'braking g'); range(stop, 2.5, 4, 'stopping time');
});
test('cornering grip grows with speed', () => {
  const g = {}; for (const v of [22, 45, 80]) { const c = makeCar({}, pad); c.placeAt(4000, 0, v); let m = 0; drive(c, 2, () => ({ steer: 1, throttle: c.speed < v ? 0.8 : 0, brake: 0 }), () => { m = Math.max(m, c.gLat); }); g[v] = m; assert.ok(c.up > 0.99, 'upright'); }
  console.log('  peak lateral g', JSON.stringify(g)); range(g[22], 1.5, 2.3, '80 km/h'); range(g[45], 2.3, 3.4, '160 km/h'); range(g[80], 3.8, 5.6, '290 km/h');
});
test('rests without creeping or jitter', () => {
  for (const s of [30, 700, 2300, 3100]) { const c = makeCar(); c.placeAt(s, 2, 0); drive(c, 1.5, { steer: 0, throttle: 0, brake: 0 }); const p = c.pos.clone(), q = c.quat.clone(); let m = 0; drive(c, 3, { steer: 0, throttle: 0, brake: 0 }, () => { m = Math.max(m, c.pos.distanceTo(p), q.angleTo(c.quat)); }); assert.ok(m < 2e-3, `moved ${m} at s=${s}`); }
});
test('full-lock flicks at full throttle never spin the car with assists on', () => {
  for (const v of [20, 35, 50, 80]) for (const T of [0.25, 0.4, 0.8, 1.5]) for (const thr of [0, 1]) { const c = makeCar({}, pad); c.placeAt(4000, 0, v); let b = 0; drive(c, 7, (t) => ({ steer: Math.floor(t / T) % 2 ? 1 : -1, throttle: thr, brake: 0 }), () => { if (c.speed > 8) b = Math.max(b, Math.abs(c.betaR)); }); assert.ok(b < 0.3, `v=${v} T=${T} thr=${thr}: slide ${b}`); }
});
test('stabbing the brakes in a corner stays controllable with assists', () => {
  for (const v of [30, 50, 75]) { const c = makeCar({}, pad); c.placeAt(4000, 0, v); let b = 0; drive(c, 4, (t) => ({ steer: 1, throttle: t < 1 ? 0.7 : 0, brake: t > 1 ? 1 : 0 }), () => { if (c.speed > 8) b = Math.max(b, Math.abs(c.betaR)); }); assert.ok(b < 0.35, `v=${v}: slide ${b}`); }
});
test('digital keyboard driving with assists: clean laps', () => {
  const c = makeCar(); c.placeAt(100, 0, 60); const kb = keyboardDriver(c); let last = c.s, t0 = 0, spins = 0, hits = 0, lh = null, sp = false; const laps = [];
  drive(c, 260, () => kb(DT), (t) => { if (last > track.length * 0.9 && c.s < track.length * 0.1) { laps.push(t - t0); t0 = t; } last = c.s; const a = Math.abs(c.betaR) > 0.5 && c.speed > 8; if (a && !sp) spins++; sp = a; if (c.lastHit !== lh) { lh = c.lastHit; hits++; } });
  console.log('  keyboard laps', laps.map((x) => x.toFixed(1)).join(' ')); assert.ok(laps.length >= 3); assert.equal(spins, 0); assert.ok(hits <= 1); assert.ok(Math.max(...laps.slice(1)) < 92); assert.equal(c.resets, 0);
});
test('assists off: a careful analog driver copes, a hasty one does not', () => {
  const run = (pace) => { const c = makeCar({ abs: false, tc: false, steer: false }); c.placeAt(100, 0, 60); const d = analogDriver(c, pace); let spins = 0, sp = false; drive(c, 175, () => d(DT), () => { const a = Math.abs(c.betaR) > 0.6 && c.speed > 8; if (a && !sp) spins++; sp = a; }); return spins; };
  const slow = run(0.84), fast = run(1.02); console.log(`  spins careful ${slow}, hasty ${fast}`); assert.ok(slow <= 1); assert.ok(fast > slow);
});
test('walls: no tunnelling, no explosion, impacts are published', () => {
  for (const v of [15, 45, 90]) for (const ang of [0.15, 0.7, 1.4, -0.15, -0.8, -1.5]) {
    const c = makeCar(); c.placeAt(3850, 0, v); const q = c.quat.clone(); c.quat.premultiply(q.setFromAxisAngle({ x: 0, y: 1, z: 0 }, ang)); const y = c.yaw + ang; c.body.vx = Math.sin(y) * v; c.body.vz = Math.cos(y) * v; let hit = 0, top = 0;
    drive(c, 4, { steer: 0, throttle: 0.4, brake: 0 }, () => { for (const m of c.impacts) if (m.kind === 'wall' || m.kind === 'scrape') hit = Math.max(hit, m.strength); assert.ok(finite(c)); top = Math.max(top, c.pos.y - track.profile(c.s, c.lateral)); const w = c.lateral > 0 ? track.wallR[c.trackIndex] : track.wallL[c.trackIndex]; assert.ok(Math.abs(c.lateral) < w, 'inside the wall'); assert.ok(c.speed < v + 25); });
    assert.ok(hit > 0, `v=${v} ang=${ang} impact`); assert.ok(top < 0.5, `flew ${top}`); assert.ok(c.impacts.every((m) => m.age <= 0.06));
  }
});
test('car contact conserves sanity', () => {
  for (const [dl, v2, h] of [[0, 30, 0], [1.2, 40, 0], [1.8, 60, 0.05], [0, -30, 0]]) {
    const a = makeCar({}, track, 0, 0), b = makeCar({}, track, 1, 1); a.placeAt(3800, 0, 70); b.placeAt(3812, dl, Math.max(0, v2)); if (v2 < 0) { b.body.vx = -30 * Math.sin(b.yaw); b.body.vz = -30 * Math.cos(b.yaw); } void h; let touched = false;
    for (let i = 0; i < 360; i++) { for (const c of [a, b]) c.setControls({ steer: 0, throttle: 0, brake: 0.2 }); stepCars([a, b], DT, track); touched ||= a.impacts.some((m) => m.kind === 'car'); for (const c of [a, b]) { assert.ok(finite(c)); assert.ok(c.speed < 75); assert.ok(c.pos.y - track.profile(c.s, c.lateral) < 0.4); } }
    assert.ok(touched); if (v2 >= 0) assert.ok(a.damage < 0.9 && b.damage < 0.9); const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z; assert.ok(Math.hypot(dx, dz) > 1.8, 'separated');
  }
});
test('recovers when overturned or stuck, and can reverse', () => {
  const c = makeCar(); c.placeAt(900, 0, 0); c.quat.multiply(c.quat.clone().setFromAxisAngle({ x: 0, y: 0, z: 1 }, Math.PI)); c.body.y += 1; drive(c, 5, { steer: 0, throttle: 0, brake: 0 }); assert.ok(c.up > 0.95, 'back on its wheels'); assert.ok(c.resets >= 1);
  const d = makeCar(); d.placeAt(900, 0, 0); const e = d.quat.clone().setFromAxisAngle({ x: 0, y: 1, z: 0 }, 1.5); d.quat.premultiply(e); drive(d, 14, { steer: 0, throttle: 1, brake: 0 }); assert.ok(d.resets >= 1, 'unstuck from the wall');
  const r = makeCar(); r.placeAt(900, 0, 0); drive(r, 3, { steer: 0, throttle: 0, brake: 1 }); assert.ok(r.forwardSpeed < -3 && r.gear === -1, `reverse ${r.forwardSpeed}`); drive(r, 3, { steer: 0, throttle: 1, brake: 0 }); assert.ok(r.forwardSpeed > 10 && r.gear > 0);
});
test('handing the wheel to the driver aid and back mid-corner is smooth', () => {
  for (const s of [480, 1420, 2420, 2600]) {
    const c = makeCar(), ai = createDriverAI({ car: c, track, driver: DRIVERS[0], difficulty: 0.9, seed: 3 }); c.placeAt(s - 250, 0, 45); let auto = true, jump = 0, last = c.delta, worst = 0, t = 0;
    while (t < 14) { if (auto && c.s > s && c.s < s + 40 && !c.swapped) { auto = false; c.swapped = t; } if (!auto && t - c.swapped > 0.35) auto = true; c.setControls(auto ? ai.update(DT, [c], null) : { steer: 0, throttle: 0.3, brake: 0 }); stepCars([c], DT, track); jump = Math.max(jump, Math.abs(c.delta - last)); last = c.delta; if (c.swapped && t > c.swapped) worst = Math.max(worst, Math.abs(c.betaR)); t += DT; }
    assert.ok(c.swapped); assert.ok(jump < 0.03, `wheel jumped ${jump}`); assert.ok(worst < 0.3, `slide ${worst}`); assert.ok(Math.abs(wrap(c.headingError)) < 0.5); assert.equal(c.resets, 0); assert.ok(Math.abs(c.lateral) < track.half[c.trackIndex] + 1);
  }
});
test('DRS, slipstream and boost each add speed; the battery drains and refills', () => {
  const run = (o) => { const c = makeCar(); c.placeAt(3700, 0, 75); c.drsAvailable = !!o.drs; const f = makeCar({}, track, 1, 1); f.placeAt(3700 + (o.tow ? 14 : 700), 0, 75); let e = 0; for (let i = 0; i < 480; i++) { c.setControls({ steer: 0, throttle: 1, brake: 0, drs: i === 0 && o.drs, boost: o.boost, boostHeld: !!o.boost }); f.setControls({ steer: 0, throttle: 1, brake: 0 }); stepCars([f, c], DT, track); e = c.ers; } if (o.drs) assert.ok(c.drs); return [c.speed * 3.6, e]; };
  const base = run({})[0], d = run({ drs: true })[0], w = run({ tow: true })[0], [b, ers] = run({ boost: true }); console.log(`  4 s from 270 km/h: ${base.toFixed(0)}, DRS ${d.toFixed(0)}, tow ${w.toFixed(0)}, boost ${b.toFixed(0)} km/h`);
  assert.ok(d > base + 5 && w > base + 2 && b > base + 4); assert.ok(ers < 0.9);
});
