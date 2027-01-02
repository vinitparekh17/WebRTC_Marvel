// Smoke, dust and spray: soft volumetric puffs, simulated in closed form on the GPU, depth-sorted per view.
import * as THREE from 'three';
import { bakeSmokeAtlas, ATLAS_GRID } from './smokeAtlas.js';
import { GLSL_COMMON, VERT_PARS, FRAG_PARS, FRAG_END, fxMaterial, finishMesh } from './shared.js';

const TEX = 6, PER_ROW = 32, BUCKETS = 1024;
export function createPuffs(ctx, shared, capacity) {
  capacity = Math.ceil(capacity / PER_ROW) * PER_ROW;
  const data = new Float32Array(capacity * TEX * 4), tex = new THREE.DataTexture(data, PER_ROW * TEX, capacity / PER_ROW, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
  const atlas = bakeSmokeAtlas(ctx.renderer, ctx.quality.textures >= 2048 ? 1024 : ctx.quality.textures >= 1024 ? 768 : 512);
  const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
  const cars = Array.from({ length: 24 }, () => new THREE.Vector4(0, 0, 0, 1)); // x, z, forward x, forward z of every car
  const order = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1); order.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aId', order); geo.instanceCount = 0;
  const mat = fxMaterial(shared, {
    uniforms: { uCar: { value: cars }, uData: { value: tex }, uA: { value: atlas.textures[0] }, uB: { value: atlas.textures[1] } },
    vertexShader: VERT_PARS + GLSL_COMMON + /* glsl */`
uniform highp sampler2D uData; uniform vec4 uCar[24]; attribute float aId;
varying vec4 vUvAge, vCol; varying vec3 vL, vUpL; varying vec4 vSoft; varying vec2 vPhase;
void main(){
  int id = int(aId + .5); ivec2 b = ivec2((id % ${PER_ROW}) * ${TEX}, id / ${PER_ROW});
  vec4 a0 = texelFetch(uData, b, 0), a1 = texelFetch(uData, b + ivec2(1,0), 0), a2 = texelFetch(uData, b + ivec2(2,0), 0), a3 = texelFetch(uData, b + ivec2(3,0), 0), a4 = texelFetch(uData, b + ivec2(4,0), 0), a5 = texelFetch(uData, b + ivec2(5,0), 0);
  float t = uTime - a0.w, u = clamp(t / a1.w, 0., 1.), k = a2.z, q = (1. - exp(-k * t)) / k, seed = a4.w;
  vec3 h = hash31(seed);
  vec3 p = a0.xyz + a1.xyz * q + uWind * (t - q) * a5.y; p.y += a2.w * (t - q);
  float w = a5.x * smoothstep(0., 1.2, t); // eddies
  p += w * vec3(sin(t * 1.9 + h.x * 40. + a0.z * .7), .45 * sin(t * 1.5 + h.y * 40.), cos(t * 1.7 + h.z * 40. + a0.x * .7));
  float size = mix(a2.x, a2.y, (1. - exp(-2.6 * u)) / .9257);
  vec3 g = vec3(a4.x + dot(a4.yz, p.xz - a0.xz), a4.y, a4.z); p.y = max(p.y, g.x + size * .3);
  vec3 toCam = cameraPosition - p; float dist = length(toCam); toCam /= dist;
  vec3 R = normalize(vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0])), U = normalize(vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]));
  float an = h.x * 6.283 + (h.y - .5) * 1.6 * (1. - exp(-t * .9)) , c = cos(an), s = sin(an);
  vec3 rx = R * c + U * s, ry = U * c - R * s; // light directions move into the rotated texture frame
  vec3 wp = p + (rx * position.x * (.9 + .25 * h.z) + ry * position.y) * size;
  vL = vec3(dot(uSunDir, rx), dot(uSunDir, ry), dot(uSunDir, toCam)); vUpL = vec3(rx.y, ry.y, toCam.y);
  float cosT = dot(-toCam, uSunDir); vPhase = vec2(pow(max(cosT, 0.), 6.), max(-cosT, 0.));
  vUvAge = vec4(position.xy, floor(h.z * 15.99), u);
  float near = smoothstep(.8 + size * .5, 3.4 + size * 1.3, dist);
  // Tyre smoke knows its own car (a5.w): none inside the bodywork, and little between a following camera and the rear tyres, so the car stays readable.
  int ci = int(a5.w + .5) - 1;
  if (ci >= 0) {
    vec4 C = uCar[ci]; vec2 rel = p.xz - C.xy, k = cameraPosition.xz - C.xy, left = vec2(C.w, -C.z); float along = dot(rel, C.zw), lat = abs(dot(rel, left)), kd = length(k);
    float start = step(.14, a5.z); // race starts are lower and already thin: the cuts below are for lock-up trails
    near *= 1. - .9 * smoothstep(-2.7, -2.1, along) * smoothstep(2.9, 2.3, along) * smoothstep(1.02, .7, lat);
    near *= 1. - .5 * smoothstep(-3.4, -2.3, along) * smoothstep(-.1, -1.2, along) * smoothstep(2., 1.3, lat); // lighter beside the rear tyre so it never turns milky
    float back = -dot(k, C.zw) / max(kd, .01), chase = smoothstep(.55, .9, back) * smoothstep(24., 11., kd);
    near *= mix(.45 + .55 * max(chase, start), 1., smoothstep(5., 22., dist)) * (1. - mix(.6, .5, start) * (1. - chase) * smoothstep(.9, .985, back)); // thinner for whoever drives into it or looks along the whole trail
    near *= 1. - chase * smoothstep(.2, -1.4, along) * mix((.05 + .6 * smoothstep(-2., -6., along)) * (1. - .7 * start), mix(.93, .7, start), smoothstep(1.5 + size * .7, 1. + size * .5, lat)); // clear lane over the rear tyres, open flanks
    vec3 ax = vec3(C.z, 0., C.w); wp += ax * dot(wp - p, ax) * (1. - start) * .9 * smoothstep(0., .25, t) * smoothstep(1.3, .2, u); // the slipstream draws it out along the wake
  }
  // Dust (a5.w negative) starts behind its tyre: a flat veil over the rubber would turn it beige and print the wing shadow on it.
  int di = int(.5 - a5.w) - 1;
  if (di >= 0) {
    vec4 C = uCar[di]; vec2 rel = p.xz - C.xy, k = cameraPosition.xz - C.xy, left = vec2(C.w, -C.z); float along = dot(rel, C.zw), lat = abs(dot(rel, left)), kd = length(k);
    float back = -dot(k, C.zw) / max(kd, .01), chase = smoothstep(.93, .985, back) * smoothstep(24., 11., kd), r = size * mix(.6, .22, chase); near *= 1. - .5 * (1. - chase) * smoothstep(.9, .985, back);
    near *= 1. - .94 * smoothstep(-3. - r, -2.1 - r * .5, along) * smoothstep(3.2 + r, 2.3, along) * smoothstep(mix(1.9, 1.4, chase) + r, mix(1.15, 1., chase) + r * mix(.7, .3, chase), lat);
    float sd = 99.; for (int j = 0; j < 2; j++) { vec2 o = C.zw * (j < 1 ? -1.6 : 1.7), sv = k - o; sd = min(sd, length(rel - o - sv * clamp(dot(rel - o, sv) / max(dot(sv, sv), .01), 0., 1.))); }
    near *= 1. - mix(.9, .78, chase) * smoothstep(26., 12., kd) * smoothstep(mix(1.5, 1.2, chase) + r, .7 + r * .6, sd); // nothing thick between a near camera and either axle
    near *= 1. - chase * .9 * smoothstep(.2, -1.4, along) * smoothstep(1.25 + r, .75 + r * .5, lat); near *= 1. + .5 * chase; // the following camera looks down a clear lane between two plumes
  }
  vCol = vec4(a3.rgb, a3.a * near * (ci >= 0 ? smoothstep(0., .035, t) * (1. - u) * (1. - .45 * u) : smoothstep(0., a5.w < -.5 ? .16 : .06, u) * pow(1. - u, 1.35)));
  vSoft = vec4(wp.y - g.x - dot(g.yz, wp.xz - p.xz), .1 + size * .4, a5.z, seed);
  vec3 transformed = wp; vec4 mvPosition = viewMatrix * vec4(wp, 1.); gl_Position = projectionMatrix * mvPosition;
  if (u >= 1. || t < 0. || vCol.a < .002) gl_Position = vec4(2., 2., 2., 1.);
  vec4 worldPosition = vec4(wp, 1.);
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
}`,
    fragmentShader: FRAG_PARS + GLSL_COMMON + /* glsl */`
uniform sampler2D uA, uB; varying vec4 vUvAge, vCol, vSoft; varying vec3 vL, vUpL; varying vec2 vPhase;
void main(){
  #include <logdepthbuf_fragment>
  vec2 p = vUvAge.xy; float u = vUvAge.w, sd = fract(vSoft.w * .137);
  vec2 n = textureLod(uNoise, p * .16 + sd * 7. + vec2(0., u * .12), 2.).rg - .5, n2 = textureLod(uNoise, p * .42 - sd * 3. - vec2(u * .18, 0.), 2.6).ba - .5; // blurred mips: the top octaves are only two texels wide and would print a lattice
  p += (n * .42 + n2 * .16) * (.35 + u); // the puff keeps folding as it ages
  float r = max(abs(p.x), abs(p.y)); if (r > .98) discard;
  float tile = floor(vUvAge.z + .5); // interpolation error would flip floor() between two tiles pixel by pixel
  vec2 uv = (vec2(mod(tile, ${ATLAS_GRID}.), floor(tile / ${ATLAS_GRID}. + .01)) + clamp(p * .5 + .5, .012, .988)) / ${ATLAS_GRID}.;
  vec4 B = texture2D(uB, uv); if (B.b < .004) discard;
  vec4 A = texture2D(uA, uv); A *= A; B.rg *= B.rg;
  // erosion: thin edges dissolve first, dense dust (vSoft.z -> 1) keeps harder edges
  float er = u * .5 + (n2.x + n.y) * .35 * u, smk = 1. - smoothstep(.2, .5, vSoft.z), a = smoothstep(er, er + mix(1.15, .55, vSoft.z), B.b);
  a *= mix(1., smoothstep(1., .25, dot(p, p) + (n.x * 1.5 + n2.y * .8) * (.3 + u)), smk); // smoke thins out into ragged wisps, never a rim
  a *= smoothstep(0., vSoft.y, vSoft.x) * vCol.a; if (a < .002) discard;
  vec3 w = vL * vL; float lit = w.x * (vL.x > 0. ? A.x : A.y) + w.y * (vL.y > 0. ? A.z : A.w) + w.z * (vL.z > 0. ? B.r : B.g);
  vec3 q = vUpL * vUpL; float up = q.x * (vUpL.x > 0. ? A.x : A.y) + q.y * (vUpL.y > 0. ? A.z : A.w) + q.z * (vUpL.z > 0. ? B.r : B.g), dn = q.x * (vUpL.x > 0. ? A.y : A.x) + q.y * (vUpL.y > 0. ? A.w : A.z) + q.z * (vUpL.z > 0. ? B.g : B.r);
  lit = mix(lit, .62, .3); // light scattered many times between overlapping puffs
  float thin = 1. - B.a * .8; // silver lining when looking into the sun
  vec3 sunC = mix(uSunCol, vec3(dot(uSunCol, vec3(.25, .6, .15))), .62 * smk); // white smoke loses most of the low sun's colour inside the cloud
  vec3 E = sunC * (lit * .82 + vPhase.x * thin * 1.5 + vPhase.y * .1) + uSkyCol * (.3 + .7 * up) + uGndCol * (.25 + .6 * dn);
  gl_FragColor = vec4(vCol.rgb * E * RECIPROCAL_PI, a);
  ${FRAG_END}
}` });
  const mesh = finishMesh(new THREE.Mesh(geo, mat), ctx.scene, 20, 'puffs');
  let head = 0, dirty = false, dead = 0; const key = new Uint16Array(capacity), ids = new Uint16Array(capacity), bucket = new Uint32Array(BUCKETS + 1), prev = shared.u;
  return {
    mesh, capacity, cars,
    emit(t, px, py, pz, vx, vy, vz, life, s0, s1, drag, buoy, r, g, b, a, gy, gx, gz, seed, turb, wind, hard, car = 0) {
      const o = head * TEX * 4; head = (head + 1) % capacity; dirty = true; if (t + life > dead) dead = t + life;
      data[o] = px; data[o + 1] = py; data[o + 2] = pz; data[o + 3] = t; data[o + 4] = vx; data[o + 5] = vy; data[o + 6] = vz; data[o + 7] = life; data[o + 8] = s0; data[o + 9] = s1; data[o + 10] = drag; data[o + 11] = buoy;
      data[o + 12] = r; data[o + 13] = g; data[o + 14] = b; data[o + 15] = a; data[o + 16] = gy; data[o + 17] = gx; data[o + 18] = gz; data[o + 19] = seed; data[o + 20] = turb; data[o + 21] = wind; data[o + 22] = hard; data[o + 23] = car;
    },
    update(t) { if (dirty) { tex.needsUpdate = true; dirty = false; } mesh.visible = dead > t; },
    /** Back-to-front bucket sort for the camera about to render. */
    sort(cam, t) {
      if (dead <= t) return; const e = cam.matrixWorld.elements, cx = e[12], cy = e[13], cz = e[14], fx = -e[8], fy = -e[9], fz = -e[10], W = prev.uWind.value; let n = 0; bucket.fill(0);
      for (let i = 0; i < capacity; i++) {
        const o = i * TEX * 4, life = data[o + 7], a = t - data[o + 3]; if (life <= 0 || a < 0 || a >= life) continue;
        const k = data[o + 10], q = (1 - Math.exp(-k * a)) / k, w = (a - q) * data[o + 21], z = (data[o] + data[o + 4] * q + W.x * w - cx) * fx + (data[o + 1] + data[o + 5] * q + data[o + 11] * (a - q) - cy) * fy + (data[o + 2] + data[o + 6] * q + W.z * w - cz) * fz;
        if (z < -4 || z > 700) continue; const b = Math.min(BUCKETS - 1, (Math.log2(1 + z + 4) * 107) | 0); key[i] = b; ids[n++] = i; bucket[b]++;
      }
      let s = 0; for (let b = BUCKETS - 1; b >= 0; b--) { const c = bucket[b]; bucket[b] = s; s += c; }
      const arr = order.array; for (let j = 0; j < n; j++) { const i = ids[j]; arr[bucket[key[i]]++] = i; }
      geo.instanceCount = n; order.needsUpdate = true;
    },
    clear() { data.fill(0); dirty = true; dead = 0; geo.instanceCount = 0; }, dispose() { geo.dispose(); mat.dispose(); tex.dispose(); atlas.dispose(); mesh.removeFromParent(); },
  };
}
