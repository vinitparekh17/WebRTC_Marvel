import * as THREE from 'three';
export function createCarVisual({ team }) {
  const group = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: team.colors[0], roughness: 0.3 });
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 5), m); b.position.y = 0.4; group.add(b);
  const wheels = [0, 1, 2, 3].map((i) => { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.35, 24).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#111' })); group.add(w); return w; });
  return { group, update(car) { car.wheels.forEach((w, i) => wheels[i].position.set(w.x, w.y, w.z)); }, dispose() {} };
}
