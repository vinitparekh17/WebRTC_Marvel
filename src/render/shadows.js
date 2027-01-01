// Three-cascade sun shadows. Fixed-size, texel-snapped boxes (so edges never swim) and a private set of maps per view
// (so split screen can keep the far cascade cached instead of redrawing it for each half). The shader side is in chunks.js.
import * as THREE from 'three';
import { CASCADES } from './chunks.js';
import { CASCADE_LAYER } from './casters.js';

const HALF = [13, 88, 430], DIST = 700; // half extents in metres
export function createSunShadows({ scene, sunDirection, color, quality }) {
  const q = quality.shadow, sizes = q >= 4096 ? [2048, 2048, 4096] : q >= 2048 ? [1536, 1536, 2048] : [1024, 1024, 1024], split = q >= 4096 ? [2048, 1536, 2048] : sizes;
  const lights = [], sets = [], tmp = new THREE.Vector3(), fwd = new THREE.Vector3();
  const m = new THREE.Matrix4().lookAt(sunDirection, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)), right = new THREE.Vector3().setFromMatrixColumn(m, 0), up = new THREE.Vector3().setFromMatrixColumn(m, 1);
  for (let i = 0; i < CASCADES; i++) {
    const l = new THREE.DirectionalLight(i ? 0x000000 : 0xffffff, i ? 0 : 1); if (!i) l.color.copy(color);
    l.castShadow = true; l.name = i ? `sunCascade${i}` : 'sun'; l.matrixAutoUpdate = true; scene.add(l, l.target); lights.push(l);
  }
  const proto = lights[0].shadow;
  const makeSet = (n) => lights.map((l, i) => {
    const s = i === 0 && n === 0 ? proto : proto.clone(), h = HALF[i], c = s.camera, size = (n > 1 ? split : sizes)[i]; s.map = null;
    c.left = c.bottom = -h; c.right = c.top = h; c.near = 1; c.far = DIST * 2; c.updateProjectionMatrix(); s.mapSize.set(size, size);
    const texel = (2 * h) / size; s.bias = -[0.012, 0.05, 0.3][i] / (DIST * 2); s.normalBias = texel * 1.5 + 0.004; s.autoUpdate = false; c.layers.set(CASCADE_LAYER + i); s.at = new THREE.Vector3(1e9, 0, 0); s.age = 0; s.texel = texel; return s;
  });
  return {
    sun: lights[0], lights,
    /** Point the lights at one view and pick which cascades to redraw. count = number of views sharing the frame. */
    apply(view, cam, count) {
      const key = view.index || 0; if (!sets[key] || sets[key].count !== count) { sets[key]?.forEach((s) => s.dispose()); sets[key] = makeSet(count === 1 ? 0 : 2 + key); sets[key].count = count; sets[key].fresh = true; }
      const set = sets[key];
      cam.getWorldDirection(fwd); const hl = Math.hypot(fwd.x, fwd.z) || 1, fx = fwd.x / hl, fz = fwd.z / hl, car = view.car?.renderPos, dCar = car ? car.distanceTo(cam.position) : 1e9, near = dCar < 45;
      for (let i = 0; i < CASCADES; i++) {
        const l = lights[i], s = set[i];
        if (i === 0) { if (car && (near || !view.override)) tmp.set(car.x + fx * 4, car.y, car.z + fz * 4); else tmp.copy(cam.position).addScaledVector(fwd, 9); }
        else if (i === 1) { if (near || !car || view.override) tmp.set(cam.position.x + fx * 62, cam.position.y, cam.position.z + fz * 62); else tmp.set(car.x, car.y, car.z); }
        else tmp.set(cam.position.x + fx * 240, cam.position.y * 0.5 + 10, cam.position.z + fz * 240);
        const a = tmp.dot(right), b = tmp.dot(up), t = s.texel; tmp.addScaledVector(right, Math.round(a / t) * t - a).addScaledVector(up, Math.round(b / t) * t - b);
        l.shadow = s; l.target.position.copy(tmp); l.position.copy(tmp).addScaledVector(sunDirection, DIST);
        // near and mid follow the action every frame; the far map holds only static geometry, so it is kept until the view has moved on
        s.age++; s.needsUpdate = i < 2 || set.fresh || (s.age > 3 + key && s.at.distanceToSquared(tmp) > 900) || s.at.distanceToSquared(tmp) > 14400; if (s.needsUpdate) { s.age = 0; s.at.copy(tmp); }
      }
      set.fresh = false;
    },
  };
}
