// Solid bits: gravel, soil, carbon splinters, grass blades, confetti, leaves. Two instanced meshes, lit, closed-form motion with bounces.
import * as THREE from 'three';
import { GLSL_COMMON, GLSL_MOTION, VERT_PARS, FRAG_PARS, FRAG_END, Ring, fxMaterial, finishMesh } from './shared.js';

export const FLAKE = { grass: 0, carbon: 1, confetti: 2, leaf: 3, rubber: 4 };
const VERT = VERT_PARS + GLSL_COMMON + GLSL_MOTION + /* glsl */`
attribute vec4 a0, a1, a2, a3, a4; // pos,birth | vel,life | ground plane, size | albedo, aspect | kind, seed, drag, gloss
varying vec3 vN, vW, vAlb; varying vec3 vP; varying vec2 vKind; varying float vA;
mat3 rot(vec3 a, float t){ float c = cos(t), s = sin(t), i = 1. - c; return mat3(a.x*a.x*i+c, a.x*a.y*i+a.z*s, a.x*a.z*i-a.y*s, a.x*a.y*i-a.z*s, a.y*a.y*i+c, a.y*a.z*i+a.x*s, a.x*a.z*i+a.y*s, a.y*a.z*i-a.x*s, a.z*a.z*i+c); }
void main(){
  float t = uTime - a0.w, life = a1.w, kind = a4.x, rest; vec3 h = hash31(a4.y + 3.7), h2 = hash31(a4.y * 1.7 + 11.);
  bool alive = t >= 0. && t < life;
  #ifdef FLAKES
  bool floaty = kind > 1.5 && kind < 3.5; vec3 p;
  if (floaty) { p = fxFall(a0.xyz, a1.xyz, t, a2.xyz, a4.z, 9.8, uWind * .8, rest); float f = 1. - rest; p += f * smoothstep(0., .8, t) * vec3(sin(t * 3.1 + h.x * 30.), 0., cos(t * 2.7 + h.y * 30.)) * .35; }
  else p = fxBounce(a0.xyz, a1.xyz, t, a2.xyz, a4.z, 9.8, kind < .5 ? .12 : .38, rest);
  float spin = (kind < .5 ? 9. : floaty ? 7. : 22.) * (.6 + h.z);
  #else
  vec3 p = fxBounce(a0.xyz, a1.xyz, t, a2.xyz, a4.z, 9.8, .42, rest); float spin = 26. * (.4 + h.z);
  #endif
  float st = rest > .5 ? 1.2 * h.x : t; // settled pieces stop turning
  mat3 M = rot(normalize(h - .5 + vec3(.001)), spin * st + h2.x * 6.283) * rot(normalize(h2 - .5 + vec3(.001)), h2.y * 6.283);
  #ifdef FLAKES
  if (rest > .5) { float c = cos(h.y * 6.28), s = sin(h.y * 6.28); M = mat3(c, 0., s, 0., 1., 0., -s, 0., c) * mat3(1.,0.,0., 0.,.2,.98, 0.,-.98,.2); }
  vec3 sc = vec3(a3.w, 1., 1.) * a2.w, l = position; l.z = (kind < 1.5 && kind > .5 ? .05 : .32) * (1. - position.y * position.y) * (.5 + h.z); vec3 nn = normalize(vec3(0., .64 * position.y * (.5 + h.z), 1.));
  #else
  vec3 sc = a2.w * vec3(1., .55 + .4 * h2.z, a3.w), l = position * (1. + .35 * (hash31(dot(position, vec3(3.1, 7.7, 1.3)) + a4.y) - .5)); vec3 nn = normal / max(sc, 1e-4) * a2.w;
  #endif
  sc *= alive ? smoothstep(0., .04, life - t) * min(1., (life - t) * 3.) : 0.;
  sc *= smoothstep(.5, 4.5, distance(cameraPosition, p)) * .62 + .38; // bits that fly past the lens stay small
  vec3 wp = p + M * (l * sc); vN = normalize(M * nn); vP = position; vW = wp; vAlb = a3.rgb * (.75 + .5 * h.x); vKind = vec2(kind, a4.w); vA = a4.y;
  vec4 mvPosition = viewMatrix * vec4(wp, 1.); gl_Position = projectionMatrix * mvPosition; if (!alive) gl_Position = vec4(2., 2., 2., 1.);
  vec3 transformed = wp; vec4 worldPosition = vec4(wp, 1.);
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
}`;
const FRAG = FRAG_PARS + GLSL_COMMON + /* glsl */`
varying vec3 vN, vW, vAlb, vP; varying vec2 vKind; varying float vA;
void main(){
  #include <logdepthbuf_fragment>
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW), alb = vAlb; float trans = 0., gloss = vKind.y;
  #ifdef FLAKES
  float k = vKind.x; vec2 p = vP.xy;
  if (k < .5) { if (abs(p.x) > 1. - p.y * p.y * .9 * step(0., p.y)) discard; trans = .55; alb *= .8 + .3 * p.y; }
  else if (k < 1.5) { float e = texture2D(uNoise, p * .12 + vA).r - .5; if (max(abs(p.x), abs(p.y)) + e * 1.3 > .92) discard; vec2 w = floor((p + 1.) * 7.); alb *= .7 + .6 * mod(w.x + w.y, 2.); }
  else if (k < 2.5) { trans = .35; }
  else if (k < 3.5) { float w = (1. - p.y * p.y) * (.75 + .25 * p.y); if (abs(p.x) > w) discard; trans = .8; alb *= mix(.65, 1.1, smoothstep(.0, .12, abs(p.x))); }
  if (dot(N, V) < 0.) N = -N;
  #else
  N = normalize(cross(dFdx(vW), dFdy(vW))); if (dot(N, V) < 0.) N = -N;
  vec4 rn = texture2D(uNoise, vP.xy * .21 + vP.z * .37 + vA); N = normalize(N + normalize(vN) * .9 + (rn.rgb - .5) * 1.1); alb *= .45 + 1.1 * rn.a; // weathered, not faceted
  #endif
  float nl = dot(N, uSunDir); vec3 E = uSunCol * (max(nl, 0.) + trans * max(-nl, 0.)) + mix(uGndCol, uSkyCol, N.y * .5 + .5);
  vec3 H = normalize(V + uSunDir); float s = pow(max(dot(N, H), 0.), mix(12., 90., gloss)) * gloss * mix(.6, 4., gloss);
  gl_FragColor = vec4(alb * E * RECIPROCAL_PI + (uSunCol * s * max(nl, 0.) + uSkyCol * gloss * .05) * .3, 1.);
  ${FRAG_END}
}`;
function build(ctx, shared, base, capacity, flakes, name) {
  const ring = new Ring(capacity, 20), geo = new THREE.InstancedBufferGeometry(); geo.index = base.index; geo.setAttribute('position', base.attributes.position); if (!flakes) geo.setAttribute('normal', base.attributes.normal);
  for (let i = 0; i < 5; i++) geo.setAttribute('a' + i, ring.attr(4, i * 4)); geo.instanceCount = 0;
  const mat = fxMaterial(shared, { transparent: false, depthWrite: true, side: THREE.DoubleSide, vertexShader: VERT, fragmentShader: FRAG, defines: flakes ? { FLAKES: 1 } : {} });
  const mesh = finishMesh(new THREE.Mesh(geo, mat), ctx.scene, 0, name), d = ring.data;
  return {
    mesh,
    emit(t, px, py, pz, vx, vy, vz, life, gy, gx, gz, size, r, g, b, aspect, kind, seed, drag, gloss) {
      const o = ring.next(t + life); d[o] = px; d[o + 1] = py; d[o + 2] = pz; d[o + 3] = t; d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = life; d[o + 8] = gy; d[o + 9] = gx; d[o + 10] = gz; d[o + 11] = size;
      d[o + 12] = r; d[o + 13] = g; d[o + 14] = b; d[o + 15] = aspect; d[o + 16] = kind; d[o + 17] = seed; d[o + 18] = drag; d[o + 19] = gloss;
    },
    update(t) { ring.flush(); geo.instanceCount = ring.used; mesh.visible = ring.dead > t; }, clear() { ring.clear(); }, dispose() { geo.dispose(); mat.dispose(); mesh.removeFromParent(); },
  };
}
export const createRocks = (ctx, shared, n) => build(ctx, shared, new THREE.IcosahedronGeometry(1, 0), n, false, 'rocks');
export const createFlakes = (ctx, shared, n) => { const g = new THREE.PlaneGeometry(2, 2, 1, 4); return build(ctx, shared, g, n, true, 'flakes'); };
