// Instanced vegetation: per-view spatial culling into compact buffers, three LODs (full, light, 8-angle lit impostor), wind and leaf translucency.
import * as THREE from 'three';
import { rng, fbm, smoothstep } from '../core/noise.js';
import { SPECIES, grassTuft } from './trees.js';
import { createLeafAtlas, TILE } from './leaves.js';
import { withState } from './bake.js';
import { VINEYARDS, GROVES, FIELDS } from './zones.js';
import { HARBOUR } from './height.js';

const CHUNK = 80, FR = 8;
const KINDS = { umbrella: [101, 137, 2211], cypress: [7, 19], olive: [31, 47], oak: [60, 85, 554, 87], shrub: [5, 23], oleander: [11], palm: [3], vine: [2] };
const RANGE = { umbrella: [62, 175], cypress: [55, 150], olive: [42, 120], oak: [58, 160], shrub: [30, 80], oleander: [34, 90], palm: [60, 170], vine: [24, 58] };

const WIND = /* glsl */`
  #ifdef USE_INSTANCING
  { vec3 o=vec3(instanceMatrix[3].x,0.,instanceMatrix[3].z); float ph=o.x*.043+o.z*.061,gu=.6+.4*sin(uTime*.31+ph*.7); float a=(sin(uTime*1.15+ph)*.6+sin(uTime*2.1+ph*2.3)*.25+.35)*gu; transformed.x+=wind.x*a*.24; transformed.z+=wind.x*sin(uTime*.9+ph*1.7)*.10*gu;
    vec3 fl=vec3(sin(uTime*3.7+position.y*3.1+position.x*2.+ph),sin(uTime*4.3+position.x*2.7+position.z*3.),sin(uTime*3.3+position.z*3.3+ph)); transformed+=fl*wind.y*.028*gu; }
  #endif`;
const TRANS = /* glsl */`
  #if NUM_DIR_LIGHTS > 0
  { float fa=clamp(dot(normal,geometryViewDir)*1.6+1.,.38,1.); reflectedLight.directDiffuse*=mix(1.,fa,vTr); float bk=max(0.,dot(-normal,directLight.direction)),sc=pow(max(0.,dot(geometryViewDir,-directLight.direction)),3.); reflectedLight.directDiffuse+=directLight.color*diffuseColor.rgb*vec3(.95,1.1,.28)*vTr*(bk*.42+sc*.25+.05)*RECIPROCAL_PI; }
  #endif`;

