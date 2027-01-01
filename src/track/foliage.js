// Real blades along the verge: one instanced mesh that wraps along the lap around whichever camera is being drawn. Heights and offsets come
// from a small float texture of the circuit, so thousands of tufts cost no CPU work.
import * as THREE from 'three';
import { rng } from '../core/noise.js';
import { surfaceMaterial } from './surface.js';

export function createFoliage(ctx, tex) {
  const { track: t, scene, quality } = ctx, N = t.N, L = t.length; if (quality.foliage <= 0) return { update() {} };
  // rows: 0 x,y,z,half | 1 rx,rz,bank,main | 2 kerbL,wallL,gravelL,- | 3 right
  const D = new Float32Array(N * 4 * 4); for (let i = 0; i < N; i++) { D.set([t.x[i], t.y[i], t.z[i], t.half[i]], i * 4); D.set([t.rx[i], t.rz[i], t.bank[i], t.z[i] > 312 && Math.abs(t.x[i]) < 420 ? 1 : 0], (N + i) * 4); D.set([t.kerbL[i], t.wallL[i], t.gravelL[i], 0], (2 * N + i) * 4); D.set([t.kerbR[i], t.wallR[i], t.gravelR[i], 0], (3 * N + i) * 4); }
  const data = new THREE.DataTexture(D, N, 4, THREE.RGBAFormat, THREE.FloatType); data.needsUpdate = true;
  const U = { tD: { value: data }, tNoise: { value: tex.noise }, tGrM: { value: tex.grass.map }, uS: { value: 0 }, uL: { value: L }, uN: { value: N }, uTime: { value: 0 }, uCam: { value: new THREE.Vector3() } };
  // tuft: five tapering bent blades
  const P = [], B = [], ix = [], R = rng(8), BL = 3; for (let b = 0; b < BL; b++) { const a = R() * 6.283, r = 0.015 + R() * 0.12, w = 0.0065 + R() * 0.006, h = 0.55 + R() * 0.45, ln = 0.35 + R() * 0.7, dx = Math.cos(a), dz = Math.sin(a), k = P.length / 3; for (const [v, s] of [[0, -1], [0, 1], [0.55, -0.8], [0.55, 0.8], [1, 0]]) { P.push(dx * r - dz * w * s, v * h, dz * r + dx * w * s); B.push(v, dx * ln, dz * ln, R()); } ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(P.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(B, 4)); g.setIndex(ix);
  const near = Math.round(12000 * quality.foliage), far = Math.round(4500 * quality.foliage), n = near + far, I = new Float32Array(n * 4), J = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { const nr = i < near, per = nr ? 30 : 92; I.set([R() * per, Math.pow(R(), 1.7), per, R()], i * 4); J.set([R() < 0.5 ? -1 : 1, R()], i * 2); } g.setAttribute('aI', new THREE.InstancedBufferAttribute(I, 4)); g.setAttribute('aJ', new THREE.InstancedBufferAttribute(J, 2)); g.instanceCount = n;
  const mat = surfaceMaterial('blades', U, { params: { side: THREE.DoubleSide }, vPars: 'attribute vec4 aB; attribute vec4 aI; attribute vec2 aJ; uniform highp sampler2D tD; uniform sampler2D tNoise; uniform float uS, uL, uN, uTime; uniform vec3 uCam; varying vec4 vG;', fPars: 'varying vec4 vG; uniform sampler2D tGrM, tNoise;',
    vMain: /* glsl */`{ float per = aI.z, back = per*0.22, s = mod(aI.x-uS+back,per)-back, sw = mod(s+uS+uL,uL), q = sw/uL*uN; int i0 = int(floor(q)) % int(uN), i1 = (i0+1) % int(uN); float f = fract(q); int row = aJ.x < 0.0 ? 2 : 3;
      vec4 A = mix(texelFetch(tD,ivec2(i0,0),0),texelFetch(tD,ivec2(i1,0),0),f), Bk = mix(texelFetch(tD,ivec2(i0,1),0),texelFetch(tD,ivec2(i1,1),0),f), S = mix(texelFetch(tD,ivec2(i0,row),0),texelFetch(tD,ivec2(i1,row),0),f);
      float kw = S.x > 0.2 ? S.x : 0.0, in0 = kw > 0.0 ? kw+1.0 : 0.06, room = S.y-A.w, e = in0+aI.y*(room+0.35-in0), lat = aJ.x*(A.w+e); vec3 c = vec3(A.x+Bk.x*lat, 0.0, A.z+Bk.y*lat); float hb = A.w+2.0; c.y = A.y+Bk.z*clamp(lat,-hb,hb)-0.012*A.w-0.03*max(0.0,e-kw);
      float gd = min(min(e-kw-4.0,room-2.0-e),(S.z-1.0)*2.2); vec2 nz = vec2(texture2D(tNoise,c.xz*0.0113).x,texture2D(tNoise,c.xz*0.083+0.31).w); float keep = step(gd,-0.12)*step(Bk.w,0.5); float edge = smoothstep(0.0,0.35,e-in0+0.12); 
      float dist = distance(c,uCam), rng = per > 50.0 ? 68.0 : 23.0; float vis = keep*smoothstep(rng,rng*0.62,dist); float tall = mix(0.075,0.165,aJ.y*aJ.y)*(1.0+1.3*smoothstep(0.9,0.1,room-e))*mix(0.7,1.25,nz.x)*(per > 50.0 ? 1.12 : 1.0)*mix(0.55,1.0,edge); float wid = 1.0+dist*0.085;
      float a = aI.w*6.2832, ca = cos(a), sa = sin(a); vec2 o = mat2(ca,sa,-sa,ca)*vec2(position.x*wid,position.z*wid); vec2 bd = mat2(ca,sa,-sa,ca)*aB.yz; float wind = 0.35+0.35*sin(uTime*1.9+c.x*0.35+c.z*0.21)+0.15*sin(uTime*5.3+aI.w*30.0); float v2 = aB.x*aB.x; vec2 lean = (bd*0.8+vec2(0.75,-0.66)*wind*0.5)*tall*v2; transformed = c+vec3(o.x+lean.x,position.y*tall-0.008,o.y+lean.y); transformed = mix(c-vec3(0.0,0.4,0.0),transformed,step(0.02,vis)*vis);
      wNrm = normalize(vec3(bd.x*0.35, 1.0, bd.y*0.35)); vG = vec4(aB.x, aB.w, nz); }`,
    body: /* glsl */`{ float dry = smoothstep(0.42,0.68,vG.z*0.62+vG.w*0.38); vec3 c = textureLod(tGrM, vWp.xz/1.7, 5.5).rgb; c *= c; c = mix(c, c*vec3(1.55,1.12,0.95)+vec3(0.012,0.007,0.0), dry*0.75); c *= 0.80+0.42*texture2D(tNoise,vWp.xz*0.0113).w; c *= mix(vec3(0.72,1.0,0.66),vec3(1.50,1.30,1.25),vG.y); c = mix(c, vec3(0.19,0.155,0.070), step(0.88,vG.y+dry*0.1)*0.6); c *= mix(0.50,1.55,vG.x); sCol = c; sRough = 0.72; sN = normalize(vWn); }` });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = true; m.name = 'track-blades'; m.matrixAutoUpdate = false; scene.add(m); const hint = new WeakMap();
  m.onBeforeRender = (r, sc, cam) => { const e = cam.matrixWorld.elements, x = e[12], z = e[14], p = t.project(x, z, hint.has(cam) ? hint.get(cam) : -1); hint.set(cam, p.i); let s = p.s; // centre the wrap ahead when looking forwards, behind when looking back
    const k = -(e[8] * t.tx[p.i] + e[10] * t.tz[p.i]); s += k < 0 ? -58 * Math.min(1, -k) * 0.9 : 0; U.uS.value = s; U.uCam.value.set(x, e[13], z); mat.uniformsNeedUpdate = true; };
  return { update(dt, game) { U.uTime.value = game.time % 3600; let on = false; for (let i = 0; i < game.views.length; i++) { const c = game.views[i].camera, p = c.position; if (p.y - t.groundHeight(p.x, p.z) < 26 * 55 / Math.max(12, c.fov)) on = true; } m.visible = on; } };
}
