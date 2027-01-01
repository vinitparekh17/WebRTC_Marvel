// Decides which meshes each shadow cascade and the reflection probe redraw. Sorting is by three.js layers, so it costs nothing per object at
// draw time and layer 0 (what the view cameras see) is untouched. Owners can override with object.userData.shadowCascades = bitmask (1 near, 2 mid, 4 far)
// and object.userData.noReflect = true.
import * as THREE from 'three';
export const CASCADE_LAYER = 20, PROBE_LAYER = 24; // cascades use 20, 21, 22
const s = new THREE.Vector3();
export function createCasterSorter(scene) {
  let age = 1e9, sig = -1;
  return function sort(cars) {
    if (++age < 150 && sig === scene.children.length + cars.length * 1000) return; age = 0; sig = scene.children.length + cars.length * 1000;
    const carRoots = new Set(cars.map((c) => c.visual?.group));
    // the probe skips cars, clutter and dense near-LOD instances: at 128 px per face only large shapes read in the paint
    const walk = (o, car) => {
      car ||= carRoots.has(o);
      if (o.isLight || o.name === 'sky') o.layers.enable(PROBE_LAYER);
      else if (o.isMesh) {
        const g = o.geometry; if (!g.boundingSphere && g.attributes.position) g.computeBoundingSphere(); const r = (g.boundingSphere?.radius || 0) * s.setFromMatrixScale(o.matrixWorld).x; // for instanced meshes: the size of one instance
        // cars: near + mid only. The far map is cached for many frames, and a stale car shadow is worse than none; the contact-occlusion pass grounds distant cars
        let m = car ? 3 : r > 1.6 ? 7 : r > 0.35 ? 3 : 1; if (o.userData.shadowCascades !== undefined) m = o.userData.shadowCascades;
        for (let i = 0; i < 3; i++) m & (1 << i) ? o.layers.enable(CASCADE_LAYER + i) : o.layers.disable(CASCADE_LAYER + i);
        !car && r > 2.2 && !(o.isInstancedMesh && (g.index?.count || 0) > 900) && !o.material?.transparent && !o.userData.noReflect ? o.layers.enable(PROBE_LAYER) : o.layers.disable(PROBE_LAYER);
      }
      for (const c of o.children) walk(c, car);
    };
    walk(scene, false);
  };
}
