// Small derived values shared by the HUD, the phone dash and rumble.
export const REV_IDLE = 4000, REV_MAX = 13000;
export const revFraction = (car) => Math.max(0, Math.min(1, ((car.rpm || 0) - (car.rpmIdle || REV_IDLE)) / ((car.rpmMax || car.maxRpm || REV_MAX) - (car.rpmIdle || REV_IDLE))));
/** 0 none, 1 light, 2 medium, 3 heavy. */
export const damageOf = (car) => car.damageState ?? (car.damage > 0.66 ? 3 : car.damage > 0.33 ? 2 : car.damage > 0.08 ? 1 : 0);
export const stuck = (car) => (car.stuck ?? car.stuckT > 1) && !car.finished;
const memo = new WeakMap();
/** {level 0..1, hits: running impact count}. Safe to call several times per frame. */
export function rumbleOf(car) {
  let m = memo.get(car); if (!m) memo.set(car, (m = { level: 0, hits: 0, dmg: car.damage || 0, seen: null, vx: 0, vz: 0, t: 0 }));
  let l = 0; const sp = Math.min(1, Math.abs(car.speed) / 40);
  for (const w of car.wheels) { if (w.contact === false) continue; if (w.surface === 'kerb') l = Math.max(l, 0.55 * sp); else if (w.surface === 'gravel') l = Math.max(l, 0.8 * sp); else if (w.surface === 'grass' || w.surface === 'runoff') l = Math.max(l, (w.surface === 'grass' ? 0.5 : 0.1) * sp); if (Math.abs(w.slip) > 1) l = Math.max(l, Math.min(0.5, (Math.abs(w.slip) - 1) * 0.3)); }
  if (car.boost) l = Math.max(l, 0.12);
  const now = performance.now(), dv = Math.hypot(car.vel.x - m.vx, car.vel.z - m.vz), dt = (now - m.t) / 1000;
  if (dt > 0.02) { if (m.t && dt < 0.3 && dv / dt > 90 && now - (m.at || 0) > 250) { m.hits = (m.hits + 1) & 255; m.at = now; } m.vx = car.vel.x; m.vz = car.vel.z; m.t = now; }
  m.level = l; return m;
}
