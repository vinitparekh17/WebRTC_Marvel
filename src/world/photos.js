// Bakes the photographed CC0 textures into the sheets the world already uses, so they cost no extra samplers or draw calls.
import { photo } from '../core/textures.js';

/** Paint a photo into the current S x S canvas tile, levelled (slow light/dark drift removed), desaturated and matched to an average colour. */
export function photoTile(c, S, name, avg, { sat = 0.6, crop = [0, 0, 1, 1], level = 0.7, gain = 1, kind = 'diff' } = {}) {
  const im = photo(name)?.[kind]?.image; if (!im) return false; const cv = document.createElement('canvas'), W = im.width, H = im.height; cv.width = cv.height = S; const x = cv.getContext('2d', { willReadFrequently: true }), src = [crop[0] * W, crop[1] * H, (crop[2] - crop[0]) * W, (crop[3] - crop[1]) * H]; x.imageSmoothingQuality = 'high';
  const q = 10; x.drawImage(im, ...src, 0, 0, q, q); const lo = document.createElement('canvas'); lo.width = lo.height = q; lo.getContext('2d').drawImage(cv, 0, 0, q, q, 0, 0, q, q); x.drawImage(lo, 0, 0, S, S); const L = x.getImageData(0, 0, S, S).data; x.drawImage(im, ...src, 0, 0, S, S); const I = x.getImageData(0, 0, S, S), d = I.data, m = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) m[k] += d[i + k]; for (let k = 0; k < 3; k++) m[k] = m[k] / (S * S) || 1; const ml = (m[0] + m[1] + m[2]) / 3;
  for (let i = 0; i < d.length; i += 4) { const ll = (L[i] + L[i + 1] + L[i + 2]) / 3 / ml, g = (d[i] + d[i + 1] + d[i + 2]) / 3 / ml, k = (1 - level) + level / Math.max(0.25, ll); for (let e = 0; e < 3; e++) { const v = (g + (d[i + e] / m[e] - g) * sat) * k; d[i + e] = Math.min(255, Math.max(0, avg[e] * (1 + (v - 1) * gain))); } d[i + 3] = 255; }
  x.putImageData(I, 0, 0); c.drawImage(cv, 0, 0, S, S); return true;
}
/** Lay a photo's relief over what is already painted. */
export function photoOver(c, S, name, alpha) { const cv = document.createElement('canvas'); cv.width = cv.height = S; if (!photoTile(cv.getContext('2d'), S, name, [128, 128, 128], { sat: 0.25, gain: 1.15 })) return; c.save(); c.globalCompositeOperation = 'overlay'; c.globalAlpha = alpha; c.drawImage(cv, 0, 0, S, S); c.restore(); }
