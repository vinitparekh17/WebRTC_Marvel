// Shadow stand-ins for the cars. The visible LODs cost up to ~45 k triangles each and would be redrawn by every cascade of every view; shadows need
// only the silhouette, so each car gets one merged skinned mesh per cascade (mid LOD up close, lowest LOD beyond) on shadow-only layers.
// Built from whatever THREE.LOD is found under car.visual.group, sharing its skeleton: spinning, steering and wing movement still show in the shadow.
import * as THREE from 'three';
import { CASCADE_LAYER } from './casters.js';
const merged = new WeakMap(), mat = new THREE.MeshBasicMaterial({ name: 'shadowProxy' });
function merge(parts) {
  const key = parts[0].geometry; if (merged.has(key)) return merged.get(key);
  let nv = 0, ni = 0; for (const p of parts) { nv += p.geometry.attributes.position.count; ni += p.geometry.index ? p.geometry.index.count : p.geometry.attributes.position.count; }
  const P = new Float32Array(nv * 3), J = new Uint16Array(nv * 4), W = new Float32Array(nv * 4), I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let v = 0, k = 0;
  for (const p of parts) { const g = p.geometry, a = g.attributes, n = a.position.count;
    for (let i = 0; i < n; i++) { const o = v + i; P[o * 3] = a.position.getX(i); P[o * 3 + 1] = a.position.getY(i); P[o * 3 + 2] = a.position.getZ(i); for (let c = 0; c < 4; c++) { J[o * 4 + c] = c < a.skinIndex.itemSize ? a.skinIndex.getComponent(i, c) : 0; W[o * 4 + c] = c < a.skinWeight.itemSize ? a.skinWeight.getComponent(i, c) : 0; } }
    const m = g.index ? g.index.count : n; for (let i = 0; i < m; i++) I[k++] = v + (g.index ? g.index.getX(i) : i); v += n; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('skinIndex', new THREE.BufferAttribute(J, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 3.4); merged.set(key, g); key.addEventListener('dispose', function gone() { key.removeEventListener('dispose', gone); merged.delete(key); g.dispose(); }); /* lives exactly as long as the car model it was made from */ return g;
}
/** Returns true once the car is covered by stand-ins, so its visible meshes need not cast. */
export function addShadowProxies(group, cheap) {
  if (group.userData.hgpProxies) return true; let lod = null; group.traverse((o) => { if (o.isLOD && !lod) lod = o; }); if (!lod || lod.levels.length < 2) return false;
  const casters = (i) => { const out = []; lod.levels[Math.max(0, i)].object.traverse((o) => { if (o.isSkinnedMesh && o.castShadow && o.geometry.attributes.skinIndex) out.push(o); }); return out; }, last = lod.levels.length - 1, far = casters(last), mid = cheap ? far : casters(last - 1); if (!far.length || !mid.length) return false;
  [mid, far].forEach((parts, i) => { const geo = merge(parts), m = new THREE.SkinnedMesh(geo, mat); m.bind(parts[0].skeleton, parts[0].bindMatrix); m.boundingSphere = geo.boundingSphere; m.boundingBox = new THREE.Box3(new THREE.Vector3(-3, -1, -3.4), new THREE.Vector3(3, 2, 3.4)); m.castShadow = true; m.receiveShadow = false; m.layers.set(CASCADE_LAYER + i); m.name = 'shadowProxy'; m.userData.shadowProxy = true; m.raycast = () => {}; group.add(m); });
  group.userData.hgpProxies = true; return true;
}
