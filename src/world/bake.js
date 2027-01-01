// GPU-baked procedural textures. Albedo is stored as sqrt(linear) so 8 bits are enough; decode by squaring.
import * as THREE from 'three';
import { photo } from '../core/textures.js';

export const NOISE = /* glsl */`
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float pn(vec2 p,vec2 per){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); // periodic value noise 0..1
  vec2 a=mod(i,per),b=mod(i+1.,per); return mix(mix(h21(a),h21(vec2(b.x,a.y)),f.x),mix(h21(vec2(a.x,b.y)),h21(b),f.x),f.y); }
float pfbm(vec2 p,vec2 per,int o){ float s=0.,a=.5,t=0.; for(int i=0;i<o;i++){ s+=a*pn(p+float(i)*17.,per); t+=a; p*=2.; per*=2.; a*=.5; } return s/t; }
vec3 pvor(vec2 p,vec2 per){ vec2 i=floor(p),f=fract(p); float d1=9.,d2=9.,id=0.; // F1, F2, cell id
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),c=mod(i+g,per),o=h22(c+7.3); float d=length(g+o-f); if(d<d1){ d2=d1; d1=d; id=h21(c+3.1); } else if(d<d2) d2=d; } return vec3(d1,d2,id); }
`;

const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), scn = new THREE.Scene(); quad.frustumCulled = false; scn.add(quad);
/** Run `fn` with a clean renderer state and restore it. */
export function withState(renderer, fn) {
  const rt = renderer.getRenderTarget(), ac = renderer.autoClear, sc = renderer.getScissorTest(), sh = renderer.shadowMap.enabled, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), tm = renderer.toneMapping;
  renderer.shadowMap.enabled = false; renderer.autoClear = true; renderer.toneMapping = THREE.NoToneMapping; renderer.setScissorTest(false);
  try { return fn(); } finally { renderer.setRenderTarget(rt); renderer.autoClear = ac; renderer.setScissorTest(sc); renderer.shadowMap.enabled = sh; renderer.setClearColor(cc, ca); renderer.toneMapping = tm; }
}
/** Bake a stack of layers. `frag` must define `vec4 bake(vec2 uv, int layer)`. */
export function bakeLayers(renderer, size, layers, frag, uniforms = {}) {
  const array = layers > 1, opt = { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, depthBuffer: false, anisotropy: 8 };
  const rt = array ? new THREE.WebGLArrayRenderTarget(size, size, layers, opt) : new THREE.WebGLRenderTarget(size, size, opt);
  if (array) Object.assign(rt.texture, { minFilter: opt.minFilter, magFilter: opt.magFilter, wrapS: opt.wrapS, wrapT: opt.wrapT, generateMipmaps: true, anisotropy: 8 });
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { layer: { value: 0 }, ...uniforms }, vertexShader: 'out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: `precision highp float; precision highp int; precision highp sampler2DArray; in vec2 vUv; out vec4 oCol; uniform int layer;\n${NOISE}\n${frag}\nvoid main(){ oCol=bake(vUv,layer); }` });
  quad.material = m;
  withState(renderer, () => { for (let l = 0; l < layers; l++) { rt.texture.generateMipmaps = l === layers - 1; m.uniforms.layer.value = l; renderer.setRenderTarget(rt, array ? l : 0); renderer.render(scn, cam); } });
  m.dispose(); return rt.texture;
}

