// Can a camera here see a car there? A coarse model of everything solid near the circuit, built once from the real meshes (walls, buildings, boards, vehicles,
// tents, people, tree crowns): per square metre the lowest and highest solid height. Cheap enough for every quality and for choosing stations before a cut.
import * as THREE from 'three';
const CELL = 1, MARGIN = 90, SOLID = /^(track-(props|walls|fine|tyres|staff|crowd)|town|walls|harbour|cabin|shed|umbrella)/;
const made = new WeakMap(); export const waiting = new Set();
/** One model per circuit, shared by every view. The renderer fills it with the first frame (see index.js); until then `ready` is false. */
export function getSightline(track) { let s = made.get(track); if (!s) { made.set(track, s = createSightline(track)); waiting.add(s); } return s; }
export function createSightline(track) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; const p = {}; for (let s = 0; s < track.length; s += 10) { track.point(s, 0, p); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); } x0 -= MARGIN; z0 -= MARGIN; x1 += MARGIN; z1 += MARGIN;
  const nx = Math.ceil((x1 - x0) / CELL), nz = Math.ceil((z1 - z0) / CELL); let lo = new Float32Array(nx * nz).fill(1e6), hi = new Float32Array(nx * nz).fill(-1e6), ready = false;
  const mark = (x, y, z) => { const i = Math.floor((x - x0) / CELL), j = Math.floor((z - z0) / CELL); if (i < 0 || j < 0 || i >= nx || j >= nz) return; const k = j * nx + i; if (y < lo[k]) lo[k] = y; if (y > hi[k]) hi[k] = y; };
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), M = new THREE.Matrix4(), I = new THREE.Matrix4(), box = new THREE.Box3(), C8 = new THREE.Vector3();
  const tri = () => { const n = Math.min(60, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / 0.6)) || 1; for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, v = j / n, w = 1 - u - v; mark(a.x * w + b.x * u + c.x * v, a.y * w + b.y * u + c.y * v, a.z * w + b.z * u + c.z * v); } };
  const near = (x, z, r) => x + r > x0 && x - r < x1 && z + r > z0 && z - r < z1;
  const mesh = (m, mat) => { const P = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : P.count; for (let i = 0; i < n; i += 3) { a.fromBufferAttribute(P, ix ? ix.getX(i) : i).applyMatrix4(mat); if (!near(a.x, a.z, 40)) continue; b.fromBufferAttribute(P, ix ? ix.getX(i + 1) : i + 1).applyMatrix4(mat); c.fromBufferAttribute(P, ix ? ix.getX(i + 2) : i + 2).applyMatrix4(mat); tri(); } };
  return {
    get ready() { return ready; }, x0, z0, nx, nz,
    build(scene) { // about a quarter of a second, once, while the start is still being set up
      scene.updateMatrixWorld(); scene.traverse((m) => {
        if (!m.isMesh || m.isSkinnedMesh) return; if (m.name === 'treeShadowsFar') { const A = m.geometry.attributes.aImp.array; for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, I); const e = I.elements, s = Math.hypot(e[4], e[5], e[6]), r = A[i * 4 + 1] * s * 0.8, h = A[i * 4 + 3] * s, y = e[13] + A[i * 4 + 2] * s; if (!near(e[12], e[14], r)) continue; for (let x = -r; x <= r; x += 0.9) for (let z = -r; z <= r; z += 0.9) if (x * x + z * z < r * r) { mark(e[12] + x, y + h * 0.42, e[14] + z); mark(e[12] + x, y + h * 0.9, e[14] + z); } } return; }
        if (!SOLID.test(m.name) || m.material.transparent || m.material.alphaTest > 0.3 && /fine/.test(m.name)) return;
        if (m.isInstancedMesh) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); box.copy(m.geometry.boundingBox); for (let i = 0; i < m.instanceMatrix.count; i++) { m.getMatrixAt(i, I); M.multiplyMatrices(m.matrixWorld, I); if (!near(M.elements[12], M.elements[14], 5)) continue; for (let k = 0; k < 8; k++) { C8.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).applyMatrix4(M); mark(C8.x, C8.y, C8.z); } } } // a stack of tyres, a marshal: the corners of their box are enough at this cell size
        else mesh(m, m.matrixWorld);
      }); ready = true; },
    load(d) { lo = d.lo; hi = d.hi; ready = true; }, dump() { return { lo, hi }; },
    /** Is the straight line from a camera to a point free? The first metres around the lens are ignored (it is mounted on something). */
    clear(x, y, z, tx, ty, tz) { const dx = tx - x, dy = ty - y, dz = tz - z, L = Math.hypot(dx, dz), n = Math.ceil(L / 0.7); for (let i = Math.ceil(2.2 / 0.7); i < n - 4; i++) { const u = i / n, k = Math.floor((z + dz * u - z0) / CELL) * nx + Math.floor((x + dx * u - x0) / CELL), h = y + dy * u; if (hi[k] > h + 0.05 && lo[k] < h - 0.05) return false; } return true; },
    /** Share of a car at s (on the racing surface) hidden from a camera: nose, tail, cockpit, both flanks. */
    hidden(cam, s, lat = 0) { let bad = 0, n = 0; for (const [ds, dl, h] of [[2.2, 0, 0.45], [-2.3, 0, 0.7], [0, 0, 0.9], [0.4, 0.8, 0.5], [0.4, -0.8, 0.5]]) { track.point(s + ds, lat + dl, p); n++; if (!this.clear(cam.x, cam.y, cam.z, p.x, p.y + h, p.z)) bad++; } return bad / n; },
    hiddenCar(cam, car) { let bad = 0; for (const q of PTS) { C8.copy(q).applyQuaternion(car.renderQuat).add(car.renderPos); if (!this.clear(cam.x, cam.y, cam.z, C8.x, C8.y, C8.z)) bad++; } return bad / PTS.length; },
  };
}
const PTS = [[0, 0.45, 2.3], [0, 0.7, -2.3], [0, 0.9, -0.3], [0.85, 0.5, 0.3], [-0.85, 0.5, 0.3]].map((q) => new THREE.Vector3(...q));
