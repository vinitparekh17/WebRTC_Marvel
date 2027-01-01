// Decides which meshes each shadow cascade and the reflection probe redraw. Sorting is by three.js layers, so it costs nothing per object at
// draw time and layer 0 (what the view cameras see) is untouched. Owners can override with object.userData.shadowCascades = bitmask (1 near, 2 mid, 4 far)
// and object.userData.noReflect = true.
import * as THREE from 'three';
import { addShadowProxies } from './proxies.js';
export const STATIC_LAYER = 23, CASCADE_LAYER = 20, PROBE_LAYER = 24; // cascades use 20, 21, 22
const s = new THREE.Vector3();
export function createCasterSorter(scene, cheap) {
  let age = 1e9, sig = -1;
  return function sort(cars) {
    if (++age < 150 && sig === scene.children.length + cars.length * 1000) return; age = 0; sig = scene.children.length + cars.length * 1000;
    const carRoots = new Set(cars.map((c) => c.visual?.group));
    // the probe skips cars, clutter and dense near-LOD instances: at 128 px per face only large shapes read in the paint
    const big = cheap ? 2.5 : 1.6, small = cheap ? 0.9 : 0.35;
    const walk = (o, car, proxied) => {
      if (o.userData.shadowProxy) return; if (!car && carRoots.has(o)) { car = true; proxied = addShadowProxies(o, cheap); }
      if (o.isLight || o.name === 'sky') o.layers.enable(PROBE_LAYER);
      else if (o.isMesh) {
        if (car && !cheap) for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (!m.transparent && !m.isShaderMaterial && m.defines?.HGP_CAR === undefined) { (m.defines ||= {}).HGP_CAR = ''; m.needsUpdate = true; } // see chunks.js
        const g = o.geometry; if (!g.boundingSphere && g.attributes.position) g.computeBoundingSphere(); const r = (g.boundingSphere?.radius || 0) * s.setFromMatrixScale(o.matrixWorld).x; // for instanced meshes: the size of one instance
        // cars: near + mid only. The far map is cached for many frames, and a stale car shadow is worse than none; the contact-occlusion pass grounds distant cars
        let m = car ? (proxied ? 0 : 3) : r > big ? 7 : r > small ? 3 : 1; if (!car && o.isInstancedMesh && m === 7 && o.count * (g.index?.count || g.attributes.position?.count || 0) > 120000) m = 4; // one uncullable draw spread over the whole map (distant tree cards): far map only
        if (o.userData.shadowCascades !== undefined) m = o.userData.shadowCascades;
        for (let i = 0; i < 3; i++) m & (1 << i) ? o.layers.enable(CASCADE_LAYER + i) : o.layers.disable(CASCADE_LAYER + i); !car && m & 2 ? o.layers.enable(STATIC_LAYER) : o.layers.disable(STATIC_LAYER);
        !car && r > 2.2 && !(o.isInstancedMesh && (g.index?.count || 0) > 900) && !o.material?.transparent && !o.userData.noReflect ? o.layers.enable(PROBE_LAYER) : o.layers.disable(PROBE_LAYER);
      }
      for (const c of o.children) walk(c, car, proxied);
    };
    walk(scene, false, false);
  };
}
