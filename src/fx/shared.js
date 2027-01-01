// Shared uniforms, GLSL chunks and noise textures for every particle system.
import * as THREE from 'three';
import { rng } from '../core/noise.js';

/** Uniform objects shared by reference between all FX materials. */
export function createShared(ctx) {
  const u = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-0.62, 0.42, 0.66).normalize() }, // towards the sun
    uSunCol: { value: new THREE.Color(4, 3.4, 2.6) }, // irradiance
    uSkyCol: { value: new THREE.Color(0.7, 0.9, 1.2) }, // irradiance from above
    uGndCol: { value: new THREE.Color(0.35, 0.3, 0.24) }, // irradiance from below
    uWind: { value: new THREE.Vector3(1.1, 0, -0.7) },
    uCamVel: { value: new THREE.Vector3() }, // per view, for motion streaks
    uNoise: { value: noiseTexture() },
  };
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  let lights = null, nextScan = 0;
  // Sun and ambient are derived from whatever lights the render module put in the scene.
  function sampleLights() {
    const now = performance.now();
    if (!lights || now > nextScan) { lights = []; nextScan = now + 4000; ctx.scene.traverse((o) => { if (o.isLight) lights.push(o); }); }
    let sun = ctx.gfx?.sun, amb = null;
    if (!sun) for (let i = 0; i < lights.length; i++) if (lights[i].isDirectionalLight && (!sun || lights[i].intensity > sun.intensity)) sun = lights[i];
    for (let i = 0; i < lights.length; i++) if (lights[i].isHemisphereLight || lights[i].isAmbientLight) { amb = lights[i]; break; }
    if (sun) {
      if (ctx.gfx?.sunDirection) u.uSunDir.value.copy(ctx.gfx.sunDirection).normalize();
      else { sun.getWorldPosition(tmp); sun.target.getWorldPosition(tmp2); u.uSunDir.value.subVectors(tmp, tmp2).normalize(); }
      u.uSunCol.value.copy(sun.color).multiplyScalar(sun.intensity);
    }
    const at = ctx.gfx?.atmosphere;
    if (at?.skyIrradiance) { u.uSkyCol.value.copy(at.skyIrradiance); u.uGndCol.value.copy(at.groundRadiance).multiplyScalar(Math.PI); return; } // the renderer's own solution
    const I = sun ? sun.intensity : 4;
    // image based light has no readable value here: assume a clear sky at about a fifth of the sun
    const ibl = ctx.scene.environment ? 0.2 * I * (ctx.scene.environmentIntensity ?? 1) : 0;
    u.uSkyCol.value.setRGB(0.62 * ibl, 0.8 * ibl, 1.0 * ibl); u.uGndCol.value.setRGB(0.42 * ibl, 0.36 * ibl, 0.28 * ibl);
    if (amb) {
      const s = u.uSkyCol.value, g = u.uGndCol.value, c = amb.color, k = amb.intensity, d = amb.groundColor || amb.color;
      s.r += c.r * k; s.g += c.g * k; s.b += c.b * k; g.r += d.r * k; g.g += d.g * k; g.b += d.b * k;
    }
    if (!amb && !ibl) { u.uSkyCol.value.setRGB(0.14 * I, 0.18 * I, 0.23 * I); u.uGndCol.value.setRGB(0.08 * I, 0.07 * I, 0.055 * I); }
  }
  return { u, sampleLights };
}