/** Ground materials: 0 meadow, 1 dry grass, 2 earth+stones, 3 limestone, 4 sand, 5 pine litter. Returns {albedo(+height), normal(+rough, ao)}. */
export function bakeGround(renderer, size, photos = true) {
  const H = /* glsl */`
  vec2 blades(vec2 uv,float n,float seed,float len,float wid){ // scattered blade strokes: x = height, y = tint id
    vec2 r=vec2(0.); for(int k=0;k<5;k++){ float N=n+float(k)*3.; vec2 p=uv*N,i=floor(p),f=fract(p);
      for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),c=mod(i+g,N)+float(k)*61.+seed,o=h22(c); float a=h21(c+5.)*6.283,t=h21(c+9.); vec2 d=vec2(cos(a),sin(a)),q=f-g-o; float u=clamp(dot(q,d)/len+.5,0.,1.),w=wid*(1.-u*.8),e=abs(dot(q,vec2(-d.y,d.x))+.08*(u-.5)*(u-.5)-.0); float in0=step(abs(dot(q,d)),len*.5); float h=(1.-smoothstep(w*.5,w,e))*in0*(.35+.65*u)*(.5+.5*t); if(h>r.x) r=vec2(h,t); } }
    return r; }
  float H(vec2 uv,int l,out vec4 x){ x=vec4(0.);
    if(l==0){ vec2 b=blades(uv,19.,1.,.95,.10); float m=pfbm(uv*6.,vec2(6.),4); x=vec4(b,m,pfbm(uv*3.+9.,vec2(3.),3)); return b.x*.75+m*.35; }
    if(l==1){ vec2 b=blades(uv,16.,31.,1.25,.075); float m=pfbm(uv*5.,vec2(5.),4); x=vec4(b,m,pfbm(uv*4.+3.,vec2(4.),3)); return b.x*.7+m*.35; }
    if(l==2){ vec3 v=pvor(uv*26.,vec2(26.)),w=pvor(uv*9.+.5,vec2(9.)); float m=pfbm(uv*8.,vec2(8.),6),s=step(.62,v.z)*smoothstep(.42,.12,v.x),s2=step(.78,w.z)*smoothstep(.36,.1,w.x); x=vec4(max(s,s2),v.z,m,s2); return m*.55+s*.35+s2*.6; }
    if(l==3){ vec2 q=uv*4.+(vec2(pfbm(uv*5.,vec2(5.),4),pfbm(uv*5.+40.,vec2(5.),4))-.5)*1.3; vec3 v=pvor(q*vec2(1.,1.5),vec2(4.,6.)),w=pvor(q*vec2(3.,4.),vec2(12.,16.)); float m=pfbm(uv*7.,vec2(7.),7),cr=smoothstep(0.,.11,v.y-v.x),c2=smoothstep(0.,.13,w.y-w.x),bed=pfbm(vec2(uv.x*3.,uv.y*22.),vec2(3.,22.),4); x=vec4(cr*(.6+.4*c2),v.z,m,bed); return v.z*.4*cr+.22*c2*w.z+m*.42+bed*.34+cr*.05; }
    if(l==4){ float r=pfbm(vec2(uv.x*5.+pfbm(uv*3.,vec2(3.),3)*1.6,uv.y*22.),vec2(5.,22.),2),m=pfbm(uv*40.,vec2(40.),3),b=pfbm(uv*4.,vec2(4.),4); vec3 v=pvor(uv*34.,vec2(34.)); float s=step(.94,v.z)*smoothstep(.3,.1,v.x); x=vec4(s,v.z,m,b); return r*.35+m*.18+b*.3+s*.4; }
    vec2 b=blades(uv,22.,77.,1.15,.05); vec3 v=pvor(uv*13.,vec2(13.)); float m=pfbm(uv*7.,vec2(7.),5),c=step(.86,v.z)*smoothstep(.34,.08,v.x); x=vec4(b,m,c); return b.x*.4+m*.45+c*.6; }
  `;
  let albedo = bakeLayers(renderer, size, 6, H + /* glsl */`
  vec4 bake(vec2 uv,int l){ vec4 x; float h=H(uv,l,x); vec3 c;
    if(l==0){ c=mix(vec3(.028,.040,.012),mix(vec3(.052,.088,.020),vec3(.118,.140,.038),x.y),smoothstep(.05,.75,x.x)); c=mix(c,vec3(.17,.145,.065)*(.45+.6*x.x),step(.84,x.y)*.75); c*=.78+.5*x.w; }
    else if(l==1){ c=mix(vec3(.072,.056,.026),mix(vec3(.205,.158,.076),vec3(.36,.29,.155),x.y),smoothstep(.02,.7,x.x)); c=mix(c,vec3(.10,.115,.036),step(.8,x.y)*.6); c*=.72+.55*x.z; }
    else if(l==2){ c=mix(vec3(.135,.088,.052),vec3(.27,.19,.118),x.z*1.1); vec3 st=mix(vec3(.25,.22,.18),vec3(.44,.40,.335),fract(x.y*7.)); c=mix(c,st,x.x*.9); }
    else if(l==3){ c=mix(vec3(.24,.205,.16),vec3(.47,.43,.365),clamp(x.z*1.15+x.w*.3-.2,0.,1.)); c=mix(c,vec3(.36,.24,.14),smoothstep(.55,.8,x.w)*.4); c*=(.74+.26*x.x)*(.82+.3*x.y); c=mix(c,vec3(.10,.105,.075),smoothstep(.58,.75,pfbm(uv*9.+3.,vec2(9.),5))*.5); }
    else if(l==4){ c=mix(vec3(.235,.178,.112),vec3(.36,.285,.19),x.z*.55+x.w*.5); c=mix(c,vec3(.5,.46,.4)*(.45+.55*fract(x.y*31.)),x.x); }
    else { c=mix(vec3(.050,.034,.020),mix(vec3(.13,.080,.042),vec3(.235,.155,.085),x.y),smoothstep(.02,.7,x.x)); c=mix(c,vec3(.10,.065,.04),x.w); c*=.65+.7*x.z; }
    return vec4(sqrt(clamp(c,0.,1.)),clamp(h,0.,1.)); }`);
  // photographed detail laid into the same layers: each photo is levelled, then re-tinted to the painted layer's own average
  const P = ['leafy_grass', 'withered_grass', 'gravelly_sand', 'rock_face_03', 'sparse_grass'].map((n) => photo(n)), use = photos && P.every(Boolean), pu = {}, pd = use ? P.map((p, i) => { pu['d' + i] = { value: p.diff }; pu['n' + i] = { value: p.nor }; return `uniform sampler2D d${i};`; }).join('') : '', pn = use ? P.map((p, i) => `uniform sampler2D n${i};`).join('') : '', pick = (k) => `vec3 ph(vec2 u,int l,float b){ if(l==0) return b<0.?texture(${k}0,u).rgb:textureLod(${k}0,u,b).rgb; if(l==1) return b<0.?texture(${k}1,u).rgb:textureLod(${k}1,u,b).rgb; if(l==2||l==4) return b<0.?texture(${k}2,l==4?u.yx+.37:u).rgb:textureLod(${k}2,l==4?u.yx+.37:u,b).rgb; if(l==3) return b<0.?texture(${k}3,u).rgb:textureLod(${k}3,u,b).rgb; return b<0.?texture(${k}4,u).rgb:textureLod(${k}4,u,b).rgb; }`;
  if (use) { const gen = albedo; albedo = bakeLayers(renderer, size, 6, 'uniform sampler2DArray src;' + pd + pick('d') + /* glsl */`
  vec4 bake(vec2 uv,int l){ vec4 g=texture(src,vec3(uv,float(l))); vec3 gl=g.rgb*g.rgb,ga=textureLod(src,vec3(uv,float(l)),20.).rgb; ga*=ga; vec3 W=vec3(.3,.5,.2),pa=ph(uv,l,20.),p=ph(uv,l,-1.)/pa; float lo=dot(ph(uv,l,5.5),W)/dot(pa,W),lv=l==3?.35:.75; p*=mix(1.,1./max(lo,.3),lv); float y=dot(p,W); p=max(vec3(0.),mix(vec3(y),p,l==0?.8:l==3?.75:.6)); float ct=l==4?.7:l==2?1.15:1.; p=pow(p,vec3(ct));
    vec3 tint=l==3?mix(ga,pa*dot(ga,W)/dot(pa,W),.45):ga; vec3 c=mix(gl,tint*p*(l==0?1.12:1.),l==0?.72:l==2?.7:.86); float h=mix(g.a,clamp(.5+(y-1.)*.55,0.,1.),.7); return vec4(sqrt(clamp(c,0.,1.)),h); }`, { src: { value: gen }, ...Object.fromEntries(Object.entries(pu).filter((e) => e[0][0] === 'd')) }); gen.dispose(); }
  const normal = bakeLayers(renderer, size, 6, (use ? pn + pick('n') : '') + 'uniform sampler2DArray src; uniform float px;\n' + /* glsl */`
  vec4 bake(vec2 uv,int l){ float L=float(l),h=texture(src,vec3(uv,L)).a; vec2 e=vec2(px,0.);
    float k=l==3?9.:l==2?6.:l==4?3.:5.5;
    vec2 g=vec2(texture(src,vec3(uv+e.xy,L)).a-texture(src,vec3(uv-e.xy,L)).a,texture(src,vec3(uv+e.yx,L)).a-texture(src,vec3(uv-e.yx,L)).a)*k*${(size / 1024).toFixed(2)};
    vec3 n=normalize(vec3(-g${use ? '*.35' : ''},1.)); ${use ? 'vec3 pn=ph(uv,l,-1.)*2.-1.; if(l==4) pn.xy=pn.yx; n=normalize(vec3(n.xy+pn.xy*(l==3?1.5:1.25),1.));' : ''} float avg=0.; for(int i=0;i<8;i++){ float a=float(i)*.785; avg+=texture(src,vec3(uv+vec2(cos(a),sin(a))*px*7.,L)).a; } float ao=clamp(1.-(avg/8.-h)*1.9,.25,1.);
    float r=l==3?.86:l==4?.93:l==0?.80:.94; return vec4(n.xy*.5+.5,clamp(r-h*.08,0.,1.),ao); }`, { src: { value: albedo }, px: { value: 1 / size }, ...(use ? Object.fromEntries(Object.entries(pu).filter((e) => e[0][0] === 'n')) : {}) });
  if (use) for (const p of P) { p.diff.dispose(); p.nor.dispose(); } // frees the GPU copies; three uploads again if anyone else draws with them
  return { albedo, normal };
}

