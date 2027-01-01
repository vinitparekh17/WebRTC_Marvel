// Circuit visuals: ground surfaces, barriers, structures, crowd, foliage. See layout.js for where the big structures stand.
import { bakeAll } from './bake.js';
import { rubberLine } from './line.js';
import { createSurface } from './surface.js';
import { Chunks } from './builder.js';
import { createSigns } from './signs.js';
import { createPropMaterials, Flags } from './props.js';
import { createBarriers } from './barriers.js';
import { createStructures } from './structures.js';
import { createCrowd } from './crowd.js';
import { createFoliage } from './foliage.js';

export function createTrackVisuals(ctx) {
  const { track, scene, renderer, quality } = ctx, line = rubberLine(track), tex = bakeAll(renderer, quality);
  createSurface(ctx, line, tex);
  const atlas = createSigns(ctx, tex.aniso), mats = createPropMaterials(tex, atlas), small = new Chunks(track, 30), C = { prop: new Chunks(track, 16, false, small), wall: new Chunks(track, 18, false, small), sign: new Chunks(track, 9, true), glass: new Chunks(track, 6, true), fence: new Chunks(track, 12, true) }, flags = new Flags(), crowd = createCrowd(ctx, tex);
  const bar = createBarriers(ctx, line, C, atlas, mats);
  const st = createStructures(ctx, line, C, atlas, mats, crowd, flags);
  const fine = small.mount(scene, mats.prop, { name: 'fine', cast: false }).map((m) => ({ hi: m, c: m.geometry.boundingSphere.center, r: m.geometry.boundingSphere.radius, d: quality.name === 'low' ? 40 : 95 })), lods = [...fine, ...bar.lods];
  for (const m of C.wall.mount(scene, mats.prop, { name: 'walls', cast: false })) lods.push({ cast: m, c: m.geometry.boundingSphere.center, r: m.geometry.boundingSphere.radius, d: 60 }); // low rails only throw shadows near the camera
  C.prop.mount(scene, mats.prop, { name: 'props', reflect: true }); C.sign.mount(scene, mats.sign, { name: 'signs', cast: false }); C.glass.mount(scene, mats.glass, { name: 'glass', cast: false }); for (const m of C.fence.mount(scene, mats.fence, { name: 'fence', cast: false, order: 2 })) lods.push({ hi: m, c: m.geometry.boundingSphere.center, r: m.geometry.boundingSphere.radius, d: 330 }); // a veil thinner than a pixel beyond that
  flags.mount(scene, mats.cloth); crowd.finish(); lods.push(...crowd.staffLods); const foliage = createFoliage(ctx, tex);
  const lod = (views) => { for (const e of lods) { let near = false; for (let i = 0; i < views.length; i++) { const v = views[i].camera, p = v.position, z = Math.min(1, v.fov / 55); if (e.c.distanceTo(p) * z < e.r + e.d) near = true; } if (e.cast) { e.cast.castShadow = near; continue; } e.hi.visible = near; if (e.sh) e.sh.visible = near; if (e.lo) e.lo.visible = !near; } };
  return { ready: null, update(dt, game) { mats.time.value = game.time % 3600; st.update(dt, game); crowd.update(dt, game); lod(game.views); foliage.update(dt, game); } };
}
