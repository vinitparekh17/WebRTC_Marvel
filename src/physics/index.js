import * as THREE from 'three';
const UP = new THREE.Vector3(0, 1, 0);
export function createCar({ id, driver, team, track, assists }) {
  const car = { id, driver, team, assists, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), vel: new THREE.Vector3(), angVel: new THREE.Vector3(), renderPos: new THREE.Vector3(), renderQuat: new THREE.Quaternion(), yaw: 0,
    speed: 0, rpm: 4000, gear: 1, throttle: 0, brake: 0, steer: 0, drs: false, drsAvailable: false, boost: false, ers: 1, slipstream: 0, gLat: 0, gLong: 0, gVert: 0, damage: 0, tyreWear: 0, tyreTemp: 90,
    trackIndex: 0, s: 0, lateral: 0, lap: 0, position: id + 1, finished: false, impacts: [], controls: { steer: 0, throttle: 0, brake: 0 },
    wheels: [[0.8, 1.75], [-0.8, 1.75], [0.78, -1.75], [-0.78, -1.75]].map(([x, z]) => ({ x, y: 0.36, z, spin: 0, spinVel: 0, steer: 0, slip: 0, slipRatio: 0, slipAngle: 0, load: 1, surface: 'asphalt', contact: true, compression: 0 })) };
  const pp = new THREE.Vector3(), pq = new THREE.Quaternion();
  car.placeOnGrid = (k) => { const g = track.gridSlot(k); car.pos.set(g.x, g.y, g.z); car.yaw = g.yaw; car.quat.setFromAxisAngle(UP, g.yaw); car.savePrev(); car.interpolate(1); };
  car.setControls = (c) => { car.controls = c; }; car.savePrev = () => { pp.copy(car.pos); pq.copy(car.quat); };
  car.interpolate = (a) => { car.renderPos.lerpVectors(pp, car.pos, a); car.renderQuat.slerpQuaternions(pq, car.quat, a); };
  return car;
}
export function stepCars(cars, dt, track) { for (const c of cars) { c.speed = Math.max(0, c.speed + (c.controls.throttle * 12 - c.controls.brake * 35) * dt); c.yaw += c.controls.steer * -1.2 * dt; c.pos.x += Math.sin(c.yaw) * c.speed * dt; c.pos.z += Math.cos(c.yaw) * c.speed * dt; const q = track.surfaceAt(c.pos.x, c.pos.z, c.trackIndex); c.trackIndex = q.i; c.s = q.s; c.lateral = q.lateral; c.pos.y = q.y; c.quat.setFromAxisAngle(UP, c.yaw); } }
