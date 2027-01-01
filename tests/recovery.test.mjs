import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace, CLOSE } from '../src/race/index.js';
import { stepCars, RESET } from '../src/physics/index.js';
import { createDriverAI } from '../src/ai/index.js';
import { DRIVERS } from '../src/core/config.js';
import { DT, pad, track, makeCar, drive } from './helpers.mjs';
// plain full throttle
const go = { steer: 0, throttle: 1, brake: 0 };

test('reset on request: held, costs time, cools down, repairs half', () => {
  const c = makeCar(); c.placeAt(900, 0, 60); c.damage = 0.6; drive(c, 0.5, { ...go, reset: true }); assert.equal(c.resets, 0, 'a tap does nothing'); assert.ok(c.resetT > 0.4); drive(c, 0.05, go); assert.equal(c.resetT, 0);
  drive(c, RESET.hold + 0.05, { ...go, reset: true }); assert.equal(c.resets, 1); assert.ok(c.damage < 0.3); assert.ok(c.ghost > 2); const s = c.s; drive(c, 1, go); assert.ok(Math.abs(c.s - s) < 0.5, 'held by the marshals'); drive(c, 3, { ...go, reset: true }); assert.equal(c.resets, 1, 'cooldown'); assert.ok(c.speed > 10);
  c.damage = 0; assert.equal(c.damageState, 0); c.damage = 0.2; assert.equal(c.damageState, 1); c.damage = 0.5; assert.equal(c.damageState, 2); c.damage = 0.9; assert.equal(c.damageState, 3);
});
test('car.stuck prompts a trapped player and clears once moving', () => {
  const c = makeCar(); c.placeAt(1000, track.wallR[500] - 3, 0); c.quat.premultiply(c.quat.clone().setFromAxisAngle({ x: 0, y: 1, z: 0 }, -1.5)); let seen = false; drive(c, 3, go, () => { seen ||= c.stuck; }); assert.ok(seen); drive(c, 7, go); assert.ok(c.resets >= 1 && !c.stuck);
  const d = makeCar(); d.placeAt(900, 0, 0); drive(d, 4, { steer: 0, throttle: 0, brake: 0 }, () => assert.ok(!d.stuck)); drive(d, 3, go, () => assert.ok(!d.stuck));
});
test('a wall beside gravel lets go', () => {
  for (const i of [400, 900, 1400]) for (const side of [1, -1]) { const c = makeCar(), wall = side > 0 ? track.wallR[i] : track.wallL[i]; c.placeAt(i * 2, side * (wall - 1.1), 1.5); drive(c, 4, { steer: -side, throttle: 1, brake: 0 }); const gap = wall - Math.abs(c.lateral); assert.ok(gap > 8 && c.speed > 4.5, `s=${i * 2} side ${side}: ${gap.toFixed(1)} m from the wall at ${c.speed.toFixed(1)} m/s`); assert.equal(c.resets, 0); }
});
test('the floor stays above the road for a whole lap at full speed', () => {
  const c = makeCar(), ai = createDriverAI({ car: c, track, driver: DRIVERS[0], difficulty: 1, seed: 5 }), o = {}; c.placeAt(100, 0, 80); let road = 9, all = 9; const v = c.pos.clone();
  drive(c, 90, () => ai.update(DT, [c], null), (t) => { if (t < 4) return; for (const z of [0.9, -0.3, -1.6]) for (const x of [-0.15, 0.15]) { v.set(x, 0.028, z).applyQuaternion(c.quat).add(c.pos); track.surfaceAt(v.x, v.z, c.trackIndex, o); const h = v.y - o.y; all = Math.min(all, h); if (Math.abs(c.lateral) < track.half[c.trackIndex] - 1.1) road = Math.min(road, h); } });
  console.log(`  plank clearance: road ${(road * 1000).toFixed(0)} mm, kerbs ${(all * 1000).toFixed(0)} mm`); assert.ok(road > -0.002, `${road}`); assert.ok(all > -0.015, `${all}`);
});
test('race end: nobody is stranded and results can be called at any time', () => {
  const set = (n) => { const cars = [0, 1, 2].slice(0, n).map((i) => makeCar({}, track, i, i)); cars.forEach((c, i) => { c.placeAt(track.length - 30 - i * 12, 0, 50); c.isPlayer = i < 2; }); return cars; };
  const cars = set(3), race = createRace({ cars, track, laps: 1 }); race.skipCountdown(); const rows = race.finalise(); assert.equal(race.phase, 'finished'); assert.equal(rows.length, 3); assert.equal(rows[0].car, race.order[0]); assert.equal(race.results.length, 3); assert.equal(race.finalise().length, 3);
  // one human home, the other parked or crawling
  for (const [v, limit] of [[0, CLOSE.parked + 2], [12, CLOSE.human + 2]]) { const [a, b] = set(2), r = createRace({ cars: [a, b], track, laps: 1 }); r.skipCountdown(); let t = 0, fin = -1; b.placeAt(2000, 0, v); r.step(DT); while (r.phase !== 'finished' && t < 200) { a.setControls(go); b.setControls({ steer: 0, throttle: v && b.speed < v ? 0.3 : 0, brake: 0 }); a.s = (a.s + 60 * DT) % track.length; b.s += v * DT; b.speed = v; r.step(DT); if (a.finished && fin < 0) fin = t; t += DT; } assert.ok(fin >= 0); assert.ok(t - fin <= limit, `waited ${t - fin}`); if (v) assert.ok(t - fin > CLOSE.human - 2); }
});
test('car.feel carries everything the haptics need', () => {
  const c = makeCar({ abs: false, tc: false }, pad); c.placeAt(100, 0, 0); let spin = 0, acc = 0; drive(c, 4, go, () => { spin = Math.max(spin, c.feel.wheelspin); acc = Math.max(acc, c.feel.accelG); }); assert.ok(spin > 0.3 && acc > 0.8); assert.ok(c.feel.shifts >= 2 && c.feel.shiftDir === 1);
  let lock = 0, g = 0; drive(c, 2, { steer: 0, throttle: 0, brake: 1 }, () => { lock = Math.max(lock, c.feel.lockup); g = Math.max(g, c.feel.brakeG); }); assert.ok(lock > 0.5 && g > 1.5, `${lock} ${g}`); assert.equal(c.feel.hits, 0);
  const d = makeCar(); d.placeAt(3000, track.half[1500] + 1.5, 40); let kerb = 0, off = 0; drive(d, 0.3, go, () => { kerb |= d.feel.kerb[0] | d.feel.kerb[1]; off |= d.feel.offRoad[1]; }); assert.ok(kerb && off);
  const w = makeCar(); w.placeAt(3850, 0, 30); w.quat.premultiply(w.quat.clone().setFromAxisAngle({ x: 0, y: 1, z: 0 }, -0.7)); w.body.vx = Math.sin(w.yaw - 0.7) * 30; w.body.vz = Math.cos(w.yaw - 0.7) * 30; drive(w, 3, { steer: 0, throttle: 0, brake: 0 }); const F = w.feel; assert.ok(F.hits >= 1 && F.hits < 8); assert.ok(F.hitSpeed > 1 && F.hitStrength > 0 && F.hitKind === 'wall'); assert.ok(F.hitSide > 0, 'the wall is on the right');
});
