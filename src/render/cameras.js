// Camera rig: one per view. chase | tcam | cockpit | nose | tv. Also looks after start sweep, look-back, finish and motion history.
import * as THREE from 'three';
import { createFilm } from './film.js';
import { createDirector } from './director.js';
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
  const motion = (view.motion = createMotion());
  let mode = 'chase', t = 0, cut = true, lastKey = '', yaw = null, climb = 0, dist = 6, side = 0, speed = 0, accel = 0, fov = 56, shake = 0, turn = 0, y = null, sweep = 0, sweepOn = true, finishT = 0;
  const wob = (f, p) => Math.sin(t * f + p) * 0.6 + Math.sin(t * f * 2.17 + p * 3.1) * 0.3 + Math.sin(t * f * 4.3 + p * 1.7) * 0.1;
  const wideness = () => clamp(((cam.aspect || 1.78) - 2) / 1.5, 0, 1); // 1 for a split-screen half
  const setFov = (f, near, squeeze = 0.78) => { const a = cam.aspect || 1.78; f = clamp(a > 2 ? f * lerp(1, squeeze, clamp((a - 2) / 1.6, 0, 1)) : a < 1.2 ? f * 1.15 : f, 1.2, 90); if (Math.abs(f - cam.fov) > 1e-3 || near !== cam.near) { cam.fov = f; cam.near = near; cam.updateProjectionMatrix(); } };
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
    const wd = wideness(); dist += (back ? 1.5 : 0) + wd * 1.3; // letterbox halves: stand further back and look down a little so the whole car and its tyres stay in frame
    pos.set(car.renderPos.x - sx * dist * dir, y + ht + wd * 0.32 - climb * dist * dir * 0.85, car.renderPos.z - sz * dist * dir); keepOut(pos, 0.55); dist = dist0;
    look.set(car.renderPos.x + sx * 7 * dir + sz * side * 2.2, y + 0.82 - wd * 0.22 + climb * 7 * dir, car.renderPos.z + sz * 7 * dir - sx * side * 2.2);
    pos.x += wob(23, 1) * s * 0.012; pos.y += wob(29, 2) * s * 0.012; look.y += wob(31, 4) * s * 0.03; look.x += wob(19, 5) * s * 0.02;
    cam.up.set(0, 1, 0); cam.position.copy(pos); cam.lookAt(look); cam.rotateZ(clamp(-side, -1, 1) * -0.018 * k);
    fov += (lerp(47, 60, k * k * (3 - 2 * Math.min(1, k))) - fov) * damp(3.5, dt); setFov(fov, 0.18, 0.94); view.focus = null;
    // grid sweep: starts low at the front corner of the car and settles into the driving view
    const race = game?.race; if (sweepOn && race) { if (race.phase !== 'grid') sweep += dt * 3.2; else sweep += dt / (race.lights >= 3 ? 1.2 : 5); if (sweep >= 1 || speed > 8) sweepOn = false; else { const u = ease(sweep), a = heading + lerp(2.45, 0, u), r = lerp(4.7, dist, u) + Math.sin(u * Math.PI) * 1.4; w.set(car.renderPos.x - Math.sin(a) * r, car.renderPos.y + lerp(0.7, pos.y - car.renderPos.y, u) + Math.sin(u * Math.PI) * 0.9, car.renderPos.z - Math.cos(a) * r); keepOut(w, 0.35); cam.position.copy(w); v.set(car.renderPos.x, car.renderPos.y + 0.45, car.renderPos.z).lerp(look, ease((u - 0.6) / 0.4)); cam.lookAt(v); setFov(lerp(34, fov, u), 0.12, 0.94); view.focus = { distance: r, aperture: 0.006 * (1 - u) }; } }
  }
  function onboard(car, dt, kind, rear = view.lookBack) {
    const o = ONBOARD[kind], back = rear, p = back ? o.back : o.eye, k = clamp(speed / 92, 0, 1.1), s = shake;
    turn += (clamp(curvAhead(car.s ?? 0, speed) * 9, -1, 1) * o.turn - turn) * damp(3.2, dt);
    // the head follows the chassis through a soft neck: high-frequency pitch/roll is filtered, position is rigid
    if (cut) qh.copy(car.renderQuat); else qh.slerp(car.renderQuat, damp(kind === 'cockpit' ? 26 : 40, dt));
    v.set(p[0] + wob(37, 1) * s * 0.0022, p[1] + wob(41, 2) * s * 0.0035, p[2]); car.visual?.ride?.apply(v); v.applyQuaternion(car.renderQuat).add(car.renderPos); cam.position.copy(v);
    e.set((back ? 0.08 : -o.pitch) * -1 + wob(33, 3) * s * 0.0016 - clamp(accel, -50, 20) * -0.00022, Math.PI + (back ? Math.PI : turn), 0); q.setFromEuler(e); cam.quaternion.copy(qh).multiply(q);
    setFov(o.fov + k * 6, o.near); view.focus = null; yaw = null;
  }
  const film = createFilm({ view, track, cars, setFov, onboard, keepOut, wobble: wob }), _ = (view.film = film), director = view.kind === 'broadcast' ? createDirector({ view, track, film }) : null; if (director) { view.shot = director.shot; view.director = director; }
  let tvN = 0, tvT = 0, tvCar = null;
  function television(car, dt) { // one car followed by changing cameras: the tv mode of a player's own view
    tvT += dt; const limit = film.state.kind === 'side' ? 25 : 8;
    if (tvCar !== car || tvT > limit || ((film.done || film.state.lost || film.state.hidden) && tvT > 1.2)) { const c = tvN++ % 8; tvCar = car; tvT = 0; film.start({ kind: c === 5 ? 'heli' : c === 4 ? 'track' : c === 7 ? 'board' : 'side', car }); }
    film.update(dt);
  }
  return {
    get mode() { return mode; }, setMode(m) { if (MODES.includes(m) && m !== mode) { mode = m; cut = true; tvCar = null; sweepOn = false; } }, next() { this.setMode(MODES[(MODES.indexOf(mode) + 1) % MODES.length]); }, get cut() { return cut; },
    update(dt, game) {
      if (view.kind === 'stream') { const z = view.size || [960, 444]; cam.aspect = z[0] / z[1]; } else if (typeof innerWidth === 'number' && innerHeight) cam.aspect = (view.rect[2] * innerWidth) / (view.rect[3] * innerHeight); // framing depends on it, so do not wait for the first draw
      const car = view.car, step = Math.min(dt, 0.1); t += step; const sp = Math.abs(car.speed || 0); accel += (((sp - speed) / Math.max(step, 1e-3)) * (step > 0) - accel) * damp(6, step); speed = sp; moved.subVectors(car.renderPos, lastPos); if (moved.lengthSq() > 400) moved.set(0, 0, 0); lastPos.copy(car.renderPos);
      let rough = 0; for (const wh of car.wheels || []) rough += wh.surface === 'kerb' ? 0.5 : wh.surface === 'grass' || wh.surface === 'gravel' ? 0.45 : 0; const target = clamp(speed / 95, 0, 1) ** 2 * 0.55 + rough * clamp(speed / 30, 0, 1) * 0.8; shake += (target - shake) * damp(target > shake ? 20 : 5, step);
      finishT = car.finished ? finishT + step : 0; const eff = finishT > 2.2 ? 'tv' : mode, key = eff + (view.lookBack ? 'b' : ''); if (key !== lastKey) { cut = true; lastKey = key; if (eff !== 'tv') tvCar = null; }
      if (director) { director.update(step, game); cut ||= film.state.cutFlag; film.state.cutFlag = false; } else if (eff === 'tv') { television(car, step); cut ||= film.state.cutFlag; film.state.cutFlag = false; } else if (eff === 'chase') chase(car, step, game); else onboard(car, step, eff);
      cam.updateMatrixWorld(); motion.record(cam, view, cars, step, cut, game?.time ?? t); cut = false;
    },
  };
}
