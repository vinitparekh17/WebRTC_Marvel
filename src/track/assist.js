// "Racing line" assist: one slim ribbon around the lap, drawn per view. Each view shows only the stretch ahead of its own car and colours it
// by that car's speed against the speed from which the next corner can still be made. Chevrons stay put on the road; only a soft sheen moves.
import * as THREE from 'three';
import { clamp } from '../core/noise.js';
import { getRacingLine } from '../ai/index.js';
import { surfaceMaterial } from './surface.js';

const HALF = 1.72, COLS = 5, AHEAD = 205, LIFT = 0.012;
export function createAssist(ctx) {
  const { track: t, scene } = ctx, N = t.N, L = t.length, ds = L / N, RL = getRacingLine(t), EXTRA = Math.ceil((AHEAD + 20) / ds);
  // what the car can slow down by, a + b v², fitted to the line's own braking zones and eased for human feet
  let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0; for (let i = 0; i < N; i++) if (RL.brake[i] > 0.6) { const x = RL.speed[i] ** 2, y = -RL.accel[i]; n++; sx += x; sy += y; sxx += x * x; sxy += x * y; }
  let bB = n > 4 ? (n * sxy - sx * sy) / Math.max(1e-6, n * sxx - sx * sx) : 0.003; bB = clamp(bB, 0, 0.006); const bA = clamp(n ? (sy - bB * sx) / n : 20, 10, 30), decel = (v) => 0.84 * (bA + bB * v * v);
  // highest speed at each sample that still makes every corner ahead; unlimited where nothing is coming
  const cap = new Float32Array(N).fill(140), zone = new Float32Array(N);
  for (let i = 0; i < N; i++) if (RL.brake[i] > 0.05 || (RL.accel[i] < 1 && Math.abs(RL.curv[i]) > 0.004 && RL.speed[i] < 78)) cap[i] = RL.speed[i];
  for (let q = 2 * N; q > 0; q--) { const j = q % N, i = (q - 1) % N, v = Math.sqrt(cap[j] ** 2 + 2 * decel(cap[j]) * ds); if (v <= cap[i]) { cap[i] = v; zone[i] = v < 139 ? 1 : 0; } }
  for (let r = 0; r < 4; r++) { const z = zone.slice(); for (let i = 0; i < N; i++) zone[i] = z[i] * 0.5 + (z[(i + N - 1) % N] + z[(i + 1) % N]) * 0.25; }
  const M = N + EXTRA, P = new Float32Array(M * COLS * 3), Q = new Float32Array(M * COLS * 3), A = new Float32Array(M * COLS * 4), ix = new Uint16Array((M - 1) * (COLS - 1) * 6);
  for (let m = 0; m < M; m++) { const i = m % N; for (let j = 0; j < COLS; j++) { const k = m * COLS + j, x = (j / (COLS - 1) - 0.5) * 2 * HALF, e = t.half[i] - 0.3, lat = clamp(RL.lateral[i] + x, -e, e); P.set([t.x[i] + t.rx[i] * lat, t.profile(i * ds, lat) + LIFT, t.z[i] + t.rz[i] * lat], k * 3); Q[k * 3 + 1] = 1; A.set([m * ds, x, cap[i], zone[i]], k * 4); } if (m < M - 1) for (let j = 0; j < COLS - 1; j++) { const a = m * COLS + j, o = (m * (COLS - 1) + j) * 6; ix.set([a, a + 1, a + COLS, a + 1, a + COLS + 1, a + COLS], o); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Q, 3)); g.setAttribute('aA', new THREE.BufferAttribute(A, 4)); g.setIndex(new THREE.BufferAttribute(ix, 1));
  const U = { uS: { value: 0 }, uV: { value: 0 }, uAc: { value: 20 }, uOn: { value: 0 }, uTime: { value: 0 } };
  const mat = surfaceMaterial('assist', U, { vPars: 'attribute vec4 aA; varying vec4 vA;', vMain: 'vA = aA;', fPars: 'varying vec4 vA; uniform float uS, uV, uAc, uOn, uTime;', params: { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12, side: THREE.DoubleSide }, body: /* glsl */`{
    float d = vA.x-uS, x = abs(vA.y), fx = fwidth(vA.y)+1e-4; float fade = smoothstep(-2.5,1.5,d)*smoothstep(200.0,135.0,d)*uOn;
    // seconds past the last moment to brake at this spot (negative: still to come); inside a corner, plain overspeed
    float late = (uV*uV-vA.z*vA.z)/(2.0*uAc*max(uV,8.0)), lv = mix(smoothstep(1.08,1.20,uV/vA.z), 0.5*smoothstep(-1.9,-1.3,late)+0.5*smoothstep(-0.50,-0.10,late), vA.w)*smoothstep(9.0,17.0,uV);
    vec3 col = lv < 0.5 ? mix(vec3(0.40,0.20,1.0),vec3(1.0,0.42,0.015),smoothstep(0.08,0.42,lv)) : mix(vec3(1.0,0.42,0.015),vec3(1.0,0.022,0.014),smoothstep(0.58,0.92,lv));
    // forward chevrons, slim and calm in teal, broad and dense in red; coverage is integrated per pixel so they melt into a band far away
    float near = smoothstep(15.0,4.0,d), q = (vA.x+x*mix(0.50,0.95,lv)*(1.0-near*0.5))/2.9, w = max(fwidth(q),1e-4), du = mix(0.52,0.68,lv), q0 = q-0.5*w, q1 = q+0.5*w; float cov = ((floor(q1)*du+min(fract(q1),du))-(floor(q0)*du+min(fract(q0),du)))/w;
    // beside the car the marks open into two rails that stay in sight past its wheels, then close into arrows
    float hw = mix(mix(0.44,0.78,lv),1.60,near), hi = 1.30*near-0.02, ed = clamp((hw-x)/max(fx,0.03)+0.5,0.0,1.0)*mix(1.0,clamp((x-hi)/max(fx,0.03)+0.5,0.0,1.0),step(0.001,near)), al = clamp(cov,0.0,1.0)*ed*fade*0.92, halo = smoothstep(hw+0.14,hw-0.10,x)*smoothstep(hi-0.14,hi+0.10,x+0.2*(1.0-near))*fade*0.34*(0.4+0.6*cov);
    float a = max(al,halo), k = al/max(a,1e-3), sheen = 0.84+0.16*sin((d-uTime*mix(16.0,34.0,lv))*0.20); diffuseColor.a = a; sCol = mix(vec3(0.006),col*0.42,k); sEmit = col*k*sheen*mix(1.15,1.35,lv); sRough = 0.6; sSpec = 0.25; sN = vec3(0.0,1.0,0.0); }` });
  const m = new THREE.Mesh(g, mat); m.name = 'track-assist'; m.frustumCulled = false; m.receiveShadow = true; m.castShadow = false; m.matrixAutoUpdate = false; m.renderOrder = 3; m.visible = false; m.userData.noReflect = true; scene.add(m);
  // The scene hook runs before the scene is sorted, so a view without the assist costs nothing at all, not even an empty draw call.
  const states = new WeakMap(), prev = scene.onBeforeRender;
  scene.onBeforeRender = function (r, sc, cam, target) { prev?.call(this, r, sc, cam, target); const s = states.get(cam); m.visible = !!s && s.on > 0.01; if (!m.visible) return; U.uS.value = s.s; U.uV.value = s.v; U.uAc.value = decel(s.v); U.uOn.value = s.on; const i0 = Math.max(0, Math.floor((s.s - 3) / ds)), k = (COLS - 1) * 6; g.setDrawRange(i0 * k, Math.floor(AHEAD / ds) * k); };
  return { update(dt, game) { U.uTime.value = game.time % 3600; const V = game.allViews || game.views; for (let i = 0; i < V.length; i++) { const v = V[i], c = v.car; let s = states.get(v.camera); if (!s) { s = { on: 0, s: 0, v: 0, hint: -1, car: null }; states.set(v.camera, s); } if (!c) { s.on = 0; continue; }
    const want = c.assists?.line && v.kind !== 'broadcast' && v.rig?.mode !== 'tv' && !c.finished && !v.lookBack ? 1 : 0; if (s.car !== c) { s.car = c; s.hint = -1; s.on = 0; } s.on = dt > 0 ? s.on + (want - s.on) * Math.min(1, dt * 6) : want; if (v.lookBack || v.kind === 'broadcast' || v.rig?.mode === 'tv') s.on = 0; if (s.on < 0.01) continue;
    const p = t.project(c.renderPos.x, c.renderPos.z, s.hint); s.hint = p.i; s.s = p.s; s.v = Math.max(0, c.speed || 0); } } };
}
