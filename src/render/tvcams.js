// Trackside camera plan, derived from the circuit: positions just inside the barriers (so fences, stands and trees never block the lens),
// scored by line of sight over terrain, biased to the outside of corners and to low, close angles on straights.
import * as THREE from 'three';
const cache = new WeakMap();
export function getTvStations(track, sight) { // planned again once the scenery model exists
  const known = cache.get(track), full = !!sight?.ready; if (known && known.full === full) return known;
  const list = [], L = track.length, n = Math.max(8, Math.round(L / 125)), p = {}, q = {};
  const clear = (x, y, z, s) => { let score = 0; for (let d = -150; d <= 30; d += 12) { track.point(s + d, 0, q); let ok = true; for (let k = 1; k < 18 && ok; k++) { const u = k / 18; if (track.groundHeight(x + (q.x - x) * u, z + (q.z - z) * u) > y - 0.05 + (q.y + 0.12 - y) * u) ok = false; } if (ok && full) ok = sight.hidden({ x, y, z }, s + d) < 0.3; if (ok) score += full ? 1.6 : 1; } return score; };
  for (let i = 0; i < n; i++) {
    const s = (i / n) * L + 30; let best = null;
    for (const ds of full ? [-45, -30, -15, 0, 15, 30, 45] : [-20, 0, 20]) for (const side of [-1, 1]) for (const h of [1.5, 3.4, 8]) {
      const at = s + ds, wall = track.at(side > 0 ? track.wallR : track.wallL, at), curv = track.at(track.curv, at - 25), lat = side * (wall - 0.75); track.point(at, lat, p);
      const y = p.y + h, outside = curv * side > 0 ? 1 : -1; // left turn (curv > 0) has its outside on the right
      const score = clear(p.x, y, p.z, at) + Math.min(1, Math.abs(curv) * 60) * outside * 3 + [1.2, 1.6, (i % 3 === 1) * 3][[1.5, 3.4, 8].indexOf(h)] + (i % 2 ? side : -side) * 0.6;
      if (!best || score > best.score) best = { s: ((at % L) + L) % L, side, h, pos: new THREE.Vector3(p.x, y, p.z), score };
    }
    list.push(best);
  }
  if (full) for (const q of list) { q.view = []; for (let d = -170; d <= 60; d += 5) q.view.push(Math.min(sight.hidden(q.pos, q.s + d, -3), sight.hidden(q.pos, q.s + d, 3)) * 0.5 + sight.hidden(q.pos, q.s + d, 0) * 0.5); } list.full = full;
  list.sort((a, b) => a.s - b.s); cache.set(track, list); return list;
}
