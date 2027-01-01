// Exhaust: heat haze plume and overrun flames. Up to three quads per car (haze, flame, flame light), premultiplied so haze can darken/lighten and flame can add.
import * as THREE from 'three';
import { GLSL_COMMON, VERT_PARS, FRAG_PARS, fxMaterial, finishMesh } from './shared.js';

export function createExhaust(ctx, shared, cars) {
  const n = cars * 3, buf = new THREE.InstancedInterleavedBuffer(new Float32Array(n * 12), 12), d = buf.array; buf.setUsage(THREE.DynamicDrawUsage);
  const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
  for (let i = 0; i < 3; i++) geo.setAttribute('a' + i, new THREE.InterleavedBufferAttribute(buf, 4, i * 4)); geo.instanceCount = 0;
  const mat = fxMaterial(shared, { side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, fog: false,
    vertexShader: VERT_PARS + GLSL_COMMON + /* glsl */`
attribute vec4 a0, a1, a2; varying vec4 vUv; varying float vFl; // origin, length | axis, width | strength, kind, seed, end-on factor
void main(){
  vec3 d = normalize(a1.xyz), V = normalize(cameraPosition - a0.xyz); float along = abs(dot(d, V)); vec3 s = normalize(cross(d, V) + vec3(1e-4)), n = normalize(cross(s, d));
  float len = a0.w, w = a1.w * mix(.35, 1., position.y);
  vec3 wp = a0.xyz + d * position.y * len + s * position.x * w; vFl = step(.5, a2.y);
  if (a2.y > 1.5) { vFl = 2.; wp = a0.xyz + V * .45 + (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * position.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * (position.y * 2. - 1.) * .6) * a1.w; }
  else if (vFl > .5) { // flame: one narrow tongue along the projected exhaust axis. Seen end-on it gets shorter, never rounder.
    vec3 U = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), pr = d - V * dot(d, V) + U * .02, ax = normalize(pr), sd = normalize(cross(ax, V)); float l = len * max(length(pr), .5);
    wp = a0.xyz + V * .05 + ax * (position.y - .06) * l + sd * position.x * a1.w;
  } else wp.y += position.y * position.y * .35;
  vUv = vec4(position.xy, a2.x, a2.z);
  vec4 mvPosition = viewMatrix * vec4(wp, 1.); gl_Position = projectionMatrix * mvPosition; if (a2.x < .01) gl_Position = vec4(2., 2., 2., 1.);
  #include <logdepthbuf_vertex>
}`, fragmentShader: FRAG_PARS + GLSL_COMMON + /* glsl */`
varying vec4 vUv; varying float vFl;
void main(){
  #include <logdepthbuf_fragment>
  vec2 p = vUv.xy; float k = vUv.z;
  if (vFl > 1.5) { float r = length(vec2(p.x, p.y * 2. - 1.)), f = max(1. - r, 0.); gl_FragColor = vec4(vec3(.075, .034, .014) * f * f * f * k * (.75 + .25 * sin(uTime * 190.)), 0.); }
  else if (vFl > .5) {
    float y = p.y, t = uTime * 9. + vUv.w * 31.;
    vec4 n1 = texture2D(uNoise, vec2(y * .11 + vUv.w, t * .13)), n2 = texture2D(uNoise, vec2(p.x * .05 + vUv.w * 3., y * .16 - t * .21)), n3 = texture2D(uNoise, vec2(p.x * .3 - vUv.w, y * .42 - t * .33));
    float x = p.x + (n1.g - .5) * 2.6 * y, w = .62 * smoothstep(0., .12, y) * (1. - .6 * y) * (.3 + 1.3 * n2.r), body = smoothstep(w, 0., abs(x)); body *= body; // whips sideways, width licks in and out
    float tear = smoothstep(.16, .5, n3.b + (n2.g - .5) * .8 - y * .36), tip = smoothstep(1., .55, y + (n2.b - .5) * .6), edge = smoothstep(1., .9, abs(p.x)); // torn into shreds towards the tip
    float b = body * tear * tip * edge, core = smoothstep(.5, .1, abs(x) / max(w, .02)) * (1. - y);
    vec3 c = mix(vec3(.16, .42, 2.4), vec3(3.6, .95, .12), smoothstep(.12, .42, y + (n2.r - .5) * .3)) + vec3(1.5, 1.2, .9) * core * smoothstep(.05, .3, y);
    gl_FragColor = vec4(c * b * k, b * k * .03);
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
