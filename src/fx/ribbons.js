// Skid marks (ground-hugging) and wing-tip vortices (camera-facing). Both are ring buffers of segments that share edges.
import * as THREE from 'three';
import { GLSL_COMMON, VERT_PARS, FRAG_PARS, FRAG_END, Ring, fxMaterial, finishMesh } from './shared.js';

const STEP = 0.55; // metres per skid segment
export function createSkids(ctx, shared, segments, wheels) {
  const track = ctx.track, ring = new Ring(segments, 8, { copies: 4, instanced: false }), d = ring.data, geo = new THREE.BufferGeometry(); // vertex: xyz, serial | u + 4 * tint, v (metres), alpha, birth time
  geo.setAttribute('position', ring.attr(3, 0)); geo.setAttribute('aSer', ring.attr(1, 3)); geo.setAttribute('aUv', ring.attr(4, 4));
  const ix = new Uint32Array(segments * 6); for (let i = 0; i < segments; i++) { const v = i * 4, o = i * 6; ix[o] = v; ix[o + 1] = v + 2; ix[o + 2] = v + 1; ix[o + 3] = v + 1; ix[o + 4] = v + 2; ix[o + 5] = v + 3; } geo.setIndex(new THREE.BufferAttribute(ix, 1));
  const uHead = { value: 0 };
  const mat = fxMaterial(shared, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: THREE.DoubleSide, uniforms: { uHead, uCap: { value: segments } },
    vertexShader: VERT_PARS + GLSL_COMMON + /* glsl */`
attribute float aSer; attribute vec4 aUv; uniform float uHead, uCap; varying vec4 vUv; varying vec3 vW;
void main(){
  vec3 wp = position; float tint = floor(aUv.x * .25 + .5); vW = wp; vec3 V = cameraPosition - wp; float D = length(V); wp += V / D * min(D * .5, .012 + D * .0075); // slide along the view ray: no parallax, no z-fighting
  float age = (uHead - aSer) / uCap; vUv = vec4(aUv.x - 4. * tint, aUv.yz, tint); vUv.z *= (.2 + .8 * exp(-max(uTime - aUv.w, 0.) / 45.)) * // fresh marks are black, then traffic and dust dull them
     smoothstep(1., .75, age) * smoothstep(420., 250., D);
  vec4 mvPosition = viewMatrix * vec4(wp, 1.); gl_Position = projectionMatrix * mvPosition; vec3 transformed = wp; vec4 worldPosition = vec4(wp, 1.);
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
}`,
    fragmentShader: FRAG_PARS + GLSL_COMMON + /* glsl */`
varying vec4 vUv; varying vec3 vW;
void main(){
  #include <logdepthbuf_fragment>
  float x = vUv.x, m = vUv.y, tint = vUv.w; float edge = smoothstep(1., .8, abs(x));
  float str = texture2D(uNoise, vec2(x * .3 + .5, m * .0035)).g, fine = texture2D(uNoise, vec2(x * 1.1, m * .005 + .37)).b, gr = texture2D(uNoise, vW.xz * .9).b, br = texture2D(uNoise, vec2(m * .021, .3 + tint * .1)).r;
  float a, soft = step(.5, tint); vec3 alb;
  // rubber: two heavier shoulders, long striations, patchy pick-up from the aggregate
  float rub = edge * (.78 + .3 * smoothstep(.25, .8, abs(x))) * mix(.5, 1.15, smoothstep(.28, .62, str)) * mix(.45, 1.2, smoothstep(.3, .62, fine)) * mix(.72, 1.06, smoothstep(.25, .6, gr)) * mix(.7, 1.05, smoothstep(.3, .6, br));
  float rut = smoothstep(1., .55, abs(x) + (gr - .5) * .7) * mix(.6, 1.1, gr);
  a = min(mix(rub, rut, soft), 1.) * min(vUv.z, .95); if (a < .004) discard;
  alb = tint < .5 ? vec3(.007) : tint < 1.5 ? vec3(.05, .038, .026) * (.6 + gr * .8) : vec3(.13, .108, .08) * (.5 + gr * .6);
  vec3 V = normalize(cameraPosition - vW), R = reflect(-V, vec3(0., 1., 0.)); float f = pow(1. - max(V.y, 0.), 5.), sp = pow(max(dot(R, uSunDir), 0.), 24.);
  vec3 sunC = mix(vec3(dot(uSunCol, vec3(.3, .6, .1))), uSunCol, soft), skyC = mix(vec3(dot(uSkyCol, vec3(.3, .6, .1))), uSkyCol, soft); // rubber stays neutral under the warm sun
  vec3 c = alb * (sunC * max(uSunDir.y, 0.) + skyC) * RECIPROCAL_PI + (1. - soft) * (.02 + f * .2) * (sunC * sp * .12 + skyC * .03);
  gl_FragColor = vec4(c, a);
  ${FRAG_END}
}` });
  const mesh = finishMesh(new THREE.Mesh(geo, mat), ctx.scene, 2, 'skids');
  // per wheel state: active, last edge (left xyz, right xyz), centre x/z, metres, alpha, tint, open segment index, track hint
  const S = 16, st = new Float64Array(wheels * S); let serial = 0;
  const edge = (o, x, z, sx, sz, w, hint) => { const lx = x + sx * w, lz = z + sz * w, rx = x - sx * w, rz = z - sz * w; d[o] = lx; d[o + 1] = track.groundHeight(lx, lz, hint); d[o + 2] = lz; d[o + 8] = rx; d[o + 9] = track.groundHeight(rx, rz, hint); d[o + 10] = rz; };
  const attrs = (o, ser, m, a, tint) => { d[o + 3] = d[o + 11] = ser; d[o + 4] = tint * 4 - 1; d[o + 12] = tint * 4 + 1; d[o + 5] = d[o + 13] = m; d[o + 6] = d[o + 14] = a; d[o + 7] = d[o + 15] = shared.u.uTime.value; };
  return {
    mesh,
    /** Extend wheel w's ribbon to (x,z). half = half width, a = darkness 0..1, tint 0 rubber, 1 soil, 2 gravel. */
    mark(w, x, z, half, a, tint, hint) {
      const q = w * S; if (a <= 0.01) { if (st[q] && st[q + 1] > 0.02) { st[q + 1] = 0; } else { st[q] = 0; return; } }
      if (!st[q] || (st[q + 2] - x) ** 2 + (st[q + 3] - z) ** 2 > 64) { st[q] = 1; st[q + 1] = 0; st[q + 2] = x; st[q + 3] = z; st[q + 4] = 0; st[q + 5] = 0; return; } // starts transparent
      const dx = x - st[q + 2], dz = z - st[q + 3], len = Math.hypot(dx, dz); if (len < STEP) return;
      const nx = dz / len, nz = -dx / len, o = ring.next(1e9); serial++; uHead.value = serial;
      if (st[q + 5]) { d[o] = st[q + 6]; d[o + 1] = st[q + 7]; d[o + 2] = st[q + 8]; d[o + 8] = st[q + 9]; d[o + 9] = st[q + 10]; d[o + 10] = st[q + 11]; } else edge(o, st[q + 2], st[q + 3], nx, nz, half, hint);
      attrs(o, serial, st[q + 4], st[q + 1], tint); const m = st[q + 4] + len, e = o + 16; edge(e, x, z, nx, nz, half, hint); attrs(e, serial, m, a, tint);
      st[q + 6] = d[e]; st[q + 7] = d[e + 1]; st[q + 8] = d[e + 2]; st[q + 9] = d[e + 8]; st[q + 10] = d[e + 9]; st[q + 11] = d[e + 10]; st[q + 5] = 1; st[q + 2] = x; st[q + 3] = z; st[q + 4] = m; st[q + 1] = a; if (a <= 0.01) st[q] = 0;
    },
    lift(w) { st[w * S] = 0; },
    update() { ring.flush(); geo.setDrawRange(0, ring.used * 6); mesh.visible = ring.used > 0; }, clear() { ring.clear(); st.fill(0); serial = 0; uHead.value = 0; }, dispose() { geo.dispose(); mat.dispose(); mesh.removeFromParent(); },
  };
}