function foliageMaterials(map, uTime, fade) {
  const mat = new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.82 }), dep = new THREE.MeshDepthMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide, depthPacking: THREE.RGBADepthPacking });
  const FADE = fade ? '\ntransformed*=smoothstep(uFade.y,uFade.x,distance(instanceMatrix[3].xyz,uEye));' : '';
  const hook = (s) => { Object.assign(s.uniforms, { uTime, uFade: { value: fade || new THREE.Vector2() } }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 wind; uniform float uTime; uniform vec2 uFade; varying float vTr;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTr=wind.z;' + WIND + FADE.replace('uEye', 'cameraPosition')); };
  dep.onBeforeCompile = hook;
  mat.onBeforeCompile = (s) => { hook(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTr;').replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor*=mix(1.,.3,vTr); material.specularF90=mix(.6,.05,vTr);').replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n' + TRANS); };
  mat.name = fade ? 'grass' : 'foliage'; mat.customProgramCacheKey = dep.customProgramCacheKey = () => 'flora' + (fade ? 'g' : ''); return { mat, dep };
}

/** Render every archetype from 8 sides into albedo and object-space normal atlases. */
function bakeImpostors(renderer, arch, map, tile) {
  const cols = FR * 2, rows = Math.ceil(arch.length / 2), mk = () => { const r = new THREE.WebGLRenderTarget(cols * tile, rows * tile, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); r.texture.anisotropy = 4; return r; }, A = mk(), N = mk();
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { map: { value: map }, mode: { value: 0 } }, vertexShader: 'attribute vec3 color; attribute vec3 wind; varying vec3 c,n; varying vec2 u; void main(){ c=color; n=normal; u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform sampler2D map; uniform float mode; varying vec3 c,n; varying vec2 u; void main(){ vec4 t=texture2D(map,u); if(t.a<.42) discard; gl_FragColor=mode<.5?vec4(sqrt(clamp(t.rgb*c,0.,1.)),1.):vec4(normalize(n)*.5+.5,1.); }' });
  const sc = new THREE.Scene(), mesh = new THREE.Mesh(arch[0].g0, m), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200); sc.add(mesh); mesh.frustumCulled = false;
  withState(renderer, () => { for (const [rt, mode] of [[A, 0], [N, 1]]) { m.uniforms.mode.value = mode; rt.scissorTest = true; rt.scissor.set(0, 0, cols * tile, rows * tile); rt.viewport.set(0, 0, cols * tile, rows * tile); renderer.setRenderTarget(rt); renderer.setClearColor(mode ? 0x80ff80 : 0x2c3018, 0); renderer.clear(); renderer.autoClear = false;
    arch.forEach((a, i) => { const b = a.g0.boundingBox, R = a.rad; mesh.geometry = a.g0; const y0 = a.y0, y1 = a.y1; for (let k = 0; k < FR; k++) { const th = k / FR * Math.PI * 2, x = (k + (i % 2) * FR) * tile, y = ((i / 2) | 0) * tile; rt.viewport.set(x, y, tile, tile); rt.scissor.set(x, y, tile, tile); rt.texture.generateMipmaps = i === arch.length - 1 && k === FR - 1; renderer.setRenderTarget(rt); cam.left = -R; cam.right = R; cam.top = (y1 - y0) / 2; cam.bottom = -cam.top; cam.updateProjectionMatrix(); cam.position.set(Math.cos(th) * 60, (y0 + y1) / 2, Math.sin(th) * 60); cam.lookAt(0, (y0 + y1) / 2, 0); renderer.render(sc, cam); } void b; }); renderer.autoClear = true; } });
  m.dispose(); return { albedo: A.texture, normal: N.texture, cols, rows };
}

