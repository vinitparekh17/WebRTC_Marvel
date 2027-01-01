// Motion steering: gravity gives the absolute angle, the gyroscope the instant response, and a complementary filter joins them.
// Browsers disagree on the sign of the accelerometer and on which gyroscope axis is called alpha, so both are worked out from the data.
const RAD = Math.PI / 180, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
/** Which way is down, in the phone's own axes (x right, y to the top, z out of the screen), from deviceorientation angles in degrees. */
export const downFrom = (beta, gamma) => { const b = beta * RAD, g = gamma * RAD; return [Math.cos(b) * Math.sin(g), -Math.sin(b), -Math.cos(b) * Math.cos(g)]; };
/** How far the phone is turned like a wheel, in degrees, clockwise positive. Works upright and lying back: only the share of `down` across the screen counts.
 *  `angle` is how far the picture is turned on the phone: screen.orientation.angle, plus our own rotation. */
export function wheelAngle(d, angle) { const a = angle * RAD, c = Math.cos(a), s = Math.sin(a), across = d[0] * c - d[1] * s, along = d[0] * s + d[1] * c; return Math.atan2(across, Math.hypot(along, 0.5 * d[2])) / RAD; }
/** -1..1. `lock` is the angle (or share of the pad) for full steering, `dead` a share of it, `curve` 0 (straight) .. 1 (calm centre). */
export function shape(v, lock, dead = 0, curve = 0.35) { const n = clamp(v / lock, -1, 1), m = Math.abs(n); if (m <= dead) return 0; const u = (m - dead) / (1 - dead); return Math.sign(n) * ((1 - curve) * u + curve * u * u * u); }

const AXES = [[0, 1, 2], [1, 2, 0]]; // where x, y, z sit in (alpha, beta, gamma): as MDN and browsers have it now, and as older ones had it
/** Feed it samples, read `down` and `source`. Times in ms, acceleration including gravity in m/s2, rotation rate in degrees per second. */
export function createFusion() {
  const S = { down: null, source: '', sign: 0, axes: 0, trust: 1, rate: 0 }; let last = 0, age = 0, seen = null, seenT = 0, votes = 0; const fit = AXES.map(() => ({ xy: 0, xx: 0, yy: 0, n: 0 }));
  const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((c) => c / l); }, turn = (d, w) => [d[1] * w[2] - d[2] * w[1], d[2] * w[0] - d[0] * w[2], d[0] * w[1] - d[1] * w[0]]; // d x w: a fixed direction seen from a turning phone
  S.orientation = (beta, gamma, t) => { seen = downFrom(beta, gamma); seenT = t; if (S.source === 'fused' && t - last < 300) return; if (S.source !== 'motion' || t - last > 300) { S.down = seen; S.source = 'orientation'; } };
  S.motion = (acc, rate, t) => {
    if (!acc || acc.some((v) => !Number.isFinite(v))) return; const size = Math.hypot(...acc); if (size < 2) return;
    if (seen && t - seenT < 200) { const a = norm(acc), dot = -(a[0] * seen[0] + a[1] * seen[1] + a[2] * seen[2]); if (Math.abs(dot) > 0.6) votes = clamp(votes + Math.sign(dot), -12, 12); if (Math.abs(votes) > 5) S.sign = Math.sign(votes); }
    const sg = S.sign || S.guess || 1, obs = norm(acc.map((v) => -v * sg)), dt = (t - last) / 1000, gyro = rate && rate.every(Number.isFinite), flipped = S.down && obs[0] * S.down[0] + obs[1] * S.down[1] + obs[2] * S.down[2] < -0.5;
    if (!S.down || dt > 0.3 || dt <= 0 || flipped) { S.down = obs; last = t; age = 0; S.prev = obs; return; } last = t; age += dt;
    let w = null; if (gyro) {
      const r = rate.map((v) => v * RAD), fast = Math.hypot(...r) > 0.35, o = obs.map((v, i) => (v - S.prev[i]) / dt), keep = Math.exp(-dt / 2);
      if (fast) { fit.forEach((f, k) => { const p = turn(obs, AXES[k].map((i) => r[i])); f.xy = f.xy * keep + p[0] * o[0] + p[1] * o[1] + p[2] * o[2]; f.xx = f.xx * keep + p[0] ** 2 + p[1] ** 2 + p[2] ** 2; f.yy = f.yy * keep + o[0] ** 2 + o[1] ** 2 + o[2] ** 2; f.n++; }); const q = fit.map((f) => f.xy / Math.sqrt(f.xx * f.yy || 1)); if (fit[0].n > 20) { if (q[1 - S.axes] > q[S.axes] + 0.12) S.axes = 1 - S.axes; S.trust = q[S.axes] < -0.25 ? 0 : 1; } }
      if (S.trust) w = AXES[S.axes].map((i) => r[i]);
    }
    S.prev = obs; const shake = Math.abs(size / 9.81 - 1), tau = (w ? 0.5 : 0.035) * (1 + 7 * shake), k = age < 0.25 ? 0.4 : 1 - Math.exp(-dt / tau), n = w ? Math.min(12, Math.ceil((Math.hypot(...w) * dt) / 0.06)) : 0; let d = S.down; for (let j = 0; j < n; j++) { const m = turn(d, w); d = norm(d.map((v, i) => v + (m[i] * dt) / n)); } // small steps keep quick flicks exact
    S.down = norm(d.map((q, i) => q + (obs[i] - q) * k)); S.source = w ? 'fused' : 'motion';
  };
  return S;
}
/** Takes out hand tremor while still, and gets out of the way in a turn (a one-euro filter). Input in degrees. */
export function createSmoother(still = 3.2, quick = 0.16) { let y = null, v = 0, t0 = 0; return (x, t) => { const dt = (t - t0) / 1000; t0 = t; if (y === null || dt > 0.3) { v = 0; return (y = x); } if (dt <= 0) return y; const a = (fc) => 1 / (1 + 1 / (2 * Math.PI * fc * dt)); v += ((x - y) / dt - v) * a(2.5); y += (x - y) * a(still + quick * Math.abs(v)); return y; }; }

