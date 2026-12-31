import * as THREE from 'three';
export function createWorld({ scene, track }) {
  const g = new THREE.PlaneGeometry(2400, 2000, 300, 250).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, track.groundHeight(p.getX(i), p.getZ(i)) - 0.4); g.computeVertexNormals();
  scene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#5d7a3a' })));
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#1b6a8c', roughness: 0.2 })); scene.add(sea);
  return { ready: null, update() {} };
}
