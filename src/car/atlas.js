// Livery atlas layout. Units are metres on the car, so artwork is authored at true scale and never stretched.
export const AW = 5, AH = 4.5;
export const REG = {
  body: { x: 0, y: 0, w: 2.95, h: 2.9, z0: 0.6, sg: 0.93 },    // engine cover + sidepods, one flattened hide, front at left, +X (left flank) downwards
  tub: { x: 0, y: 2.95, w: 3.36, h: 1.5, z0: 2.87, sg: 0.8 },   // nose + monocoque, same convention
  fw: { x: 3, y: 0, w: 2, h: 0.94 }, rw: { x: 3, y: 0.97, w: 1.15, h: 0.85 },
  repL: { x: 4.17, y: 0.97, w: 0.4, h: 0.85 }, repR: { x: 4.59, y: 0.97, w: 0.4, h: 0.85 },
  finL: { x: 3, y: 1.85, w: 1.9, h: 0.3 }, finR: { x: 3, y: 2.17, w: 1.9, h: 0.3 },
  halo: { x: 3, y: 2.49, w: 1.98, h: 0.18 }, mirror: { x: 3, y: 2.7, w: 0.36, h: 0.22 },
  fepL: { x: 3.4, y: 2.7, w: 0.78, h: 0.34 }, fepR: { x: 4.21, y: 2.7, w: 0.78, h: 0.34 },
  helmet: { x: 3.4, y: 3.07, w: 1.56, h: 0.78 }, cover: { x: 3.4, y: 3.88, w: 0.6, h: 0.6 },
  sw0: { x: 4.06, y: 3.9, w: 0.2, h: 0.2 }, sw1: { x: 4.3, y: 3.9, w: 0.2, h: 0.2 }, sw2: { x: 4.54, y: 3.9, w: 0.2, h: 0.2 }, sw3: { x: 4.78, y: 3.9, w: 0.2, h: 0.2 },
};
export const uvIn = (o, r, x, y) => { o.u = (r.x + x) / AW; o.v = (r.y + y) / AH; };
export const uvSkin = (o, r, z, g) => uvIn(o, r, r.z0 - z, r.h / 2 + g * r.sg);
export const swatch = (k) => { const r = REG['sw' + k]; return (o) => uvIn(o, r, 0.1, 0.1); };
