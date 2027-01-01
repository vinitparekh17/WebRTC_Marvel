// Per-view motion state for the velocity pass: where the camera and every car were one update ago. Cars are treated as rigid bodies.
import * as THREE from 'three';
import { MAX_CARS } from './post.js';
const SHUTTER = 1 / 120; // seconds the virtual shutter stays open
const manual = typeof location !== 'undefined' && new URLSearchParams(location.search).has('manual');
const ONE = new THREE.Vector3(1, 1, 1), near = [], rel = new THREE.Matrix4(), byDist = (a, b) => a.__d - b.__d;
let carHist = new WeakMap(), carsMoved = true;
export function createMotion() {
  const prevView = new THREE.Matrix4(), curView = new THREE.Matrix4(), prevPos = new THREE.Vector3(), curPos = new THREE.Vector3(), delta = new THREE.Vector3(), vp = new THREE.Matrix4(); let dt = 0, first = true, cut = false;
  return {
    /** Call once per presented frame after the camera has been placed. A camera cut must pass cut = true. */
    record(camera, view, cars, step, isCut) {
      if (step <= 0) return;
      let moved = !manual || (view.index > 0 && carsMoved); for (const c of cars) { let h = carHist.get(c); if (!h) carHist.set(c, h = { prev: new THREE.Matrix4(), cur: new THREE.Matrix4(), t: -1, first: true }); if (view.index) continue; // cars advance once per frame, with view 0
        rel.compose(c.renderPos, c.renderQuat, ONE); if (manual && rel.equals(h.cur)) continue; moved = true; h.prev.copy(h.first ? rel : h.cur); h.cur.copy(rel); h.first = false; if (h.prev.elements[12] !== undefined && Math.hypot(h.prev.elements[12] - rel.elements[12], h.prev.elements[14] - rel.elements[14]) > 20) h.prev.copy(rel); }
      if (!view.index) carsMoved = moved;
      if (!moved) return; // tools draw the same instant repeatedly: hold the last real motion
      camera.updateMatrixWorld(); prevView.copy(curView); prevPos.copy(curPos); curView.copy(camera.matrixWorldInverse); curPos.setFromMatrixPosition(camera.matrixWorld); dt = step; cut = first || isCut; first = false;
    },
    fill(u, camera, view) {
      view = this.view; const cars = this.cars || near; u.invView.value.copy(camera.matrixWorld); const cp = u.camPos.value.setFromMatrixPosition(camera.matrixWorld);
      if (view.override) first = true; const still = view.override || cut || dt <= 0; u.shutter.value = still ? 0 : Math.min(1, SHUTTER / dt);
      // camera-relative maths keeps float precision a kilometre from the origin
      if (still) { u.camDelta.value.set(0, 0, 0); rel.copy(camera.matrixWorldInverse).setPosition(0, 0, 0); } else { u.camDelta.value.copy(delta.subVectors(cp, prevPos)); rel.copy(prevView).setPosition(0, 0, 0); }
      u.prevVP.value.multiplyMatrices(camera.projectionMatrix, rel);
      near.length = 0; for (const c of cars) { const h = carHist.get(c); c.__d = c === view.car ? -1 : c.renderPos.distanceTo(cp); if (h && c.__d < 160) near.push(c); } near.sort(byDist);
      const n = Math.min(MAX_CARS, near.length); u.cars.value = n;
      for (let i = 0; i < n; i++) { const h = carHist.get(near[i]), A = u.carInv.value[i], B = u.carPrev.value[i]; A.compose(near[i].renderPos, near[i].renderQuat, ONE); A.elements[12] -= cp.x; A.elements[13] -= cp.y; A.elements[14] -= cp.z; A.invert(); B.copy(still ? h.cur : h.prev); B.elements[12] -= cp.x; B.elements[13] -= cp.y; B.elements[14] -= cp.z; }
    },
  };
}
