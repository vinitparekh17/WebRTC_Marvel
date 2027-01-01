// Everything flat between the walls: road, kerbs, painted run-off, verge, gravel, decals. The strips share exact edges, so there is
// no overlap and nothing to z-fight; all paint is evaluated analytically per pixel and box-filtered, so it never shimmers.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng, clamp, lerp } from '../core/noise.js';
import { createPaint } from './signs.js';

export const TEAL = '#0b6b74', IVORY = '#e9e4d6', VERMILION = '#c0301c';

/** MeshStandardMaterial whose surface comes from `body`, which writes: vec3 sCol; float sRough, sMetal; vec3 sN (world); optional sEmit. */
export function surfaceMaterial(key, uniforms, { vPars = '', vMain = '', fPars = '', body = '', params = {} }) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, ...params });
  m.name = key; m.customProgramCacheKey = () => `track:${key}`; m.userData.uniforms = uniforms;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp; varying vec3 vWn;\n${vPars}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvec3 wNrm = objectNormal;\n${vMain}\n#ifdef USE_INSTANCING\nvWp = (instanceMatrix*vec4(transformed,1.0)).xyz; vWn = mat3(instanceMatrix)*wNrm;\n#else\nvWp = transformed; vWn = wNrm;\n#endif`); // all track meshes live in world space
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp; varying vec3 vWn;\n${LIB}\n${fPars}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nvec3 sCol = diffuseColor.rgb, sEmit = vec3(0.0); float sRough = 0.9, sMetal = 0.0, sSpec = 1.0, sGlare = 1.0; // sSpec: cavity shadowing of the highlight on rough ground\n vec3 sN = normalize(vWn);\n${body}\ndiffuseColor.rgb = max(sCol, vec3(0.0));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(sRough, 0.04, 1.0);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sMetal;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(sN, 0.0)).xyz);').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= sSpec; material.specularColorBlended *= sSpec; material.specularF90 *= sSpec;').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular *= sGlare;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = sEmit;');
  };
  return m;
}
const LIB = /* glsl */`
float boxf(float x, float a, float b, float w){ return max(0.0, min(x+w*0.5,b)-max(x-w*0.5,a))/w; }
float full(float x){ return smoothstep(0.34,0.66,x); } // fbm sits near 0.5: stretch it to the full range
float sqw(float x, float w){ w = max(w,1e-4); return 2.0*(abs(fract((x-0.5*w)*0.5)-0.5)-abs(fract((x+0.5*w)*0.5)-0.5))/w; }
float h11(float n){ return fract(sin(n*127.1)*43758.5453); }
// two differently rotated copies of a tile, joined by height along a noise frontier: no visible repeat
void stoch(sampler2D M, sampler2D Nm, vec2 p, vec2 dx, vec2 dy, float tile, float sel, out vec4 c, out vec4 n){
  float k = 1.0/tile; mat2 R = mat2(0.7986,0.6018,-0.6018,0.7986)*0.87; vec2 q = R*p;
  vec4 a = textureGrad(M,p*k,dx*k,dy*k), b = textureGrad(M,q*k+0.37,R*dx*k,R*dy*k); float w = smoothstep(0.36,0.64, sel + (b.a-a.a)*0.35);
  vec4 na = textureGrad(Nm,p*k,dx*k,dy*k), nb = textureGrad(Nm,q*k+0.37,R*dx*k,R*dy*k); nb.xy = (nb.xy-0.5)*(R/0.87)+0.5; // transpose(R)*n written as n*R
  c = mix(a,b,w); c.rgb *= c.rgb; n = mix(na,nb,w); n.xy = (n.xy-0.5)*4.0; }
`;
const ASPHALT = /* glsl */`
uniform sampler2D tAsM, tAsN, tNoise;
void asphalt(vec2 p, vec2 dx, vec2 dy, vec4 nz, vec4 nf, out vec3 c, out vec2 g, out float r){ vec4 m, n; stoch(tAsM,tAsN,p,dx,dy,2.0,nz.y*0.5+nf.x*0.5,m,n); float mc = texture2D(tNoise,p*0.31+0.13).z; c = m.rgb*(0.70+0.60*nz.x)*(0.82+0.36*nf.y)*(0.86+0.28*mc)*n.b; g = n.xy*0.85; r = n.a; }
`;

