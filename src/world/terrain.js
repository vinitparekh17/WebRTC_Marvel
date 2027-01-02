// Crack-free adaptive terrain: 3 m cells clipped exactly to the barrier line, growing to 96 m on the far ranges. One splat material.
import * as THREE from 'three';
import { clamp, smoothstep, noise2 } from '../core/noise.js';
import { MAP, HARBOUR, TOWN } from './height.js';
import { bakeLayers } from './bake.js';

const U = 3, ROOT = 256, EDGE = 0.55; // metres per unit, units per root tile, mesh start beyond the wall
export const CTL = { x0: -1152, z0: -1180, w: 1024, h: 768, cell: 2.25 };

/** Painted masks shared with the placement code: r pine litter, g meadow lushness, b bare soil, a crop rows. */
export function createControl() {
  const d = new Uint8Array(CTL.w * CTL.h * 4);
  return { data: d,
    splat(x, z, r, ch, v) { const c = CTL.cell, i0 = Math.max(0, Math.floor((x - r - CTL.x0) / c)), i1 = Math.min(CTL.w - 1, Math.ceil((x + r - CTL.x0) / c)), j0 = Math.max(0, Math.floor((z - r - CTL.z0) / c)), j1 = Math.min(CTL.h - 1, Math.ceil((z + r - CTL.z0) / c)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const q = Math.hypot(CTL.x0 + (i + 0.5) * c - x, CTL.z0 + (j + 0.5) * c - z) / r; if (q < 1) { const k = (j * CTL.w + i) * 4 + ch; d[k] = Math.max(d[k], v * 255 * smoothstep(1, 0.25, q)); } } },
    fill(ch, fn) { for (let j = 0; j < CTL.h; j++) for (let i = 0; i < CTL.w; i++) { const k = (j * CTL.w + i) * 4 + ch; d[k] = clamp(fn(CTL.x0 + (i + 0.5) * CTL.cell, CTL.z0 + (j + 0.5) * CTL.cell, d[k] / 255), 0, 1) * 255; } },
    at(x, z, ch) { const i = Math.floor((x - CTL.x0) / CTL.cell), j = Math.floor((z - CTL.z0) / CTL.cell); return i < 0 || j < 0 || i >= CTL.w || j >= CTL.h ? 0 : d[(j * CTL.w + i) * 4 + ch] / 255; },
    texture() { const t = new THREE.DataTexture(d, CTL.w, CTL.h); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; } };
}