export const REASON = {
  insecure: 'Motion sensors need the secure address. Scan the code marked Secure on the PC. Steering is by touch for now.',
  absent: 'This browser has no motion sensors. Steering is by touch.',
  denied: 'Motion access was declined, so steering is by touch. To be asked again, close this tab and scan the code again.',
  silent: 'No motion data arrived, so steering is by touch. Motion sensors may be switched off in the browser\u2019s site settings.',
};
/** The browser side. state: off, asking, on, or one of REASON. */
export function createMotion({ angle, onChange }) {
  const F = createFusion(), smooth = createSmoother(), has = (k) => typeof window[k] !== 'undefined'; F.guess = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? -1 : 1;
  const M = { state: 'off', wheel: 0, fusion: F, get source() { return F.source; }, get down() { return F.down; }, get ready() { return M.state === 'on' && performance.now() - seen < 600; }, history: [] }; let seen = -1e9, bound = false, timer = 0, late = null;
  M.possible = window.isSecureContext && (has('DeviceMotionEvent') || has('DeviceOrientationEvent')); const set = (s) => { if (M.state !== s) { M.state = s; onChange(s); } };
  const now = () => performance.now(), got = () => { if (!F.down) return; const t = (seen = now()); M.wheel = smooth(wheelAngle(F.down, angle()), t); M.history.push([t, M.wheel]); while (M.history[0][0] < t - 800) M.history.shift(); late?.(); if (M.state === 'silent') set('on'); };
  const onMotion = (e) => { const a = e.accelerationIncludingGravity, r = e.rotationRate; if (!a || a.x === null) return; F.motion([a.x, a.y, a.z], r && r.alpha !== null ? [r.alpha, r.beta, r.gamma] : null, now()); got(); };
  const onOrient = (e) => { if (e.beta === null || e.gamma === null) return; F.orientation(e.beta, e.gamma, now()); if (F.source === 'orientation') got(); };
  /** Must be called straight from a tap: iPhones only show their question then. Resolves to the new state. */
  M.enable = async () => {
    if (M.state === 'on') return 'on'; if (!window.isSecureContext) { set('insecure'); return M.state; } if (!M.possible) { set('absent'); return M.state; }
    const ask = [window.DeviceMotionEvent, window.DeviceOrientationEvent].filter((C) => C?.requestPermission).map((C) => C.requestPermission().catch(() => 'denied')); if (ask.length) { set('asking'); const said = await Promise.all(ask); if (said.includes('denied') && !said.includes('granted')) { set('denied'); return M.state; } }
    if (!bound) { bound = true; addEventListener('devicemotion', onMotion); addEventListener('deviceorientation', onOrient); }
    if (now() - seen > 600) { await new Promise((ok) => { late = ok; clearTimeout(timer); timer = setTimeout(ok, 1500); }); late = null; } set(now() - seen < 1600 ? 'on' : 'silent'); return M.state;
  };
  /** Start early where no question will be asked. */
  M.early = async () => { if (!M.possible) return; const free = ![window.DeviceMotionEvent, window.DeviceOrientationEvent].some((C) => C?.requestPermission); if (free || (await navigator.permissions?.query({ name: 'accelerometer' }).catch(() => null))?.state === 'granted') M.enable(); };
  /** The angle held over the last half second, or null if the phone was moving. */
  M.steady = (ms = 500, range = 9) => { const t = now(), l = M.history.filter((h) => t - h[0] < ms).map((h) => h[1]); if (l.length < 4) return null; const a = Math.min(...l), b = Math.max(...l); return b - a > range ? null : l.reduce((p, q) => p + q, 0) / l.length; };
  return M;
}
