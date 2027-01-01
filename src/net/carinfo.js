// Small derived values shared by the HUD, the phone dash and haptics.
export const REV_IDLE = 4000, REV_MAX = 13000;
export const revFraction = (car) => Math.max(0, Math.min(1, ((car.rpm || 0) - (car.rpmIdle || REV_IDLE)) / ((car.rpmMax || car.maxRpm || REV_MAX) - (car.rpmIdle || REV_IDLE))));
/** 0 none, 1 light, 2 medium, 3 heavy. */
export const damageOf = (car) => car.damageState ?? (car.damage > 0.66 ? 3 : car.damage > 0.33 ? 2 : car.damage > 0.08 ? 1 : 0);
export const stuck = (car) => (car.stuck ?? car.stuckT > 1) && !car.finished;
/** What the driver feels, for phone haptics and gamepad rumble. Levels are 0..1, `hit` and `shifts` are running 8-bit counts. Writes into `o`.
 *  slow and push are the braking and acceleration loads, scaled so that 1 is the hardest this car manages. */
export function feelOf(car, o = {}) {
  const F = car.feel, v = Math.abs(car.speed), sp = Math.min(1, v / 40); let kerb = 0, gravel = 0, grass = 0;
  for (const w of car.wheels) { if (w.contact === false) continue; if (w.surface === 'kerb') kerb++; else if (w.surface === 'gravel') gravel++; else if (w.surface === 'grass') grass++; else if (w.surface === 'runoff') grass += 0.3; }
  const wheels = (n) => (n ? (0.55 + 0.11 * n) * Math.min(1, 0.25 + sp) * (v > 1.5 ? 1 : 0) : 0);
  o.kerb = wheels(kerb); o.gravel = wheels(gravel); o.grass = wheels(grass) * 0.8;
  o.hit = F.hits & 255; o.hitLevel = F.hitStrength; o.hitSide = F.hitSide; o.scrape = v > 1 ? F.scrape : 0; o.lock = F.lockup; o.spin = F.wheelspin; o.slow = F.brakeG / 5; o.push = F.accelG / 1.6; o.shifts = F.shifts & 255; o.shiftDir = F.shiftDir;
  return o;
}
