// Visual ride height. Physics lets the car origin sink with downforce (springs, tyres) without modelling a floor, so the chassis is posed here:
// wheels are set onto the road that is actually drawn, and the sprung body follows the plane through them with compressed heave, pitch and roll,
// plus a lift whenever a crest or kerb would otherwise meet the floor. Nothing here feeds back into the simulation.
import * as THREE from 'three';
const HX = [0.8, -0.8, 0.78, -0.78], HZ = [1.75, 1.75, -1.75, -1.75], R = 0.36, CLEAR = 0.017;
// [x, z, lowest body y there]
const PROBE = [[0.79, -0.95, 0.045], [-0.79, -0.95, 0.045], [0.74, 0.2, 0.045], [-0.74, 0.2, 0.045], [0.53, -2.25, 0.05], [-0.53, -2.25, 0.05], [0, 0.9, 0.036], [0, -0.3, 0.036], [0.95, 2.45, 0.05], [-0.95, 2.45, 0.05]];
const soft = (x, m) => m * Math.tanh(x / m), v = new THREE.Vector3(), up = new THREE.Vector3();
/** Height of the drawn road: same sample index and fraction as the mesh, independent of how arc length is accumulated. */
export function roadHeight(track, x, z, hint) {
  const p = track.project(x, z, hint), wall = track.at(p.lateral > 0 ? track.wallR : track.wallL, p.s);
  return p.dist <= wall + 1 ? track.profile((p.i + p.f) / track.N * track.length, p.lateral) : track.groundHeight(x, z, hint);
}
export function createRide() {
  const r = { y: 0, pitch: 0, roll: 0, ground: [0, 0, 0], wheelY: [R, R, R, R], lift: 0, air: 0 }, gy = [0, 0, 0, 0], sm = [0, 0, 0]; let init = false;
  r.update = (car, dt, track, pos = car.renderPos, quat = car.renderQuat) => {
    const W = car.wheels; if (quat) up.set(0, 1, 0).applyQuaternion(quat); const flat = track && quat && up.y > 0.8; let air = 0;
    for (let i = 0; i < 4; i++) { const w = W[i]; air += w.contact === false ? 1 : 0; gy[i] = w.y - R;
      if (flat) { v.set(w.x ?? HX[i], 0, w.z ?? HZ[i]).applyQuaternion(quat).add(pos); const g = (roadHeight(track, v.x, v.z, car.trackIndex) - v.y) * up.y; gy[i] = w.contact === false ? Math.max(gy[i], Math.min(g, 0.14)) : Math.max(-0.07, Math.min(0.14, g)); } r.wheelY[i] = R + gy[i]; }
    const a = (gy[0] + gy[1] + gy[2] + gy[3]) / 4, bx = ((gy[0] - gy[1]) / 1.6 + (gy[2] - gy[3]) / 1.56) / 2, bz = (gy[0] + gy[1] - gy[2] - gy[3]) / 7; r.ground[0] = a; r.ground[1] = bx; r.ground[2] = bz; r.air = air;
    // clearance kept by the body over that plane
    const sag = a > 0 ? soft(a, 0.011) : Math.max(a, -0.05), rl = soft(bx * 0.4, 0.007), pt = soft(bz * 0.4, 0.0032), kx = bx - rl, kz = bz - pt, k = init ? 1 - Math.exp(-55 * dt) : 1; let need = 0;
    sm[0] += (a - sag - sm[0]) * k; sm[1] += (kx - sm[1]) * k; sm[2] += (kz - sm[2]) * k;
    if (flat) for (const p of PROBE) { v.set(p[0], 0, p[1]).applyQuaternion(quat).add(pos); const g = (roadHeight(track, v.x, v.z, car.trackIndex) - v.y) * up.y; need = Math.max(need, CLEAR - (p[2] + sm[0] + sm[1] * p[0] + sm[2] * p[1] - g)); }
    need = Math.min(need, 0.12); r.lift = need > r.lift || !init ? need : r.lift + (need - r.lift) * (1 - Math.exp(-7 * dt)); // rises with the road at once, settles slowly
    r.y = sm[0] + r.lift; r.roll = Math.atan(sm[1]); r.pitch = -Math.atan(sm[2]); init = true; return r;
  };
  const e = new THREE.Euler(); r.apply = (p) => { p.applyEuler(e.set(r.pitch, 0, r.roll)); p.y += r.y; return p; };
  return r;
}