/** Tileable 256² RGBA value noise: four decorrelated fbm fields. */
function noiseTexture() {
  const S = 256, d = new Uint8Array(S * S * 4), rand = rng(77);
  for (let c = 0; c < 4; c++) {
    const F = new Float32Array(S * S);
    for (let o = 0, amp = 1, f = c < 2 ? 4 : 8; o < 5 && f <= 128; o++, f *= 2, amp *= 0.52) {
      const L = new Float32Array(f * f); for (let i = 0; i < L.length; i++) L[i] = rand() * 2 - 1;
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const fx = (x / S) * f, fy = (y / S) * f, x0 = fx | 0, y0 = fy | 0, x1 = (x0 + 1) % f, y1 = (y0 + 1) % f;
        let a = fx - x0, b = fy - y0; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
        F[y * S + x] += amp * ((L[y0 * f + x0] * (1 - a) + L[y0 * f + x1] * a) * (1 - b) + (L[y1 * f + x0] * (1 - a) + L[y1 * f + x1] * a) * b);
      }
    }
    let m = 0; for (let i = 0; i < F.length; i++) m = Math.max(m, Math.abs(F[i]));
    for (let i = 0; i < F.length; i++) d[i * 4 + c] = Math.round((F[i] / m * 0.5 + 0.5) * 255);
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export const GLSL_COMMON = /* glsl */`
uniform float uTime; uniform vec3 uSunDir, uSunCol, uSkyCol, uGndCol, uWind, uCamVel; uniform sampler2D uNoise;
float hash11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
vec3 hash31(float p){ vec3 q = fract(vec3(p) * vec3(.1031,.1030,.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
`;
/** Closed-form motion: linear drag plus up to four bounces on the local ground plane. Everything after birth runs on the GPU. */
export const GLSL_MOTION = /* glsl */`
// plane = (height at spawn, dh/dx, dh/dz). Returns world position; rest = 1 once the particle has settled.
vec3 fxBounce(vec3 p, vec3 v, float t, vec3 plane, float k, float g, float e, out float rest){
  float q = (1. - exp(-k * t)) / k; vec2 d = v.xz * q;
  float h = max(p.y - plane.x, 0.), vy = v.y - dot(plane.yz, v.xz), t1 = (vy + sqrt(vy * vy + 2. * g * h)) / g; rest = 0.;
  for (int i = 0; i < 4; i++) { if (t <= t1) break; t -= t1; vy = sqrt(vy * vy + 2. * g * h) * e; h = 0.; t1 = 2. * vy / g; if (i == 3) rest = 1.; }
  if (t > t1) { h = 0.; rest = 1.; } else h += vy * t - .5 * g * t * t;
  return vec3(p.x + d.x, plane.x + dot(plane.yz, d) + h, p.z + d.y);
}
// Falling with air drag to terminal velocity, clamped to the ground.
vec3 fxFall(vec3 p, vec3 v, float t, vec3 plane, float k, float g, vec3 wind, out float rest){
  float q = (1. - exp(-k * t)) / k; vec3 a = wind - vec3(0., g / k, 0.), r = p + a * t + (v - a) * q;
  float y = plane.x + dot(plane.yz, r.xz - p.xz) + .012; rest = step(r.y, y); r.y = max(r.y, y); return r;
}
`;
export const VERT_PARS = /* glsl */`
#include <common>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
`;
export const FRAG_PARS = /* glsl */`
#include <common>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
`;
/** Fog, tone mapping and colour space through the engine's own chunks so any override by render/ applies here as well. */
export const FRAG_END = /* glsl */`
#include <fog_fragment>
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;
export function fxMaterial(shared, { uniforms = {}, vertexShader, fragmentShader, ...rest }) {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: true, vertexShader, fragmentShader, ...rest,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...shared.u, ...uniforms } });
  return m;
}

/** Ring buffer of interleaved per-instance (or per-vertex-group) records with ranged uploads and no per-frame garbage. */
export class Ring {
  constructor(capacity, stride, { copies = 1, instanced = true } = {}) {
    this.n = capacity; this.stride = stride; this.rec = stride * copies; this.head = 0; this.used = 0; this.lo = -1; this.count = 0; this.dead = 0;
    this.data = new Float32Array(capacity * this.rec);
    this.buffer = instanced ? new THREE.InstancedInterleavedBuffer(this.data, stride) : new THREE.InterleavedBuffer(this.data, stride);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    this.r0 = { start: 0, count: 0 }; this.r1 = { start: 0, count: 0 };
  }
  attr(size, offset) { return new THREE.InterleavedBufferAttribute(this.buffer, size, offset); }
  /** Claims the next record and returns its offset in `data`. */
  next(until) { const i = this.head; if (this.lo < 0) this.lo = i; this.count++; this.head = (i + 1) % this.n; if (this.used < this.n) this.used++; if (until > this.dead) this.dead = until; return i * this.rec; }
  touch(i) { if (this.lo < 0) { this.lo = i; this.count = 1; } }
  flush() {
    if (this.lo < 0) return;
    const b = this.buffer, c = Math.min(this.count, this.n), a = Math.min(c, this.n - this.lo); b.updateRanges.length = 0;
    this.r0.start = this.lo * this.rec; this.r0.count = a * this.rec; b.updateRanges.push(this.r0);
    if (c > a) { this.r1.start = 0; this.r1.count = (c - a) * this.rec; b.updateRanges.push(this.r1); }
    b.needsUpdate = true; this.lo = -1; this.count = 0;
  }
  clear() { this.data.fill(0); this.head = this.used = 0; this.lo = -1; this.count = 0; this.dead = 0; this.buffer.updateRanges.length = 0; this.buffer.needsUpdate = true; }
}
export const finishMesh = (mesh, scene, order, name) => { mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = false; mesh.renderOrder = order; mesh.name = 'fx-' + name; mesh.matrixAutoUpdate = false; mesh.raycast = () => {}; scene.add(mesh); return mesh; };
