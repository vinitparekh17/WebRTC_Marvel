// Renderer facade: lighting set-up, per-view shadows, post chain, dynamic resolution. See ARCHITECTURE.md for the contract.
import * as THREE from 'three';
import { createAtmosphere, SUN_DIR } from './atmosphere.js';
import { installChunks } from './chunks.js';
import { createSky } from './sky.js';
import { createSunShadows } from './shadows.js';
import { createCasterSorter } from './casters.js';
import { createPost } from './post.js';
import { createMotion } from './motion.js';
import { createReflectionProbes } from './probe.js';
import { createDynamicResolution } from './dynres.js';

export function createRenderer({ canvas, scene, quality }) {
  const manual = new URLSearchParams(location.search).has('manual');
  const atmo = createAtmosphere(); installChunks(atmo);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality.post === 0, powerPreference: 'high-performance', stencil: false });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.CustomToneMapping; renderer.toneMappingExposure = 1; // the tone map only runs on direct-to-canvas draws (post 0)
  renderer.setPixelRatio(Math.min(devicePixelRatio, quality.pixelRatio)); renderer.info.autoReset = false;
  scene.fog = new THREE.FogExp2(0xffffff, 1.15e-4); // colour comes from the atmosphere (chunks.js); only the density is used
  const sky = createSky({ scene, renderer, atmo }), shadows = createSunShadows({ scene, sunDirection: SUN_DIR, color: atmo.sunIrradiance, quality }), sortCasters = createCasterSorter(scene);
  const post = quality.post > 0 ? createPost({ renderer, quality, sunIrradiance: atmo.sunIrradiance }) : null, dyn = createDynamicResolution({ enabled: !manual, floor: quality.post ? 0.6 : 0.55 });
  const probes = quality.reflections ? createReflectionProbes({ renderer, scene, sky, size: quality.post > 2 ? 256 : 128, manual }) : null;
  let W = 1, H = 1, base = renderer.getPixelRatio(), applied = 1; const rect = new THREE.Vector4();
  const stats = { shadow: [0, 0], scene: [0, 0], probe: [0, 0] }; // [draw calls, triangles] of the last frame, summed over views
  const sr = renderer.shadowMap.render; let mark = [0, 0]; const tick = () => { mark = [renderer.info.render.calls, renderer.info.render.triangles]; }, tock = (k) => { stats[k][0] += renderer.info.render.calls - mark[0]; stats[k][1] += renderer.info.render.triangles - mark[1]; };
  renderer.shadowMap.render = (...a) => { const o = mark; tick(); sr.apply(renderer.shadowMap, a); tock('shadow'); mark = o; };
  const motionOf = (v) => (v.motion ||= createMotion());
  return { renderer, sun: shadows.sun, sunDirection: SUN_DIR.clone(), atmosphere: atmo, ready: sky.ready, dynamicResolution: dyn, post, probes, stats,
    setSize(w, h) { W = w; H = h; base = Math.min(devicePixelRatio, quality.pixelRatio); applied = 1; renderer.setPixelRatio(base); renderer.setSize(w, h, false); },
    render(sc, views, dt, game) {
      renderer.info.reset(); for (const k in stats) stats[k][0] = stats[k][1] = 0; const scale = dyn.update();
      if (!post && scale !== applied) { applied = scale; renderer.setPixelRatio(base * scale); }
      const cw = renderer.domElement.width, ch = renderer.domElement.height, pr = renderer.getPixelRatio();
      sortCasters(game?.cars || []); let k = 0; for (const v of views) {
        const [x, y, w, h] = v.rect, x0 = Math.round(x * cw), x1 = Math.round((x + w) * cw), y0 = Math.round((1 - y - h) * ch), y1 = Math.round((1 - y) * ch), cam = v.camera; if (x1 <= x0 || y1 <= y0) continue;
        rect.set(x0, y0, x1 - x0, y1 - y0); cam.aspect = rect.z / rect.w; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); shadows.apply(v, cam, views.length); if (k++ === 0) { tick(); probes?.update(views); tock('probe'); } tick();
        if (post) { const m = motionOf(v); m.view = v; m.cars = game?.cars; post.render(sc, v, cam, m, rect, scale, v.override ? null : v.focus); }
        else { renderer.setRenderTarget(null); renderer.setScissorTest(true); renderer.setViewport(x0 / pr, y0 / pr, rect.z / pr, rect.w / pr); renderer.setScissor(x0 / pr, y0 / pr, rect.z / pr, rect.w / pr); renderer.render(sc, cam); renderer.setScissorTest(false); }
        tock('scene');
      }
    } };
}
