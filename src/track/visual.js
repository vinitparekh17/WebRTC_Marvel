import * as THREE from 'three';
export function createTrackVisuals({ scene, track: t }) {
  const v = [], ix = []; for (let i = 0; i <= t.N; i++) { const k = i % t.N, s = t.s[k]; for (const l of [-t.half[k], 0, t.half[k]]) { const p = t.point(s, l); v.push(p.x, p.y + 0.01, p.z); } if (i < t.N) for (let j = 0; j < 2; j++) { const a = i * 3 + j; ix.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); g.computeVertexNormals();
  scene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#3a3b3e', roughness: 0.9, side: 2 })));
  return { ready: null, update() {} };
}