function buildChunks(field, detail) {
  const leaves = [], corner = new Set(), K = (i, j) => i * 8192 + j, X = (i) => MAP.x0 + i * U, Z = (j) => MAP.z0 + j * U, n = MAP.size / U;
  const want = (x, z, s) => {
    const r = Math.hypot(x * 0.8, z + 40), hd = s * 0.71, near = field.beyond(x, z), f = (near < 900 ? near : 200) - hd;
    if (near < -hd - 8) return -1;
    const lod = detail < 0.5 ? 2 : 1;
    if (f < 9) return 3; if (f < 24) return 6 * lod; if (f < 100) return 12 * lod;
    if (z > 330 - hd && z < 430 + hd && Math.abs(x) < 1300) return 6 * lod;
    if (Math.hypot(x - TOWN.x, z - TOWN.z) < TOWN.r * 1.3) return 12 * lod;
    if (r < 1150 + hd) return 24; if (z > 900 && r < 5200) return 48 * lod; if (z < 0 && r < 3300) return 48 * lod; return 96;
  };
  const rec = (i, j, s) => {
    const m = s * U, cx = X(i) + m / 2, cz = Z(j) + m / 2, probe = Math.min(m, 200); let w = 96; const q = m > 100 ? 5 : 1;
    if (q === 1) w = want(cx, cz, m); else for (let a = 0; a < q; a++) for (let b = 0; b < q; b++) { const v = want(X(i) + m * (a + 0.5) / q, Z(j) + m * (b + 0.5) / q, m / q); if (v < 0) w = Math.min(w, 24); else w = Math.min(w, v); }
    if (w < 0) return; if (m > w + 0.1 && s > 1) { const h = s / 2; rec(i, j, h); rec(i + h, j, h); rec(i, j + h, h); rec(i + h, j + h, h); return; }
    if (cz > 420 && s > 1) { let mx = -99; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]]) mx = Math.max(mx, field.height(X(i) + a * m, Z(j) + b * m)); if (mx < -9) return; }
    leaves.push([i, j, s]); for (const [a, b] of [[0, 0], [s, 0], [0, s], [s, s]]) corner.add(K(i + a, j + b));
  };
  for (let j = 0; j < n; j += ROOT) for (let i = 0; i < n; i += ROOT) rec(i, j, ROOT);

  const pos = [], vmap = new Map(), fcache = new Map();
  const add = (x, z, sink = 0) => { pos.push(x, field.height(x, z) - sink, z); return pos.length / 3 - 1; };
  const V = (i, j) => { const k = K(i, j); let v = vmap.get(k); if (v === undefined) { v = add(X(i), Z(j)); vmap.set(k, v); } return v; };
  const Fv = (i, j) => { const k = K(i, j); let v = fcache.get(k); if (v === undefined) { v = field.beyond(X(i), Z(j)); if (v < 7) v = field.beyondExact(X(i), Z(j)); fcache.set(k, v); } return v; };
  const cut = (a, b) => { const ka = K(...a), kb = K(...b), k = ka < kb ? 'e' + ka + '_' + kb : 'e' + kb + '_' + ka; let v = vmap.get(k); if (v !== undefined) return v; let t0 = 0, t1 = 1; const fa = Fv(...a) - EDGE; for (let q = 0; q < 9; q++) { const t = (t0 + t1) / 2, f = field.beyondExact(X(a[0] + (b[0] - a[0]) * t), Z(a[1] + (b[1] - a[1]) * t)) - EDGE; if ((f > 0) === (fa > 0)) t0 = t; else t1 = t; } const t = (t0 + t1) / 2; v = add(X(a[0] + (b[0] - a[0]) * t), Z(a[1] + (b[1] - a[1]) * t), 0.04); vmap.set(k, v); return v; };
  const groups = new Map(), tris = [];
  const edge = (i0, j0, i1, j1, out) => { const L = Math.max(Math.abs(i1 - i0), Math.abs(j1 - j0)), im = (i0 + i1) / 2, jm = (j0 + j1) / 2; if (L > 1 && corner.has(K(im, jm))) { edge(i0, j0, im, jm, out); edge(im, jm, i1, j1, out); } else out.push(V(i0, j0)); };
  for (const [i, j, s] of leaves) {
    const m = s * U, cx = X(i) + m / 2, cz = Z(j) + m / 2, near = Math.hypot(cx * 0.8, cz + 40) < 1000, g = near ? 768 : 3072, key = (near ? 'n' : 'f') + Math.floor((cx - MAP.x0) / g) + '_' + Math.floor((cz - MAP.z0) / g);
    let list = groups.get(key); if (!list) groups.set(key, list = []);
    if (s === 1 && field.beyond(cx, cz) < 7) {
      const c = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]], f = c.map((q) => Fv(...q) - EDGE); if (f.every((v) => v <= 0)) continue;
      if (!f.every((v) => v > 0)) { const poly = []; for (let k = 0; k < 4; k++) { const a = c[k], b = c[(k + 1) & 3], fa = f[k], fb = f[(k + 1) & 3]; if (fa > 0) poly.push(V(...a)); if ((fa > 0) !== (fb > 0)) poly.push(cut(a, b)); } for (let k = 2; k < poly.length; k++) list.push(poly[0], poly[k - 1], poly[k]); continue; }
    }
    const ring = []; edge(i, j, i, j + s, ring); edge(i, j + s, i + s, j + s, ring); edge(i + s, j + s, i + s, j, ring); edge(i + s, j, i, j, ring);
    if (ring.length === 4) { const [a, b, c, d] = ring; if (((i / s + j / s) & 1)) list.push(a, b, c, a, c, d); else list.push(b, c, d, b, d, a); } else { const c = add(cx, cz); for (let k = 0; k < ring.length; k++) list.push(c, ring[k], ring[(k + 1) % ring.length]); }
  }
  const nor = new Float32Array(pos.length);
  for (const list of groups.values()) for (let k = 0; k < list.length; k += 3) { const a = list[k] * 3, b = list[k + 1] * 3, c = list[k + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (const o of [a, b, c]) { nor[o] += nx; nor[o + 1] += ny; nor[o + 2] += nz; } }
  const out = []; let total = 0;
  for (const list of groups.values()) {
    if (!list.length) continue; const re = new Map(), P = [], Q = [], I = new Uint32Array(list.length);
    list.forEach((v, k) => { let r = re.get(v); if (r === undefined) { r = re.size; re.set(v, r); const o = v * 3, l = Math.hypot(nor[o], nor[o + 1], nor[o + 2]) || 1; P.push(pos[o], pos[o + 1], pos[o + 2]); Q.push(nor[o] / l, nor[o + 1] / l, nor[o + 2] / l); } I[k] = r; });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Q, 3)); g.setIndex(new THREE.BufferAttribute(re.size < 65536 ? new Uint16Array(I) : I, 1)); g.computeBoundingSphere(); g.computeBoundingBox(); out.push(g); total += I.length / 3;
  }
  return { geos: out, tris: total };
}

