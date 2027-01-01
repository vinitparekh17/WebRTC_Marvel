// Air life around each camera: pollen/dust motes that flare towards the sun, and a few drifting leaves. Wrapped per view in the shader, so split screen just works.
import * as THREE from 'three';
import { rng } from '../core/noise.js';
import { GLSL_COMMON, VERT_PARS, FRAG_PARS, FRAG_END, fxMaterial, finishMesh } from './shared.js';

const seeds = (n, s) => { const r = rng(s), a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = r(); return new THREE.InstancedBufferAttribute(a, 4); };
export function createMotes(ctx, shared, n) {
  const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); geo.setIndex([0, 1, 2, 0, 2, 3]); geo.setAttribute('aS', seeds(n, 5)); geo.instanceCount = n;
  const mat = fxMaterial(shared, { fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: VERT_PARS + GLSL_COMMON + /* glsl */`
attribute vec4 aS; varying vec2 vUv; varying vec3 vCol;
void main(){
  const vec3 B = vec3(26., 9., 26.); vec3 p = aS.xyz * B + uWind * uTime * (.35 + .4 * aS.w) + vec3(sin(uTime * .7 + aS.w * 40.), sin(uTime * .9 + aS.x * 50.) * .7, cos(uTime * .6 + aS.y * 40.)) * .3;
  vec3 r = mod(p - cameraPosition + B * .5, B) - B * .5, wp = cameraPosition + r; float D = length(r); vec3 V = r / D;
  float zoom = projectionMatrix[1][1], sun = pow(max(dot(V, uSunDir), 0.), 7.), ph = 5. * sun, sz = .004 + .004 * fract(aS.w * 7.3), px = D * .0011 / zoom; // px: smallest size on screen, whatever the lens
  sz = min(sz, px * 2.2); // never more than a pinprick, however close or however long the lens
  float dim = min(1., sz * sz / (px * px)); sz = max(sz, px);
  vec3 R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), U = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 sv = uCamVel / 120.; vec2 s2 = vec2(dot(sv, R), dot(sv, U)); float sl = length(s2); vec2 ax = sl > 1e-4 ? s2 / sl : vec2(1., 0.); // motion streak while the camera moves
  vec2 q = ax * position.x * (sz + sl) + vec2(-ax.y, ax.x) * position.y * sz; wp += R * q.x + U * q.y; vUv = position.xy;
  float tw = .55 + .45 * sin(uTime * (2. + 5. * aS.y) + aS.x * 60.);
  // only backlit motes catch the eye: none away from the sun, fewer against open sky, none through telephoto lenses
  vCol = uSunCol * ph * RECIPROCAL_PI * .5 * smoothstep(.02, .25, sun) * mix(1., .35, smoothstep(.0, .12, V.y)) * smoothstep(3.6, 2.2, zoom) * tw * dim * smoothstep(.6, 2., D) * smoothstep(13., 7., D) * sz / (sz + sl * .6);
  vec4 mvPosition = viewMatrix * vec4(wp, 1.); gl_Position = projectionMatrix * mvPosition;
  #include <logdepthbuf_vertex>
}`, fragmentShader: FRAG_PARS + /* glsl */`
varying vec2 vUv; varying vec3 vCol; void main(){
  #include <logdepthbuf_fragment>
  float r = dot(vUv, vUv); if (r > 1.) discard; gl_FragColor = vec4(min(vCol, vec3(.8)) * (1. - r) * (1. - r) * (1. - r), 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
  const mesh = finishMesh(new THREE.Mesh(geo, mat), ctx.scene, 26, 'motes'); return { mesh, dispose() { geo.dispose(); mat.dispose(); mesh.removeFromParent(); } };
}
export function createLeaves(ctx, shared, n) {
  const geo = new THREE.InstancedBufferGeometry(), base = new THREE.PlaneGeometry(2, 2, 2, 3); geo.index = base.index; geo.setAttribute('position', base.attributes.position); geo.setAttribute('aS', seeds(n, 17)); geo.instanceCount = n;
  const mat = fxMaterial(shared, { transparent: false, depthWrite: true, side: THREE.DoubleSide, vertexShader: VERT_PARS + GLSL_COMMON + /* glsl */`
attribute vec4 aS; varying vec3 vN, vW, vC; varying vec2 vUv;
void main(){
  const vec3 B = vec3(44., 16., 44.); float t = uTime + aS.w * 100.; vec3 p = aS.xyz * B + uWind * uTime * 1.1 + vec3(sin(t * 1.3), 0., cos(t * 1.1)) * .9; p.y -= uTime * (.55 + .5 * aS.w);
  vec3 r = mod(p - cameraPosition + B * .5, B) - B * .5, c = cameraPosition + r; float D = length(r.xz), a = t * (1.5 + aS.x * 2.), b = t * 1.3 + aS.y * 9.; float ca = cos(a), sa = sin(a), cb = cos(b), sb = sin(b);
  mat3 M = mat3(cb, 0., sb, 0., 1., 0., -sb, 0., cb) * mat3(1., 0., 0., 0., ca, sa, 0., -sa, ca); float s = (.018 + .016 * aS.z) * smoothstep(1.5, 3.5, D) * smoothstep(22., 16., D);
  vec3 l = vec3(position.x * .5, position.y, .3 * position.x * position.x + .2 * position.y * position.y); vec3 wp = c + M * (l * s) ; vW = wp; vN = M * normalize(vec3(-.5 * position.x, -.4 * position.y, 1.)); vUv = position.xy;
  vC = mix(vec3(.2, .16, .035), mix(vec3(.3, .13, .025), vec3(.1, .14, .03), step(.6, aS.y)), step(.35, aS.x));
  vec4 mvPosition = viewMatrix * vec4(wp, 1.); gl_Position = projectionMatrix * mvPosition; vec3 transformed = wp; vec4 worldPosition = vec4(wp, 1.);
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
}`, fragmentShader: FRAG_PARS + GLSL_COMMON + /* glsl */`
varying vec3 vN, vW, vC; varying vec2 vUv; void main(){
  #include <logdepthbuf_fragment>
  float w = (1. - vUv.y * vUv.y) * (.8 + .2 * vUv.y); if (abs(vUv.x) > w) discard; vec3 N = normalize(vN), V = normalize(cameraPosition - vW); if (dot(N, V) < 0.) N = -N; float nl = dot(N, uSunDir);
  gl_FragColor = vec4(vC * mix(.6, 1., smoothstep(0., .1, abs(vUv.x))) * (uSunCol * (max(nl, 0.) + 1.1 * max(-nl, 0.)) + mix(uGndCol, uSkyCol, N.y * .5 + .5)) * RECIPROCAL_PI, 1.);
  ${FRAG_END}
}` });
  const mesh = finishMesh(new THREE.Mesh(geo, mat), ctx.scene, 0, 'leaves'); return { mesh, dispose() { geo.dispose(); base.dispose(); mat.dispose(); mesh.removeFromParent(); } };
}
