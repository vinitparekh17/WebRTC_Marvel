// Renderer facade: lighting set-up, per-view shadows, post chain, dynamic resolution. See ARCHITECTURE.md for the contract.
import { createStands } from './stands.js';
import { waiting } from './sightline.js';
import * as THREE from 'three';
import { createAtmosphere, SUN_DIR } from './atmosphere.js';
import { installChunks } from './chunks.js';
import { createSky } from './sky.js';
import { createSunShadows } from './shadows.js';
import { createCasterSorter } from './casters.js';
import { createPost } from './post.js';
import { createMotion } from './motion.js';
import { createReflectionProbes } from './probe.js';
import { createOcclusion } from './occlusion.js';
import { createStreams } from './streams.js';
import { createDynamicResolution } from './dynres.js';

export function createRenderer({ canvas, scene, quality }) {
  const manual = new URLSearchParams(location.search).has('manual');
  const atmo = createAtmosphere(); installChunks(atmo);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality.post === 0, powerPreference: 'high-performance', stencil: false });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.CustomToneMapping; renderer.toneMappingExposure = 1; // the tone map only runs on direct-to-canvas draws (post 0)
  renderer.setPixelRatio(Math.min(devicePixelRatio, quality.pixelRatio)); renderer.info.autoReset = false;
  scene.fog = new THREE.FogExp2(0xffffff, 1.15e-4); // colour comes from the atmosphere (chunks.js); only the density is used
  const sky = createSky({ scene, renderer, atmo }), shadows = createSunShadows({ scene, sunDirection: SUN_DIR, color: atmo.sunIrradiance, quality }), sortCasters = createCasterSorter(scene, quality.post === 0);
  const post = quality.post > 0 ? createPost({ renderer, quality, sunIrradiance: atmo.sunIrradiance }) : null, dyn = createDynamicResolution({ enabled: !manual, floor: quality.post ? 0.6 : 0.55 });
  const probes = quality.reflections ? createReflectionProbes({ renderer, scene, sky, size: quality.post > 2 ? 256 : 128, manual }) : null;
  let W = 1, H = 1, base = renderer.getPixelRatio(), applied = 1; const rect = new THREE.Vector4();
  const stats = { shadow: [0, 0], scene: [0, 0], probe: [0, 0] }; // [draw calls, triangles] of the last frame, summed over views
  const sr = renderer.shadowMap.render; let mark = [0, 0]; const tick = () => { mark = [renderer.info.render.calls, renderer.info.render.triangles]; }, tock = (k) => { stats[k][0] += renderer.info.render.calls - mark[0]; stats[k][1] += renderer.info.render.triangles - mark[1]; };
  renderer.shadowMap.render = (...a) => { const o = mark; tick(); sr.apply(renderer.shadowMap, a); tock('shadow'); mark = o; };
  const occlusion = post ? createOcclusion({ renderer }) : null;
  const stands = createStands({ low: quality.name === 'low' });
  let frames = 0, scale = 1, open = false, players = [];
  const begin = (sc, game) => { if (open) return; open = true; renderer.info.reset(); for (const k in stats) stats[k][0] = stats[k][1] = 0; scale = dyn.update(); if (!post && scale !== applied) { applied = scale; renderer.setPixelRatio(base * scale); } sortCasters(game?.cars || []); if (waiting.size && frames++ > 1) for (const s of waiting) { s.build(sc); waiting.delete(s); } stands.begin(sc); shadows.begin((game?.views?.length || 1) + (game?.streams?.length || 0)); players = (game?.cars || []).filter((c) => c.isPlayer); };
  /** Draw one view through the full chain into a pixel rectangle of the canvas (GL origin). */
  const drawView = (sc, v, game, r, k, lod) => {
    const cam = v.camera, pr = renderer.getPixelRatio(); cam.aspect = r.z / r.w; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); shadows.apply(v, cam); stands.apply(cam, (v.kind === 'stream' ? 0.5 : r.w / renderer.domElement.height) * (game?.streams?.length ? 0.7 : 1)); tick();
    if (post) { const m = motionOf(v); m.view = v; m.cars = game?.cars; post.render(sc, v, cam, m, r, k, v.override ? null : v.focus, lod); if (occlusion && v.film && !v.override && v.kind !== 'stream') occlusion.ask(v, post.classes); }
    else { renderer.setRenderTarget(null); renderer.setScissorTest(true); renderer.setViewport(r.x / pr, r.y / pr, r.z / pr, r.w / pr); renderer.setScissor(r.x / pr, r.y / pr, r.z / pr, r.w / pr); const z = cam.zoom; cam.zoom = z * lod; renderer.render(sc, cam); cam.zoom = z; renderer.setScissorTest(false); }
    tock('scene');
  };
  const phones = createStreams({ renderer, quality, drawView: (sc, v, game, r) => drawView(sc, v, game, r, post ? scale : 1, 0.42) });
  const motionOf = (v) => (v.motion ||= createMotion());
  return { renderer, sun: shadows.sun, sunDirection: SUN_DIR.clone(), atmosphere: atmo, ready: sky.ready, dynamicResolution: dyn, post, occlusion, probes, stats,
    setSize(w, h) { W = w; H = h; base = Math.min(devicePixelRatio, quality.pixelRatio); applied = 1; renderer.setPixelRatio(base); renderer.setSize(w, h, false); },
    /** Phone pictures. Runs before render() in the same task, which then paints over the corner of the canvas used here. */
    renderStreams(sc, streams, dt, game) { begin(sc, game); phones.render(sc, streams, game); },
    render(sc, views, dt, game) {
      begin(sc, game); const cw = renderer.domElement.width, ch = renderer.domElement.height, crowded = views.length > 1 && game?.streams?.length, lod = crowded ? 0.4 : views.length + (game?.streams?.length ? 1 : 0) > 1 ? 0.5 : game?.streams?.length ? 0.75 : 1; // half a screen has half the pixels to show detail with
      tick(); if (!(phones.drew && views.length > 1)) probes?.update(players, views.length > 1 || phones.busy); /* the reflection cube waits while a phone and two panes share the frame */ tock('probe');
      for (const v of views) {
        const [x, y, w, h] = v.rect, x0 = Math.round(x * cw), x1 = Math.round((x + w) * cw), y0 = Math.round((1 - y - h) * ch), y1 = Math.round((1 - y) * ch); if (x1 <= x0 || y1 <= y0) continue;
        v.px = rect.set(x0, y0, x1 - x0, y1 - y0).toArray(v.px || []); drawView(sc, v, game, rect, scale, lod);
      }
      phones.copyPanes(views); stands.end(); open = false;
    } };
}
