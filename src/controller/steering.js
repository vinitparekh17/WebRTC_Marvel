// Tilt maths. deviceorientation (beta, gamma) gives gravity in the device frame on every platform with one sign convention.
const R = Math.PI / 180;
/** Lean of the screen's horizontal axis below the horizon, in degrees. Positive = turned clockwise = right. `screenAngle` = screen.orientation.angle. */
export function tiltAngle(beta, gamma, screenAngle) {
  const b = beta * R, g = gamma * R, a = screenAngle * R;
  const dx = Math.cos(b) * Math.sin(g), dy = -Math.sin(b); // "down" in device coordinates
  return Math.asin(Math.max(-1, Math.min(1, dx * Math.cos(a) - dy * Math.sin(a)))) / R;
}
/** -1..1 with dead zone removed smoothly, then a mild curve that keeps the centre calm. `lock` = degrees (or fraction) for full steering. */
export function shape(v, lock, dead) {
  const n = Math.max(-1, Math.min(1, v / lock)), m = Math.abs(n); if (m <= dead) return 0;
  const u = (m - dead) / (1 - dead); return Math.sign(n) * (0.65 * u + 0.35 * u * u * u);
}
