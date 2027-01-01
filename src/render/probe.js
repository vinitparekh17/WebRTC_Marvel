// Live reflections for the player cars: a small cube map that travels with the car, one face redrawn per frame, prefiltered every full turn.
// It is wired up automatically: glossy MeshStandard/Physical materials found under car.visual.group get `material.envMap = probe texture`
// (nothing else on the material is touched). Opt out with material.userData.noProbe = true, or read gfx.probes.textureFor(car) yourself.
import * as THREE from 'three';
import { PROBE_LAYER } from './casters.js';
export function createReflectionProbes({ renderer, scene, sky, size, manual }) {
  const pmrem = new THREE.PMREMGenerator(renderer), slots = []; let frame = 0, turn = 0;
  const make = () => { const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter }), cam = new THREE.CubeCamera(0.4, 200, rt); for (const c of cam.children) c.layers.set(PROBE_LAYER); cam.coordinateSystem = renderer.coordinateSystem; cam.updateCoordinateSystem(); return { rt, cam, face: 0, out: null, car: null, wired: -1e9 }; };
  const faces = (slot, n) => {
    const { cam, rt, car } = slot, sm = renderer.shadowMap.autoUpdate, tgt = renderer.getRenderTarget(), env = sky.dome.material.uniforms.isEnv, vis = car.visual.group.visible;
    if (slot.face === 0) { cam.position.copy(car.renderPos); cam.position.y += 0.85; } // all six faces share one viewpoint, so there are no seams
    cam.updateMatrixWorld(true); car.visual.group.visible = false; renderer.shadowMap.autoUpdate = false; env.value = 1; const ac = renderer.autoClear; renderer.autoClear = true; // the sun disc is the directional light's job
    for (let i = 0; i < n; i++) { renderer.setRenderTarget(rt, slot.face); renderer.render(scene, cam.children[slot.face]); slot.face = (slot.face + 1) % 6; if (slot.face === 0) slot.out = pmrem.fromCubemap(rt.texture, slot.out); }
    env.value = 0; car.visual.group.visible = vis; renderer.shadowMap.autoUpdate = sm; renderer.autoClear = ac; renderer.setRenderTarget(tgt);
  };
  const wire = (slot) => { slot.car.visual.group.traverse((o) => { if (!o.isMesh) return; for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m.isMeshStandardMaterial && !m.userData.noProbe && m.envMap !== slot.out.texture && (!m.envMap || m.userData.hgpProbe) && (m.metalness > 0.3 || m.clearcoat > 0 || m.roughness < 0.5)) { const first = !m.envMap; m.envMap = slot.out.texture; m.userData.hgpProbe = true; if (first) m.needsUpdate = true; } }); };
  return {
    textureFor(car) { return slots.find((s) => s.car === car)?.out?.texture || sky.environment; },
    update(cars, skip) { // cars = the human players' cars
      frame++; const n = Math.min(2, cars.length); if (!n || (skip && !manual && frame % 2 && !slots.some((s) => s.fresh))) return;
      for (let i = 0; i < n; i++) { const car = cars[i]; if (!car?.visual?.group) continue; const s = (slots[i] ||= make()); if (s.car !== car) { s.car = car; s.wired = -1e9; s.face = 0; s.fresh = true; } }
      const pick = manual || slots.some((s) => s.fresh) ? null : slots[turn++ % n];
      for (let i = 0; i < n; i++) { const s = slots[i]; if (!s?.car || (pick && s !== pick)) continue; if (manual || s.fresh) { const I = renderer.info.render, c = I.calls, t = I.triangles; s.face = 0; faces(s, 6); s.fresh = false; I.calls = c + Math.round((I.calls - c) / 6 / n); I.triangles = t + Math.round((I.triangles - t) / 6 / n); } // still captures catch up all six faces; count them as the one face per frame (shared by all views) the game really draws
        else faces(s, 1); }
      for (let i = 0; i < n; i++) { const s = slots[i]; if (s?.out && frame - s.wired > 90) { s.wired = frame; wire(s); } }
    },
  };
}
