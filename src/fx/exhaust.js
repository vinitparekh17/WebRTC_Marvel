// Exhaust: heat haze plume and overrun flames. Two quads per car, premultiplied so haze can darken/lighten and flame can add.
import * as THREE from 'three';
import { GLSL_COMMON, VERT_PARS, FRAG_PARS, fxMaterial, finishMesh } from './shared.js';

export function createExhaust(ctx, shared, cars) {
  const n = cars * 2, buf = new THREE.InstancedInterleavedBuffer(new Float32Array(n * 12), 12), d = buf.array; buf.setUsage(THREE.DynamicDrawUsage);
  const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
  for (let i = 0; i < 3; i++) geo.setAttribute('a' + i, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)); geo.instanceCount = 0;
  const mat = fxMaterial(shared, { side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, fog: false,
    vertexShader: VERT_PARS + GLSL_COMMON + /* glsl */`
attribute vec4 a0, a1, a2; varying vec4 vUv; varying float vFl; // origin, length | axis, width | strength, kind, seed, end-on factor
void main(){
  vec3 d = normalize(a1.xyz), V = normalize(cameraPosition - a0.xyz); float along = abs(dot(d, V)); vec3 s = normalize(cross(d, V) + vec3(1e-4)), n = normalize(cross(s, d));
  float len = a0.w, w = a1.w * mix(.35, 1., position.y);
  vec3 wp = a0.xyz + d * position.y * len * (a2.y > .5 ? 1. : 1.) + s * position.x * w;
  if (a2.y > .5) wp += (n * position.x) * w * along * .0 + V * .05; // flame
  wp.y += a2.y < .5 ? position.y * position.y * .35 : 0.;
  if (along > .8 && a2.y > .5) { vec3 U = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); vec3 q = a0.xyz + V * .1 + (R * position.x + U * (position.y * 2. - 1.)) * a1.w * 1.15; wp = mix(wp, q, smoothstep(.8, .9, along)); }
  vUv = vec4(position.xy, a2.x, a2.z); vFl = a2.y > .5 ? 1. + smoothstep(.8, .9, along) : 0.;
  vec4 mvPosition = viewMatrix * vec4(wp, 1.); gl_Position = projectionMatrix * mvPosition; if (a2.x < .01) gl_Position = vec4(2., 2., 2., 1.);
  #include <logdepthbuf_vertex>
}`, fragmentShader: FRAG_PARS + GLSL_COMMON + /* glsl */`
varying vec4 vUv; varying float vFl;
void main(){
  #include <logdepthbuf_fragment>
  vec2 p = vUv.xy; float k = vUv.z;
  if (vFl > .5) {
    float y = vFl > 1.5 ? length(vec2(p.x, p.y * 2. - 1.)) : p.y, x = vFl > 1.5 ? 0. : abs(p.x);
    p.x += (texture2D(uNoise, vec2(p.y * .3 + vUv.w * 3., uTime * 1.7)).g - .5) * .9 * p.y; float n = texture2D(uNoise, vec2(p.x * .12 + vUv.w, p.y * .16 - uTime * 2.3)).r, w = (1. - y) * (.55 + .8 * n) + .05; if (vFl > 1.5) { float an = texture2D(uNoise, normalize(p * vec2(1., 2.) - vec2(0., 1.) + 1e-4) * .17 + vUv.w).g; y = y * (1.5 - .9 * an) + .12; } float b = smoothstep(w, w * .15, x) * smoothstep(1., .25, y + (n - .5) * .7), core = smoothstep(.55, .0, y + x * 1.4 + (n - .5) * .4);
    vec3 c = mix(vec3(6., 1.25, .12), vec3(9., 5.6, 2.3), core) * b + vec3(.25, .5, 2.6) * core * b * .8; gl_FragColor = vec4(c * k * k * (vFl > 1.5 ? .55 : 1.2), b * k * .2);
  } else { // haze: moving bands of slightly bent background light
    float e = (1. - p.x * p.x); e *= e * smoothstep(0., .12, p.y) * smoothstep(1., .3, p.y); vec2 q = vec2(p.x * .13 + vUv.w, p.y * .2 - uTime * 1.5);
    float n = texture2D(uNoise, q).b - texture2D(uNoise, q * 1.7 + vec2(.3, -uTime * .7)).a; float a = clamp(abs(n) * 1.5, 0., 1.) * e * k * .2; if (a < .002) discard;
    vec3 bg = (uSkyCol * .75 + uSunCol * .12) * RECIPROCAL_PI; gl_FragColor = vec4(n > 0. ? bg * a * 1.35 : bg * a * .25, a);
  }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
  const mesh = finishMesh(new THREE.Mesh(geo, mat), ctx.scene, 24, 'exhaust'); let count = 0;
  return {
    mesh, begin() { count = 0; },
    add(x, y, z, len, ax, ay, az, width, k, kind, seed) { if (count >= n || k < 0.01) return; const o = count++ * 12; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = len; d[o + 4] = ax; d[o + 5] = ay; d[o + 6] = az; d[o + 7] = width; d[o + 8] = k; d[o + 9] = kind; d[o + 10] = seed; },
    update() { geo.instanceCount = count; mesh.visible = count > 0; if (count) buf.needsUpdate = true; }, clear() { count = 0; }, dispose() { geo.dispose(); mat.dispose(); mesh.removeFromParent(); },
  };
}
