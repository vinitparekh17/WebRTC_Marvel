// Offline-quality single scattering + isotropic multiple scattering, evaluated once on the CPU at start-up (~60 ms).
// Everything that has to agree on colour (sky dome, sun light, haze on geometry, IBL) reads from this one solution.
import * as THREE from 'three';

export const SUN_DIR = new THREE.Vector3(-0.85, 0.44, 0.3).normalize();
export const SUN_E = 13; // solar irradiance above the atmosphere in scene units; exposure is ~1 with this
const Rg = 6360e3, Rt = 6440e3, HR = 8000, HM = 1200, G = 0.78;
const bR = [5.802e-6, 13.558e-6, 33.1e-6], bM = 9.5e-6, bMa = 1.0e-6, bO = [0.65e-6, 1.881e-6, 0.085e-6]; // Mie raised for coastal haze
const GROUND = [0.1, 0.095, 0.07];

const hitSphere = (oy, dy, R) => { // ray from (0,oy,0): distance to sphere radius R (positive root) or -1
  const b = oy * dy, c = oy * oy - R * R, d = b * b - c; if (d < 0) return -1; const s = Math.sqrt(d), n = -b - s, f = -b + s; return n > 0 ? n : f > 0 ? f : -1;
};
function transmittanceTo(r, mu, out) { // from radius r along zenith cosine mu to space
  if (hitSphere(r, mu, Rg) > 0) { out[0] = out[1] = out[2] = 0; return out; }
  const L = hitSphere(r, mu, Rt), n = 10; let dr = 0, dm = 0, dz = 0;
  for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, t0 = a * a * L, t1 = b * b * L, t = (t0 + t1) / 2, ds = t1 - t0, h = Math.sqrt(r * r + t * t + 2 * r * t * mu) - Rg; dr += Math.exp(-h / HR) * ds; dm += Math.exp(-h / HM) * ds; dz += Math.max(0, 1 - Math.abs(h - 25e3) / 15e3) * ds; }
  for (let c = 0; c < 3; c++) out[c] = Math.exp(-(bR[c] * dr + (bM + bMa) * dm + bO[c] * dz)); return out;
}
/** Sky radiance for a view direction (dx,dy,dz), without the sun disc. */
export function skyRadiance(dx, dy, dz, out = [0, 0, 0], S = SUN_DIR) {
  const r0 = Rg + 60; let L = hitSphere(r0, dy, Rg); const ground = L > 0; if (!ground) L = hitSphere(r0, dy, Rt);
  const nu = dx * S.x + dy * S.y + dz * S.z, pR = (3 / (16 * Math.PI)) * (1 + nu * nu), g2 = G * G, pM = (3 / (8 * Math.PI)) * ((1 - g2) * (1 + nu * nu)) / ((2 + g2) * Math.pow(1 + g2 - 2 * G * nu, 1.5));
  const od = [0, 0, 0], T = [0, 0, 0], n = 28; out[0] = out[1] = out[2] = 0;
  for (let i = 0; i < n; i++) {
    const a = i / n, b = (i + 1) / n, t0 = a * a * L, t1 = b * b * L, t = (t0 + t1) / 2, ds = t1 - t0, x = dx * t, y = r0 + dy * t, z = dz * t, r = Math.hypot(x, y, z), h = r - Rg, mu = (x * S.x + y * S.y + z * S.z) / r;
    const eR = Math.exp(-h / HR), eM = Math.exp(-h / HM), eO = Math.max(0, 1 - Math.abs(h - 25e3) / 15e3); transmittanceTo(r, mu, T);
    for (let c = 0; c < 3; c++) {
      const sR = bR[c] * eR, sM = bM * eM, ext = sR + (bM + bMa) * eM + bO[c] * eO, step = ext * ds, tr = Math.exp(-od[c]), seg = (1 - Math.exp(-step)) / Math.max(ext, 1e-12);
      out[c] += tr * seg * SUN_E * (T[c] * (sR * pR + sM * pM) + (sR + sM) * 0.062 * (0.35 + 0.65 * T[c])); od[c] += step;
    }
  }
  return out;
}
export function createAtmosphere() {
  const T = transmittanceTo(Rg + 60, SUN_DIR.y, [0, 0, 0]), sunIrradiance = new THREE.Color(T[0] * SUN_E * 1.06, T[1] * SUN_E * 0.99, T[2] * SUN_E * 0.84) /* slightly warmer than physical: art direction */;
  // LUT: u = azimuth from the sun 0..pi (squared spacing, dense at the sun), v = sqrt-warped elevation -90..90
  const W = 48, H = 96, data = new Uint16Array(W * H * 4), o = [0, 0, 0], sa = Math.atan2(SUN_DIR.x, SUN_DIR.z), hz = [];
  let up = [0, 0, 0];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const q = (j / (H - 1)) * 2 - 1, el = Math.max(0.004, q * Math.abs(q) * Math.PI / 2), az = sa + (i / (W - 1)) ** 2 * Math.PI, ce = Math.cos(el);
    skyRadiance(Math.sin(az) * ce, Math.sin(el), Math.cos(az) * ce, o);
    const k = (j * W + i) * 4; for (let c = 0; c < 3; c++) data[k + c] = THREE.DataUtils.toHalfFloat(o[c]); data[k + 3] = THREE.DataUtils.toHalfFloat(1);
    if (q > 0) { const w = Math.sin(el) * ce * (2 * q / (H - 1)) * Math.PI * ((2 * i + 1) / (W * W)) * Math.PI * 2; for (let c = 0; c < 3; c++) up[c] += o[c] * w; }
  }
  const lut = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType); lut.minFilter = lut.magFilter = THREE.LinearFilter; lut.needsUpdate = true;
  // Horizon haze as a function of the horizontal angle to the sun: least squares on {1, m^2, m^12}, m = 0.5 + 0.5cos
  const n = 40, basis = (m) => [1, m * m, m ** 12], A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], B = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < n; i++) { const d = ((i + 0.5) / n) * Math.PI, az = sa + d, e = 0.022, f = basis(0.5 + 0.5 * Math.cos(d)); skyRadiance(Math.sin(az), e, Math.cos(az), o); for (let a = 0; a < 3; a++) { for (let b = 0; b < 3; b++) A[a][b] += f[a] * f[b]; for (let c = 0; c < 3; c++) B[a][c] += f[a] * o[c]; } }
  const M = new THREE.Matrix3().set(...A.flat()).invert(), fit = [0, 1, 2].map((a) => [0, 1, 2].map((c) => { const e = M.elements; return e[a] * B[0][c] + e[a + 3] * B[1][c] + e[a + 6] * B[2][c]; }));
  const groundRadiance = new THREE.Color(...[0, 1, 2].map((c) => GROUND[c] * (T[c] * SUN_E * SUN_DIR.y * 0.8 + up[c]) / Math.PI));
  return { lut, sunIrradiance, skyIrradiance: new THREE.Color(...up), groundRadiance, hazeFit: fit, sunAzimuth: sa };
}