export function createSurface(ctx, line, tex) {
  const { scene, track: t, quality } = ctx, N = t.N, L = t.length, CH = 11, sAt = (i) => (i / N) * L, LOW = quality.name === 'low', ST = LOW && N % 2 === 0 ? 2 : 1; // half the rings on low
  const U = { tAsM: { value: tex.asphalt.map }, tAsN: { value: tex.asphalt.nrm }, tNoise: { value: tex.noise }, tGrM: { value: tex.grass.map }, tGrN: { value: tex.grass.nrm }, tGvM: { value: tex.gravel.map }, tGvN: { value: tex.gravel.nrm }, tCoM: { value: tex.concrete.map }, tCoN: { value: tex.concrete.nrm }, uL: { value: L } };
  const main = (i) => (t.z[i] > 312 && Math.abs(t.x[i]) < 420 ? 1 : 0);
  // strip mesher: lats(i) -> lateral offsets, attr(i, lat, j) -> [vec4 A, vec4 B]
  const strip = (lats, attr, mat, name, skip = null, drop = null, into = null) => {
    for (let c = 0; c < CH; c++) {
      const i0 = Math.round((c * N) / CH / ST) * ST, i1 = c === CH - 1 ? N : Math.round(((c + 1) * N) / CH / ST) * ST, P = [], Q = [], A = [], B = [], ix = []; let m = 0;
      for (let i = i0; i <= i1; i += ST) {
        const k = i % N, s = sAt(k), l = lats(k); m = l.length;
        l.forEach((lat, j) => {
          const e = 0.03, y = t.profile(s, lat), h = Math.hypot(t.tx[k], t.tz[k]); let sl = (t.profile(s, lat + e) - t.profile(s, lat - e)) / (2 * e); const sg = t.ty[k] / h;
          let nx = -sl * t.rx[k] - sg * t.tx[k] / h, nz = -sl * t.rz[k] - sg * t.tz[k] / h; const q = Math.hypot(nx, 1, nz); P.push(t.x[k] + t.rx[k] * lat, y - (drop ? drop(j, m) : 0), t.z[k] + t.rz[k] * lat); Q.push(nx / q, 1 / q, nz / q);
          const [a, b] = attr(k, lat, j, i === N ? L : s); A.push(...a); B.push(...b);
        });
      }
      for (let i = 0; i < (i1 - i0) / ST; i++) { if (skip && skip((i0 + i * ST) % N)) continue; for (let j = 0; j < m - 1; j++) { const a = i * m + j, b = a + m; ix.push(a, b, a + 1, a + 1, b, b + 1); } }
      if (!ix.length) continue;
      // wind so that the faces look up
      let up = 0; for (let q = 0; q < ix.length; q += 3) { const a = ix[q] * 3, b = ix[q + 1] * 3, d = ix[q + 2] * 3; up += (P[b + 2] - P[a + 2]) * (P[d] - P[a]) - (P[b] - P[a]) * (P[d + 2] - P[a + 2]); }
      if (up < 0) for (let q = 0; q < ix.length; q += 3) { const w = ix[q + 1]; ix[q + 1] = ix[q + 2]; ix[q + 2] = w; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Q, 3)); g.setAttribute('aA', new THREE.Float32BufferAttribute(A, 4)); g.setAttribute('aB', new THREE.Float32BufferAttribute(B, 4)); g.setIndex(ix); if (into) { (into[c] ||= []).push(g); continue; } addMesh(g, mat, name);
    }
  };
  const addMesh = (g, mat, name) => { g.computeBoundingSphere(); const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.name = `track-${name}`; mesh.userData.noReflect = name === 'kerb'; scene.add(mesh); };
  const flush = (into, mat, name) => into.forEach((l) => l && addMesh(l.length > 1 ? mergeGeometries(l) : l[0], mat, name));
  const common = { vPars: 'attribute vec4 aA; attribute vec4 aB; varying vec4 vA; varying vec4 vB;', vMain: 'vA = aA; vB = aB;' };
  const PRE = /* glsl */`vec2 p = vWp.xz, dx = dFdx(p), dy = dFdy(p); vec4 nz = texture2D(tNoise, p*0.0113), nf = texture2D(tNoise, p*0.083+0.31); `;

  /* ---- road ---- */
  const road = surfaceMaterial('road', U, { ...common, fPars: `varying vec4 vA; varying vec4 vB; ${ASPHALT} uniform float uL;`, body: /* glsl */`{ ${PRE}
    float s = vA.x, lat = vA.y, hw = vA.z, off = vB.x, brk = vB.y, crn = vB.z; float fl = fwidth(lat)+1e-4, fs = fwidth(s)+1e-4; float al = abs(lat);
    vec3 c; vec2 g; float r; asphalt(p,dx,dy,nz,nf,c,g,r);
    // three paver lanes of slightly different mix, with sealed seams that wander a little
    float wob = (nf.x-0.5)*0.05, sm = hw*0.34, lane = lat < -sm ? 0.0 : lat < sm ? 1.0 : 2.0, bay = floor(s/173.0); float age = h11(bay*1.7+0.4); c *= 1.12*(0.86+0.28*age)*(0.86+0.28*h11(lane+bay*3.0)); float m1 = full(texture2D(tNoise,vec2(lat*0.032+0.1,s*0.0062)).x), m2 = full(texture2D(tNoise,p*0.027+0.4).y), m3 = full(texture2D(tNoise,vec2(lat*0.021,s*0.0013)+0.6).w); c *= (0.80+0.40*m1)*(0.86+0.28*m2)*(0.88+0.24*m3); r += (m2-0.5)*0.03;
    // the joint drifts with the paver, opens and closes, and is banded with sealant only in places; it dissolves into the surface with distance
    float ja = lat < 0.0 ? 0.17 : 0.63; vec4 w1 = texture2D(tNoise,vec2(s*0.0021,ja)), w2 = texture2D(tNoise,vec2(s*0.0127,ja+0.2)); float ln = al-sm+(w1.x-0.5)*1.1+(w2.x-0.5)*0.22+(nf.x-0.5)*0.07;
    float open = smoothstep(0.40,0.56,w2.y*0.55+w1.w*0.45), band = smoothstep(0.50,0.60,w1.y*0.6+w2.w*0.4)*smoothstep(0.30,0.46,nf.y*0.5+w2.x*0.5), jw = 0.014+0.030*band*(0.6+0.8*nf.w);
    float seam = boxf(ln,-jw,jw,fl)*max(open*0.62,band)*mix(0.10,1.0,smoothstep(0.085,0.016,fl)); float ds0 = (fract(s/173.0+0.5)-0.5)*173.0; seam += 0.7*boxf(ds0+(texture2D(tNoise,vec2(lat*0.06,bay*0.37)).x-0.5)*0.5,-0.035,0.035,fs); float dj = (fract(s/28.83+0.5)-0.5)*28.83; seam += 0.4*boxf(dj+(texture2D(tNoise,vec2(lat*0.09,0.4)).x-0.5)*0.35,-0.02,0.02,fs)*step(0.55,h11(floor(s/28.83+0.5)+lane*7.0))*step(0.45,nf.y+0.1);
    float seamW = clamp(seam*(0.55+0.45*nf.z),0.0,1.0)*0.52; c = mix(c, c*0.30+vec3(0.006), seamW); r = mix(r, 0.80, seamW*0.6);
    // patch repairs: one candidate per 46 m cell
    float lat2 = lat, pch = 0.0; float pc = floor(s/46.0), pr = h11(pc+3.7); if(pr > 0.34){ float a0 = 6.0+16.0*h11(pc+9.1), a1 = a0+3.0+16.0*h11(pc+1.3), b0 = mix(-hw+0.5,hw-4.2,h11(pc+5.5)), b1 = b0+1.7+2.2*h11(pc+7.7), u = s-pc*46.0; { vec2 wb = (texture2D(tNoise,p*0.21+0.7).xw-0.5)*0.34+(texture2D(tNoise,p*0.9).xy-0.5)*0.16; u += wb.x; lat2 += wb.y*0.8; float cx = min(u-a0,a1-u), cy = min(lat2-b0,b1-lat2), rd = 0.3-min(cx,0.3), re = 0.3-min(cy,0.3); if(cx > 0.0 && cy > 0.0 && rd*rd+re*re > 0.09 && h11(pc+6.1) > 0.45) u = -50.0; } float inn = boxf(u,a0,a1,fs)*boxf(lat2,b0,b1,fl), outl = boxf(u,a0-0.07,a1+0.07,fs)*boxf(lat2,b0-0.07,b1+0.07,fl)-inn; outl *= 0.35+0.65*smoothstep(0.40,0.55,nf.x*0.6+nf.z*0.4); pch = inn*(pr>0.82 ? 0.55 : -0.55); c *= mix(1.0, pr>0.82 ? 1.34 : 0.56+0.22*h11(pc+2.2), inn); r = mix(r, 0.84, inn*0.5); c = mix(c, c*0.3+vec3(0.006), clamp(outl,0.0,1.0)*0.55); }
    // off-line dust and marbles, then rubber laid along the line in two overlapping wheel paths
    float d = lat-off, ad = abs(d); float dust = smoothstep(1.9,4.4,ad)*(0.45+0.55*crn); c = mix(c, c*1.22+vec3(0.016,0.013,0.008), dust*(0.35+0.65*full(nf.x))); 
    float mar = smoothstep(0.66,0.74,texture2D(tNoise,p*1.7).z)*dust*crn*smoothstep(0.09,0.02,fl); c = mix(c, vec3(0.012), mar*0.7);
    float st = texture2D(tNoise, vec2(lat*0.115, s*0.0021)).y, st2 = texture2D(tNoise, vec2(lat*0.43+0.2, s*0.0063)).x, st3 = texture2D(tNoise, vec2(0.6+lat*0.031, s*0.0119)).x;
    float wide = 1.25+0.5*crn; float rub = exp(-d*d/(wide*wide*1.7))*(0.36+0.34*crn+0.34*brk) + (exp(-pow((ad-0.79)/0.30,2.0)))*(0.14+0.28*brk+0.10*crn); rub += exp(-d*d/11.0)*0.12; rub *= 1.62; rub *= 0.62+0.55*full(st); rub *= 0.66+0.50*full(st2); rub *= 0.80+0.32*full(st3); rub += 0.24*smoothstep(0.55,0.95,full(st2)*0.6+full(st)*0.4)*smoothstep(5.0,1.0,ad)*(0.5+0.5*max(brk,crn));
    // launch rubber behind the start line
    float sl = s > uL*0.5 ? s-uL : s; if(sl > -110.0 && sl < 40.0){ float ab = abs(al-3.2), w2 = exp(-pow((abs(ab)-0.78)/0.24,2.0)); float q = fract((-10.0-sl)/16.0 + (lat>0.0?0.5:0.0)); rub += w2*smoothstep(0.05,0.35,q)*(0.55+0.45*st2)*0.40*smoothstep(-108.0,-98.0,sl)*smoothstep(10.0,-20.0,sl); }
    rub = clamp(rub,0.0,0.92); vec3 rc = vec3(0.0125,0.0123,0.0122); c = mix(c, rc+c*0.10, rub); r = mix(r, 0.88-0.08*nf.y, rub*0.8);
    // soil and grit dragged over the painted edge
    float spill = smoothstep(0.75,0.0,hw-al+(full(nf.x)-0.5)*0.7)*0.55; c = mix(c, vec3(0.125,0.098,0.066)*(0.7+0.6*nf.y), spill*(1.0-0.6*rub)); g *= 1.0-0.55*rub;
    // paint
    // turf and soil creep over the outside of the line: a thin feathered fringe, now and then a deeper tongue
    vec4 e1 = texture2D(tNoise,p*0.45), e2 = texture2D(tNoise,p*2.3); float ew = 0.06+0.13*full(e1.y)+0.24*smoothstep(0.58,0.74,nf.x*0.5+e1.x*0.5); float creep = smoothstep(ew,ew-0.13,hw-al+(e2.x-0.5)*0.16+(e2.y-0.5)*0.10)*(0.55+0.45*smoothstep(0.35,0.65,e2.z));
    // age of the line itself: rubbed thin in places, hair cracks, grit in the pores
    float crk = smoothstep(0.016+fl*0.5,0.0,abs(texture2D(tNoise,p*1.7+0.17).x-0.5))*smoothstep(0.03,0.008,fl), lw = (0.66+0.34*smoothstep(0.34,0.56,e1.x*0.5+e2.y*0.5))*(0.84+0.16*smoothstep(0.35,0.60,e2.z))*(1.0-0.35*crk); lw *= 1.0-0.28*smoothstep(0.26,0.12,hw-al);
    float worn = smoothstep(0.30,0.62,nf.y+0.35*(nf.z-0.5)+0.12); float paint = boxf(al,hw-0.27,hw-0.12,fl)*lw;
    if(sl > -170.0 && sl < 6.0){ float q = -10.0-sl; float ki = floor(q/8.0+0.5); // nearest slot by distance behind the line
      for(int j=-1;j<=1;j++){ float k = ki+float(j); if(k<0.0||k>19.0) continue; float lc = mod(k,2.0)>0.5 ? 3.2 : -3.2, u = q-k*8.0, x = abs(lat-lc); /* u<0 is ahead of the car origin */
        paint += boxf(u,-3.42,-3.27,fs)*boxf(x,-1.0,1.42,fl) + boxf(u,-3.42,-2.0,fs)*boxf(x,1.27,1.42,fl); paint += boxf(u,-3.95,-3.85,fs)*boxf(lat-lc,-0.45,0.45,fl)*0.0; }
      vec2 cw = vec2(fs,fl)/0.5, cp = vec2(sl,lat)/0.5; float chk = 0.5-0.5*sqw(cp.x,cw.x)*sqw(cp.y,cw.y); float zone = boxf(sl,-0.5,0.5,fs)*boxf(al,-1.0,hw-0.27,fl); c = mix(c, vec3(0.018), zone*0.9*worn); paint = max(paint*(1.0-zone), zone*chk); }
    paint = clamp(paint,0.0,1.0); vec3 pc3 = vec3(0.66,0.655,0.63)*(0.86+0.2*nf.x); pc3 = mix(pc3, vec3(0.05), rub*0.62); float pk = paint*mix(0.70,1.0,worn); c = mix(c, pc3, pk); r = mix(r, 0.52, pk); g *= 1.0-0.5*pk; creep *= vB.w; c = mix(c, mix(vec3(0.120,0.094,0.062),vec3(0.062,0.070,0.026),0.8*smoothstep(0.50,0.66,e1.y))*(0.45+1.1*e2.y), creep); r = mix(r,0.95,creep); pk *= 1.0-creep;
    sCol = c; sRough = r; { float pol = full(texture2D(tNoise,vec2(lat*0.17+0.3,s*0.0045)).x), grit = full(texture2D(tNoise,p*0.31+0.5).y); sSpec = mix(0.46*(0.50+0.55*m1+0.45*m3)*(0.72+0.56*pol)*(0.92+0.16*grit)*(1.0+pch), 0.26+0.16*pol, rub)*mix(1.0,1.3,pk); sGlare = mix((0.16+0.34*pol)*(0.55+0.9*m1)*(0.90+0.20*grit)*(1.0+pch*0.8), 0.17+0.16*pol, rub)*mix(1.0,1.5,pk)*(1.0-0.7*clamp(seamW,0.0,1.0)); r += (0.5-pol)*0.10*(1.0-rub)-(m3-0.5)*0.05; r = mix(r, 0.96, clamp(seamW,0.0,1.0)*0.5); sRough = clamp(r,0.80,1.0)-pk*0.25; sSpec *= 1.0-0.6*clamp(seamW,0.0,1.0); } sN = normalize(sN + vec3(g.x,0.0,g.y)); }` });
  const RL = LOW ? 2 : 6; /* flat facets each side of the crown */ strip((i) => { const h = t.half[i]; return Array.from({ length: RL + 1 }, (_, j) => lerp(-h, h, j / RL)); }, (i, lat, j, s) => [[s, lat, t.half[i], 0], [line.off[i], line.brake[i], clamp(Math.abs(t.curv[i]) * 80, 0, 1), main(i) > 0.5 || (lat > 0 ? t.kerbR : t.kerbL)[i] > 0.2 ? 0 : 1]], road, 'road');

  /* ---- kerbs ---- */
  const kerb = surfaceMaterial('kerb', U, { ...common, fPars: `varying vec4 vA; varying vec4 vB; ${ASPHALT} uniform sampler2D tCoM, tCoN; uniform vec3 uKa, uKb;`, body: /* glsl */`{ ${PRE}
    float s = vA.x, e = vA.y, kw = max(vA.z,0.05), u = e/kw; vec2 tg = vB.xy; float fs = fwidth(s)+1e-4, fe = fwidth(e)+1e-4;
    vec4 cm, cn; stoch(tCoM,tCoN,p,dx,dy,1.5,nf.x,cm,cn); float w = sqw(s/1.5+0.013, fs/1.5); vec3 col = mix(uKa,uKb,0.5+0.5*w)*(0.78+0.45*cm.r*2.0*0.9);
    float bx = abs(fract(s/1.5+0.013+0.5)-0.5)*1.5, joint = boxf(bx,-0.012,0.012,fs); // block joints
    float rf = 1.0-smoothstep(0.03,0.16,fs), ph = fract(s/0.25), prof = smoothstep(0.02,0.16,u)*smoothstep(1.0,0.90,u); float rise = ph<0.72 ? 1.0 : -2.57; vec2 g = cn.xy*0.35; g -= tg*rise*0.17*prof*rf; float groove = smoothstep(0.80,1.0,ph)+smoothstep(0.10,0.0,ph); 
    float chip = smoothstep(0.60,0.72,nf.y*0.55+texture2D(tNoise,p*0.9).x*0.45+0.10*smoothstep(0.7,0.2,u)+0.05*groove); col = mix(col, vec3(0.19,0.18,0.165)*cm.r*2.2, chip*0.75);
    float stn = texture2D(tNoise, vec2(e*0.35, s*0.006)).x*0.6+texture2D(tNoise, vec2(e*1.1, s*0.017)).x*0.5; float rub = smoothstep(0.42,0.75,stn)*(0.25+0.75*vB.z)*smoothstep(1.05,0.35,u); col = mix(col, vec3(0.022), rub*0.78);
    float dirt = clamp(groove*0.34*prof*rf + smoothstep(0.86,1.0,u)*0.7 + joint*0.8 + smoothstep(0.05,0.0,u)*0.6,0.0,1.0); col = mix(col, vec3(0.055,0.045,0.033), dirt*0.72); col *= 0.86+0.28*nz.x;
    sCol = col*mix(1.0,cn.b,0.6); sRough = mix(0.58,0.86,clamp(chip+dirt+rub*0.4,0.0,1.0)); sN = normalize(sN + vec3(g.x,0.0,g.y)); }` });
  Object.assign(U, { uKa: { value: new THREE.Color(VERMILION) }, uKb: { value: new THREE.Color(IVORY).multiplyScalar(0.82) } });
  const KE = LOW ? [0, 0.14, 0.4, 0.7, 0.93, 1] : [0, 0.07, 0.2, 0.36, 0.54, 0.72, 0.9, 1], prox = (i, sd) => clamp(Math.exp(-(t.half[i] - 1 - sd * line.off[i]) / 1.3), 0, 1);
  const kg = [], vg = [];
  for (const sd of [-1, 1]) { const K = sd > 0 ? t.kerbR : t.kerbL, kq = (i) => (K[i] > 0.2 ? K[i] : 0);
    strip((i) => KE.map((u) => sd * (t.half[i] + u * kq(i))), (i, lat, j, s) => [[s, KE[j] * kq(i), kq(i), sd], [t.tx[i], t.tz[i], prox(i, sd), 0]], kerb, 'kerb', (i) => kq(i) === 0 && kq((i + ST) % N) === 0, null, kg);
  }
  flush(kg, kerb, 'kerb');

  /* ---- verge, run-off, gravel ---- */
  const verge = surfaceMaterial('verge', U, { ...common, fPars: `varying vec4 vA; varying vec4 vB; ${ASPHALT} uniform sampler2D tGrM, tGrN, tGvM, tGvN; uniform vec3 uTeal, uKb;`, body: /* glsl */`{ ${PRE}
    float s = abs(vA.x), e = vA.y, kw = vA.z, room = vA.w, gw = vB.x, run = vB.y, pr = vB.z, side = vB.w; float q = e-kw, wd = room-e; float fe = fwidth(e)+1e-4, fs = fwidth(s)+1e-4; float hasK = step(0.2,kw);
    vec4 nm = texture2D(tNoise,p*0.45); float rag = (nf.x-0.5)*1.1+(nm.x-0.5)*0.55;
    // grass
    vec4 m,n; stoch(tGrM,tGrN,p,dx,dy,2.0,nf.y,m,n); vec3 c = m.rgb; float h = m.a; vec2 g = n.xy*0.40; c *= mix(0.62,1.30,smoothstep(0.25,0.85,h))*(0.80+0.40*full(nf.y)); float r = n.a, ao = mix(0.45,1.0,n.b);
    float dry = smoothstep(0.42,0.68,nz.x*0.62+nf.w*0.38); c = mix(c, c*vec3(1.55,1.12,0.95)+vec3(0.012,0.007,0.0), dry*0.75); c *= 0.80+0.42*nz.w; float mow = sqw(q/1.7,fe/1.7); c *= 1.0+0.055*mow*(1.0-run); { float cl = nf.y*0.45+nm.y*0.55, c1 = smoothstep(0.34,0.60,cl), c2 = full(texture2D(tNoise,p*0.21).y), fa = smoothstep(0.30,0.02,fe); c *= mix(1.0,mix(0.30,1.24,c1),0.50+0.46*fa)*(0.80+0.40*c2); h *= mix(0.75,1.12,c1); vec4 s1 = texture2D(tGrM,p*1.31+nf.xy*0.3), s2 = texture2D(tGrN,p*1.31+nf.xy*0.3); float sl = dot(s1.rgb*s1.rgb,vec3(0.4,0.5,0.1)); c *= mix(1.0,clamp(sl*17.0,0.35,1.9),0.55*fa); g += (s2.xy-0.5)*1.5*fa; }
    // worn soil where cars drop a wheel, along edges and at the wall foot
    vec3 soil = mix(vec3(0.085,0.062,0.040),vec3(0.165,0.128,0.088),nf.x)*(0.65+0.7*nm.x); float bare = smoothstep(1.25,-0.10,q-0.98*hasK+rag*1.3-1.7*pr) ; bare = max(bare, smoothstep(0.35,-0.1,wd+rag*0.5)*0.8); bare = max(bare, smoothstep(0.74,0.86,nf.w*0.6+nm.y*0.45)*0.6); bare *= smoothstep(0.75,0.25,h-0.35*(1.0-bare)); c = mix(c,soil,clamp(bare,0.0,1.0)); ao = mix(ao,1.0,bare*0.6);
    // gravel
    float gd = min(min(q-4.0, wd-2.0), (gw-1.0)*2.2)+(nf.x-0.5)*1.5+(nm.x-0.5)*0.9+(texture2D(tNoise,p*1.9).x-0.5)*0.35; float gm = smoothstep(-0.10,0.16,gd);
    if(gd > -1.6 && gw > 0.3){ vec4 gm1,gn1; stoch(tGvM,tGvN,p,dx,dy,2.3,nf.y,gm1,gn1); vec4 nb = texture2D(tNoise,p*0.021+0.2); float dex = dFdx(e), dey = dFdy(e), dt2 = dx.x*dy.y-dx.y*dy.x; vec2 ge = vec2(dex*dy.y-dey*dx.y, dey*dx.x-dex*dy.x)/(abs(dt2) < 1e-9 ? 1e-9 : dt2), gs = vec2(ge.y,-ge.x);
      // what is left of the last raking: short runs at changing angles, mostly kicked away
      float fph = e*11.0+(nb.x-0.5)*14.0+(nm.x-0.5)*4.5+(nf.y-0.5)*9.0, ff = (1.0-smoothstep(0.06,0.20,fe))*smoothstep(0.50,0.66,nb.y*0.6+nf.w*0.4); float fur = sin(fph)*ff;
      // scars: pairs of wheel ruts ploughed by cars that ran wide, with a pushed-up lip on each side
      float scar = 0.0, lip = 0.0, sg = 0.0; for(int j=0;j<3;j++){ float cs = 17.0+float(j)*12.0, ci = floor(s/cs), h0 = h11(ci*3.1+float(j)*17.0), h1 = h11(ci*5.7+float(j)*9.0+2.0); if(h0 < 0.55) continue; float u = s/cs-ci, x = e-kw-4.0-room*0.55*h1*h1-(u-0.1)*(u-0.1)*(3.0+9.0*h0)*(h1 > 0.5 ? 1.0 : 0.55)+(nf.x-0.5)*0.5; float ends = smoothstep(0.0,0.10,u)*smoothstep(1.0,0.72,u); float q1 = abs(x)-0.80, a1 = abs(q1); scar = max(scar, ends*smoothstep(0.24+fe,0.10,a1)); lip = max(lip, ends*smoothstep(0.17+fe,0.0,abs(a1-0.33))); sg += ends*sign(q1)*sign(x)*(smoothstep(0.05,0.17,a1)*smoothstep(0.33,0.17,a1)-0.8*smoothstep(0.33,0.40,a1)*smoothstep(0.58,0.42,a1)); }
      float stn = 0.0; vec2 sgn = vec2(0.0); float sf = smoothstep(0.050,0.012,fe); if(sf > 0.0) for(int j=0;j<2;j++){ vec2 gq = p*(j==0 ? 2.1 : 5.3)+float(j)*3.3, gi = floor(gq), o = vec2(h11(dot(gi,vec2(1.37,7.13))),h11(dot(gi,vec2(5.21,2.77)))), dl = gq-gi-0.25-0.5*o; float rr = (j==0 ? 0.16 : 0.24)*(0.4+0.8*o.x)*step(0.60,o.y), l = length(dl*vec2(1.0,0.75+0.5*o.x)); float m0 = smoothstep(rr,rr*0.72,l)*step(0.01,rr)*sf; stn = max(stn,m0*(0.55+0.9*o.x)); sgn += m0*dl/max(rr,0.05); }
      float fw = max(length(dx),length(dy)); vec3 gmean = textureLod(tGvM,p*0.4348,7.5).rgb; gm1.rgb = mix(gm1.rgb, gmean*gmean, 0.85*smoothstep(0.012,0.06,fw)); gn1.xy *= 1.0-0.7*smoothstep(0.012,0.06,fw); // from afar the stones are one tone: what is left is the lie of the ground, never the tile
      // loose mounds and hollows, one to four metres across
      vec2 mq = p*0.071+vec2(nz.y,nz.w)*0.25; const float me = 0.024; float mh = textureLod(tNoise,mq,3.6).x; vec2 mg = (vec2(textureLod(tNoise,mq+vec2(me,0.0),3.6).x,textureLod(tNoise,mq+vec2(0.0,me),3.6).x)-mh)/me; float mound = full(mh);
      vec3 gc = gm1.rgb*(1.0+0.07*fur)*(0.84+0.32*nm.w)*(0.76+0.40*nz.x)*(0.84+0.26*mound)*(0.80+0.40*smoothstep(0.35,0.65,texture2D(tNoise,p*0.37).z))*(0.86+0.28*smoothstep(0.35,0.65,texture2D(tNoise,p*0.83+0.4).z))*mix(0.50,1.0,gn1.b); gc *= 1.0-0.34*scar; gc *= 1.0+0.16*lip; gc = mix(gc, gm1.rgb*1.15*vec3(1.02,1.0,0.97)*stn, clamp(stn*1.4,0.0,1.0)); gc = mix(gc, soil*0.9, 0.35*smoothstep(0.55,0.75,nb.w*0.6+nf.x*0.4));
      float k = clamp(smoothstep(0.35,0.65,gm+(gm1.a-0.35)*0.6*(1.0-gm)),0.0,1.0); k = max(k, smoothstep(0.42,0.52,gm1.a)*step(texture2D(tNoise,p*1.31).z*0.9+0.22,1.0+gd*0.42)); gn1.xy -= ge*(cos(fph)*ff*0.05+sg*0.85)+clamp(mg*0.085,-0.3,0.3); gn1.xy += ((vec2(nm.x,nm.y)-0.5)*0.9+(vec2(nf.x,nf.w)-0.5)*0.4)*mix(1.0,0.35,smoothstep(0.015,0.05,fw))+sgn*0.7; c = mix(c,gc,k); g = mix(g,gn1.xy*0.72,k); r = mix(r,0.88,k); ao = mix(ao,1.0,k); }
    // painted synthetic strip behind the kerbs
    float str = hasK*boxf(q+(nm.x-0.5)*0.02,0.03,0.95,fe)*smoothstep(0.2,1.2,kw); 
    // paved run-off beside the main straight
    float pav = clamp(max(run, str),0.0,1.0);
    if(pav > 0.001){ vec3 ac; vec2 ag; float ar; asphalt(p,dx,dy,nz,nf,ac,ag,ar); ac = ac*1.25+0.006; float worn = smoothstep(0.32,0.60,nf.y+0.4*(nm.x-0.5)+0.10); 
      float pt = max(str, run*(boxf(wd,0.35,1.75,fe))); vec3 tc = uTeal*(0.75+0.5*nf.x); float iv = run*(boxf(wd,1.87,1.97,fe)) + str*0.0; if(run>0.5) { float dg = sqw((s+side*e)/1.4,(fs+fe)/1.4); tc = mix(tc, tc*0.72, 0.5+0.5*dg); }
      ac = mix(ac, tc, pt*mix(0.55,1.0,worn)); ac = mix(ac, uKb*0.8, iv*mix(0.4,1.0,worn)); ac = mix(ac, vec3(0.03), str*pr*0.6*smoothstep(0.35,0.7,texture2D(tNoise,vec2(e*0.4,s*0.007)).x)); ac = mix(ac, soil, run*0.65*smoothstep(0.34,-0.05,wd+rag*0.25)); 
      float k = clamp(pav - run*0.0,0.0,1.0); c = mix(c,ac,k); g = mix(g,ag*0.9,k); r = mix(r,mix(ar,0.72,pt),k); ao = mix(ao,1.0,k); }
    ao *= mix(0.55,1.0,smoothstep(0.0,0.8,wd)); ao *= mix(1.0,mix(0.7,1.0,smoothstep(0.0,0.18,q)),1.0-run);
    sCol = c*ao; sRough = r; sSpec = 0.6; sGlare = 0.28; sN = normalize(sN + vec3(g.x,0.0,g.y)); }` });
  U.uTeal = { value: new THREE.Color(TEAL) };
  for (const sd of [-1, 1]) { const K = sd > 0 ? t.kerbR : t.kerbL, W = sd > 0 ? t.wallR : t.wallL, G = sd > 0 ? t.gravelR : t.gravelL;
    const lats = (i) => { const kw = K[i] > 0.2 ? K[i] : 0, h = t.half[i], a = h + kw, b = W[i] + 1, w = [0, 0.06, 0.16, 0.35, 0.65, 1].map((u) => a + (b - a) * u); w.push(b + 0.7); return w.map((x) => sd * x); };
    strip(lats, (i, lat, j, s) => { const kw = K[i] > 0.2 ? K[i] : 0; return [[s, Math.abs(lat) - t.half[i], kw, W[i] - t.half[i]], [G[i], main(i), prox(i, sd) * clamp(Math.abs(t.curv[i]) * 130, 0, 1), sd]]; }, verge, 'verge', null, (j, m) => (j === m - 1 ? 0.4 : 0), vg);
  }
  flush(vg, verge, 'verge');

  /* ---- tyre marks ---- */
  const R = rng(77), P = [], Nn = [], A = [], B = [], ix = [];
  const ribbon = (s0, len, lat0, lat1, w, k, sd) => { const n = Math.max(3, Math.ceil(len / 2.5)), base = P.length / 3; for (let i = 0; i <= n; i++) { const u = i / n, s = (((s0 + u * len) % L) + L) % L, lat = lerp(lat0, lat1, u * u * (3 - 2 * u)); for (const x of [-1, 1]) { const q = t.point(s, lat + x * w / 2); P.push(q.x, q.y + 0.004, q.z); Nn.push(0, 1, 0); A.push(u * len, x, k * Math.min(1, u * 5) * Math.min(1, (1 - u) * 3), sd); } if (i < n) { const a = base + i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } } };
  for (const c of line.corners) { if (c.brake < 0.12) continue; let i = c.apex, n = 0; while (n < 150 && line.brake[(i - n + N) % N] < 0.25) n++; let e = n; while (e < 170 && line.brake[(i - e + N) % N] > 0.3) e++; const s1 = sAt((i - n + N) % N), span = (e - n) * (L / N);
    for (let q = 0, m = Math.round(clamp(span / 4, 4, 14 + 18 * c.brake)), run = Math.max(span, 55); q < m; q++) { const len = 9 + R() * Math.min(60, run * 0.6), s0 = s1 - R() * run * 0.95 - 4, o = line.off[Math.floor((((s0 % L) + L) % L) / L * N)], lat = clamp(o + (R() - 0.5) * 3.4, -t.half[c.apex] + 1.3, t.half[c.apex] - 1.3), dr = (R() - 0.5) * 0.8, k = 0.25 + R() * 0.6, both = R() > 0.35; ribbon(s0, len, lat - 0.8, lat - 0.8 + dr, 0.34, k, R()); if (both) ribbon(s0 + R() * 2, len, lat + 0.8, lat + 0.8 + dr, 0.34, k * (0.6 + 0.4 * R()), R()); } }
  for (let q = 0; q < 16; q++) { const c = line.corners[Math.floor(R() * line.corners.length)], s0 = t.s[c.i1] - 10 + R() * 20, o = c.outer * (2 + R() * 2.5); ribbon(s0, 25 + R() * 30, o - 0.78, o - 0.78 - c.outer * R(), 0.38, 0.5 * R() + 0.2, R()); ribbon(s0, 25 + R() * 30, o + 0.78, o + 0.78 - c.outer * R(), 0.38, 0.5 * R() + 0.2, R()); }
  const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); mg.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); mg.setAttribute('aA', new THREE.Float32BufferAttribute(A, 4)); mg.setIndex(ix); mg.computeBoundingSphere();
  const mark = surfaceMaterial('marks', U, { vPars: 'attribute vec4 aA; varying vec4 vA;', vMain: 'vA = aA;', fPars: 'varying vec4 vA; uniform sampler2D tNoise;', params: { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8, side: THREE.DoubleSide }, body: /* glsl */`
    float x = vA.y, st = texture2D(tNoise, vec2(x*0.09+vA.w*7.0, vA.x*0.006+vA.w)).y, sk = texture2D(tNoise, vec2(vA.w*3.0, vA.x*0.05+vA.w*5.0)).x, gr = texture2D(tNoise, vWp.xz*2.1).z; float ed = smoothstep(1.0,0.80,abs(x))*(0.65+0.5*smoothstep(0.45,0.8,abs(x)));
    diffuseColor.a = clamp(2.3*vA.z*ed*smoothstep(0.22,0.62,st)*(0.55+0.8*sk)*(0.7+0.5*gr),0.0,0.85); sCol = vec3(0.011); sRough = 0.85; sSpec = 0.3; sGlare = 0.22; sN = vec3(0.0,1.0,0.0);` });
  const mm = new THREE.Mesh(mg, mark); mm.receiveShadow = true; mm.renderOrder = 1; mm.name = 'track-marks'; mm.matrixAutoUpdate = false; scene.add(mm);

  /* ---- painted lettering and grid numbers ---- */
  { const paint = createPaint(tex.aniso), V = [], T = [], I = [], sd0 = (side, i) => (side > 0 ? t.wallR : t.wallL)[i] - t.half[i];
    // fwd: read by a driver; otherwise read from the road looking outwards
    const put = (s0, lat, len, wid, name, fwd, side) => { const [u0, v0, u1, v1] = paint.uv[name], n = Math.max(1, Math.round(len / 1.5)), base = V.length / 3; for (let i = 0; i <= n; i++) for (let j = 0; j <= 2; j++) { const a = i / n, b = j / 2, q = t.point((((s0 + (a - 0.5) * len) % L) + L) % L, lat + (b - 0.5) * wid); V.push(q.x, q.y + 0.005, q.z); if (fwd) T.push(lerp(u0, u1, b), lerp(v0, v1, a)); else { const r = side > 0; T.push(r ? lerp(u1, u0, a) : lerp(u0, u1, a), r ? lerp(v0, v1, b) : lerp(v1, v0, b)); } if (i < n && j < 2) { const k = base + i * 3 + j; I.push(k, k + 1, k + 3, k + 1, k + 4, k + 3); } } };
    for (let k = 0; k < 20; k++) { const sl = k % 2 ? 1 : -1; put(L - 10 - k * 8 + 2.9, sl * 5.35, 0.95, 0.85, `g${k + 1}`, true); }
    for (let q = -7; q <= 5; q++) { const s0 = q * 58 + 26, i = Math.floor((((s0 % L) + L) % L) / L * N); if (!main(i)) continue; put(s0, t.half[i] + 0.35 + (sd0(1, i) - 2.4) / 2, 15.5, 2.35, 'halcyon', false, 1); put(s0 + 29, -(t.half[i] + 0.12 + (sd0(-1, i) - 2.1) / 2), 9.5, 1.15, 'costa', false, -1); }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); pg.setAttribute('normal', new THREE.Float32BufferAttribute(V.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); pg.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); pg.setIndex(I); pg.computeBoundingSphere();
    const pm = surfaceMaterial('paint', { ...U, tP: { value: paint.tex } }, { vPars: 'varying vec2 vQ;', vMain: 'vQ = uv;', fPars: 'varying vec2 vQ; uniform sampler2D tP, tNoise;', params: { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6, side: THREE.DoubleSide }, body: 'float wr = smoothstep(0.30,0.60,texture2D(tNoise,vWp.xz*0.083+0.31).y+0.35*(texture2D(tNoise,vWp.xz*0.45).x-0.5)+0.12); diffuseColor.a = texture2D(tP,vQ).a*mix(0.55,0.95,wr); sCol = vec3(0.62,0.61,0.57); sRough = 0.6; sN = vec3(0.0,1.0,0.0);' });
    const pmsh = new THREE.Mesh(pg, pm); pmsh.receiveShadow = true; pmsh.renderOrder = 1; pmsh.name = 'track-paint'; pmsh.matrixAutoUpdate = false; scene.add(pmsh); }
  return { U };
}
