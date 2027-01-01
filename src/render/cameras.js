// Camera rig: one per view. chase | tcam | cockpit | nose | tv. Also looks after start sweep, look-back, finish and motion history.
import * as THREE from 'three';
import { getTvStations, stationFor } from './tvcams.js';
import { createMotion } from './motion.js';
export const MODES = ['chase', 'tcam', 'cockpit', 'nose', 'tv'];
const { clamp, lerp, degToRad, radToDeg } = THREE.MathUtils, ease = (x) => { x = clamp(x, 0, 1); return x * x * x * (x * (x * 6 - 15) + 10); }, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), damp = (r, dt) => 1 - Math.exp(-r * dt);
const ONBOARD = { // car-local eye, pitch (down is negative), fov, near plane, how far the head turns into a corner
  tcam: { eye: [0, 1.2, -0.62], pitch: -0.1, fov: 56, near: 0.1, turn: 0.05, back: [0, 1.2, -1.1] },
  cockpit: { eye: [0, 0.72, 0.05], pitch: -0.045, fov: 58, near: 0.05, turn: 0.13, back: [0, 0.95, -0.9] },
  nose: { eye: [0, 0.56, 2.0], pitch: -0.07, fov: 60, near: 0.05, turn: 0.03, back: [0, 0.6, -2.95] },
};
export function createCameraRig({ view, track, cars }) {
  const moved = new THREE.Vector3(), lastPos = new THREE.Vector3(), cam = view.camera, pos = new THREE.Vector3(), look = new THREE.Vector3(), v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), qh = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), m4 = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
  const stations = getTvStations(track), motion = (view.motion = createMotion());
  let mode = 'chase', t = 0, cut = true, lastKey = '', yaw = null, climb = 0, dist = 6, side = 0, speed = 0, accel = 0, fov = 56, shake = 0, turn = 0, y = null, sweep = 0, sweepOn = true, finishT = 0;
  const tv = { idx: -1, kind: '', count: 0, since: 0, aim: new THREE.Vector3(), fov: 20, ang: 0 };
  const wob = (f, p) => Math.sin(t * f + p) * 0.6 + Math.sin(t * f * 2.17 + p * 3.1) * 0.3 + Math.sin(t * f * 4.3 + p * 1.7) * 0.1;
  const setFov = (f, near) => { const a = cam.aspect || 1.78; f = clamp(a > 2 ? f * lerp(1, 0.78, clamp((a - 2) / 1.6, 0, 1)) : a < 1.2 ? f * 1.15 : f, 2, 90); if (Math.abs(f - cam.fov) > 1e-3 || near !== cam.near) { cam.fov = f; cam.near = near; cam.updateProjectionMatrix(); } };
  const curvAhead = (s, sp) => (track.at(track.curv, s + 10 + sp * 0.35) + track.at(track.curv, s + 18 + sp * 0.7)) * 0.5;
  const keepOut = (p, clearance) => { // inside the walls and above whatever ground is below the lens
    const pr = track.project(p.x, p.z, view.car.trackIndex ?? -1), wall = track.at(pr.lateral > 0 ? track.wallR : track.wallL, pr.s) - 0.5; if (Math.abs(pr.lateral) > wall && pr.dist < 60) { const k = wall * Math.sign(pr.lateral) - pr.lateral; p.x += track.at(track.rx, pr.s) * k; p.z += track.at(track.rz, pr.s) * k; }
    p.y = Math.max(p.y, track.groundHeight(p.x, p.z, pr.i) + clearance); };

  function chase(car, dt, game) {
    v.set(0, 0, 1).applyQuaternion(car.renderQuat); const heading = Math.atan2(v.x, v.z), k = clamp(speed / 92, 0, 1.1), back = view.lookBack;
    let h = heading; if (speed > 6 && car.vel?.isVector3) { const slip = clamp(wrap(Math.atan2(car.vel.x, car.vel.z) - heading), -0.45, 0.45); h += slip * 0.45; } // let the nose rotate against the frame in a slide
    if (yaw === null || cut) { yaw = h; climb = v.y; y = car.renderPos.y; dist = 5.9; }
    yaw += wrap(h - yaw) * damp(lerp(5.5, 9, k), dt); const lagMax = 0.2; yaw = h - clamp(wrap(h - yaw), -lagMax, lagMax); climb += (v.y - climb) * damp(5, dt); y += (car.renderPos.y - y) * damp(16, dt);
    dist += (lerp(5.35, 6.35, k * k) + clamp(accel * 0.018, -0.35, 0.3) - dist) * damp(4, dt);
    side += (clamp(curvAhead(car.s ?? 0, speed) * 26 * k, -0.55, 0.55) - side) * damp(2.2, dt); // aim drifts towards the apex; + = left
    const sx = Math.sin(yaw), sz = Math.cos(yaw), dir = back ? -1 : 1, dist0 = dist, ht = lerp(1.62, 1.42, k), s = shake;
    if (back) dist += 1.5;
    pos.set(car.renderPos.x - sx * dist * dir, y + ht - climb * dist * dir * 0.85, car.renderPos.z - sz * dist * dir); keepOut(pos, 0.55); dist = dist0;
    look.set(car.renderPos.x + sx * 7 * dir + sz * side * 2.2, y + 0.82 + climb * 7 * dir, car.renderPos.z + sz * 7 * dir - sx * side * 2.2);
    pos.x += wob(23, 1) * s * 0.012; pos.y += wob(29, 2) * s * 0.012; look.y += wob(31, 4) * s * 0.03; look.x += wob(19, 5) * s * 0.02;
    cam.up.set(0, 1, 0); cam.position.copy(pos); cam.lookAt(look); cam.rotateZ(clamp(-side, -1, 1) * -0.018 * k);
    fov += (lerp(47, 60, k * k * (3 - 2 * Math.min(1, k))) - fov) * damp(3.5, dt); setFov(fov, 0.18); view.focus = null;
    // grid sweep: starts low at the front corner of the car and settles into the driving view
    const race = game?.race; if (sweepOn && race) { if (race.phase !== 'grid') sweep += dt * 3.2; else sweep += dt / (race.lights >= 3 ? 1.2 : 5); if (sweep >= 1 || speed > 8) sweepOn = false; else { const u = ease(sweep), a = heading + lerp(2.45, 0, u), r = lerp(4.7, dist, u) + Math.sin(u * Math.PI) * 1.4; w.set(car.renderPos.x - Math.sin(a) * r, car.renderPos.y + lerp(0.7, pos.y - car.renderPos.y, u) + Math.sin(u * Math.PI) * 0.9, car.renderPos.z - Math.cos(a) * r); keepOut(w, 0.35); cam.position.copy(w); v.set(car.renderPos.x, car.renderPos.y + 0.45, car.renderPos.z).lerp(look, ease((u - 0.6) / 0.4)); cam.lookAt(v); setFov(lerp(34, fov, u), 0.12); view.focus = { distance: r, aperture: 0.006 * (1 - u) }; } }
  }
  function onboard(car, dt, kind) {
    const o = ONBOARD[kind], back = view.lookBack, p = back ? o.back : o.eye, k = clamp(speed / 92, 0, 1.1), s = shake;
    turn += (clamp(curvAhead(car.s ?? 0, speed) * 9, -1, 1) * o.turn - turn) * damp(3.2, dt);
    // the head follows the chassis through a soft neck: high-frequency pitch/roll is filtered, position is rigid
    if (cut) qh.copy(car.renderQuat); else qh.slerp(car.renderQuat, damp(kind === 'cockpit' ? 26 : 40, dt));
    v.set(p[0] + wob(37, 1) * s * 0.0022, p[1] + wob(41, 2) * s * 0.0035, p[2]).applyQuaternion(car.renderQuat).add(car.renderPos); cam.position.copy(v);
    e.set((back ? 0.08 : -o.pitch) * -1 + wob(33, 3) * s * 0.0016 - clamp(accel, -50, 20) * -0.00022, Math.PI + (back ? Math.PI : turn), 0); q.setFromEuler(e); cam.quaternion.copy(qh).multiply(q);
    setFov(o.fov + k * 6, o.near); view.focus = null; yaw = null;
  }
  function television(car, dt) {
    const s = car.s ?? 0, i = stationFor(stations, s, track.length); tv.since += dt; let kind = tv.kind;
    if (tv.idx < 0 || (tv.kind === 'side' && i !== tv.idx && tv.since > 1.2) || (tv.kind !== 'side' && tv.since > (tv.kind === 'heli' ? 9 : 6)) || Math.abs(tv.s0 - s) > 400 && tv.kind === 'side' && tv.since > 25) { // hand over
      tv.count++; const c = (tv.count + view.index * 3) % 9; kind = c === 4 ? 'heli' : c === 7 ? 'board' : 'side'; tv.kind = kind; tv.idx = i; tv.since = 0; tv.s0 = s; tv.fresh = true; cut = true; tv.ang = Math.random() * 6.28;
    }
    if (kind === 'board') { onboard(car, dt, (tv.count & 1) ? 'tcam' : 'nose'); tv.fresh = false; return; }
    v.set(0, 0, 1).applyQuaternion(car.renderQuat); look.set(car.renderPos.x, car.renderPos.y + 0.45, car.renderPos.z);
    if (kind === 'heli') { const a = Math.atan2(v.x, v.z), tx = tv.fresh ? 1 : damp(0.7, dt), g = Math.sin(tv.since * 0.22 + tv.ang) * 0.5; w.set(car.renderPos.x - Math.sin(a + g) * 60, 0, car.renderPos.z - Math.cos(a + g) * 60); pos.x = lerp(pos.x, w.x, tx); pos.z = lerp(pos.z, w.z, tx); if (!tv.fresh) { pos.x += v.x * speed * dt * (1 - tx); pos.z += v.z * speed * dt * (1 - tx); } pos.y = lerp(pos.y, Math.max(car.renderPos.y, track.groundHeight(pos.x, pos.z)) + 19, tv.fresh ? 1 : damp(1.2, dt)); }
    else pos.copy(stations[tv.idx].pos);
    const d = Math.max(2, pos.distanceTo(look)), dx = (look.x - pos.x) / d, dz = (look.z - pos.z) / d, across = Math.abs(v.x * dz - v.z * dx), wide = 5.5 * across + 2.1 * Math.sqrt(Math.max(0, 1 - across * across)); // apparent width of the car from here
    // each station is its own "operator": tight long lens, medium, or wide with the scenery. All open wider and push in as the car arrives.
    const fill = (kind === 'heli' ? 0.27 : [0.6, 0.42, 0.52, 0.34][(tv.idx * 7 + tv.count) % 4]) * lerp(0.62, 1, ease(tv.since / 2.6)), hh = Math.max(kind === 'heli' ? 3.5 : 1.15, wide / fill / 2 / Math.max(1.2, cam.aspect || 1.78)), want = clamp(radToDeg(2 * Math.atan(hh / d)), 2.4, kind === 'heli' ? 26 : 52);
    look.addScaledVector(v, hh * 0.5 * clamp(speed / 40, 0, 1)); // looking room ahead of the nose
    if (tv.fresh) { tv.aim.copy(look); tv.fov = want; } else { tv.aim.add(moved); tv.aim.lerp(look, damp(6.5, dt)); tv.fov += (want - tv.fov) * damp(3.4, dt); }
    const j = degToRad(tv.fov) * d * 0.006; w.copy(tv.aim); w.x += wob(1.3, 1) * j; w.y += wob(1.7, 2) * j; w.z += wob(1.1, 3) * j; cam.up.copy(UP); cam.position.copy(pos); cam.lookAt(w); setFov(tv.fov, clamp(d * 0.03, 0.15, 1.5));
    view.focus = { distance: d, aperture: kind === 'heli' ? 0.006 : 0.026 }; tv.fresh = false; yaw = null;
  }
  return {
    get mode() { return mode; }, setMode(m) { if (MODES.includes(m) && m !== mode) { mode = m; cut = true; tv.idx = -1; sweepOn = false; } }, next() { this.setMode(MODES[(MODES.indexOf(mode) + 1) % MODES.length]); }, get cut() { return cut; },
    update(dt, game) {
      const car = view.car, step = Math.min(dt, 0.1); t += step; const sp = Math.abs(car.speed || 0); accel += (((sp - speed) / Math.max(step, 1e-3)) * (step > 0) - accel) * damp(6, step); speed = sp; moved.subVectors(car.renderPos, lastPos); if (moved.lengthSq() > 400) moved.set(0, 0, 0); lastPos.copy(car.renderPos);
      let rough = 0; for (const wh of car.wheels || []) rough += wh.surface === 'kerb' ? 0.5 : wh.surface === 'grass' || wh.surface === 'gravel' ? 0.45 : 0; const target = clamp(speed / 95, 0, 1) ** 2 * 0.55 + rough * clamp(speed / 30, 0, 1) * 0.8; shake += (target - shake) * damp(target > shake ? 20 : 5, step);
      finishT = car.finished ? finishT + step : 0; const eff = finishT > 2.2 ? 'tv' : mode, key = eff + (view.lookBack ? 'b' : ''); if (key !== lastKey) { cut = true; lastKey = key; if (eff !== 'tv') tv.idx = -1; }
      if (eff === 'tv') television(car, step); else if (eff === 'chase') chase(car, step, game); else onboard(car, step, eff);
      cam.updateMatrixWorld(); motion.record(cam, view, cars, step, cut); cut = false;
    },
  };
}
