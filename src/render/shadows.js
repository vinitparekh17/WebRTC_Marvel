// Three-cascade sun shadows. Fixed-size, texel-snapped boxes (so edges never swim) and a private set of maps per view
// (so split screen can keep the far cascade cached instead of redrawing it for each half). The shader side is in chunks.js.
import * as THREE from 'three';
import { CASCADES } from './chunks.js';
import { CASCADE_LAYER, STATIC_LAYER } from './casters.js';

const HALF = [13, 88, 430], HALF_SPLIT = [11, 62, 430], DIST = 700; // half extents in metres
export function createSunShadows({ scene, sunDirection, color, quality }) {
  const cheap = quality.post === 0, q = quality.shadow, sizes = q >= 4096 ? [2048, 2048, 4096] : q >= 2048 ? [1536, 1536, 2048] : [1024, 1024, 1024], split = q >= 4096 ? [2048, 1536, 2048] : sizes;
  const lights = [], sets = new Map(), fars = [], tmp = new THREE.Vector3(), fwd = new THREE.Vector3();
  const m = new THREE.Matrix4().lookAt(sunDirection, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)), right = new THREE.Vector3().setFromMatrixColumn(m, 0), up = new THREE.Vector3().setFromMatrixColumn(m, 1);
  for (let i = 0; i < CASCADES; i++) {
    const l = new THREE.DirectionalLight(i ? 0x000000 : 0xffffff, i ? 0 : 1); if (!i) l.color.copy(color);
    l.castShadow = true; l.name = i ? `sunCascade${i}` : 'sun'; l.matrixAutoUpdate = true; scene.add(l, l.target); lights.push(l);
  }
  const proto = lights[0].shadow;
  const makeSet = (n) => lights.map((l, i) => {
    const s = proto.clone(), h = (n > 1 ? HALF_SPLIT : HALF)[i], c = s.camera, size = (n > 1 ? split : sizes)[i]; s.map = null;
    c.left = c.bottom = -h; c.right = c.top = h; c.near = 1; c.far = DIST * 2; c.updateProjectionMatrix(); s.mapSize.set(size, size);
    const texel = (2 * h) / size; s.bias = -[0.012, 0.05, 0.3][i] / (DIST * 2); s.normalBias = texel * 1.5 + 0.004; s.autoUpdate = false; c.layers.set(CASCADE_LAYER + i); s.at = new THREE.Vector3(1e9, 0, 0); s.stamp = -1; s.used = -9; s.texel = texel; return s;
  });
  let frame = 0, multi = null;
  const redraw = (s, at) => { s.needsUpdate = true; s.at.copy(at); s.stamp = frame; };
  return {
    sun: lights[0], lights,
    /** count = views drawn this frame, phone pictures included. */
    begin(count) { frame++; const m = count > 1; if (m !== multi) { multi = m; for (const v of sets.values()) v.forEach((s) => s.dispose()); sets.clear(); fars.forEach((s) => s.dispose()); fars.length = 0; } },
    /** Point the lights at one view and pick which cascades to redraw. Two views of the same player share a set; anyone close enough shares a far map. */
    apply(view, cam) {
      const key = view.kind === 'broadcast' ? 'b' : (view.kind === 'stream' ? 's' : 'p') + (view.player ?? view.index ?? 0), still = multi && (view.kind === 'stream' || cheap); /* still: the middle map holds only scenery and is kept until the view has moved on; cars beyond the near map rely on contact occlusion */ let set = sets.get(key); if (!set) { set = makeSet(multi ? 2 : sets.size); set.pop(); if (still) set[1].camera.layers.set(STATIC_LAYER); sets.set(key, set); }
      cam.getWorldDirection(fwd); const hl = Math.hypot(fwd.x, fwd.z) || 1, fx = fwd.x / hl, fz = fwd.z / hl, car = view.car?.renderPos, dCar = car ? car.distanceTo(cam.position) : 1e9, near = dCar < 45;
      for (let i = 0; i < CASCADES; i++) {
        const l = lights[i]; let s = set[i];
        if (i === 0) { if (car && (near || !view.override)) tmp.set(car.x + fx * 4, car.y, car.z + fz * 4); else tmp.copy(cam.position).addScaledVector(fwd, 9); }
        else if (i === 1) { const r = multi ? 44 : 62; if (near || !car || view.override) tmp.set(cam.position.x + fx * r, cam.position.y, cam.position.z + fz * r); else tmp.set(car.x, car.y, car.z); }
        else { // the far map holds only static geometry: keep it until somebody has moved well away from where it was taken
          const r = multi ? 120 : 240, slack = multi ? 190 : 110; tmp.set(cam.position.x + fx * r, cam.position.y * 0.5 + 10, cam.position.z + fz * r); s = null; let best = slack * slack; for (const f of fars) { const d = f.at.distanceToSquared(tmp); if (d < best) { best = d; s = f; } }
          if (!s) { s = fars.find((f) => frame - f.used > 2) || (fars.length < 3 ? (fars.push(makeSet(multi ? 2 : 0)[2]), fars[fars.length - 1]) : fars[0]); s.at.set(1e9, 0, 0); } s.used = frame;
        }
        const a = tmp.dot(right), b = tmp.dot(up), t = s.texel; tmp.addScaledVector(right, Math.round(a / t) * t - a).addScaledVector(up, Math.round(b / t) * t - b);
        l.shadow = s; l.target.position.copy(tmp); l.position.copy(tmp).addScaledVector(sunDirection, DIST); s.needsUpdate = false;
        if (i === 2 ? s.at.x > 1e8 : s.stamp !== frame || s.at.distanceToSquared(tmp) > (i ? 196 : 1)) { if (i !== 1 || !still || s.at.distanceToSquared(tmp) > 324) redraw(s, tmp); else { l.target.position.copy(s.at); l.position.copy(s.at).addScaledVector(sunDirection, DIST); } }
      }
    },
  };
}
