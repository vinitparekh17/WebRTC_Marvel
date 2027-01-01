// Incandescent sparks: camera-facing streaks stretched along the real motion over the shutter time, bouncing, cooling, HDR and additive.
import * as THREE from 'three';
import { GLSL_COMMON, GLSL_MOTION, VERT_PARS, Ring, fxMaterial, finishMesh } from './shared.js';

export function createSparks(ctx, shared, capacity) {
  const ring = new Ring(capacity, 16), geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
  for (let i = 0; i < 4; i++) geo.setAttribute('a' + i, ring.attr(4, i * 4)); geo.instanceCount = 0;
  const mat = fxMaterial(shared, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, side: THREE.DoubleSide,
    vertexShader: VERT_PARS + GLSL_COMMON + GLSL_MOTION + /* glsl */`
attribute vec4 a0, a1, a2, a3; // pos,birth | vel,life | ground plane, width | heat, seed, kind (0 streak, 1 glow), intensity
varying vec2 vUv; varying vec3 vCol; varying float vKind;
vec3 blackbody(float T){ // T 0..1 ~ 900..3200 K, relative radiance
  return vec3(1., .055 + .62 * pow(T, 1.35), .004 + .34 * pow(T, 3.2)) * (.06 + 1.6 * T * T * T);
}
void main(){
  float t = uTime - a0.w, life = a1.w, u = t / life, seed = a3.y, k = 1.1 + hash11(seed) * 2.2, rest;
  vUv = position.xy; vKind = a3.z; vec3 wp;
  if (a3.z > .5) { // soft bloom card hugging the ground under a burst
    vec3 p = a0.xyz + a1.xyz * t; vec3 R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), U = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vUv.y = position.y * 2. - 1.; wp = p + (R * vUv.x + U * vUv.y) * a2.w; vCol = blackbody(a3.x) * a3.w * (1. - u) * (1. - u);
  } else {
    float sh = min(t, 1. / 55.); // shutter
    vec3 h = fxBounce(a0.xyz, a1.xyz, t, a2.xyz, k, 9.8, .5, rest), b = fxBounce(a0.xyz, a1.xyz, t - sh, a2.xyz, k, 9.8, .5, rest);
    h.y += .012; b.y += .012; vec3 d = h - b, V = cameraPosition - mix(h, b, .5); float dist = length(V), len = length(d); d = len > 1e-4 ? d / len : vec3(0., 1., 0.);
    float w = a2.w * (1. - u * .5), px = dist * .00085 ; // never thinner than about a pixel: widen and dim instead
    float dim = min(1., w / px); w = max(w, px); vec3 s = normalize(cross(d, V / dist)); wp = mix(b, h, position.y) + s * position.x * w + d * (position.y * 2. - 1.) * w;
    float T = a3.x * exp(-u * 1.5) , fl = .7 + .6 * hash11(floor(uTime * 90.) + seed * 7.);
    // energy is spread over the streak length
    vCol = blackbody(T) * a3.w * fl * dim * mix(1., .35, smoothstep(.05, 1.2, len)) * smoothstep(1., .82, u);
  }
  vec4 mvPosition = viewMatrix * vec4(wp, 1.); gl_Position = projectionMatrix * mvPosition; if (t < 0. || u >= 1.) gl_Position = vec4(2., 2., 2., 1.);
  vCol *= exp(-length(mvPosition.xyz) * .0016);
  #include <logdepthbuf_vertex>
}`,
    fragmentShader: /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec2 vUv; varying vec3 vCol; varying float vKind;
void main(){
  #include <logdepthbuf_fragment>
  float m; if (vKind > .5) { float r = dot(vUv, vUv); if (r > 1.) discard; m = (1. - r) * (1. - r); m *= m; }
  else { float x = 1. - vUv.x * vUv.x; m = x * x * smoothstep(0., .75, vUv.y) * smoothstep(1., .93, vUv.y); }
  vec3 c = vCol * m; float hot = vKind > .5 ? 0. : pow(max(1. - abs(vUv.x), 0.), 3.); gl_FragColor = vec4(c + c.r * hot * vec3(.4, .3, .16), 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`, fog: false });
  const mesh = finishMesh(new THREE.Mesh(geo, mat), ctx.scene, 30, 'sparks'), d = ring.data;
  return {
    mesh,
    emit(t, px, py, pz, vx, vy, vz, life, gy, gx, gz, width, heat, seed, kind, gain) {
      const o = ring.next(t + life); d[o] = px; d[o + 1] = py; d[o + 2] = pz; d[o + 3] = t; d[o + 4] = vx; d[o + 5] = vy; d[o + 6] = vz; d[o + 7] = life; d[o + 8] = gy; d[o + 9] = gx; d[o + 10] = gz; d[o + 11] = width; d[o + 12] = heat; d[o + 13] = seed; d[o + 14] = kind; d[o + 15] = gain;
    },
    update(t) { ring.flush(); geo.instanceCount = ring.used; mesh.visible = ring.dead > t; }, clear() { ring.clear(); }, dispose() { geo.dispose(); mat.dispose(); mesh.removeFromParent(); },
  };
}
