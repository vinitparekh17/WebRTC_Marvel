// Vehicle parameters and the quasi-steady performance envelope derived from them.
// The AI builds its speed profile from envelope(), so it always matches the car it drives.
export const G = 9.81;
export const P = {
  mass: 800, cgH: 0.29, cgZ: -0.15, Ix: 950, Iy: 1050, Iz: 260, // pitch, yaw, roll
  halfW: 0.98, halfL: 2.72,
  R: 0.36, Iw: [1.1, 1.1, 1.5, 1.5], Ie: 0.022,
  k: [150e3, 150e3, 135e3, 135e3], cBump: [5200, 5200, 5000, 5000], cReb: [7600, 7600, 7200, 7200], arb: [70e3, 70e3, 32e3, 32e3], heave: [225e3, 225e3, 205e3, 205e3], // third spring: carries the downforce so the floor keeps its clearance
  stop: 0.05, stopK: 5.5e5, packer: 0.012, plank: 0.024, packerK: 9e5, // packer: bump stop on the axle as a whole, well before the plank (28 mm) would touch
  maxPen: 0.11, droop: 0.045,
  // tyres: mu at reference load, load sensitivity, slip at peak
  mu: [1.78, 1.78, 1.86, 1.86], fz0: 2000, sens: 0.043, aPk: [0.128, 0.128, 0.112, 0.112], kPk: 0.1, C: 1.42, B: 1.99,
  // aero (N per (m/s)^2)
  drag: 0.86, down: 2.40, aeroZf: 1.75, aeroZr: -1.75, aeroBal: 0.45, aeroH: 0.32,
  drsDrag: 0.72, drsRear: 0.74,
  power: 702e3, boostPower: 150e3, eff: 0.93, ersMJ: 3.0, harvestP: 170e3,
  brakeT: 15200, bias: 0.56,
  idle: 4000, shiftRpm: 11850, maxRpm: 12300, launchRpm: 9500, shiftTime: 0.045, downTime: 0.07,
  topKmh: [98, 131, 165, 201, 238, 276, 318, 372], // at maxRpm
  torqueMap: [0.5, 0.66, 0.82, 0.94, 1, 1, 1, 1],
};
P.ratio = P.topKmh.map((v) => (P.maxRpm * Math.PI / 30) / (v / 3.6 / P.R));
P.revRatio = P.ratio[0] * 1.1;
const PC = [[0, 0.02], [3000, 0.2], [4000, 0.31], [6000, 0.54], [7500, 0.72], [8500, 0.83], [9500, 0.92], [10500, 0.985], [11300, 1], [12000, 0.985], [12300, 0.95]];
const T = new Float32Array(130); // engine torque (Nm) every 100 rpm
for (let i = 1, j = 0; i < 130; i++) { const r = Math.min(12300, i * 100); while (j < PC.length - 2 && PC[j + 1][0] < r) j++; const a = PC[j], b = PC[j + 1]; T[i] = P.power * (a[1] + (b[1] - a[1]) * (r - a[0]) / (b[0] - a[0])) / (i * 100 * Math.PI / 30); }
export const engineTorque = (rpm) => { const q = Math.min(128, Math.max(1, rpm / 100)), i = q | 0; return T[i] + (T[i + 1] - T[i]) * (q - i); };
/** Normalised tyre curve: 1 at rho = 1, falling gently past the peak so slides stay catchable. */
export const tyreCurve = (r) => Math.sin(P.C * Math.atan(P.B * r));
export const muAt = (axle, fz) => P.mu[axle * 2] * Math.max(0.6, 1 - P.sens * (fz / P.fz0 - 1));

const env = { lat: 0, brake: 0, drive: 0, drag: 0 };
/** Accelerations (m/s^2) the car can sustain at speed v. vertG = vertical load multiplier contribution from banking/crests. */
export function envelope(v, extraN = 0, drs = false) {
  const D = P.down * v * v, W = P.mass * (G + extraN), N = W + D;
  const L = 3.5, fzF = W * (0.5 + P.cgZ / L) + D * P.aeroBal, fzR = N - fzF;
  // lateral: outside wheels carry about 70 % of an axle, load sensitivity costs a little
  const latAx = (f, a) => f * (0.68 * muAt(a, f * 0.68) + 0.32 * muAt(a, f * 0.32));
  env.lat = Math.min(latAx(fzF, 0) / (0.5 + P.cgZ / L), latAx(fzR, 1) / (0.5 - P.cgZ / L)) / P.mass * 0.915; // 0.915: what the full model reaches in a steady corner
  env.drag = P.drag * (drs ? P.drsDrag : 1) * v * v / P.mass;
  env.brake = Math.min(P.brakeT / P.R / P.mass * 1.02, N * muAt(0, N / 4) * 0.94 / P.mass) + env.drag;
  const trac = (fzR + P.mass * 9 * P.cgH / L) * muAt(1, fzR / 2) * 0.93, pow = P.power * P.eff * 0.965 / Math.max(v, 12);
  env.drive = Math.min(trac, pow) / P.mass - env.drag;
  return env;
}
