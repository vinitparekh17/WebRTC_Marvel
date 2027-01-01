// Circuit visuals: ground surfaces, barriers, structures, crowd, foliage. See layout.js for where the big structures stand.
import { bakeAll } from './bake.js';
import { rubberLine } from './line.js';
import { createSurface } from './surface.js';
import { Chunks } from './builder.js';
import { createSigns } from './signs.js';
import { createPropMaterials, Flags } from './props.js';
import { createBarriers } from './barriers.js';
import { createStructures } from './structures.js';
import { createTrackside } from './trackside.js';
import { createCrowd } from './crowd.js';
import { createFoliage } from './foliage.js';
import { createAssist } from './assist.js';

export function createTrackVisuals(ctx) {
  const { track, scene, renderer, quality } = ctx, line = rubberLine(track), tex = bakeAll(renderer, quality);
  createSurface(ctx, line, tex);
  const atlas = createSigns(ctx, tex.aniso), mats = createPropMaterials(tex, atlas), small = new Chunks(track, 30), C = { prop: new Chunks(track, 10, false, small), wall: new Chunks(track, 13, false, small), wallLo: new Chunks(track, 13), sign: new Chunks(track, 6, true), glass: new Chunks(track, 6, true), fence: new Chunks(track, 12, true) }, flags = new Flags(), crowd = createCrowd(ctx, tex);
  const bar = createBarriers(ctx, line, C, atlas, mats);
  const st = createStructures(ctx, line, C, atlas, mats, crowd, flags);
  createTrackside(ctx, C, atlas, crowd, flags, st.taken);
  const LOW = quality.name === 'low', K = LOW ? 0.45 : quality.name === 'medium' ? 0.8 : 1, ball = (m) => ({ c: m.geometry.boundingSphere.center, r: m.geometry.boundingSphere.radius });
  const lods = []; if (!LOW) for (const m of small.mount(scene, mats.prop, { name: 'fine', cast: false })) lods.push({ hi: m, ...ball(m), d: 55 }); // low quality never builds the small parts
  for (const e of bar.lods) { if (LOW) { e.hi.parent.remove(e.hi); scene.remove(e.sh); } else lods.push(e); }
  // walls: full section near a camera, flat-faced twin further off; the twin also serves the reflection probe. Low quality has only the twin.
  const wallLo = C.wallLo.mount(scene, mats.prop, { name: 'walls', cast: false }), wallHi = LOW ? [] : C.wall.mount(scene, mats.prop, { name: 'walls', cast: false }); for (const m of wallHi) m.userData.noReflect = true;
  wallLo.forEach((lo, i) => { const hi = wallHi[i], b = ball(lo); if (hi) lods.push({ hi, far: lo, ...b, d: 30 }); lods.push({ cast: lo, ...b, d: 30 }); }); // low rails only throw shadows near the camera
  for (const m of C.prop.mount(scene, mats.prop, { name: 'props', reflect: true })) if (LOW) lods.push({ cast: m, ...ball(m), d: 20 }); // everything big stays in every view; on low its shadow does not
  C.sign.mount(scene, mats.sign, { name: 'signs', cast: false }); C.glass.mount(scene, mats.glass, { name: 'glass', cast: false }); for (const m of C.fence.mount(scene, mats.fence, { name: 'fence', cast: false, order: 2 })) lods.push({ hi: m, ...ball(m), d: 330 / K }); // a veil thinner than a pixel beyond that
  flags.mount(scene, mats.cloth); crowd.finish(); lods.push(...crowd.staffLods); const foliage = createFoliage(ctx, tex), assist = createAssist(ctx);
  const lod = (views) => { for (let k = 0; k < lods.length; k++) { const e = lods[k]; let near = false; for (let i = 0; i < views.length && !near; i++) { const v = views[i].camera; if (e.c.distanceTo(v.position) * Math.min(1, v.fov / 55) < e.r + e.d * K) near = true; } if (e.cast) { e.cast.castShadow = near; continue; } e.hi.visible = near; if (e.sh) e.sh.visible = near; if (e.lo) e.lo.visible = !near; if (e.far) near ? e.far.layers.disable(0) : e.far.layers.enable(0); } };
  return { ready: null, update(dt, game) { mats.time.value = game.time % 3600; st.update(dt, game); crowd.update(dt, game); lod(game.allViews || game.views); foliage.update(dt, game); assist.update(dt, game); } };
}