const LAYERS = /* glsl */`
uniform highp sampler2DArray gAlb,gNrm; uniform sampler2D gNoise,gCtl,gFar; varying vec3 vWp,vWn;
vec3 hN; float hR,hAO; 
void gLayer(float l,float w,vec2 uv,float far,vec3 dx,vec3 dy,inout vec4 A,inout vec4 B,inout float W){
  if(w<.012) return; vec2 u2=mat2(.7986,.6018,-.6018,.7986)*uv*.173+.37; vec2 gx=dx.xy,gy=dy.xy; mat2 r=mat2(.7986,.6018,-.6018,.7986);
  vec4 a=textureGrad(gAlb,vec3(uv,l),gx,gy),b=textureGrad(gAlb,vec3(u2,l),r*gx*.173,r*gy*.173); float k=.28+.45*far; a.rgb=a.rgb*a.rgb; b.rgb=b.rgb*b.rgb; vec4 c=mix(a,b,k);
  vec4 n=textureGrad(gNrm,vec3(uv,l),gx,gy); float ww=w*(.08+pow(c.a,2.)*2.)+w*w*.6; A+=c*ww; B+=n*ww; W+=ww; }
`;
export function createTerrain({ scene, renderer, quality }, field, control, tex) {
  const { geos, tris } = buildChunks(field, quality.foliage);
  const hm = new THREE.DataTexture(field.far.h, MAP.n, MAP.n, THREE.RedFormat, THREE.FloatType); hm.needsUpdate = true;
  const ar = new Float32Array(field.far.area.length); for (let i = 0; i < ar.length; i++) ar[i] = Math.log2(field.far.area[i] / 576); const am = new THREE.DataTexture(ar, MAP.n, MAP.n, THREE.RedFormat, THREE.FloatType); am.needsUpdate = true;
  // far detail map: normal.xz, forest cover, cavity
  const farTex = bakeLayers(renderer, quality.textures >= 2048 ? 2048 : 1024, 1, /* glsl */`
    uniform highp sampler2D hm,am;
    float f(sampler2D t,ivec2 p){ return texelFetch(t,clamp(p,ivec2(0),ivec2(${MAP.n - 1})),0).r; }
    float cub(sampler2D t,vec2 u){ vec2 p=u*${MAP.n}.-.5,i=floor(p),q=p-i; vec4 wx=vec4((1.-q.x)*(1.-q.x)*(1.-q.x),3.*q.x*q.x*q.x-6.*q.x*q.x+4.,-3.*q.x*q.x*q.x+3.*q.x*q.x+3.*q.x+1.,q.x*q.x*q.x)/6.,wy=vec4((1.-q.y)*(1.-q.y)*(1.-q.y),3.*q.y*q.y*q.y-6.*q.y*q.y+4.,-3.*q.y*q.y*q.y+3.*q.y*q.y+3.*q.y+1.,q.y*q.y*q.y)/6.; float s=0.; for(int y=0;y<4;y++) for(int x=0;x<4;x++) s+=f(t,ivec2(i)+ivec2(x-1,y-1))*wx[x]*wy[y]; return s; }
    float H(vec2 u){ float h=cub(hm,u),r=1.-abs(pfbm(u*150.,vec2(150.),5)*2.-1.),k=smoothstep(60.,420.,h); return h+r*r*26.*k+pfbm(u*420.,vec2(420.),4)*14.*k; }
    vec4 bake(vec2 u,int l){ float e=1./1400.,h=H(u); vec2 g=vec2(H(u+vec2(e,0.))-H(u-vec2(e,0.)),H(u+vec2(0.,e))-H(u-vec2(0.,e)))/(2.*e*${MAP.size}.); vec3 n=normalize(vec3(-g.x,1.,-g.y));
      float slope=1.-n.y,a=cub(am,u),m=pfbm(u*60.,vec2(60.),5),q=pfbm(u*330.,vec2(330.),4);
      float forest=smoothstep(.5,.24,slope+(q-.5)*.35)*smoothstep(.36,.52,m+a*.03+(q-.5)*.25)*smoothstep(1050.,520.,h+(m-.5)*420.); float avg=(cub(hm,u+vec2(.0035,0.))+cub(hm,u-vec2(.0035,0.))+cub(hm,u+vec2(0.,.0035))+cub(hm,u-vec2(0.,.0035)))*.25;
      return vec4(n.xz*.5+.5,forest,clamp(.62+(cub(hm,u)-avg)*.02,.3,1.)); }`, { hm: { value: hm }, am: { value: am } });
  farTex.wrapS = farTex.wrapT = THREE.ClampToEdgeWrapping;
  const uniforms = { gAlb: { value: tex.ground.albedo }, gNrm: { value: tex.ground.normal }, gNoise: { value: tex.noise }, gCtl: { value: control.texture() }, gFar: { value: farTex } };
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, metalness: 0 }); mat.name = 'terrain';
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp,vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp=(modelMatrix*vec4(position,1.)).xyz; vWn=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + LAYERS)
      .replace('#include <map_fragment>', /* glsl */`
      vec3 wp=vWp,N0=normalize(vWn); vec2 fuv=(wp.xz-vec2(${MAP.x0}.,${MAP.z0}.))/${MAP.size}.; vec4 fr=texture2D(gFar,fuv); float rn=length(vec2(wp.x*.8,wp.z+40.)),farK=smoothstep(720.,1050.,rn)*step(-.5,wp.y);
      vec3 fN; fN.xz=fr.xy*2.-1.; fN.y=sqrt(max(.02,1.-dot(fN.xz,fN.xz))); N0=normalize(mix(N0,fN,farK));
      vec4 n1=texture2D(gNoise,wp.xz/330.),n2=texture2D(gNoise,wp.xz/71.+.3),n3=texture2D(gNoise,wp.xz/13.); vec2 cuv=(wp.xz-vec2(${CTL.x0}.,${CTL.z0}.))/vec2(${CTL.w * CTL.cell},${CTL.h * CTL.cell}); vec4 ct=texture2D(gCtl,cuv); vec2 ce=smoothstep(0.,.02,cuv)*smoothstep(1.,.98,cuv); ct*=ce.x*ce.y;
      float dist=length(wp-cameraPosition),far=smoothstep(12.,120.,dist),slope=1.-N0.y,j=(n2.r-.5)*.3+(n3.g-.5)*.18;
      float rock=mix(smoothstep(.25,.34,slope+j*.95+(n1.b-.5)*.22+(texture2D(gNoise,wp.xz/29.+n2.rg*.4).r-.5)*.3),smoothstep(.20,.36,slope+j*.55+.03),farK); float sand=smoothstep(3.1,1.7,wp.y+(n2.g-.5)*1.3+(n3.r-.5)*.8)*smoothstep(325.,350.,wp.z)*(1.-rock);
      float dry=smoothstep(.40,.62,n1.g*.62+n2.r*.45+slope*.8-ct.g*.3+(n3.g-.5)*.25-.02); float earth=smoothstep(.10,.24,slope+(n3.r-.5)*.3+(n2.g-.5)*.22)*.8; earth=max(earth*(1.-ct.g*.7),smoothstep(.25,.6,ct.b+(n3.g-.5)*.4)); float lit=smoothstep(.45,1.0,ct.r+(n3.r-.5)*.9+(n2.g-.5)*.7)*.85;
      float wS=sand,wR=rock*(1.-sand),rest=(1.-wS)*(1.-rock),wL=lit*rest; rest-=wL; float wE=earth*rest; rest-=wE; float wD=dry*rest,wG=rest-wD;
      vec4 A=vec4(0.),B=vec4(0.); float W=1e-4; vec2 q=wp.xz+(n2.ba-.5)*1.5; vec3 qx=dFdx(q.xyy),qy=dFdy(q.xyy);
      gLayer(0.,wG,q/2.6,far,qx/2.6,qy/2.6,A,B,W); gLayer(1.,wD,q/3.1,far,qx/3.1,qy/3.1,A,B,W); gLayer(2.,wE,q/3.4,far,qx/3.4,qy/3.4,A,B,W); gLayer(4.,wS,q/3.8,far,qx/3.8,qy/3.8,A,B,W); gLayer(5.,wL,q/2.8,far,qx/2.8,qy/2.8,A,B,W);
      vec3 dn=vec3(0.); vec2 bn=B.xy/W*2.-1.; if(W<.01) bn=vec2(0.); dn+=vec3(bn.x,0.,bn.y)*(1.-wR);
      if(wR>.012){ vec3 aN=pow(abs(N0),vec3(5.)); aN/=aN.x+aN.y+aN.z; float ww=wR*1.5; vec4 RA=vec4(0.),RB=vec4(0.); vec3 p=wp/6.5+(n2.rgb-.5)*.12,px=dFdx(p),py=dFdy(p); float w0=0.;
        if(aN.x>.05){ gLayer(3.,aN.x,p.zy,far,px.zyy,py.zyy,RA,RB,w0); } vec4 r0=RB; float w1=w0; if(aN.y>.05) gLayer(3.,aN.y,p.xz,far,px.xzz,py.xzz,RA,RB,w0); if(aN.z>.05) gLayer(3.,aN.z,p.xy,far,px.xyy,py.xyy,RA,RB,w0);
        RA/=max(w0,1e-4); RB/=max(w0,1e-4); vec2 rn2=RB.xy*2.-1.; dn+=(vec3(0.,rn2.y,rn2.x)*aN.x+vec3(rn2.x,0.,rn2.y)*aN.y+vec3(rn2.xy,0.)*aN.z)*1.35*wR; float ha=W>.01?A.a/W:0.; float bl=smoothstep(-.12,.12,(wR-.5)*1.3+(RA.a-ha)*.5); A=mix(A/W,RA,bl); B=mix(B/W,RB,bl); } else { A/=W; B/=W; }
      vec3 alb=A.rgb*(.74+.52*n1.r)*mix(vec3(1.06,1.,.9),vec3(.94,1.01,1.04),n1.b*.6+n2.g*.4);
      { float cl=smoothstep(.12,.55,texture2D(gNoise,mat2(.83,.557,-.557,.83)*wp.xz/37.+n2.rg*.3).a+(n3.b-.5)*.35),tf=texture2D(gNoise,mat2(.6,.8,-.8,.6)*wp.xz/17.+n2.br*.3).a; float gr=(wG+wD)/max(.001,wG+wD+wE+wL+wR+wS); alb*=mix(1.,mix(.62,1.12,cl)*mix(.8,1.12,smoothstep(.1,.6,tf)),gr*(.35+.65*far)*(1.-farK)); alb=mix(alb,alb*vec3(1.22,1.02,.72),gr*smoothstep(.45,.7,n2.b)*.55); dn+=vec3(n3.g-.5,0.,n3.b-.5)*gr*far*1.6; }
      { float hk=smoothstep(.012,.06,slope)*(1.-farK)*(1.-wS)*(1.-smoothstep(.06,.2,ct.a))*(1.-smoothstep(.25,.6,ct.b))*(1.-wR*.6)*smoothstep(4.,16.,dist); if(hk>.01){ // slopes: garrigue cushions and stony relief, projected from three sides so nothing stretches; each lit by sampling towards the sun
        vec3 hw=pow(abs(N0),vec3(4.)); hw/=hw.x+hw.y+hw.z; vec3 hp=wp+(n2.rgb-.5)*1.6,hs=vec3(-.62,.42,.66); 
        #define HT(S) (hw.y*texture2D(gNoise,(S).xz)+(hw.x>.06?hw.x*texture2D(gNoise,(S).zy):vec4(0.))+(hw.z>.06?hw.z*texture2D(gNoise,(S).xy):vec4(0.)))
        vec3 hr=vec3(hp.x*.8+hp.z*.6,hp.y,hp.z*.8-hp.x*.6),ho=vec3(hs.x*.8+hs.z*.6,hs.y,hs.z*.8-hs.x*.6); // fine irregular relief, 0.3 to 1.5 m, with only a faint larger drift: the planted scrub carries the eye
        vec4 h0=HT(hp/31.),h2=HT(hp/10.),h3=HT((hp+hs*.20)/10.),h4=HT(hr/6.3),h5=HT((hr+ho*.10)/6.3); float cu=smoothstep(.55,.15,h0.a+(h2.g-.5)*.9)*smoothstep(.38,.60,h4.g*.7+h2.b*.3); alb=mix(alb,vec3(.082,.082,.033)*(.6+.9*h2.r),cu*hk*.28);
        alb*=1.+hk*clamp((h3.g-h2.g)*1.7+(h5.g-h4.g)*1.5+(h5.a-h4.a)*.35,-.26,.30); } }
      { float vy=smoothstep(.62,.85,ct.a),wh=smoothstep(.30,.44,ct.a)*(1.-vy),hy=smoothstep(.06,.22,ct.a)*(1.-wh)*(1.-vy); float row=sin(wp.x*2.513)*.5+.5; alb*=mix(1.,.72+.4*row,vy); // vine rows, ripe wheat with tramlines, mown hay swathes
        float an=n1.a*.4+.2; vec2 fd=vec2(wp.x*.95+wp.z*.31,0.); float tr=smoothstep(.86,.97,sin(fd.x*.42)),sw=sin(fd.x*1.45+n3.r)*.5+.5; alb=mix(alb,vec3(.315,.225,.095)*(.72+.5*n3.g+.18*n2.r)*(1.-tr*.35),wh*.93*(1.-wR)); alb=mix(alb,mix(vec3(.13,.145,.05),vec3(.24,.21,.095),sw*.8+n2.g*.3),hy*.85*(1.-wR)); dn*=1.-.3*wh; }
      if(wR>.01&&farK<1.){ float yb=wp.y+(n2.g-.5)*1.5+(n3.r-.5)*.5+wp.x*.05,ux=(wp.x+wp.z)*.006; float s0=texture2D(gNoise,vec2(ux,yb*.085)).g,s1=texture2D(gNoise,vec2(ux,(yb+.35)*.085)).g,s2=texture2D(gNoise,vec2(ux*3.,yb*.23)).r; float k=wR*(1.-farK); alb*=mix(1.,(.50+1.0*smoothstep(.30,.68,s0))*(.74+.5*s2),k); alb*=mix(vec3(1.),mix(vec3(1.02,.93,.78),vec3(1.12,.93,.70),smoothstep(.45,.7,n2.b)),k); dn+=vec3(0.,(s1-s0)*9.,0.)*k+vec3(n2.r-.5,0.,n2.b-.5)*1.6*k; } // bedding planes and ledges
      float wh0=wp.y+(n2.g-.5)*.5+(n3.g-.5)*.22,wet=(smoothstep(1.5,.55,wh0)*.45+smoothstep(.62,.12,wh0)*.55)*sand; alb*=mix(1.,.40,wet);
      { float fo=smoothstep(.25,.7,fr.b)*farK; vec4 c1=texture2D(gNoise,mat2(.83,.557,-.557,.83)*wp.xz/117.+n2.rg*.12),c2=texture2D(gNoise,mat2(.4,.9165,-.9165,.4)*wp.xz/37.+n2.br*.2); float cz=1.-c1.a*1.15,cd=smoothstep(.05,.8,c1.a+(c2.g-.5)*.5); vec3 can=mix(vec3(.052,.066,.022),vec3(.013,.022,.010),cd)*(.75+.6*n2.r); alb=mix(alb,can,fo*.93); alb=mix(alb,alb*vec3(.80,.86,.80),farK*.4); alb*=mix(1.,fr.a,farK*.75); dn=mix(dn,vec3(c2.r-.5,0.,c2.b-.5)*1.1+vec3(c1.b-.5,0.,c1.g-.5)*.8,fo); }
      float dk=mix(.62,.5,far)+wR*.35; hN=normalize(N0+dn*dk); hR=mix(B.z,.24,smoothstep(.4,1.,wet)*.9); hAO=B.w; diffuseColor.rgb=alb;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=hR;')
      .replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(hN,0.)).xyz);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularF90=mix(.3,1.,smoothstep(.6,.3,hR)); material.specularColor*=.7;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=hAO; reflectedLight.indirectSpecular*=hAO*hAO; reflectedLight.directDiffuse*=mix(1.,hAO,.35);');
  };
  const group = new THREE.Group(); group.name = 'terrain';
  for (const g of geos) { const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); }
  // hills shade the circuit through a coarse sunken stand-in
  const C = 24, nx = 79, nz = 42, X0 = -940, Z0 = -620, sg = new THREE.PlaneGeometry(nx * C, nz * C, nx, nz).rotateX(-Math.PI / 2), sp = sg.attributes.position; for (let i = 0; i < sp.count; i++) { const x = sp.getX(i) + X0 + nx * C / 2, z = sp.getZ(i) + Z0 + nz * C / 2, f = field.beyond(x, z); let h = field.height(x, z); for (const [a, b] of [[5, 0], [-5, 0], [0, 5], [0, -5]]) h = Math.min(h, field.height(x + a, z + b)); sp.setXYZ(i, x, h - (f < 14 ? 3 : 1.1), z); }
  const sm = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); sm.castShadow = true; sm.name = 'terrainShadow'; sg.computeBoundingSphere(); group.add(sm);
  scene.add(group); return { group, tris, uniforms, farTex };
}
