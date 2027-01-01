// Broadcast camera work: turns "film these cars like this" into camera motion. Used by the tv mode of a player's rig and by the race director.
// Kinds: side (trackside, panning and zooming), heli, track (camera car running alongside), board / rear (onboard forward / looking back), crane (along the grid).
import * as THREE from 'three';
import { getTvStations } from './tvcams.js';
const { clamp, lerp, degToRad, radToDeg } = THREE.MathUtils, damp = (r, dt) => 1 - Math.exp(-r * dt), ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
export function createFilm({ view, track, setFov, onboard, keepOut, wobble }) {
  const cam = view.camera, L = track.length, stations = getTvStations(track), pos = new THREE.Vector3(), aim = new THREE.Vector3(), tgt = new THREE.Vector3(), last = new THREE.Vector3(), v = new THREE.Vector3(), sep = new THREE.Vector3(), w = new THREE.Vector3(), pt = {};
  const st = { kind: 'side', car: null, rival: null, t: 0, n: 0, fresh: true, fov: 30, side: 1, fill: 0.5, station: null, done: false, blocked: 0, rel: 0, lat: 0, high: false };
  const gapS = (a, b) => { const d = (((a - b) % L) + L) % L; return d > L / 2 ? d - L : d; }, hash = (n) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
  const visible = (x, y, z, c) => { for (let k = 1; k < 14; k++) { const u = k / 14; if (track.groundHeight(x + (c.x - x) * u, z + (c.z - z) * u) > y + (c.y + 0.35 - y) * u) return false; } return true; };
  const pickStation = (car) => { // far enough ahead for a proper approach, with a clear line to the car now
    const want = clamp((car.speed || 0) * 2, 55, 150); let best = null, bs = -1e9; for (const q of stations) { const d = gapS(q.s, car.s ?? 0); if (d < 25 || d > 260) continue; const score = -Math.abs(d - want) / 40 + (q === st.station ? -3 : 0) + (visible(q.pos.x, q.pos.y, q.pos.z, car.renderPos) ? 2.5 : 0) + hash(st.n + q.s) * 0.6; if (score > bs) { bs = score; best = q; } }
    return best || stations[0]; };
  return {
    state: st, get done() { return st.done; },
    /** Begin a shot. Anything not given is chosen for variety. */
    start({ kind, car, rival = null, station = null, high }) { st.n++; st.kind = kind; st.car = car; st.rival = rival; st.t = 0; st.fresh = true; st.cutFlag = true; st.done = false; st.blocked = 0; st.side = hash(st.n * 3.1) > 0.5 ? 1 : -1; st.fill = [0.56, 0.36, 0.48, 0.28, 0.42][st.n % 5]; st.high = high ?? st.n % 3 === 0; st.ang = hash(st.n * 7.7) * 6.28; if (kind === 'side') st.station = station || pickStation(car); },
    update(dt) {
      const car = st.car, c = car.renderPos, sp = Math.abs(car.speed || 0); st.t += dt; view.car = car;
      if (st.kind === 'board' || st.kind === 'rear') { onboard(car, dt, st.kind === 'rear' ? 'tcam' : st.n % 3 === 0 ? 'nose' : 'tcam', st.kind === 'rear'); st.fresh = false; return; }
      v.set(0, 0, 1).applyQuaternion(car.renderQuat); tgt.set(c.x, c.y + 0.45, c.z); let pair = st.rival && !st.rival.retired ? st.rival : null; sep.set(0, 0, 0);
      if (pair) { sep.subVectors(pair.renderPos, c); const d = sep.length(); if (d > (st.kind === 'track' ? 13 : 60)) pair = null; else tgt.addScaledVector(sep, st.kind === 'side' ? 0.5 * ease((Math.min(st.station.pos.distanceTo(c), st.station.pos.distanceTo(pair.renderPos)) / d - 0.5) / 1.3) : 0.5); if (!pair) sep.set(0, 0, 0); }
      const moved = st.fresh ? w.set(0, 0, 0) : w.subVectors(tgt, last).lengthSq() < 400 ? w : w.set(0, 0, 0); aim.add(moved); last.copy(tgt);
      const k = (r) => (st.fresh ? 1 : damp(r, dt)); let want = 30, d, focusOn = true;
      if (st.kind === 'heli' || st.kind === 'track' || st.kind === 'crane') {
        const s = car.s ?? 0, half = track.at(track.half, s);
        if (st.kind === 'heli') { // three-quarter view from behind and above the road, aimed up the track: cars in the lower third, horizon in the upper
          const back = (st.high ? 46 : 27) + (pair ? Math.min(20, sep.length() * 0.5) : 0), h = st.high ? 19 : 10.5, sw = Math.sin(st.t * 0.16 + st.ang) * (st.high ? 15 : 7), lead = pair && sep.dot(v) < 0 ? sep.length() : 0; // start behind whichever car is last
          track.point(s - back - lead, clamp(sw, -half - 6, half + 6), pt); const x = k(2.2); pos.x = st.fresh ? pt.x : lerp(pos.x + moved.x, pt.x, x); pos.z = st.fresh ? pt.z : lerp(pos.z + moved.z, pt.z, x); const y = Math.max(track.groundHeight(pos.x, pos.z) + h, c.y + h * 0.75); pos.y = lerp(pos.y, y, k(1.6));
          const wd = clamp(((cam.aspect || 1.78) - 2) / 1.5, 0, 1); track.point(s + lerp(st.high ? 34 : 22, st.high ? 20 : 12, wd), (car.lateral || 0) * 0.4, pt); w.set(pt.x, pt.y + lerp(2.6, 1, wd), pt.z); /* a letterbox pane has less room below the centre */ aim.lerp(w, k(3.2)); want = st.high ? 40 : 38; d = pos.distanceTo(c);
        } else if (st.kind === 'track') { // camera car: starts ahead of the nose and lets the cars come past
          const r = lerp(8.5, -4.5, ease(st.t / 7)), mid = pair ? sep.dot(v) * 0.5 : 0, lat = clamp((car.lateral || 0) + st.side * 5.2, -half - 1.5, half + 1.5); st.lat = st.fresh ? lat : lerp(st.lat, lat, damp(1.6, dt)); track.point(s + r + mid, st.lat, pt);
          pos.x = st.fresh ? pt.x : lerp(pos.x + moved.x, pt.x, damp(5, dt)); pos.z = st.fresh ? pt.z : lerp(pos.z + moved.z, pt.z, damp(5, dt)); pos.y = pt.y + 1.25; if (st.fresh) aim.copy(tgt); keepOut(pos, 0.8); pos.y += wobble(11, 2) * 0.012; aim.lerp(tgt, k(9)); d = pos.distanceTo(tgt); want = pair ? clamp(radToDeg(2 * Math.atan((sep.length() + 6) / 2 / Math.max(3, d) / clamp(cam.aspect || 1.78, 1.2, 1.9))), 44, 66) : 46; if (Math.abs(st.lat - (car.lateral || 0)) < 2.6 && st.t > 2) st.done = true;
        } else { const u = ease(st.t / 9); track.point(lerp(L + 9, L - 62, u), lerp(-0.6, 0.6, u), pt); pos.set(pt.x, pt.y + lerp(3.4, 1.9, u), pt.z); track.point(lerp(L - 26, L - 100, u), 0, pt); aim.set(pt.x, pt.y + 0.8, pt.z); want = 46; d = 14; }
      } else {
        pos.copy(st.station.pos); d = Math.max(2, pos.distanceTo(tgt)); const dx = (tgt.x - pos.x) / d, dz = (tgt.z - pos.z) / d, across = Math.abs(v.x * dz - v.z * dx), wide = 5.5 * across + 2.1 * Math.sqrt(Math.max(0, 1 - across * across)) + Math.abs(sep.x * dz - sep.z * dx) * 1.1, asp = clamp(cam.aspect || 1.78, 1.2, 1.9);
        const fill = (pair ? 0.62 : st.fill) * lerp(0.6, 1, ease(st.t / 2.6)), hh = Math.max(1.15, wide / fill / 2 / asp); want = clamp(radToDeg(2 * Math.atan(hh / d)), 2.4, 52); tgt.addScaledVector(v, hh * 0.45 * clamp(sp / 40, 0, 1)); tgt.y += hh * (0.12 - 0.42 * clamp(((cam.aspect || 1.78) - 2) / 1.5, 0, 1)); /* letterbox panes carry a caption card low in the picture */ aim.lerp(tgt, k(6.5));
        const past = -gapS(st.station.s, car.s ?? 0); if (past > 48) st.done = true; if (!st.fresh && ((st.n + Math.floor(st.t * 10)) & 3) === 0) st.blocked = visible(pos.x, pos.y, pos.z, c) ? 0 : st.blocked + dt * 4; if (st.blocked > 0.5) st.done = true;
      }
      st.fov = st.fresh ? want : lerp(st.fov, want, damp(3.2, dt)); const j = degToRad(st.fov) * pos.distanceTo(aim) * 0.005; w.copy(aim); w.x += wobble(1.3, 1) * j; w.y += wobble(1.7, 2) * j; w.z += wobble(1.1, 3) * j;
      cam.up.set(0, 1, 0); cam.position.copy(pos); cam.lookAt(w); setFov(st.fov, clamp(d * 0.03, 0.15, 1.5), 0.85); view.focus = { distance: d, aperture: st.kind === 'side' && st.station.clean ? 0 : st.kind === 'side' ? (pair ? 0.014 : 0.026) : st.kind === 'heli' ? 0.003 : 0.008 }; st.fresh = false;
    },
  };
}
