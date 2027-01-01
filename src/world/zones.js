// Land use plan: perimeter road, vineyards, olive groves, farmsteads. Shared by placement, props and the terrain masks.
import * as THREE from 'three';
import { HARBOUR, TOWN } from './height.js';
import { reservedAt } from '../track/layout.js';

const spline = (p) => new THREE.CatmullRomCurve3(p.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
export const VINEYARDS = [{ x0: -575, x1: -395, z0: 130, z1: 262 }, { x0: 205, x1: 372, z0: 92, z1: 238 }, { x0: -330, x1: -205, z0: -205, z1: -95 }];
export const GROVES = [{ x0: -330, x1: -150, z0: 70, z1: 225 }, { x0: 380, x1: 520, z0: -150, z1: 30 }, { x0: -860, x1: -770, z0: 120, z1: 300 }];
// open farmland: centre, half sizes, angle, kind (0.5 = ripe wheat / stubble, 0 = ploughed earth, 1 = hay meadow)
export const FIELDS = [[-60, 190, 62, 40, 0.15, 0.5], [60, 215, 48, 34, -0.1, 0], [-40, 20, 46, 34, 0.5, 1], [470, 150, 44, 38, 0.2, 0.5], [500, -230, 52, 28, 0.4, 0.5], [-130, -250, 40, 32, 0.1, 1], [-290, -290, 50, 30, -0.3, 0.5], [-520, -330, 66, 44, 0.7, 0.5], [-600, -420, 52, 40, 0.7, 0], [-660, 210, 34, 44, 0.1, 0.5], [60, -450, 78, 46, 0.2, 0.5], [190, -430, 46, 44, 0.2, 1], [-120, -560, 70, 48, -0.2, 0.5], [380, -500, 80, 50, 0.15, 0.5], [330, -610, 66, 44, 0.15, 0], [830, -60, 54, 70, 0.1, 0.5], [860, -220, 60, 56, -0.1, 1], [-860, -60, 60, 50, 0.3, 0.5], [-930, 90, 46, 50, 0.3, 0], [700, -460, 74, 50, 0.6, 0.5], [-330, -620, 82, 50, 0.1, 0], [-760, -420, 60, 50, 0.5, 0.5]];
export const FARMS = [[-10, 250, 0.1], [520, 95, 0.3], [-210, -520, 0.4], [250, -520, -0.2], [800, -140, 1.3], [-690, -350, 0.8], [-930, 20, 0.2], [620, -500, 0.5], [-250, 20, 0.4], [430, 130, 0.1], [-640, -90, 0.9], [120, -330, 0.2], [-300, -455, -0.3], [745, -120, 1.4], [-860, 60, 1.2], [560, -420, 0.5], [-90, 90, 0.1], [90, -190, 0.6]];
export function createPlan(field, track) {
  const roads = [
    { c: spline([[812, 330], [772, 250], [742, 130], [738, 10], [716, -110], [716, -240], [610, -352], [440, -392], [240, -352], [90, -372], [-40, -402], [-200, -462], [-430, -402], [-520, -260], [-470, -130], [-560, -40], [-740, -30], [-842, 60], [-800, 220], [-738, 372]]), w: 3.1 },
    { c: spline([[-470, -130], [-640, -170], [-860, -220], [-1020, -330]]), w: 2.4 }, { c: spline([[-820, 130], [-960, 200], [-1150, 230]]), w: 2.4 },
    { c: spline([[-440, 100], [-300, 60], [-200, 40], [-90, 105], [60, 130], [190, 170], [290, 82], [400, 80], [470, 160], [520, 210]]), w: 2.0 },
    { c: spline([[90, -372], [130, -500], [60, -620], [140, -780]]), w: 2.2 }, { c: spline([[440, -392], [500, -520], [440, -640], [560, -800]]), w: 2.2 }, { c: spline([[-430, -402], [-440, -540], [-560, -640], [-600, -800]]), w: 2.2 }, { c: spline([[716, -240], [860, -300], [1000, -280], [1130, -340]]), w: 2.2 },
  ];
  const cell = 16, grid = new Set();
  for (const r of roads) { const L = r.c.getLength(); r.L = L; r.pts = []; const n = Math.round(L / 4); for (let i = 0; i <= n; i++) { const p = r.c.getPointAt(i / n), t = r.c.getTangentAt(i / n); r.pts.push({ x: p.x, z: p.z, tx: t.x, tz: t.z, ok: !reservedAt(track, p.x, p.z, 5) && field.beyond(p.x, p.z) > 6 }); } for (const p of r.pts) if (p.ok) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) grid.add(`${Math.floor(p.x / cell) + a},${Math.floor(p.z / cell) + b}`); }
  const roadDist = (x, z) => { if (!grid.has(`${Math.floor(x / cell)},${Math.floor(z / cell)}`)) return 99; let d = 99; for (const r of roads) for (const p of r.pts) { const q = Math.hypot(p.x - x, p.z - z); if (q < d) d = q; } return d; };
  // trackside structures (pit complex, stands, fences, bridge legs) on a lazily filled 1.5 m raster: true = nothing may grow or stand here
  const RC = 1.5, RW = 1200, RH = 660, rx0 = -900, rz0 = -520, ras = new Uint8Array(RW * RH);
  const reserved = (x, z) => { if (field.beyond(x, z) > 72) return false; const i = Math.floor((x - rx0) / RC), j = Math.floor((z - rz0) / RC); if (i < 0 || j < 0 || i >= RW || j >= RH) return false; const k = j * RW + i; if (!ras[k]) ras[k] = reservedAt(track, rx0 + (i + 0.5) * RC, rz0 + (j + 0.5) * RC, 3) ? 2 : 1; return ras[k] === 2; };
  const inBox = (list, x, z, m = 0) => list.find((b) => x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m), farms = [];
  for (const [x, z, a] of FARMS) { const f = field.beyond(x, z); if (f > 26 && !reservedAt(track, x, z, 20)) farms.push({ x, z, a }); }
  const field_ = (x, z, m = 0) => FIELDS.find(([cx, cz, hx, hz, a]) => { const dx = x - cx, dz = z - cz, c = Math.cos(a), s = Math.sin(a), u = Math.abs(dx * c - dz * s), v = Math.abs(dx * s + dz * c); return u < hx + m && v < hz + m; });
  const steep = (x, z, e = 3) => Math.hypot(field.height(x + e, z) - field.height(x - e, z), field.height(x, z + e) - field.height(x, z - e)) / (2 * e);
  const free = (x, z, m = 4) => { const f = field.beyond(x, z); return f > 4.6 + m * 0.3 && (f > 60 || !reservedAt(track, x, z, m)) && roadDist(x, z) > 4 + m * 0.4 && !farms.some((q) => Math.hypot(q.x - x, q.z - z) < 13 + m) && Math.hypot(x - TOWN.x, z - TOWN.z) > TOWN.r * 0.78 && !(z > 352 && x > HARBOUR.x0 - 30 && x < HARBOUR.x1 + 60); };
  return { field: field_, reserved, roads, roadDist, farms, vineyard: (x, z, m) => inBox(VINEYARDS, x, z, m), grove: (x, z, m) => inBox(GROVES, x, z, m), steep, free };
}
