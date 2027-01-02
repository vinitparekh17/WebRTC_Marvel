// Broadcast camera work: turns "film these cars like this" into camera motion. Used by the tv mode of a player's rig and by the race director.
// Kinds: side (trackside, panning and zooming), heli, track (camera car running alongside), board / rear (onboard forward / looking back), crane (along the grid).
// The loop is closed: every frame the boxes of the named cars are projected, the lens is opened at once if one would leave the safe area, and the shot
// reports what it cannot hold (st.dropRival, st.lost, st.small, st.crowded, st.hidden), so the director can change the caption or cut.
import * as THREE from 'three';
import { getTvStations } from './tvcams.js';
import { getSightline } from './sightline.js';
const { clamp, lerp, degToRad, radToDeg } = THREE.MathUtils, damp = (r, dt) => 1 - Math.exp(-r * dt), ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
/** Usable part of the picture (left, right, bottom, top; the frame is -1..1). A broadcast keeps clear of the timing tower, the name card and the map. */
export const safeArea = (view, aspect) => { const w = clamp((aspect - 2) / 1.5, 0, 1); return view.kind === 'broadcast' ? [-0.63, 0.92, lerp(-0.6, -0.43, w), 0.9] : [-0.9, 0.9, -0.9, 0.9]; };
export const SAFE = 0.9, MIN_MAIN = 0.09, MIN_RIVAL = 0.05;
const CX = [-1, 1], CY = [0, 1.0], CZ = [-2.75, 2.75], P = new THREE.Vector3(), AX = new THREE.Vector3(), AY = new THREE.Vector3(), AZ = new THREE.Vector3(), FX = new THREE.Vector3(), FY = new THREE.Vector3(), FZ = new THREE.Vector3();
/** Box of a car as tangents from the camera axis (independent of the lens): out = {x0,x1,y0,y1,z}. Returns false when any of it is behind the camera. */
export function carBox(cam, car, out) {
  FX.setFromMatrixColumn(cam.matrixWorld, 0); FY.setFromMatrixColumn(cam.matrixWorld, 1); FZ.setFromMatrixColumn(cam.matrixWorld, 2); const q = car.renderQuat; AX.set(1, 0, 0).applyQuaternion(q); AY.set(0, 1, 0).applyQuaternion(q); AZ.set(0, 0, 1).applyQuaternion(q); out.x0 = out.y0 = 1e9; out.x1 = out.y1 = -1e9; out.z = 1e9;
  for (let i = 0; i < 8; i++) { P.subVectors(car.renderPos, cam.position).addScaledVector(AX, CX[i & 1]).addScaledVector(AY, CY[(i >> 1) & 1]).addScaledVector(AZ, CZ[i >> 2]); const z = -P.dot(FZ); if (z < 0.3) return false; const x = P.dot(FX) / z, y = P.dot(FY) / z; if (x < out.x0) out.x0 = x; if (x > out.x1) out.x1 = x; if (y < out.y0) out.y0 = y; if (y > out.y1) out.y1 = y; if (z < out.z) out.z = z; }
  return true;
}
const box = () => ({ x0: 0, x1: 0, y0: 0, y1: 0, z: 0 });
export function createFilm({ view, track, cars = [], setFov, onboard, keepOut, wobble }) {
  const cam = view.camera, L = track.length, sight = getSightline(track), stationsNow = () => getTvStations(track, sight), blockedAhead = (q, s) => { /* worst stretch of the approach still to come, 0..1 */ if (!q.view) return 0; const d0 = gapS(s, q.s); let sum = 0, n = 0, first = 0; for (let i = 0; i < q.view.length; i++) { const d = -170 + i * 5; if (d < d0 - 3 || d > 30) continue; sum += q.view[i]; if (n < 12) first += q.view[i] / 12; n++; } return n ? Math.max(sum / n, first * 0.8) : 0; /* the opening second counts most: no cut can rescue it */ }, pos = new THREE.Vector3(), aim = new THREE.Vector3(), tgt = new THREE.Vector3(), last = new THREE.Vector3(), v = new THREE.Vector3(), sep = new THREE.Vector3(), w = new THREE.Vector3(), u1 = new THREE.Vector3(), u2 = new THREE.Vector3(), pt = {}, A = box(), B = box(), O = box();
  const st = { kind: 'side', car: null, rival: null, t: 0, n: 0, fresh: true, tan: 0.3, side: 1, fill: 0.4, station: null, done: false, lat: 0, high: false, push: false, dropRival: false, lost: false, small: false, crowded: null, hidden: false, hidA: 0, hidB: 0, cutFlag: false }, timers = { fit: 0, rival: 0, main: 0, small: 0, crowd: 0, hide: 0, hideB: 0 }; let probe = 0;
  const gapS = (a, b) => { const d = (((a - b) % L) + L) % L; return d > L / 2 ? d - L : d; }, hash = (n) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); }, aspect = () => cam.aspect || 1.78, wide = () => clamp((aspect() - 2) / 1.5, 0, 1);
  const visible = (x, y, z, c) => { for (let k = 1; k < 14; k++) { const u = k / 14; if (track.groundHeight(x + (c.x - x) * u, z + (c.z - z) * u) > y + (c.y + 0.35 - y) * u) return false; } return true; };
  const pickStation = (car) => { // far enough ahead for a proper approach, with a clear line to the car now; stations that turned out to be blocked by scenery are avoided for good
    const wd = wide(), want = clamp((car.speed || 0) * 2.2, 70, 165 - wd * 35), reach = 220 - wd * 35; let best = null, bs = -1e9; for (const q of stationsNow()) { const d = gapS(q.s, car.s ?? 0); if (d < 28 || d > reach) continue; const hid = blockedAhead(q, car.s ?? 0); if (hid > 0.16 || (sight.ready && sight.hiddenCar(q.pos, car) > 0.3)) continue; /* never cut to a lens that cannot see its subject right now */ const score = -hid * 9 - Math.abs(d - want) / 32 + (q === st.station ? -3 : 0) + (visible(q.pos.x, q.pos.y, q.pos.z, car.renderPos) ? 2.5 : 0) + hash(st.n + q.s) * 0.6 - (q.bad || 0) * 2.5; if (score > bs) { bs = score; best = q; } }
    return best; };
  const hold = (k, on, dt) => (timers[k] = on ? timers[k] + dt : 0);
  const film = {
    state: st, get done() { return st.done; }, get stations() { return stationsNow(); }, sight,
    /** Points worth testing for occlusion this frame, called by the renderer's probe (occlusion.js): named cars, near one first. */
    occluded(f) { st.occ = f; },
    start({ kind, car, rival = null, station = null, high }) { st.n++; if (kind === 'side' && !station) { station = pickStation(car); if (!station) kind = rival && !this.noHeli ? 'heli' : 'track'; } st.kind = kind; st.car = car; st.rival = rival; st.t = 0; st.fresh = true; st.cutFlag = true; st.done = st.dropRival = st.lost = st.small = st.hidden = false; st.crowded = null; st.occ = st.hidA = st.hidB = 0; st.push = false; for (const k in timers) timers[k] = 0; st.side = Math.abs(car.lateral || 0) > 1 ? -Math.sign(car.lateral) : hash(st.n * 3.1) > 0.5 ? 1 : -1; st.fill = [0.46, 0.34, 0.42, 0.3, 0.38][st.n % 5]; st.high = high ?? st.n % 3 === 0; st.ang = hash(st.n * 7.7) * 6.28; if (kind === 'side') st.station = station; return kind; },
    update(dt) {
      const car = st.car, c = car.renderPos; st.t += dt; view.car = car;
      if (st.kind === 'board' || st.kind === 'rear') { onboard(car, dt, st.kind === 'rear' ? 'tcam' : st.n % 3 === 0 ? 'nose' : 'tcam', st.kind === 'rear'); st.fresh = false; this.judge(dt); return; }
      v.set(0, 0, 1).applyQuaternion(car.renderQuat); let pair = st.rival; if (pair) { sep.subVectors(pair.renderPos, c); if (sep.length() > 70) { st.dropRival = true; pair = null; } } if (!pair) sep.set(0, 0, 0);
      const s = car.s ?? 0, half = track.at(track.half, s), k = (r) => (st.fresh ? 1 : damp(r, dt)), wd = wide(); const area = safeArea(view, aspect()), cx = (area[0] + area[1]) * 0.28; let centre = (area[2] + area[3]) * lerp(0.1, 0.42, wd), /* composed near the middle; the safe area only limits */ desired = 0, rate = 6;
      w.subVectors(c, last); if (st.fresh || w.lengthSq() > 400) w.set(0, 0, 0); last.copy(c); aim.add(w); // the aim travels with the car, smoothing only the correction
      if (st.kind === 'crane') { const u = ease(st.t / 9); track.point(lerp(L + 9, L - 62, u), lerp(-0.6, 0.6, u), pt); pos.set(pt.x, pt.y + lerp(3.4, 1.9, u), pt.z); track.point(lerp(L - 26, L - 100, u), 0, pt); aim.set(pt.x, pt.y + 0.8, pt.z); this.place(46, 14, 0.003, 14, dt); st.fresh = false; return; }
      if (st.kind === 'heli') { // low three-quarter view from behind whichever car is last
        const lead = pair && sep.dot(v) < 0 ? -sep.dot(v) : 0, back = st.high ? 21 : 15, h = st.high ? 8.5 : 5.2, sw = Math.sin(st.t * 0.2 + st.ang) * (st.high ? 6 : 4) + (car.lateral || 0) * 0.5; track.point(s - back - lead, clamp(sw, -half - 4, half + 4), pt);
        const x = k(3.2); pos.x = st.fresh ? pt.x : lerp(pos.x + w.x, pt.x, x); pos.z = st.fresh ? pt.z : lerp(pos.z + w.z, pt.z, x); pos.y = lerp(pos.y, Math.max(track.groundHeight(pos.x, pos.z) + h, c.y + h * 0.8), k(2.5)); centre -= 0.1; desired = pair ? 0.15 : 0.2; rate = 7;
      } else if (st.kind === 'track') { // camera car: starts ahead of the nose and lets the cars come past
        const r = lerp(9.5, -5.5, ease(st.t / 7)), mid = pair ? sep.dot(v) * 0.5 : 0, lat = clamp((car.lateral || 0) + st.side * (pair ? 7 : 5.4), -half - 2, half + 2); st.lat = st.fresh ? lat : lerp(st.lat, lat, damp(1.6, dt)); track.point(s + r + mid, st.lat, pt);
        pos.x = st.fresh ? pt.x : lerp(pos.x + w.x, pt.x, damp(5, dt)); pos.z = st.fresh ? pt.z : lerp(pos.z + w.z, pt.z, damp(5, dt)); pos.y = pt.y + 1.25; keepOut(pos, 0.8); pos.y += wobble(11, 2) * 0.01; desired = 0.5; rate = 12; if (Math.abs(st.lat - (car.lateral || 0)) < 2.8 && st.t > 2) st.done = true;
      } else { pos.copy(st.station.pos); desired = (pair ? 0.3 : st.fill) * lerp(0.62, 1, ease(st.t / 2.4)); const past = -gapS(st.station.s, s); if (past > 75 && st.t > 2) st.done = true; }
      desired *= 1 + 0.35 * wd;
      // aim: the bisector of the two cars as seen from the camera, so a pair stays balanced even when one is much closer
      u1.set(c.x, c.y + 0.45, c.z).sub(pos); const d = u1.length(); u1.divideScalar(d); tgt.copy(u1); if (pair) { u2.copy(pair.renderPos).sub(pos); u2.y += 0.45; const e = u2.length(); tgt.add(u2.divideScalar(e)).normalize(); }
      tgt.multiplyScalar(d).add(pos); tgt.y -= centre * st.tan * d; w.set(-u1.z, 0, u1.x).normalize(); tgt.addScaledVector(w, -cx * st.tan * aspect() * d); aim.lerp(tgt, st.push ? 0.4 : k(rate * (1 + Math.min(5, 5 * aim.distanceTo(tgt) / (st.tan * d))))); // the further off centre, the faster the operator reacts
      cam.up.set(0, 1, 0); cam.position.copy(pos); cam.lookAt(aim); cam.updateMatrixWorld();
      // lens: wanted size, never so long that a named car is clipped, never so short that a car is a speck
      const asp = aspect(), okA = carBox(cam, car, A), okB = pair ? carBox(cam, pair, B) : true; let tan = st.tan;
      if (okA) {
        const wa = A.x1 - A.x0, wb = pair && okB ? B.x1 - B.x0 : 1e9; const need = (b) => Math.max(b.x1 / area[1] / asp, b.x0 / area[0] / asp, b.y1 / area[3], b.y0 / area[2]); let fit = need(A); if (pair && okB) fit = Math.max(fit, need(B)); fit *= 1.06;
        const lo = pair ? Math.min(wa, wb) : wa, hi = pair && okB ? Math.max(wa, wb) : wa, big = Math.min(hi / (2 * asp * MIN_MAIN * 1.2), lo / (2 * asp * (pair && st.kind !== 'heli' ? MIN_RIVAL : MIN_MAIN) * 1.15)); /* the more prominent car sets the scale; from the air both must read */ let want = Math.min((wa * 0.5 + 0.5 * Math.min(wa, 3.2 / d)) / (2 * Math.min(asp, 1.95) * desired), big);
        st.push = !pair && fit > big; /* only a lagging aim can do that to a single car: catch up at once */ if (pair && fit > big) { if (hold('fit', true, dt) > 0.05 || st.fresh) { st.dropRival = true; if (okB && wb > wa) { st.car = pair; st.rival = car; } } } else hold('fit', false, dt);
        want = clamp(Math.max(want, fit), 0.0105, 0.62); tan = st.fresh ? want : lerp(st.tan, want, damp(3, dt)); tan = Math.min(Math.max(Math.min(tan, big * 1.06), fit), 0.72);
      }
      st.tan = tan; const fov = radToDeg(2 * Math.atan(tan)); w.copy(aim); const j = tan * d * 0.008; w.x += wobble(1.3, 1) * j; w.y += wobble(1.7, 2) * j; w.z += wobble(1.1, 3) * j; cam.lookAt(w);
      const range = pair ? Math.abs(pair.renderPos.distanceTo(pos) - d) + 6 : 6; setFov(fov, clamp(d * 0.03, 0.15, 1.5), 1); cam.updateMatrixWorld(); view.focus = { distance: d, range, aperture: st.kind === 'side' && !st.station.clean ? 0.02 : 0 }; st.fresh = false; this.judge(dt);
    },
    place(fov, d, aperture, range, dt) { cam.up.set(0, 1, 0); cam.position.copy(pos); cam.lookAt(aim); setFov(fov, clamp(d * 0.03, 0.15, 1.5), 1); cam.updateMatrixWorld(); view.focus = { distance: d, range, aperture }; },
    /** What the finished frame really shows. */
    measure(car, out = {}) { const tan = Math.tan(degToRad(cam.fov / 2)), tx = tan * aspect(), b = O; if (!carBox(cam, car, b)) { out.in = false; out.w = 0; out.z = 0; return out; } const a = safeArea(view, aspect()); out.in = b.x0 / tx > a[0] && b.x1 / tx < a[1] && b.y0 / tan > a[2] && b.y1 / tan < a[3]; out.w = (b.x1 - b.x0) / (2 * tx); out.x0 = b.x0 / tx; out.x1 = b.x1 / tx; out.y0 = b.y0 / tan; out.y1 = b.y1 / tan; out.z = b.z; return out; },
    judge(dt) {
      const on = st.kind === 'board' || st.kind === 'rear', m = on ? null : this.measure(st.car, M1), r = st.rival ? this.measure(st.rival, M2) : null;
      if (m) { if (hold('main', !m.in, dt) > 0.14) { if (r?.in) { const gone = st.car; st.car = st.rival; st.rival = gone; st.dropRival = true; timers.main = 0; } else st.lost = true; } if (hold('small', Math.max(m.w, r?.w || 0) < MIN_MAIN, dt) > 0.3) st.small = true; }
      if (r && hold('rival', !r.in || Math.min(r.w, m?.w ?? 1) < (st.kind === 'heli' ? MIN_MAIN : MIN_RIVAL), dt) > 0.14) st.dropRival = true;
      // an unnamed car in front of the named one and bigger than it steals the picture
      const star = r && r.in && r.w > (m?.w || 0) ? r : m; /* the more prominent of the named cars */ let thief = null; if (m?.in) for (const o of cars) { if (o === st.car || o === st.rival) continue; const q = this.measure(o, M3); if (q.z > 0 && q.z < star.z && q.w > star.w * 1.12 && q.x1 > -0.8 && q.x0 < 0.8 && q.y1 > -0.9 && q.y0 < 0.9) { thief = o; break; } } if (hold('crowd', !!thief, dt) > 0.04) st.crowded = thief;
      /* scenery in the way: asked of the CPU model at every quality, and of the depth buffer where there is one (occlusion.js) */
      if (!on && sight.ready && ++probe % 3 === 0) { st.hidA = sight.hiddenCar(cam.position, st.car); st.hidB = st.rival ? sight.hiddenCar(cam.position, st.rival) : 0; }
      if (st.rival && !on && hold('hideB', st.hidB > 0.5, dt) > 0.12) st.dropRival = true;
      if (hold('hide', Math.max(st.occ, st.hidA) > 0.5, dt) > 0.1 && !st.hidden) { st.hidden = true; if (st.kind === 'side' && st.station) st.station.bad = (st.station.bad || 0) + 1; }
    },
  };
  const M1 = {}, M2 = {}, M3 = {};
  return film;
}
