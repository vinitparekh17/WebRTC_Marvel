// Emission logic. All particle motion runs in closed form on the GPU; this file only decides what is born, where and when.
import { rng, smoothstep, clamp } from '../core/noise.js';
import { createShared } from './shared.js';
import { createPuffs } from './puffs.js';
import { createRocks, createFlakes, FLAKE } from './chunks.js';
import { createSparks } from './sparks.js';
import { createSkids, createVortices } from './ribbons.js';
import { createExhaust } from './exhaust.js';
import { createMotes, createLeaves } from './ambient.js';

const MAX_CARS = 24, CONFETTI = [[0.78, 0.07, 0.09], [0.9, 0.62, 0.12], [0.08, 0.3, 0.72], [0.85, 0.85, 0.82], [0.06, 0.5, 0.38], [0.9, 0.3, 0.05]];
const FLOOR = [[-0.13, 0.55], [0.13, 0.55], [-0.13, -0.9], [0.13, -0.9], [0, -1.5]]; // titanium skid blocks, car space x, z

export function createFx(ctx) {
  const Q = ctx.quality.particles, { scene, track } = ctx, shared = createShared(ctx), R = rng(4242), rs = () => R() * 2 - 1;
  const puffs = createPuffs(ctx, shared, Math.round(2400 * Q)), rocks = createRocks(ctx, shared, Math.round(3000 * Q)), flakes = createFlakes(ctx, shared, Math.round(7000 * Q));
  const sparks = createSparks(ctx, shared, Math.round(3600 * Q)), skids = createSkids(ctx, shared, Math.round(4000 + 5000 * Q), MAX_CARS * 4), vort = createVortices(ctx, shared, Math.round(1400 * Q) + 200, MAX_CARS * 2);
  const exhaust = createExhaust(ctx, shared, MAX_CARS), motes = createMotes(ctx, shared, Math.round(420 * Q)), leaves = createLeaves(ctx, shared, Math.round(46 * Q));
  const systems = [puffs, rocks, flakes, sparks, skids, vort, exhaust], ambient = [motes.mesh, leaves.mesh];
  let T = 0, confettiUntil = -1, confettiAcc = 0, celebrated = false, confettiS = 4;

  // Per-car memory, flat arrays: previous wheel positions, emission accumulators, impact cursor.
  const prev = new Float64Array(MAX_CARS * 12), acc = new Float32Array(MAX_CARS * 24), mem = Array.from({ length: MAX_CARS }, () => ({ car: null, seen: new Set(), throttle: 0, gear: 0, pop: 0, popAt: -9, nextPop: 0, lift: 0, popK: 0, vx: 0, vy: 0, vz: 0, spark: 0, start: 0.5, live: false }));
  const g = { y: 0, x: 0, z: 0 }, W = { x: 0, y: 0, z: 0 };
  const ground = (x, z, hint) => { const e = 0.6; g.y = track.groundHeight(x, z, hint); g.x = (track.groundHeight(x + e, z, hint) - g.y) / e; g.z = (track.groundHeight(x, z + e, hint) - g.y) / e; return g; };
  const toWorld = (car, x, y, z) => { const q = car.renderQuat, tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x); W.x = car.renderPos.x + x + q.w * tx + q.y * tz - q.z * ty; W.y = car.renderPos.y + y + q.w * ty + q.z * tx - q.x * tz; W.z = car.renderPos.z + z + q.w * tz + q.x * ty - q.y * tx; return W; };
  /** Emission count this frame for a rate per second, carrying the remainder. */
  const take = (slot, rate, dt) => { const v = acc[slot] + rate * dt, n = Math.min(v | 0, 40); acc[slot] = v > 40 ? 0 : v - n; return n; };

  // per view: sort puffs for this camera and hand its velocity to the mote shader
  const cams = new WeakMap(), chained = scene.onBeforeRender;
  scene.onBeforeRender = function (renderer, sc, camera, target) {
    chained?.call(scene, renderer, sc, camera, target);
    if (sc.overrideMaterial) { for (const s of systems) s.mesh.visible = false; for (const m of ambient) m.visible = false; return; }
    const e = camera.matrixWorld.elements; let c = cams.get(camera); if (!c) cams.set(camera, c = { x: e[12], y: e[13], z: e[14], t: T, vx: 0, vy: 0, vz: 0 });
    if (T > c.t) { const k = 1 / (T - c.t), dx = e[12] - c.x, dy = e[13] - c.y, dz = e[14] - c.z, ok = dx * dx + dy * dy + dz * dz < 64 && T - c.t < 0.2; c.vx = ok ? dx * k : 0; c.vy = ok ? dy * k : 0; c.vz = ok ? dz * k : 0; c.x = e[12]; c.y = e[13]; c.z = e[14]; c.t = T; }
    shared.u.uCamVel.value.set(c.vx, c.vy, c.vz); motes.mesh.material.uniformsNeedUpdate = true;
    puffs.sort(camera, T); for (const s of systems) s.update(T); for (const m of ambient) m.visible = camera.isPerspectiveCamera === true;
  };

  /** Dense tyre smoke from a sliding contact patch. I = 0..1 intensity. */
  function smoke(x, y, z, vx, vy, vz, I, hint, ci, thin, speed) {
    ground(x, z, hint); const s = (thin ? 0.58 : 0.68) + 0.12 * R(), b = thin ? 0.22 + 0.1 * R() : 0.17 + 0.1 * R();
    const l = thin ? 0.9 + 0.9 * R() : clamp(20 / (speed + 1), 0.4, 1.5) * (0.6 + 0.8 * R()); // a lock-up trail is two to three car lengths long at any speed
    const big = thin ? 0.9 + 0.9 * R() : (0.75 + 0.95 * R()) * (0.5 + 0.6 * I), a = thin ? (0.075 + 0.1 * R()) * (0.45 + 0.55 * thin) : (0.1 + 0.1 * R()) * (0.14 + 0.86 * Math.sqrt(I) * Math.min(1, I * 3));
    puffs.emit(T, x + rs() * 0.07, y + 0.07, z + rs() * 0.07, vx + rs() * 0.7, vy + 0.25 + R() * 0.5, vz + rs() * 0.7, l, b, big, thin ? 2.4 : 1.6, thin ? 0.2 : 0.35 + 0.35 * R(), s * 0.97, s * 0.99, s * 1.03, a, g.y, g.x, g.z, R() * 997, 0.22, 0.9, thin ? 0.18 : 0.1, ci + 1);
  }
  /** Airborne dust: warm, denser, hugs the ground. */
  function dust(x, y, z, vx, vy, vz, k, r, gg, b, hint, ci = -1) {
    ground(x, z, hint); const t = 0.8 + 0.4 * R();
    puffs.emit(T, x + rs() * 0.2, y + 0.1, z + rs() * 0.2, vx + rs() * 1.6, vy + 0.5 + R() * 1.5 * k, vz + rs() * 1.6, 1.3 + 1.9 * R(), 0.3 + 0.25 * R(), (1.5 + 2 * R()) * (0.6 + 0.5 * k), 2, 0.12, r * t, gg * t, b * t, (0.2 + 0.32 * R()) * k, g.y, g.x, g.z, R() * 997, 0.18, 1, ci < 0 ? 0.65 : 0.4, -ci - 1);
  }
  function spark(x, y, z, vx, vy, vz, life, w, heat, gain) { sparks.emit(T, x, y, z, vx, vy, vz, life, g.y, g.x, g.z, w, heat, R() * 997, 0, gain); }

  function impact(im, m, car) {
    const s = clamp(im.strength ?? 0.5, 0.03, 1), x = im.x, y = Math.max(im.y ?? 0.4, track.groundHeight(im.x, im.z, car.trackIndex) + 0.1), z = im.z, nx = im.nx || 0, ny = im.ny || 0, nz = im.nz || 0, hint = car.trackIndex;
    ground(x, z, hint); const vn = m.vx * nx + m.vy * ny + m.vz * nz, tx = m.vx - nx * vn, ty = m.vy - ny * vn, tz = m.vz - nz * vn; // surviving tangential velocity carries the debris along the wall
    for (let i = 0, n = Math.round(110 * s * Q); i < n; i++) { const f = 0.15 + 0.75 * R(), j = 2 + 7 * s; spark(x + rs() * 0.15, y + rs() * 0.2, z + rs() * 0.15, tx * f + nx * R() * j + rs() * j * 0.6, ty * f + R() * j * 0.8, tz * f + nz * R() * j + rs() * j * 0.6, 0.25 + 0.9 * R() * R(), 0.004 + 0.006 * R(), 0.72 + 0.28 * R(), 9); }
    sparks.emit(T, x, y, z, tx * 0.3, 0, tz * 0.3, 0.12, g.y, g.x, g.z, 0.5 + 0.7 * s, 0.7, R() * 99, 1, 1.4 * s);
    if (s > 0.22) {
      for (let i = 0, n = Math.round(46 * s * Q); i < n; i++) { const f = 0.25 + 0.55 * R(), big = R() < 0.16, j = 2 + 6 * s, c = 0.012 + 0.012 * R(); flakes.emit(T, x + rs() * 0.3, y + rs() * 0.25, z + rs() * 0.3, tx * f + nx * R() * j + rs() * j * 0.5, ty * f + 1 + R() * j * 0.8, tz * f + nz * R() * j + rs() * j * 0.5, 5 + 8 * R(), g.y, g.x, g.z, big ? 0.05 + 0.09 * R() * s : 0.01 + 0.025 * R(), c, c, c * 1.1, 0.25 + 0.7 * R(), FLAKE.carbon, R() * 997, 0.7 + R() * 0.8, 0.8); }
      const col = car.team?.colors?.[0]; if (col) { colour(col); for (let i = 0, n = Math.round(12 * s * Q); i < n; i++) flakes.emit(T, x, y, z, tx * (0.3 + 0.5 * R()) + rs() * 4 + nx * 3, 1 + R() * 5, tz * (0.3 + 0.5 * R()) + rs() * 4 + nz * 3, 6 + 7 * R(), g.y, g.x, g.z, 0.02 + 0.05 * R(), rgb.r, rgb.g, rgb.b, 0.3 + 0.6 * R(), FLAKE.rubber, R() * 997, 0.9, 0.5); }
      for (let i = 0, n = Math.round(9 * s * Q) + 1; i < n; i++) { const f = R() * 0.7; dust(x + rs() * 0.6, y - 0.2, z + rs() * 0.6, tx * f + nx * 3, 0.3, tz * f + nz * 3, 0.3 + 0.45 * s, 0.34, 0.32, 0.3, hint); };
    }
  }
  const rgb = { r: 0, g: 0, b: 0 }, lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const colour = (hex) => { const n = parseInt(hex.slice(1), 16); rgb.r = lin((n >> 16) / 255); rgb.g = lin(((n >> 8) & 255) / 255); rgb.b = lin((n & 255) / 255); };

  function stepCar(car, ci, dt, lod) {
    const m = mem[ci], q = car.renderQuat, fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y), hint = car.trackIndex, base = ci * 12, speed = car.speed; // fx, fz: forward in the ground plane
    const pp = car.renderPos; if (!m.live || Math.hypot(pp.x - m.px, pp.z - m.pz) > 14) { m.live = true; m.vx = m.vy = m.vz = 0; for (let w = 0; w < 4; w++) { const wh = car.wheels[w]; toWorld(car, wh.x, 0.02, wh.z); prev[base + w * 3] = W.x; prev[base + w * 3 + 1] = W.y; prev[base + w * 3 + 2] = W.z; skids.lift(ci * 4 + w); } m.px = pp.x; m.py = pp.y; m.pz = pp.z; return; }
    m.vx = (pp.x - m.px) / dt; m.vy = (pp.y - m.py) / dt; m.vz = (pp.z - m.pz) / dt; m.px = pp.x; m.py = pp.y; m.pz = pp.z; const vx = m.vx, vy = m.vy, vz = m.vz;
    for (let w = 0; w < 4; w++) {
      const wh = car.wheels[w], b = base + w * 3, ax = ci * 24 + w * 4; toWorld(car, wh.x, 0.02, wh.z); const x0 = prev[b], y0 = prev[b + 1], z0 = prev[b + 2], x1 = W.x, y1 = W.y, z1 = W.z; prev[b] = x1; prev[b + 1] = y1; prev[b + 2] = z1;
      const side = wh.x > 0 ? 1 : -1, surf = wh.surface, hard = surf === 'asphalt' || surf === 'kerb' || surf === 'runoff', spinning = Math.max(0, wh.slipRatio || 0), roll = clamp(speed / 14 + spinning * 1.5, 0, 1);
      // Race traces: ordinary cornering peaks at slip 0.1 to 0.3 (a faint wisp at most); lock-ups, spins and launches are what make clouds.
      const slip = wh.contact === false ? 0 : wh.slip || 0, launch = w > 1 && hard && car.throttle > 0.6 && !car.hold ? smoothstep(0.4, 2, speed) * smoothstep(19, 7, speed) : 0, stuck = wh.locked || wh.slipRatio < -0.5 || spinning > 0.5, off = launch > 0 && Math.abs(wh.slipAngle || 0) < 0.15;
      const thin = off ? launch * m.start : 0, I = off ? 0.5 * thin : Math.max(0.1 * smoothstep(0.14, 0.34, slip), stuck ? smoothstep(0.12, 0.6, slip) : smoothstep(0.34, 0.85, slip)) * roll, wide = w < 2 ? 0.115 : 0.145, sa = Math.min(1, Math.abs(Math.sin(wh.slipAngle || 0)));
      if (wh.contact === false) skids.lift(ci * 4 + w);
      else if (hard) skids.mark(ci * 4 + w, x1, z1, wide + 0.1 * sa, Math.max(smoothstep(0.08, 0.6, slip) * roll, 0.5 * launch) * clamp(0.7 + 0.2 * (wh.load ?? 1), 0.65, 1), 0, hint);
      else skids.mark(ci * 4 + w, x1, z1, wide + 0.04, speed > 0.5 ? 0.85 : 0, surf === 'gravel' ? 2 : 1, hint);
      if (lod <= 0) continue;
      if (hard) {
        if (I > 0.008) for (let i = 0, n = take(ax, (thin ? 22 + 50 * thin : (6 + 46 * I) * (0.9 + speed / 24)) * lod * Q, dt); i < n; i++) { const f = R(), k = thin ? 0.1 + 0.25 * R() : 0.08 + 0.62 * R() * R(), th = thin ? 1.5 + 2.5 * R() : Math.min(spinning, 1) * 4, o = side * (w < 2 ? 0.14 : 0.05), ov = side * (w < 2 ? 1.5 + 3.5 * R() : thin ? 0.4 + 2.2 * R() : 0.6 * R()); smoke(x0 + (x1 - x0) * f - fx * 0.18 + fz * o, y0 + (y1 - y0) * f, z0 + (z1 - z0) * f - fz * 0.18 - fx * o, vx * k - fx * th + fz * ov, 0, vz * k - fz * th - fx * ov, I, hint, ci, thin, speed); }
        if (surf === 'runoff' && speed > 12) for (let i = 0, n = take(ax + 1, speed * 0.16 * lod * Q, dt); i < n; i++) { const f = R(); dust(x0 + (x1 - x0) * f, y1, z0 + (z1 - z0) * f, vx * 0.3, 0, vz * 0.3, 0.32, 0.3, 0.27, 0.22, hint); }
        continue;
      }
      if (speed < 1.5 && spinning < 0.2) continue;
      // everything leaves from behind the contact patch and flies with the car for a moment, so that it is seen over the grass and from the chase camera
      const v = clamp(speed / 35, 0, 1.2), slide = Math.max(wh.slip || 0, spinning), dig = clamp(0.35 + slide * 0.6, 0.35, 1.2), tear = smoothstep(0.25, 0.8, slide), gravel = surf === 'gravel', rate = v * lod * Q, ax1 = side * fz, az1 = -side * fx, rear = w > 1 ? 1.25 : 0.75;
      const bx = x0 - fx * 0.42, bz = z0 - fz * 0.42, mx = x1 - x0, mz = z1 - z0, my = y1 - y0;
      for (let i = 0, n = take(ax, (gravel ? 30 * dig : 11 + 20 * tear) * rate, dt); i < n; i++) { const f = R(), k = w > 1 ? 0.5 + 0.45 * R() : 0.2 + 0.3 * R(), o = 1 + 3.4 * R(), out = w > 1 ? 0.3 + 0.8 * R() : 0.15, l = 0.85 + 0.3 * R(); if (gravel) dust(bx + mx * f + ax1 * out, y0 + my * f + 0.1, bz + mz * f + az1 * out, vx * k + ax1 * o, 0.5, vz * k + az1 * o, 0.95 + 0.4 * dig, 0.5 * l, 0.44 * l, 0.35 * l, hint, ci); else dust(bx + mx * f + ax1 * out, y0 + my * f + 0.25, bz + mz * f + az1 * out, vx * k + ax1 * o, 0.7, vz * k + az1 * o, 0.85 + 0.35 * tear, 0.35 * l, 0.3 * l, 0.2 * l, hint, ci); }
      ground(x1, z1, hint);
      if (gravel) for (let i = 0, n = take(ax + 2, 400 * dig * rate * rear, dt); i < n; i++) { const f = R(), k = 0.55 + 0.45 * R(), up = (1.1 + 5.5 * R() * R()) * (0.4 + v), c = 0.6 + 0.6 * R(), big = R(), o = R() * 3; rocks.emit(T, bx + mx * f + rs() * 0.15, y1 + 0.08, bz + mz * f + rs() * 0.15, vx * k + rs() * 2.2 + ax1 * o, up, vz * k + rs() * 2.2 + az1 * o, 1 + 1.1 * R(), g.y, g.x, g.z, 0.011 + 0.019 * big * big, 0.72 * c, 0.58 * c, 0.41 * c, 0.6 + 0.5 * R(), 0, R() * 997, 0.4 + 0.4 * R(), 0.05); }
      else {
        for (let i = 0, n = take(ax + 2, (540 + 260 * tear) * rate * rear, dt); i < n; i++) { const f = R(), k = 0.62 + 0.38 * R(), up = (1.3 + 3.3 * R()) * (0.4 + 0.6 * v), c = 0.75 + 0.5 * R(), dry = R() < 0.6, o = 2.6 * R() * R(); flakes.emit(T, bx + mx * f + rs() * 0.2, y1 + 0.2 + 0.2 * R(), bz + mz * f + rs() * 0.2, vx * k + rs() * 1.6 + ax1 * o, up, vz * k + rs() * 1.6 + az1 * o, 0.6 + 0.6 * R(), g.y, g.x, g.z, 0.034 + 0.04 * R() * R(), (dry ? 0.4 : 0.15) * c, (dry ? 0.39 : 0.23) * c, (dry ? 0.19 : 0.06) * c, 0.17 + 0.17 * R(), FLAKE.grass, R() * 997, 0.5 + R() * 1.1, 0.1); }
        for (let i = 0, n = take(ax + 3, (70 + 170 * tear) * rate * rear, dt); i < n; i++) { const k = 0.45 + 0.45 * R(), c = 0.7 + 0.6 * R(), b2 = R(); rocks.emit(T, bx + mx * R() + rs() * 0.15, y1 + 0.1, bz + mz * R() + rs() * 0.15, vx * k + rs() * 2 + ax1 * R() * 2, (1.6 + 4.5 * R() * R()) * (0.4 + 0.6 * v), vz * k + rs() * 2 + az1 * R() * 2, 1.2 + 1.2 * R(), g.y, g.x, g.z, 0.01 + (0.02 + 0.035 * tear) * b2 * b2 * b2, 0.15 * c, 0.105 * c, 0.062 * c, 0.6 + 0.5 * R(), 0, R() * 997, 0.6, 0.02); } // soil, and clods of turf once the wheel is ploughing
      }
    }
    if (lod > 0) {
      // Titanium skid blocks: the same bumps strike sparks lap after lap, harder under compression and downforce.
      // physics reports floor strikes; a low simmer over known bumps keeps flat-out straights alive between them
      const bump = Math.sin(car.s * 0.043) * Math.sin(car.s * 0.0171 + 2) + 0.35 * Math.sin(car.s * 0.31); let hit = 0.45 * smoothstep(0.55, 1.05, bump) * smoothstep(60, 82, speed);
      const li = car.impacts; if (li) for (let i = 0; i < li.length; i++) if (li[i].kind === 'floor') hit = Math.max(hit, 0.35 + li[i].strength * 1.6); hit = Math.min(1, hit);
      let paved = 0; for (let w = 0; w < 4; w++) { const u = car.wheels[w].surface; if (u === 'asphalt' || u === 'kerb') paved++; } if (paved < 3) hit = m.spark = 0; // titanium only strikes sparks from a hard surface
      m.spark += (hit - m.spark) * Math.min(1, dt * 18);
      if (m.spark > 0.06) {
        const n = take(ci * 24 + 16, 1500 * m.spark * lod * Q, dt), pulse = 0.5 + 0.5 * Math.sin(T * 61 + ci) * Math.sin(T * 23.7);
        if (n) { ground(pp.x, pp.z, hint); for (let i = 0; i < n; i++) { const p = FLOOR[(R() * 5) | 0], f = R() * dt; toWorld(car, p[0] + rs() * 0.06, 0.03, p[1]); const k = 0.42 + 0.5 * R(), up = 0.4 + 4.2 * R() * R() * (0.4 + pulse), sd = rs() * (0.6 + 2.6 * R()); spark(W.x - vx * f, W.y, W.z - vz * f, vx * k + fz * sd, up, vz * k - fx * sd, 0.15 + 0.95 * R() * R(), 0.003 + 0.007 * R() * R(), 0.72 + 0.28 * R(), 8 + 16 * R() * R()); }
          if (R() < 0.7) { toWorld(car, rs() * 0.1, 0.08, -1.5); sparks.emit(T, W.x, W.y, W.z, vx * 0.8, 0, vz * 0.8, 0.07, g.y, g.x, g.z, 0.35 + 0.4 * R(), 0.62, 0, 1, 0.55 * m.spark); } }
      }
      // Wing-tip vortices: moist sea air condensing under load
      const load = Math.max(clamp((Math.abs(car.gLat || 0) - 2.1) / 1.4, 0, 1), clamp((-(car.gLong || 0) - 3.4) / 1.5, 0, 1)) * smoothstep(42, 66, speed) * (0.75 + 0.25 * Math.sin(T * 13 + ci)) * smoothstep(0.05, 0.3, lod);
      for (let s = 0; s < 2; s++) { toWorld(car, s ? -0.49 : 0.49, 0.86, -2.62); vort.trail(ci * 2 + s, T, W.x, W.y, W.z, load * 0.2); }
      // Overrun flames on lift-off and hard downshifts
      const th = car.throttle || 0; if (T - m.popAt > 1.5 && m.pop === 0 && ((m.throttle > 0.6 && th < 0.2 && car.rpm > 9000 && T > m.lift) || (car.gear < m.gear && car.gear > 0 && car.rpm > 9500 && R() < 0.4))) { m.lift = T + 0.4; if (R() < 0.6) { m.pop = 1 + ((R() * 2.4) | 0); m.nextPop = T + 0.02; } } // hybrids burn clean: a flash on lift-off or a hard downshift is the exception
      m.throttle += (th - m.throttle) * Math.min(1, dt * 5); if (th > m.throttle) m.throttle = th; m.gear = car.gear;
      if (m.pop > 0 && T >= m.nextPop) { m.pop--; m.popAt = T; m.popK = R() < 0.3 ? 0.55 + 0.45 * R() : 0; m.nextPop = T + 0.05 + 0.13 * R(); car.exhaustPop = (car.exhaustPop || 0) + 1; }
      const e = car.visual?.exhaust || EXHAUST; toWorld(car, e[0], e[1], e[2]); const ex = W.x, ey = W.y, ez = W.z, age = (T - m.popAt) / 0.06; // most pops are only heard; about one in three shows a flame
      if (age < 1) exhaust.add(ex, ey, ez, 0.26 + 0.3 * m.popK, -fx, 0.1, -fz, 0.07 + 0.03 * m.popK, m.popK * (1 - age * age), 1, m.popAt * 7 % 1);
      if (age < 1.5 && m.popK > 0) { const k = m.popK * (1 - age / 1.5); exhaust.add(ex, ey - 0.14, ez, 0.5, -fx, 0, -fz, 0.46, k, 2, 0); } // its light on the diffuser and rain light
      if (lod > 0.4) exhaust.add(ex, ey, ez, 1.6 + 1.2 * clamp(speed / 60, 0, 1), -fx, 0.1, -fz, 0.3, 0.35 + 0.65 * th, 0, ci * 0.173);
      // leaves lifted from the verge by the wake
      if (Math.abs(car.lateral) > track.half[hint] - 2.5 && speed > 25) for (let i = 0, n = take(ci * 24 + 17, 5 * lod * Q, dt); i < n; i++) { toWorld(car, rs() * 1.4, 0.1, -3); ground(W.x, W.z, hint); const w = R(); flakes.emit(T, W.x, W.y, W.z, vx * 0.35 + rs() * 2, 1.5 + 2.5 * R(), vz * 0.35 + rs() * 2, 3 + 3 * R(), g.y, g.x, g.z, 0.02 + 0.014 * R(), 0.2 + 0.1 * w, 0.17 - 0.06 * w, 0.035, 0.6, FLAKE.leaf, R() * 997, 3.2, 0.1); }
    }
    const list = car.impacts; if (list?.length) for (let i = 0; i < list.length; i++) { const im = list[i], id = im.id ?? im.time ?? im; if (m.seen.has(id)) continue; if (m.seen.size > 64) m.seen.clear(); m.seen.add(id); if (lod > 0 && im.kind !== 'floor') impact(im, m, car); } else if (m.seen.size) m.seen.clear();
  }
  const EXHAUST = [0, 0.455, -2.33];

  function confetti(dt) {
    if (T > confettiUntil) return; const h = 0, half = track.half[0];
    for (confettiAcc += 2200 * Q * smoothstep(0, 1.5, confettiUntil - T) * dt; confettiAcc >= 1; confettiAcc--) { // cannons along both walls after the line
      const side = R() < 0.5 ? -1 : 1, s = confettiS + ((R() * 6) | 0) * 13, p = track.point(s, side * (half + 1.6), P), c = CONFETTI[(R() * CONFETTI.length) | 0], up = 10 + 14 * R(), inw = -side * (4 + 13 * R()); g.y = p.y; g.x = g.z = 0;
      flakes.emit(T, p.x + rs() * 0.2, p.y + 1.2, p.z + rs() * 0.2, p.rx * inw + rs() * 2.2, up, p.rz * inw + rs() * 2.2, 7 + 5 * R(), g.y, g.x, g.z, 0.032 + 0.026 * R(), c[0], c[1], c[2], 0.45 + 0.3 * R(), FLAKE.confetti, R() * 997, 2.6 + 2 * R(), 0.45);
    }
  }
  const P = {};

  const api = {
    update(dt, game) {
      if (!(dt > 0)) return; dt = Math.min(dt, 0.1); T += dt; shared.u.uTime.value = T; shared.sampleLights(); exhaust.begin();
      const w = shared.u.uWind.value; w.x = 1.1 + 0.6 * Math.sin(T * 0.21); w.z = -0.7 + 0.5 * Math.sin(T * 0.17 + 1);
      const cars = game.cars, views = game.allViews || game.views, n = Math.min(cars.length, MAX_CARS);
      for (let i = 0; i < n; i++) {
        const c = cars[i], m = mem[i]; if (m.car !== c) { m.car = c; m.live = false; m.seen.clear(); m.pop = 0; m.throttle = 0; m.gear = c.gear; m.spark = 0; m.start = 0.25 + 0.75 * R(); } // some drivers get off the line cleanly
        { const q = c.renderQuat; puffs.cars[i].set(c.renderPos.x, c.renderPos.z, 2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)); }
        let d = 1e9; for (let v = 0; v < views.length; v++) { const p = views[v].camera.position; d = Math.min(d, Math.hypot(p.x - c.renderPos.x, p.y - c.renderPos.y, p.z - c.renderPos.z)); }
        stepCar(c, i, dt, smoothstep(330, 45, d));
      }
      const race = game.race; if (race && !celebrated && (race.phase === 'finished' || cars.some(finishedPlayer))) { celebrated = true; confettiUntil = T + 5; const c = cars.find(finishedPlayer) || cars[0]; confettiS = c ? c.s + Math.min(35, c.speed * 0.55) : 4; }
      confetti(dt);
    },
    /** Force an effect, e.g. fx.celebrate() from a podium scene. */
    celebrate(seconds = 7) { confettiUntil = T + seconds; confettiS = 4; },
    reset() { for (const s of systems) s.clear(); acc.fill(0); for (const m of mem) { m.car = null; m.live = false; m.seen.clear(); } confettiUntil = -1; celebrated = false; },
    dispose() { scene.onBeforeRender = chained; for (const s of systems) s.dispose(); motes.dispose(); leaves.dispose(); shared.u.uNoise.value.dispose(); },
    get time() { return T; }, systems: { puffs, rocks, flakes, sparks, skids, vort, exhaust, motes, leaves },
  };
  return api;
}
const finishedPlayer = (c) => c.isPlayer && c.finished;
