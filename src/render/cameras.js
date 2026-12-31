import * as THREE from 'three';
export const MODES = ['chase', 'tcam', 'cockpit', 'tv'];
export function createCameraRig({ view }) {
  const p = new THREE.Vector3(); let mode = 'chase';
  return { get mode() { return mode; }, setMode(m) { mode = m; }, next() { mode = MODES[(MODES.indexOf(mode) + 1) % MODES.length]; },
    update() { const c = view.car; view.camera.position.copy(p.set(0, 2.1, -6.5).applyQuaternion(c.renderQuat).add(c.renderPos)); view.camera.lookAt(p.set(0, 0.8, 5).applyQuaternion(c.renderQuat).add(c.renderPos)); } };
}