/** Tileable general purpose noise: r low, g mid, b high fbm, a cellular. */
export const bakeNoise = (renderer) => bakeLayers(renderer, 256, 1, 'vec4 bake(vec2 u,int l){ return vec4(pfbm(u*4.,vec2(4.),5),pfbm(u*9.+31.,vec2(9.),5),pfbm(u*24.+11.,vec2(24.),4),pvor(u*12.,vec2(12.)).x); }');
/** Tileable water normals (xy = slope, z = height) from a sum of directional waves plus noise. */
export const bakeWater = (renderer, size) => bakeLayers(renderer, size, 1, /* glsl */`
  float W(vec2 u){ float s=0.; for(int i=0;i<34;i++){ float f=float(i),a=h21(vec2(f,3.))*2.6-1.3,m=3.+floor(pow(f/33.,1.6)*34.); vec2 k=floor(vec2(sin(a),cos(a))*m+.5); float p=dot(u,k)*6.28318+h21(vec2(f,8.))*6.283+(pfbm(u*3.,vec2(3.),2)-.5)*5.; s+=(.5+.5*sin(p))*(.5+.5*sin(p))*1.4/pow(length(k)+1.,1.15); } return s*.32+pfbm(u*26.,vec2(26.),4)*.10; }
  vec4 bake(vec2 u,int l){ float e=1./${size}.; float h=W(u),x=W(u+vec2(e,0.))-h,y=W(u+vec2(0.,e))-h; return vec4(clamp(vec2(x,y)*${(size * 0.085).toFixed(2)}*.5+.5,0.,1.),h,1.); }`);