export function createVortices(ctx, shared, segments, trails) {
  const ring = new Ring(segments, 12), geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3)); geo.setIndex([0, 1, 2, 1, 3, 2]);
  for (let i = 0; i < 3; i++) geo.setAttribute('a' + i, ring.attr(4, i * 4)); geo.instanceCount = 0;
  const LIFE = 0.42;
  const mat = fxMaterial(shared, { side: THREE.DoubleSide, vertexShader: VERT_PARS + GLSL_COMMON + /* glsl */`
attribute vec4 a0, a1, a2; varying vec4 vUv; varying float vP; // start,birth | end,birth | alpha start, alpha end, metres start, metres end
void main(){
  float e = position.y, birth = mix(a0.w, a1.w, e), t = uTime - birth, u = t / ${LIFE}, m = mix(a2.z, a2.w, e); vec3 p = mix(a0.xyz, a1.xyz, e), d = normalize(a1.xyz - a0.xyz + vec3(1e-5)), V = normalize(cameraPosition - p);
  vec3 s = normalize(cross(d, V)), n = cross(s, d); float r = .008 + .05 * u; p += (cos(m * 1.7 - t * 9.) * s + sin(m * 1.7 - t * 9.) * n) * r + vec3(0., .35, 0.) * t; // the core spirals outward
  float w =   .008 + .055 * sqrt(max(u, 0.)); vec3 wp = p + s * position.x * w;
  vUv = vec4(position.x, m, mix(a2.x, a2.y, e) * (1. - u) * (1. - u) * smoothstep(0., .04, t), u); vP = pow(max(dot(-V, uSunDir), 0.), 5.);
  vec4 mvPosition = viewMatrix * vec4(wp, 1.); gl_Position = projectionMatrix * mvPosition; if (u >= 1.) gl_Position = vec4(2., 2., 2., 1.); vec3 transformed = wp; vec4 worldPosition = vec4(wp, 1.);
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
}`, fragmentShader: FRAG_PARS + GLSL_COMMON + /* glsl */`
varying vec4 vUv; varying float vP;
void main(){
  #include <logdepthbuf_fragment>
  float x = abs(vUv.x), n = texture2D(uNoise, vec2(vUv.x * .12, vUv.y * .11)).r; float a = (exp(-x * x * 5.) - .0067) * vUv.z * mix(1., smoothstep(.3, .62, n), .35 + .5 * vUv.w); if (a < .003) discard;
  gl_FragColor = vec4(vec3(.9) * (uSunCol * (.55 + vP * 2.) + uSkyCol) * RECIPROCAL_PI, a);
  ${FRAG_END}
}` });
  const mesh = finishMesh(new THREE.Mesh(geo, mat), ctx.scene, 22, 'vortices'), d = ring.data, st = new Float64Array(trails * 7); // on, x,y,z, birth, alpha, metres
  return {
    mesh,
    trail(i, t, x, y, z, a) {
      const q = i * 7; if (a < 0.02 && st[q + 5] < 0.02) { st[q] = 0; st[q + 5] = 0; return; } const len = Math.hypot(x - st[q + 1], y - st[q + 2], z - st[q + 3]);
      if (st[q] && len > 12) st[q] = 0;
      if (st[q]) { if (len < 0.25) return; const o = ring.next(t + LIFE), m = st[q + 6] + len; d[o] = st[q + 1]; d[o + 1] = st[q + 2]; d[o + 2] = st[q + 3]; d[o + 3] = st[q + 4]; d[o + 4] = x; d[o + 5] = y; d[o + 6] = z; d[o + 7] = t; d[o + 8] = st[q + 5]; d[o + 9] = a; d[o + 10] = st[q + 6]; d[o + 11] = m; st[q + 6] = m; } else st[q + 6] = 0;
      st[q] = 1; st[q + 1] = x; st[q + 2] = y; st[q + 3] = z; st[q + 4] = t; st[q + 5] = a;
    },
    update(t) { ring.flush(); geo.instanceCount = ring.used; mesh.visible = ring.dead > t; }, clear() { ring.clear(); st.fill(0); }, dispose() { geo.dispose(); mat.dispose(); mesh.removeFromParent(); },
  };
}
