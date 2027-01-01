// Everything beyond the barriers: landscape, vegetation, sea, harbour, town.
import * as THREE from 'three';
import { createField } from './height.js';
import { bakeGround, bakeNoise, bakeWater } from './bake.js';
import { createTerrain, createControl } from './terrain.js';
import { createSea } from './sea.js';
import { createPlan } from './zones.js';
import { createFlora } from './flora.js';
import { VINEYARDS, FIELDS } from './zones.js';
import { createTrim } from './masonry.js';
import { createTown } from './town.js';
import { createHarbour } from './harbour.js';
import { createProps } from './props.js';
import { fbm, smoothstep } from '../core/noise.js';

export function createWorld(ctx0) {
  const root = new THREE.Group(); root.name = 'world'; ctx0.scene.add(root); const ctx = { ...ctx0, scene: root };
  const { track, renderer, quality } = ctx, log = [], T = (n, f) => { const t = performance.now(), r = f(); log.push(`${n} ${(performance.now() - t).toFixed(0)}ms`); return r; };
  const field = T('field', () => createField(track)), control = createControl();
  const res = quality.textures >= 1024 ? 1024 : 512, tex = T('bake', () => ({ ground: bakeGround(renderer, res, quality.textures >= 1024), noise: bakeNoise(renderer), water: bakeWater(renderer, 512) }));
  control.fill(1, (x, z) => { const f = field.beyond(x, z); return f > 900 ? 0 : smoothstep(34, 4, f) * (0.5 + fbm(x * 0.02, z * 0.02, 3) * 0.8); });
  const plan = createPlan(field, track);
  for (const g of VINEYARDS) control.fill(3, (x, z, v) => Math.max(v, x > g.x0 && x < g.x1 && z > g.z0 && z < g.z1 && plan.free(x, z, 1) ? 1 : 0));
  control.fill(2, (x, z, v) => Math.max(v, (control.at(x, z, 3) > 0.8 ? 0.75 : 0)));
  for (const [cx, cz, hx, hz, , kind] of FIELDS) { const R = Math.hypot(hx, hz), C = 2.25; for (let z = cz - R; z < cz + R; z += C) for (let x = cx - R; x < cx + R; x += C) { const e = fbm(x * 0.05, z * 0.05, 2) * 7, f = plan.field(x, z, e - 3); if (!f || !plan.free(x, z, 1) || plan.steep(x, z, 4) > 0.42 || plan.vineyard(x, z, 2) || plan.grove(x, z, 2)) continue; if (kind === 0) control.splat(x, z, 2.4, 2, 0.95); else control.splat(x, z, 2.4, 3, kind === 1 ? 0.3 : 0.5); } }
  for (const r of plan.roads) for (const p of r.pts) if (p.ok) control.splat(p.x, p.z, r.w + 2.2, 2, 1);
  for (const f of plan.farms) control.splat(f.x, f.z, 17, 2, 0.8);
  const flora = T('flora', () => createFlora(ctx, field, plan, control)), masonry = T('trim', () => createTrim(quality.textures >= 1024 ? 2048 : 1024));
  const town = T('town', () => createTown(ctx, field, plan, flora, masonry)), harbour = T('harbour', () => createHarbour(ctx, field, masonry)), props = T('props', () => createProps(ctx, field, plan, masonry)); for (const [x, z] of harbour.planters) flora.put('oleander', x, z, 0.6, { y: 2.85 }); flora.finish();
  const terrain = T('terrain', () => createTerrain(ctx, field, control, tex)), sea = T('sea', () => createSea(ctx, field, tex));
  const world = { ready: null, root, field, plan, flora, terrain, log, update(dt, time, views) { sea.update(time); flora.update(dt, time, views); harbour.update(dt, time, views); props.update(dt, time, views); } };
  if (new URLSearchParams(location.search).has('manual')) console.log('[world]', log.join(', '), 'terrain tris', terrain.tris, 'plants', flora.total, 'houses', town.houses, 'tris town/harbour/walls', town.tris, harbour.tris, props.tris);
  window.__world = world; return world;
}