function impostorMaterial(imp, tile) {
  const vert = (s) => { Object.assign(s.uniforms, { iAlb: { value: imp.albedo }, iNrm: { value: imp.normal } }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aImp; varying vec2 vA,vB,vCS; varying float vK;').replace('#include <begin_vertex>', /* glsl */`
      vec3 ctr=instanceMatrix[3].xyz; mat3 iM=mat3(instanceMatrix); float scl=length(iM[1]); vec3 dw=${'IMPDIR'}; dw.y=0.; dw=normalize(dw); vec3 dl=normalize(dw*iM); float fr=fract(atan(dl.z,dl.x)/6.2831853)*${FR}.; float f0=floor(fr); vK=fr-f0; float f1=mod(f0+1.,${FR}.);
      vec2 q=vec2(position.x,position.y); vec3 wpos=vec3(dw.z,0.,-dw.x)*q.x*aImp.y*scl+vec3(0.,1.,0.)*(aImp.z+(q.y)*aImp.w)*scl; vec3 transformed=wpos*iM/(scl*scl);
      vec2 cell=vec2(mod(aImp.x,2.)*${FR}.,floor(aImp.x*.5)); vec2 uvq=vec2(q.x*.5+.5,q.y)*${(1 - 3 / tile).toFixed(4)}+${(1.5 / tile).toFixed(5)}; vA=(cell+vec2(f0,0.)+uvq)/vec2(${imp.cols}.,${imp.rows}.); vB=(cell+vec2(f1,0.)+uvq)/vec2(${imp.cols}.,${imp.rows}.); vCS=normalize(vec2(iM[0].x,iM[0].z));`); };
  const FS = /* glsl */`uniform sampler2D iAlb,iNrm; varying vec2 vA,vB,vCS; varying float vK; vec4 impA(){ float k=smoothstep(.3,.7,vK); vec4 a=mix(texture2D(iAlb,vA),texture2D(iAlb,vB),k); vec2 d=fwidth(vA)*vec2(${imp.cols * tile}.,${imp.rows * tile}.); float l=max(0.,log2(max(d.x,d.y))); a.a*=1.+l*.22; return a; }`;
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }); mat.name = 'impostor';
  mat.onBeforeCompile = (s) => { vert(s); s.vertexShader = s.vertexShader.replace('IMPDIR', 'cameraPosition-ctr'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FS).replace('#include <map_fragment>', 'vec4 ia=impA(); if(ia.a<.45) discard; diffuseColor.rgb*=ia.rgb*ia.rgb;')
    .replace('#include <normal_fragment_begin>', 'vec3 on=mix(texture2D(iNrm,vA).xyz,texture2D(iNrm,vB).xyz,smoothstep(.3,.7,vK))*2.-1.; vec3 wn=vec3(vCS.x*on.x-vCS.y*on.z,on.y,vCS.y*on.x+vCS.x*on.z); vec3 normal=normalize((viewMatrix*vec4(wn,0.)).xyz); vec3 nonPerturbedNormal=normal;').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor*=.3; material.specularF90=.05;').replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\n' + TRANS.replaceAll('vTr', '1.')); };
  const dep = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); dep.onBeforeCompile = (s) => { vert(s); s.vertexShader = s.vertexShader.replace('IMPDIR', 'vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z)'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FS).replace('#include <map_fragment>', 'if(impA().a<.45) discard;'); };
  return { mat, dep };
}

export function createFlora({ scene, renderer, quality, track }, field, plan, control) {
  const uTime = { value: 0 }, atlas = createLeafAtlas(quality.textures >= 2048 ? 2048 : 1024), dens = Math.min(1.15, 0.35 + quality.foliage * 0.65), lodK = quality.foliage >= 1 ? 1 : 0.55 + quality.foliage * 0.4;
  const arch = [], byKind = {};
  for (const kind in KINDS) byKind[kind] = KINDS[kind].map((seed) => { const g0 = SPECIES[kind](seed, 1), g1 = SPECIES[kind](seed, 0.24), b = g0.boundingBox, a = { id: arch.length, kind, g0, g1, rad: Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z) * 1.02, y0: Math.max(-1.8, b.min.y), y1: b.max.y * 1.01, r: RANGE[kind].map((v) => v * lodK) }; arch.push(a); return a; });
  const tile = quality.textures >= 2048 ? 192 : 128, imp = bakeImpostors(renderer, arch, atlas, tile), im = impostorMaterial(imp, tile), fm = foliageMaterials(atlas, uTime);

  // ---- placement ----
  const chunks = new Map(), R = rng(20240), D = new THREE.Object3D(), tint = new THREE.Color(); let total = 0;
  const put = (kind, x, z, s = 1, o = {}) => {
    if (plan.reserved(x, z)) return;
    const list = byKind[kind], a = list[(R() * list.length) | 0], y = o.y ?? field.height(x, z); D.position.set(x, y - 0.05, z); D.rotation.set((R() - 0.5) * 0.05, R() * 6.283, (R() - 0.5) * 0.05); D.scale.setScalar(s * (kind === 'vine' || kind === 'palm' ? 0.9 + R() * 0.2 : kind === 'olive' ? 0.72 + R() * 0.5 : 0.66 + Math.pow(R(), 1.5) * 0.78)); if (kind === 'shrub') D.scale.multiplyScalar(0.65 + R() * R() * 0.95); D.updateMatrix(); const v = kind === 'shrub' ? 0.7 + R() * 0.55 : 0.86 + R() * 0.28, stand = fbm(x * 0.017 + 70, z * 0.017, 2) * 0.55, w = Math.max(-0.1, (R() - 0.5) * 0.3 + stand + 0.06); if (kind === 'oak' && R() < 0.035) tint.setRGB(1.75, 1.05, 0.6); else tint.setRGB(v * (1 + w), v * (1 + w * 0.15), v * (1 - w * 0.7));
    const far = Math.hypot(x, z) > 1000, cs = far ? 320 : CHUNK, k = (far ? 'f' : '') + Math.floor(x / cs) + ',' + Math.floor(z / cs); let c = chunks.get(k); if (!c) chunks.set(k, c = { items: [], x: (Math.floor(x / cs) + 0.5) * cs, z: (Math.floor(z / cs) + 0.5) * cs, r: cs * 0.72 + 9, y0: 1e9, y1: -1e9 }); c.items.push({ a, m: D.matrix.toArray(), c: [tint.r, tint.g, tint.b], x, y, z }); c.y0 = Math.min(c.y0, y); c.y1 = Math.max(c.y1, y); total++;
    if (!far && kind !== 'vine' && kind !== 'shrub' && kind !== 'palm') control.splat(x, z, a.rad * s * 1.5, 0, kind === 'olive' ? 0.45 : 0.95);
  };
  const scatter = (x0, x1, z0, z1, step, fn) => { for (let z = z0; z < z1; z += step) for (let x = x0; x < x1; x += step) fn(x + R() * step, z + R() * step); };
  const nA = (x, z) => fbm(x * 0.0062 + 11, z * 0.0062, 3), nB = (x, z) => fbm(x * 0.0048 - 5, z * 0.0048 + 21, 3), nC = (x, z) => fbm(x * 0.021 + 3, z * 0.021 + 8, 2);
  const taken = new Set(), claim = (x, z, r) => { const g = 4, i0 = Math.floor((x - r) / g), i1 = Math.floor((x + r) / g), j0 = Math.floor((z - r) / g), j1 = Math.floor((z + r) / g); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (taken.has(i * 4096 + j)) return false; for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) taken.add(i * 4096 + j); return true; };
  const crop = (x, z) => plan.vineyard(x, z, 5) || plan.grove(x, z, 5) || plan.field(x, z, 3), glade = (x, z) => fbm(x * 0.0095 + 31, z * 0.0095 - 17, 2) > 0.13, ok = (x, z, m) => z < 346 && plan.free(x, z, m) && !crop(x, z) && field.height(x, z) > 2.2;
  // cypress avenues along the lanes and round the farmsteads
  plan.roads.forEach((r, ri) => r.pts.forEach((p, i) => { const run = fbm(i * 0.02 + ri * 9, 3.3, 2) > 0.02; if (p.ok && run && i % 2 === 0) for (const s of [-1, 1]) { const x = p.x - p.tz * s * 5.6, z = p.z + p.tx * s * 5.6; if (plan.free(x, z, 0) && claim(x, z, 1.2)) put('cypress', x, z, 0.82); } }));
  for (const f of plan.farms) for (let i = 0; i < 9; i++) { const a = f.a + i * 0.62, d = 15 + R() * 7, x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d; if (field.beyond(x, z) > 7 && claim(x, z, 1.5)) put(i % 3 === 0 ? 'umbrella' : i % 3 === 1 ? 'cypress' : 'oak', x, z, 0.85); }
  for (const g of GROVES) for (let z = g.z0; z < g.z1; z += 7.5) for (let x = g.x0; x < g.x1; x += 7.5) { const px = x + R() * 1.6, pz = z + R() * 1.6; if (plan.free(px, pz, 2) && plan.steep(px, pz) < 0.5 && R() < 0.94) put('olive', px, pz, 0.95); }
  if (quality.foliage > 0.3) for (const g of VINEYARDS) for (let x = Math.ceil(g.x0 / 2.5) * 2.5 + 0.625; x < g.x1; x += 2.5) for (let z = g.z0; z < g.z1; z += 1.45) if (plan.free(x, z, 1.5) && plan.steep(x, z) < 0.42) put('vine', x, z, 1);
  // heroes: groups framing the circuit just behind the fences
  for (let s = 0; s < track.length; s += 9) for (const side of [-1, 1]) { const g = fbm(s * 0.011 + side * 40, 1.7, 2), w = track.at(side > 0 ? track.wallR : track.wallL, s), q = track.point(s, side * (w + 7 + R() * 20)); if (g > -0.02 && ok(q.x, q.z, 3) && plan.steep(q.x, q.z) < 0.6 && claim(q.x, q.z, 3)) put(g > 0.2 ? 'oak' : R() < 0.78 ? 'umbrella' : 'cypress', q.x, q.z, 0.95); else if (g < -0.12 && ok(q.x, q.z, 1) && claim(q.x, q.z, 1)) put(R() < 0.4 ? 'oleander' : 'shrub', q.x, q.z, 1.15); }
  scatter(-1020, 1040, -900, 344, 7.6 / Math.sqrt(dens), (x, z) => { const a = nA(x, z), b = nB(x, z), n = smoothstep(60, -420, z); let kind = null; if (a > 0.10 - n * 0.03 && R() < smoothstep(0.08, 0.26, a) * 0.9) kind = 'umbrella'; else if (b > 0.05 - n * 0.16 && R() < smoothstep(0.03 - n * 0.16, 0.26, b) * 0.9) kind = R() < 0.9 ? 'oak' : 'cypress'; else if (R() < 0.013) kind = R() < 0.4 ? 'olive' : R() < 0.6 ? 'umbrella' : 'oak'; if (!kind || !ok(x, z, 3) || glade(x, z) && R() < 0.93 || plan.steep(x, z) > 0.75 || !claim(x, z, kind === 'umbrella' ? 3.4 : 2.6)) return; for (let u = 0, m = R() < 0.62 ? 1 + (R() * 2.4 | 0) : 0; u < m; u++) { const a = R() * 6.283, d = 1.6 + R() * 3.2, ux = x + Math.cos(a) * d, uz = z + Math.sin(a) * d; if (ok(ux, uz, 1)) put('shrub', ux, uz, 0.6 + R() * 0.8); } put(kind, x, z, kind === 'oak' ? 0.92 : 0.95); });
  // hedgerow trees round the fields
  for (const [cx, cz, hx, hz, a] of FIELDS) for (const [ux, uz, vx, vz] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) { const L = Math.hypot((vx - ux) * hx, (vz - uz) * hz), n = L / 5 | 0; if (R() < 0.3) continue; for (let i = 0; i < n; i++) { if (R() < 0.35) continue; const t = (i + R() * 0.7) / n, u = (ux + (vx - ux) * t) * (hx + 5), v = (uz + (vz - uz) * t) * (hz + 5), x = cx + u * Math.cos(a) + v * Math.sin(a), z = cz - u * Math.sin(a) + v * Math.cos(a); if (!plan.field(x, z, 1) && plan.free(x, z, 2) && z < 340 && field.height(x, z) > 2.5 && claim(x, z, 1)) put(R() < 0.62 ? 'shrub' : R() < 0.75 ? 'oak' : 'cypress', x, z, 0.9); } }
  scatter(-900, 900, -640, 384, 5.2 / Math.sqrt(dens), (x, z) => { const e = Math.max(smoothstep(-0.02, 0.12, nA(x, z)) * smoothstep(0.3, 0.12, nA(x, z)), smoothstep(-0.06, 0.08, nB(x, z)) * smoothstep(0.26, 0.1, nB(x, z))), c = nC(x, z), p = e * 0.42 * smoothstep(-0.2, 0.2, c) + smoothstep(0.12, 0.3, c) * 0.62 + smoothstep(0.3, 0.7, plan.steep(x, z)) * 0.3; if (z > 346) { if (R() < 0.2 && z < field.coastZ(x) - 13 && plan.free(x, z, 1)) put(R() < 0.25 ? 'oleander' : 'shrub', x, z, 0.6 + R() * 0.6); return; } if (R() < p && ok(x, z, 1)) put('shrub', x, z, 0.7 + R() * 0.75); });
  scatter(-2600, 2700, -2700, 1100, 21 / Math.sqrt(dens), (x, z) => { if (Math.abs(x) < 1040 && z > -900) return; const f = fbm(x * 0.0021 + 4, z * 0.0021 - 9, 4), r = Math.hypot(x, z); if (R() > smoothstep(-0.12, 0.14, f) * smoothstep(3200, 1500, r) * 0.95) return; if (field.landAt(x, z) < 25) return; const y = field.height(x, z); if (y < 3 || y > 620 || plan.steep(x, z, 14) > 0.95) return; if (fbm(x * 0.006 + 9, z * 0.006, 2) > 0.16) return; put(f > 0.1 ? (R() < 0.8 ? 'oak' : 'umbrella') : R() < 0.5 ? 'umbrella' : R() < 0.85 ? 'oak' : 'cypress', x, z, 0.9 + R() * 0.55); });
  for (let x = HARBOUR.x0 - 60; x < HARBOUR.x1 + 70; x += 11) if (plan.roadDist(x, 371) > 4 && field.beyond(x, 371) > 6) put('palm', x, 371 + R() * 1.2, 0.92);
  for (let x = -700; x < 200; x += 26) { const px = x + R() * 14, pz = field.coastZ(px) - 13 - R() * 7; if (!field || field.beyond(px, pz) < 9 || pz < 360) continue; put(R() < 0.6 ? 'palm' : 'shrub', px, pz, 0.9); }

  // ---- buffers (after town/ has added its garden trees) ----
  const st = {}; const finish = () => Object.assign(st, build()); const build = () => {
  const meshes = []; const inst = (g, mat, dep, cap, name, cast) => { const m = new THREE.InstancedMesh(g, mat, cap); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false; m.castShadow = cast; m.receiveShadow = true; m.customDepthMaterial = dep; m.name = name; m.matrixAutoUpdate = false; scene.add(m); meshes.push(m); return m; };
  const counts = arch.map(() => 0); for (const c of chunks.values()) for (const i of c.items) counts[i.a.id]++;
  for (const a of arch) { const cap = Math.min(counts[a.id], a.kind === 'vine' ? 1800 : 420) || 1; a.cap = cap; a.m0 = inst(a.g0, fm.mat, fm.dep, Math.min(cap, a.kind === 'vine' ? 900 : 160), a.kind + '0', false); a.m1 = inst(a.g1, fm.mat, fm.dep, cap, a.kind + '1', false); }
  const quad = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
  const mkImp = (cap, name, mat, cast) => { const g = quad(), at = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aImp', at); const m = inst(g, mat, im.dep, cap, name, cast); m.aImp = at; return m; };
  const impM = mkImp(total, 'impostors', im.mat, true), hidden = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); void hidden;
  const proxyMat = im.mat.clone(); proxyMat.onBeforeCompile = im.mat.onBeforeCompile; proxyMat.colorWrite = false; proxyMat.depthWrite = false; /* every tree throws its shadow through the 2-triangle sun-facing impostor */ const proxy = mkImp(2600, 'treeShadows', proxyMat, true);
  for (const c of chunks.values()) { const n = c.items.length; c.y = (c.y0 + c.y1) / 2 + 5; c.r = Math.hypot(c.r, (c.y1 - c.y0) / 2 + 8); c.M = new Float32Array(n * 16); c.C = new Float32Array(n * 3); c.I = new Float32Array(n * 4); c.items.forEach((t, i) => { c.M.set(t.m, i * 16); c.C.set(t.c, i * 3); c.I.set([t.a.id, t.a.rad, t.a.y0, t.a.y1 - t.a.y0], i * 4); }); c.max = Math.max(...c.items.map((t) => t.a.r[1])); }
  const list = [...chunks.values()], fr = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere(), eyes = [], frs = [];

  // ---- near grass, generated lazily in 20 m tiles ----
  const gFade = new THREE.Vector2(48, 78), gm = foliageMaterials(atlas, uTime, gFade), G = 20, gt = new Map(), gCap = Math.round(15000 * dens), grass = quality.foliage > 0.3 ? [inst(grassTuft(TILE.grass, 2, 0.95, 0.52), gm.mat, gm.dep, gCap, 'grassA', false), inst(grassTuft(TILE.wild, 2, 1.05, 0.78), gm.mat, gm.dep, gCap >> 1, 'grassB', false)] : [];
  const grassTile = (i, j) => { const k = i * 8192 + j; let t = gt.get(k); if (t) return t; const r = rng(k + 77), L = [[], []], CC = [[], []], n = Math.round(G * G * 1.5 * dens); if (gt.size > 260) gt.clear(); let y0 = 0;
    for (let q = 0; q < n; q++) { const x = (i + r()) * G, z = (j + r()) * G, f = field.beyond(x, z); if (f < 2.4 || plan.reserved(x, z) || f > 46 && r() < 0.6 || z > 356 || plan.roadDist(x, z) < 3.4 ) continue; const lit = control.at(x, z, 0); if (r() < lit * 0.55 || plan.steep(x, z, 1.5) > 0.55 || plan.vineyard(x, z) && r() < 0.6 || plan.field(x, z, 0)) continue; const w = fbm(x * 0.03 + 50, z * 0.03, 2), b = w > 0.02 + r() * 0.2 ? 1 : 0, y = field.height(x, z), s = (0.55 + r() * 0.75) * (f < 7 ? 0.7 : 1); y0 = y; D.position.set(x, y - 0.02, z); D.rotation.set(0, r() * 6.3, 0); D.scale.set(s, s * (0.8 + r() * 0.5), s); D.updateMatrix(); for (const e of D.matrix.elements) L[b].push(e); const g = control.at(x, z, 1), v = 0.8 + r() * 0.45; CC[b].push(v * (1.25 - g * 0.35), v * 1.05, v * (0.85 + 0.1 * g)); }
    t = { M: L.map((a) => new Float32Array(a)), C: CC.map((a) => new Float32Array(a)), x: (i + 0.5) * G, z: (j + 0.5) * G, y: y0 }; gt.set(k, t); return t; };

  const push = (m, n, M, C, o, cnt) => { m.instanceMatrix.array.set(o || cnt !== undefined ? M.subarray(o * 16, (o + cnt) * 16) : M, n * 16); m.instanceColor.array.set(o || cnt !== undefined ? C.subarray(o * 3, (o + cnt) * 3) : C, n * 3); };
  const flush = (m) => { for (const [a, s] of [[m.instanceMatrix, 16], [m.instanceColor, 3], [m.aImp, 4]]) if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, m.count * s); a.needsUpdate = true; } m.visible = m.count > 0; };
  function update(dt, time, views) {
    uTime.value = time; eyes.length = 0; for (let i = 0; i < views.length; i++) { const c = views[i].camera; c.updateMatrixWorld(); frs[i] = (frs[i] || new THREE.Frustum()).setFromProjectionMatrix(pm.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); eyes.push(c.matrixWorld.elements); } void fr;
    for (const m of meshes) m.count = 0;
    for (const c of list) {
      let d = 1e9, vis = false; for (let i = 0; i < eyes.length; i++) { const e = eyes[i], q = Math.hypot(e[12] - c.x, e[13] - c.y, e[14] - c.z) - c.r; if (q < d) d = q; if (!vis) { sph.center.set(c.x, c.y, c.z); sph.radius = c.r + 30; vis = q < 70 || frs[i].intersectsSphere(sph); } }
      if (!vis) continue; const n = c.items.length;
      if (d > c.max) { const k = impM.count; push(impM, k, c.M, c.C); impM.aImp.array.set(c.I, k * 4); impM.count = k + n; continue; }
      for (let i = 0; i < n; i++) { const t = c.items[i], a = t.a; let q = 1e9; for (let e = 0; e < eyes.length; e++) q = Math.min(q, Math.hypot(eyes[e][12] - t.x, eyes[e][13] - t.y - 4, eyes[e][14] - t.z)); let m = q < a.r[0] ? a.m0 : q < a.r[1] ? a.m1 : impM; if (m === a.m0 && m.count >= m.instanceColor.count) m = a.m1; if (m === a.m1 && m.count >= m.instanceColor.count) m = impM; push(m, m.count, c.M, c.C, i, 1); if (m === impM) impM.aImp.array.set(c.I.subarray(i * 4, i * 4 + 4), m.count * 4); else if (a.kind !== 'vine' && proxy.count < 2600) { push(proxy, proxy.count, c.M, c.C, i, 1); proxy.aImp.array.set(c.I.subarray(i * 4, i * 4 + 4), proxy.count * 4); proxy.count++; } m.count++; }
    }
    if (grass.length) for (let v = 0; v < eyes.length; v++) { const ex = eyes[v][12], ez = eyes[v][14], n = Math.ceil(gFade.y / G), ci = Math.floor(ex / G), cj = Math.floor(ez / G); for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { const x = (ci + i + 0.5) * G, z = (cj + j + 0.5) * G; if (Math.hypot(x - ex, z - ez) > gFade.y + 12 || Math.abs(eyes[v][13] - 20) > 200) continue; const f = field.beyond(x, z); if (f < -13 || f > 900) continue; const t = grassTile(ci + i, cj + j); sph.center.set(x, t.y || eyes[v][13], z); sph.radius = 19; if (!frs[v].intersectsSphere(sph)) continue; for (let b = 0; b < 2; b++) { const m = grass[b], cnt = t.C[b].length / 3; if (cnt && m.count + cnt <= m.instanceColor.count) { push(m, m.count, t.M[b], t.C[b]); m.count += cnt; } } } }
    for (const m of meshes) flush(m);
  }
  return { update, meshes, chunks: list }; };
  return { finish, put, arch, byKind, atlas, imp, update: (...a) => st.update(...a), get total() { return total; }, get meshes() { return st.meshes; }, get chunks() { return st.chunks; } };
}
