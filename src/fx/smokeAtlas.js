// Bakes a 4x4 atlas of ray-marched turbulent puffs once at load.
// lightA = how lit each texel is from +x, -x, +y, -y. lightB = lit from the viewer, lit from behind, opacity, thickness.
import * as THREE from 'three';
import { rng } from '../core/noise.js';

function noise3D() { // tileable: R = smooth gradient-like fbm, G = inverted Worley billows, B = fine detail
  const S = 40, d = new Uint8Array(S * S * S * 4), rand = rng(9001);
  const layer = (f) => { const L = new Float32Array(f * f * f); for (let i = 0; i < L.length; i++) L[i] = rand(); return L; };
  const sm = (a) => a * a * (3 - 2 * a);
  const val = (L, f, x, y, z) => { const X = x * f / S, Y = y * f / S, Z = z * f / S, x0 = X | 0, y0 = Y | 0, z0 = Z | 0, a = sm(X - x0), b = sm(Y - y0), c = sm(Z - z0), x1 = (x0 + 1) % f, y1 = (y0 + 1) % f, z1 = (z0 + 1) % f, g = (i, j, k) => L[(k * f + j) * f + i];
    const l = (p, q, t) => p + (q - p) * t; return l(l(l(g(x0, y0, z0), g(x1, y0, z0), a), l(g(x0, y1, z0), g(x1, y1, z0), a), b), l(l(g(x0, y0, z1), g(x1, y0, z1), a), l(g(x0, y1, z1), g(x1, y1, z1), a), b), c); };
  const cells = (f) => { const P = new Float32Array(f * f * f * 3); for (let i = 0; i < P.length; i++) P[i] = rand(); return P; };
  const worley = (P, f, x, y, z) => { const X = x * f / S, Y = y * f / S, Z = z * f / S, x0 = X | 0, y0 = Y | 0, z0 = Z | 0; let m = 9; for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const o = ((((z0 + k + f) % f) * f + (y0 + j + f) % f) * f + (x0 + i + f) % f) * 3, a = x0 + i + P[o] - X, b = y0 + j + P[o + 1] - Y, c = z0 + k + P[o + 2] - Z, q = a * a + b * b + c * c; if (q < m) m = q; } return 1 - Math.min(1, Math.sqrt(m)); };
  const a = layer(4), b = layer(8), c = layer(16), w1 = cells(4), w2 = cells(8), e = layer(20);
  for (let z = 0, i = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++, i += 4) {
    d[i] = 255 * (val(a, 4, x, y, z) * 0.55 + val(b, 8, x, y, z) * 0.29 + val(c, 16, x, y, z) * 0.16);
    d[i + 1] = 255 * Math.min(1, worley(w1, 4, x, y, z) * 0.68 + worley(w2, 8, x, y, z) * 0.4);
    d[i + 2] = 255 * val(e, 20, x, y, z); d[i + 3] = 255;
  }
  const t = new THREE.Data3DTexture(d, S, S, S); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}

export const ATLAS_GRID = 4;
export function bakeSmokeAtlas(renderer, size) {
  const rt = new THREE.WebGLRenderTarget(size, size, { count: 2, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, type: THREE.UnsignedByteType, format: THREE.RGBAFormat, colorSpace: THREE.NoColorSpace });
  const vol = noise3D();
  const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { uVol: { value: vol } },
    vertexShader: 'in vec3 position; out vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: /* glsl */`
precision highp float; precision highp sampler3D; in vec2 vUv; layout(location=0) out vec4 oA; layout(location=1) out vec4 oB; uniform sampler3D uVol;
float seed; vec3 off, sq;
float dens(vec3 p){
  float r = length(p * sq); if (r > 1.) return 0.;
  vec3 q = p * .42 + off; vec4 lo = texture(uVol, q + (texture(uVol, q * .6).rbg - .5) * .22); float hi = texture(uVol, q * 2.7 + 3.1).g;
  float n = lo.r * .55 + lo.g * .62 + (hi - .5) * .3;
  return smoothstep(.0, .42, 1.02 - r * 1.05 + (n - .72) * 1.75) * smoothstep(1., .78, r);
}
float march(vec3 p, vec3 d){ float s = 0.; for (int i = 1; i <= 4; i++) s += dens(p + d * (float(i) - .5) * .19); return exp(-s * .19 * 3.4); }
void main(){
  vec2 g = vUv * ${ATLAS_GRID}., c = floor(g), uv = (fract(g) * 2. - 1.) * 1.04; seed = c.x + c.y * ${ATLAS_GRID}.;
  off = fract(vec3(.137, .391, .713) * (seed * 1.7 + 1.)) * 3.; sq = 1. + (fract(vec3(.61, .27, .83) * (seed + 2.3)) - .4) * .28;
  oA = vec4(0.); oB = vec4(0.); if (dot(uv, uv) > 1.) return;
  const int N = 14; float zm = sqrt(1. - dot(uv, uv)), st = 2. * zm / float(N), T = 1., W = 0., back = 0.; vec4 L = vec4(0.); float front = 0., thick = 0.;
  for (int i = 0; i < N; i++) {
    vec3 p = vec3(uv, zm - (float(i) + .5) * st); float d = dens(p); if (d < .01) continue;
    float a = 1. - exp(-d * st * 5.2), w = T * a; L += w * vec4(march(p, vec3(1,0,0)), march(p, vec3(-1,0,0)), march(p, vec3(0,1,0)), march(p, vec3(0,-1,0)));
    float Ts = pow(T, .65); front += w * Ts; back += w / max(Ts, .02); W += w; thick += d * st; T *= 1. - a;
  }
  float iw = 1. / max(W, 1e-3); back *= pow(T, .65);
  oA = sqrt(clamp(L * iw, 0., 1.)); oB = vec4(sqrt(clamp(front * iw, 0., 1.)), sqrt(clamp(back * iw, 0., 1.)), 1. - T, clamp(thick * .8, 0., 1.));
}` });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; const sc = new THREE.Scene(); sc.add(mesh); const cam = new THREE.Camera(), old = renderer.getRenderTarget(), ac = renderer.autoClear;
  renderer.setRenderTarget(rt); renderer.autoClear = true; renderer.render(sc, cam); renderer.setRenderTarget(old); renderer.autoClear = ac;
  geo.dispose(); mat.dispose(); vol.dispose();
  for (const t of rt.textures) t.anisotropy = 2;
  return rt;
}
