// Circuit outline from track geometry. Main straight along the bottom, sea to the south.
export function trackShape(track, w, h, pad = 8) {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, lo = 1e9, hi = -1e9, turns = 0, dir = 0;
  for (let i = 0; i < track.N; i++) { x0 = Math.min(x0, track.x[i]); x1 = Math.max(x1, track.x[i]); z0 = Math.min(z0, track.z[i]); z1 = Math.max(z1, track.z[i]); lo = Math.min(lo, track.y[i]); hi = Math.max(hi, track.y[i]); const c = track.curv[i], d = Math.abs(c) > 0.006 ? Math.sign(c) : 0; if (d && d !== dir) turns++; dir = d; }
  const k = Math.min((w - pad * 2) / (x1 - x0), (h - pad * 2) / (z1 - z0)), ox = (w - (x1 - x0) * k) / 2 - x0 * k, oz = (h - (z1 - z0) * k) / 2 - z0 * k;
  return { k, X: (x) => x * k + ox, Y: (z) => z * k + oz, turns, climb: hi - lo, w, h };
}
export function trackPath(track, s, step = 3) { let d = ''; for (let i = 0; i < track.N; i += step) d += `${i ? 'L' : 'M'}${s.X(track.x[i]).toFixed(1)} ${s.Y(track.z[i]).toFixed(1)}`; return d + 'Z'; }
export function trackSvg(track, w = 400, h = 210, cls = '') {
  const s = trackShape(track, w, h, 10), i = 0, x = s.X(track.x[i]), y = s.Y(track.z[i]);
  return `<svg class="track ${cls}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path class="base" pathLength="1" d="${trackPath(track, s)}"/><path class="prog" pathLength="1" d="${trackPath(track, s)}"/><path class="line" d="M${x} ${y - 8}V${y + 8}"/></svg>`;
}
