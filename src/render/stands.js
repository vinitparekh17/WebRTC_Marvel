// Grandstand crowd detail, chosen again for every picture. The crowd module picks one level per block for the nearest of all cameras and a
// full-height picture; with split panes and phone pictures each view can use the level its own size and distance deserve, never a finer one.
import * as THREE from 'three';
const C = new THREE.Vector3(), PEOPLE = 1.7 * 900 / 2; // pixel height of a person in a 900-line picture = PEOPLE / (distance * tan(fov / 2))
export function createStands({ low = false }) {
  let scene = null, list = [], age = 0;
  const find = (sc) => { scene = sc; list = []; let staff = null; sc.traverse((m) => { if (m.name === 'track-staff') staff = m.material; if (m.name === 'track-crowd' && m.userData.levels?.length === 4) list.push({ m, geo: null }); }); for (const e of list) e.near = e.m.material === staff ? (low ? [0, 40, 18] : [62, 17, 11]) : (low ? [0, 70, 18] : [90, 26, 11]); };
  return {
    /** once per frame, before the first view: remember what the crowd module chose */
    begin(sc) { if (sc !== scene || (!list.length && ++age % 120 === 1)) find(sc); for (const e of list) e.geo = e.m.geometry; },
    /** part = height of this picture as a share of a full screen */
    apply(cam, part) {
      const k = PEOPLE * part / Math.tan(cam.fov * 0.00872665);
      for (const e of list) { const m = e.m; if (!m.visible || !e.geo) continue; const L = m.userData.levels, s = m.boundingSphere; if (!s) continue; C.copy(s.center).applyMatrix4(m.matrixWorld);
        const px = k / Math.max(3, C.distanceTo(cam.position) - s.radius * 0.75), n = e.near, l = low ? (px > n[1] ? 1 : px > n[2] ? 2 : 3) : px > n[0] ? 0 : px > n[1] ? 1 : px > n[2] ? 2 : 3, g = L[Math.max(l, L.indexOf(e.geo))]; if (m.geometry !== g) m.geometry = g; }
    },
    end() { for (const e of list) if (e.geo) { e.m.geometry = e.geo; e.geo = null; } },
  };
}
