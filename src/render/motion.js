// Per-view motion state for the velocity pass: where the camera and every car were when this view was last drawn (phones are not drawn every frame).
// Cars are treated as rigid bodies. Tools draw one instant repeatedly or skip drawing altogether; both cases keep a true one-step blur.
import * as THREE from 'three';
import { MAX_CARS } from './post.js';
const SHUTTER = 1 / 100; // seconds the virtual shutter stays open (soft-edged, so it reads like a 1/150 box)
const manual = typeof location !== 'undefined' && new URLSearchParams(location.search).has('manual');
const ONE = new THREE.Vector3(1, 1, 1), near = [], rel = new THREE.Matrix4(), byDist = (a, b) => a.__d - b.__d;
let carHist = new WeakMap(), carsMoved = true, carStamp = -1;
// the body also rides on its springs (car/ride.js); without that, decals crawl under a long lens
const rideM = new THREE.Matrix4(), eu = new THREE.Euler(), carMatrix = (c, out) => { out.compose(c.renderPos, c.renderQuat, ONE); const r = c.visual?.ride; return r ? out.multiply(rideM.makeRotationFromEuler(eu.set(r.pitch, 0, r.roll)).setPosition(0, r.y, 0)) : out; };
const pose = () => ({ v: new THREE.Matrix4(), pr: new THREE.Matrix4(), /* its own lens: a zoom moves every pixel too */ p: new THREE.Vector3() }), copyPose = (a, b) => { a.v.copy(b.v); a.p.copy(b.p); };
export function createMotion() {
  const prev = pose(), cur = pose(), drawn = pose(), base = pose(), mine = new WeakMap(); let dt = 0, acc = 0, recs = 0, baseDt = 0, first = true, cut = false, cutSince = true, still = true;
  const slot = (c) => { let m = mine.get(c); if (!m) mine.set(c, m = { drawn: new THREE.Matrix4(), base: new THREE.Matrix4(), ok: false }); return m; };
  return {
    /** How the temporal pass may use its history: 'flow' = velocity buffer, 'hold' = same instant again, 'reset' = nothing usable. */
    history: 'reset', holdVP: new THREE.Matrix4(), holdDelta: new THREE.Vector3(),
    /** Call once per presented frame after the camera has been placed. A camera cut must pass cut = true. */
    record(camera, view, cars, step, isCut, stamp) {
      if (isCut) cutSince = true; if (step <= 0) return;
      if (stamp !== carStamp) { // cars advance once per presented frame, whichever view asks first
        carStamp = stamp; carsMoved = !manual;
        for (const c of cars) { let h = carHist.get(c); if (!h) carHist.set(c, h = { prev: new THREE.Matrix4(), cur: new THREE.Matrix4(), first: true }); carMatrix(c, rel); if (manual && !h.first && rel.equals(h.cur)) continue; carsMoved = true; h.prev.copy(h.first ? rel : h.cur); h.cur.copy(rel); h.first = false; if (Math.hypot(h.prev.elements[12] - rel.elements[12], h.prev.elements[14] - rel.elements[14]) > 20) h.prev.copy(rel); }
      }
      if (!carsMoved && !isCut) return; // tools draw the same instant repeatedly: hold the last real motion
      camera.updateMatrixWorld(); copyPose(prev, cur); cur.v.copy(camera.matrixWorldInverse); cur.p.setFromMatrixPosition(camera.matrixWorld); dt = step; acc += step; recs++; cut = first || isCut; first = false;
    },
    fill(u, camera) {
      const view = this.view, cars = this.cars || near, cp = u.camPos.value.setFromMatrixPosition(camera.matrixWorld); u.invView.value.copy(camera.matrixWorld); near.length = 0; let sharp = 0;
      for (const c of cars) { const h = carHist.get(c); c.__d = c === view.car ? -2 : c === view.shot?.rival || c === view.shot?.car ? -1 : c.renderPos.distanceTo(cp); if (c.__d < 0) sharp++; if (h && c.__d < 450) near.push(c); } near.sort(byDist);
      if (view.override) { still = true; /* a tool camera: history only helps while nothing at all has changed since the last draw */ const e = camera.matrixWorldInverse.elements, f = drawn.v.elements; let same = cp.distanceToSquared(drawn.p) < 1e-6 && Math.abs(camera.projectionMatrix.elements[5] - drawn.pr.elements[5]) < 1e-5; for (let i = 0; i < 11 && same; i++) same = Math.abs(e[i] - f[i]) < 1e-5; this.history = cutSince || recs || !same ? 'reset' : 'hold'; }
      else if (recs) { const since = !cutSince && recs <= 3; still = cut; copyPose(base, since ? drawn : prev); base.pr.copy(since ? drawn.pr : camera.projectionMatrix); baseDt = since ? acc : dt; this.history = since ? 'flow' : 'reset'; for (const c of cars) { const m = slot(c), h = carHist.get(c); if (h) m.base.copy(since && m.ok ? m.drawn : h.prev); } }
      else this.history = cutSince ? 'reset' : 'hold';
      const freeze = still || baseDt <= 0; u.shutter.value = freeze ? 0 : Math.min(1, SHUTTER / baseDt);
      // camera-relative maths keeps float precision a kilometre from the origin
      if (freeze) { u.camDelta.value.set(0, 0, 0); rel.copy(camera.matrixWorldInverse).setPosition(0, 0, 0); } else { u.camDelta.value.subVectors(cp, base.p); rel.copy(base.v).setPosition(0, 0, 0); }
      u.prevVP.value.multiplyMatrices(freeze ? camera.projectionMatrix : base.pr, rel);
      this.holdVP.multiplyMatrices(drawn.pr, rel.copy(drawn.v).setPosition(0, 0, 0)); this.holdDelta.subVectors(cp, drawn.p);
      const n = Math.min(MAX_CARS, near.length); u.cars.value = n; u.sharpCars.value = sharp;
      for (let i = 0; i < n; i++) { const c = near[i], A = u.carInv.value[i], B = u.carPrev.value[i]; carMatrix(c, A); A.elements[12] -= cp.x; A.elements[13] -= cp.y; A.elements[14] -= cp.z; if (freeze) B.copy(A); else { B.copy(slot(c).base); B.elements[12] -= cp.x; B.elements[13] -= cp.y; B.elements[14] -= cp.z; } A.invert(); }
      // from here on this is the pose the history image was drawn with
      drawn.v.copy(camera.matrixWorldInverse); drawn.pr.copy(camera.projectionMatrix); drawn.p.copy(cp); for (const c of cars) { const h = carHist.get(c); if (h) { const m = slot(c); m.drawn.copy(h.cur); m.ok = true; } } recs = 0; acc = 0; cutSince = false;
    },
  };
}
