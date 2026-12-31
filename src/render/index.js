import * as THREE from 'three';
export function createRenderer({ canvas, scene, quality }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.toneMapping = THREE.AgXToneMapping; renderer.setPixelRatio(Math.min(devicePixelRatio, quality.pixelRatio));
  scene.background = new THREE.Color('#9cc3e6'); scene.add(new THREE.HemisphereLight('#cfe4ff', '#6b6450', 1.6));
  const sun = new THREE.DirectionalLight('#ffe2b8', 4); sun.position.set(-300, 260, 420); scene.add(sun);
  let W = 1, H = 1;
  return { renderer, sun, sunDirection: sun.position.clone().normalize(), ready: null,
    setSize(w, h) { W = w; H = h; renderer.setSize(w, h, false); },
    render(sc, views) { renderer.setScissorTest(true); for (const v of views) { const [x, y, w, h] = v.rect, px = x * W, py = (1 - y - h) * H; v.camera.aspect = (w * W) / (h * H); v.camera.updateProjectionMatrix(); renderer.setViewport(px, py, w * W, h * H); renderer.setScissor(px, py, w * W, h * H); renderer.render(sc, v.camera); } } };
}
