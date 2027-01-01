// HDR post chain. One MSAA half-float scene target, then:
//   ao (half res) -> gbuf (half res: velocity, denoised AO + car contact occlusion, view depth) -> lens (motion blur + DOF, full res)
//   -> bloom pyramid -> composite (glare, tone map, grade) -> FXAA + sharpen + grain to the canvas.
// No pass keeps history in a texture, so split-screen views share targets; per-view motion state lives in motion.js.
import * as THREE from 'three';
import { TONEMAP } from './chunks.js';
import { SUN_DIR } from './atmosphere.js';
export const MAX_CARS = 8;

const VERT = 'varying vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }';
const COMMON = /* glsl */`
precision highp float; precision highp sampler2D; varying vec2 vUv;
uniform sampler2D tDepth; uniform vec4 proj; uniform vec2 nf; // proj = tan half fov x,y, 1/w, 1/h of the full-res target
float viewZ(float d){ return nf.x*nf.y/(nf.y-d*(nf.y-nf.x)); }
float zAt(vec2 uv){ return viewZ(textureLod(tDepth,uv,0.).r); }
vec2 snap(vec2 uv){ return (floor(uv/proj.zw)+.5)*proj.zw; } // depth is point sampled: positions must be rebuilt at texel centres or slopes self-occlude in a plaid
vec3 vpos(vec2 uv,float z){ return vec3((uv*2.-1.)*proj.xy*z,-z); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
`;
const AO = COMMON + /* glsl */`
uniform float radius;
void main(){
  vec2 vUv0=snap(vUv); float z=zAt(vUv0); if(z>220.){ gl_FragColor=vec4(1.); return; }
  vec3 P=vpos(vUv0,z); vec2 t=proj.zw;
  float zl=zAt(vUv0-vec2(t.x,0.)),zr=zAt(vUv0+vec2(t.x,0.)),zd=zAt(vUv0-vec2(0.,t.y)),zu=zAt(vUv0+vec2(0.,t.y)); // normal from the nearer neighbour on each axis
  vec3 dx=abs(zl-z)<abs(zr-z)?P-vpos(vUv0-vec2(t.x,0.),zl):vpos(vUv0+vec2(t.x,0.),zr)-P,dy=abs(zd-z)<abs(zu-z)?P-vpos(vUv0-vec2(0.,t.y),zd):vpos(vUv0+vec2(0.,t.y),zu)-P;
  vec3 N=normalize(cross(dx,dy)),V=normalize(-P);
  float rp=radius/(z*proj.y*2.); rp=min(rp,.11); if(rp<t.y*1.5){ gl_FragColor=vec4(1.); return; } float R=rp*z*proj.y*2.;
  vec2 q=mod(floor(gl_FragCoord.xy),4.); float n1=fract((q.x*4.+q.y)*.6180340+q.x*.25),n2=(mod(q.x+2.*q.y,4.)+.5)/4.,vis=0.;
  for(int s=0;s<SLICES;s++){
    float a=(float(s)+n1)*3.14159265/float(SLICES); vec2 w=vec2(cos(a),sin(a)); vec3 D=vec3(w,0.),O=D-dot(D,V)*V,X=normalize(cross(D,V)),Np=N-X*dot(N,X); float ln=max(length(Np),1e-4);
    float cn=clamp(dot(Np,V)/ln,-1.,1.),n=sign(dot(O,Np))*acos(cn); float h[2];
    for(int k=0;k<2;k++){ float sg=k==0?-1.:1.,low=cos(sg*1.5707963+n),c=low; for(int i=0;i<STEPS;i++){ float u=(float(i)+n2)/float(STEPS); u=u*u+.015; vec2 uv=snap(vUv0+sg*w*u*rp*vec2(proj.y/proj.x,1.)); vec3 S=vpos(uv,zAt(uv))-P; float l=length(S); if(l<1e-3) continue; c=max(c,mix(low,dot(S/l,V)-.05,clamp(1.35-l/R,0.,1.))); } h[k]=acos(clamp(c,-1.,1.)); }
    float h0=n+max(-h[0]-n,-1.5707963),h1=n+min(h[1]-n,1.5707963);
    vis+=ln*(cn+2.*h0*sin(n)-cos(2.*h0-n)+cn+2.*h1*sin(n)-cos(2.*h1-n))*.25;
  }
  vis=vis/float(SLICES); vis=vis>=0.?min(vis,1.):vis<0.?0.:1.; gl_FragColor=vec4(mix(1.,vis,smoothstep(1.5,6.,rp/t.y)*(1.-smoothstep(90.,200.,z))));
}`;
const GBUF = COMMON + /* glsl */`
uniform sampler2D tAO; uniform vec2 aoTexel; uniform mat4 invView,prevVP,carInv[${MAX_CARS}],carPrev[${MAX_CARS}]; uniform vec3 camPos,camDelta; uniform int cars; uniform float shutter,keepSharp,aoOn;
void main(){
  float d=textureLod(tDepth,vUv,0.).r,z=viewZ(d); vec3 P=mat3(invView)*vpos(vUv,min(z,nf.y*.98)); // camera-relative world position
  float ao=1.;
  if(aoOn>.5){ float w=0.,s=0.; for(int y=0;y<4;y++)for(int x=0;x<4;x++){ vec2 uv=vUv+(vec2(x,y)-1.5)*aoTexel; float k=max(1e-3,1.-abs(zAt(uv)-z)/(z*.025+.03)); s+=textureLod(tAO,uv,0.).r*k; w+=k; } ao=s/w; }
  vec3 Q=P; float mb=1.,occ=1.;
  if(z<400.) for(int i=0;i<${MAX_CARS};i++){ if(i>=cars) break; // rigid reprojection inside each car's box, so every car carries its own true motion
    vec3 l=(carInv[i]*vec4(P,1.)).xyz; if(dot(l,l)>30.) continue;
    if(abs(l.x)<1.12&&abs(l.z-.1)<3.05&&l.y>.045&&l.y<1.35){ Q=(carPrev[i]*vec4(l,1.)).xyz; if(i==0) mb=keepSharp; }
    vec2 e=max(abs(l.xz-vec2(0.,.05))-vec2(.62,2.1),0.); occ*=1.-.62*exp(-dot(e,e)*3.2)*smoothstep(.16,.02,abs(l.y)); // soft ambient occlusion of the floor on the road
  }
  vec4 c=prevVP*vec4(Q+camDelta,1.); vec2 v=c.w>.05?(vUv-(c.xy/c.w*.5+.5))*shutter*mb:vec2(0.);
  v.x*=proj.w/proj.z; float L=length(v); v*=min(1.,.032/max(L,1e-5)); v.x*=proj.z/proj.w; // clamp the streak to 3.2% of the height
  gl_FragColor=vec4(v,ao*occ,z);
}`;
const LENS = COMMON + /* glsl */`
uniform sampler2D tColor,tG; uniform vec2 gSize; uniform vec3 dof; uniform float aoOn,seed;
vec3 safe(vec3 c){ return any(isnan(c))||any(isinf(c))?vec3(0.):clamp(c,0.,3000.); } // one bad pixel from any material must not poison the bloom pyramid
float coc(float z){ return min(dof.y,dof.x*max(0.,abs(1./dof.z-1./z)-5./(dof.z*dof.z))*(z>dof.z?1.:.35)); } // 5 m either side of the subject is fully sharp
vec3 shade(vec3 c,float ao){ float l=dot(c,vec3(.2126,.7152,.0722)); ao=mix(ao,1.,.4*smoothstep(.15,1.2,l)); vec3 t=clamp(c/(l+.02),0.,2.)*.12; return c*mix(vec3(ao),vec3(1.),t*(1.-ao)); } // sunlit surfaces keep most of their light; tinted bounce in the creases
void main(){
  vec3 c=safe(textureLod(tColor,vUv,0.).rgb); float z=zAt(vUv);
  vec2 f=vUv*gSize-.5,b=floor(f); vec4 g=vec4(0.); float best=1e9; ivec2 m=ivec2(gSize)-1; // depth-aware pick out of the 4 half-res neighbours keeps silhouettes clean
  float ao=0.,wa=0.; for(int k=0;k<4;k++){ ivec2 o=ivec2(k&1,k>>1); vec4 s=texelFetch(tG,clamp(ivec2(b)+o,ivec2(0),m),0); float e=abs(s.w-z)/z; vec2 w2=mix(1.-fract(f),fract(f),vec2(o)); float w=w2.x*w2.y*max(1e-4,1.-e*30.); ao+=s.z*w; wa+=w; if(e<best){ best=e; g=s; } } ao/=wa;
  c=shade(c,ao);
  #if TAPS > 0
  vec2 px=1./proj.zw,v=g.xy; float C=dof.x>0.?coc(z):0.,len=length(v*px);
  if(len>.7||C>.0006){
    float j=ign(gl_FragCoord.xy+seed),a=j*6.2831853,W=1.; vec3 A=c;
    for(int i=0;i<TAPS;i++){
      float u=(float(i)+j)/float(TAPS); float an=a+float(i)*2.3999632; vec2 uv=vUv+v*(u-.5)+vec2(cos(an)*proj.y/proj.x,sin(an))*C*sqrt(u);
      if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)))) continue;
      vec4 s=textureLod(tG,uv,0.); float front=clamp((z-s.w)/(z*.04+.05),0.,1.),sv=length(s.xy*px),keep=max(clamp(sv/max(len,.01),0.,1.)*step(.7,len),C>.0006?clamp(coc(s.w)/C,0.,1.):0.); // nearer, sharper things never smear over what is behind them
      float w=mix(1.,keep,front); vec3 q=min(safe(textureLod(tColor,uv,0.).rgb),vec3(60.)); A+=shade(q,s.z)*w; W+=w;
    }
    c=A/W;
  }
  #endif
  gl_FragColor=vec4(safe(c),1.);
}`;
const DOWN = /* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first;
vec3 s(vec2 o){ vec3 c=textureLod(t,vUv+o*px,0.).rgb; return first>.5?min(c,vec3(24.)):c; }
float k(vec3 c){ return first>.5?1./(1.+max(c.r,max(c.g,c.b))):1.; }
void main(){ vec3 a=s(vec2(-2,-2)),b=s(vec2(0,-2)),c=s(vec2(2,-2)),d=s(vec2(-2,0)),e=s(vec2(0)),f=s(vec2(2,0)),g=s(vec2(-2,2)),h=s(vec2(0,2)),i=s(vec2(2,2)),j=s(vec2(-1,-1)),l=s(vec2(1,-1)),m=s(vec2(-1,1)),n=s(vec2(1,1));
 vec3 A=(j+l+m+n)*.25,B=(a+b+d+e)*.25,C=(b+c+e+f)*.25,D=(d+e+g+h)*.25,E=(e+f+h+i)*.25; float wa=.5*k(A),wb=.125*k(B),wc=.125*k(C),wd=.125*k(D),we=.125*k(E); gl_FragColor=vec4((A*wa+B*wb+C*wc+D*wd+E*we)/(wa+wb+wc+wd+we),1.); }`;
const UP = /* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float gain;
vec3 s(float x,float y){ return textureLod(t,vUv+vec2(x,y)*px,0.).rgb; }
void main(){ gl_FragColor=vec4((s(0.,0.)*4.+(s(1.,0.)+s(-1.,0.)+s(0.,1.)+s(0.,-1.))*2.+s(1.,1.)+s(-1.,1.)+s(1.,-1.)+s(-1.,-1.))/16.*gain,1.); }`;
const COMP_V = /* glsl */`precision highp float; varying vec2 vUv; varying float vSun; uniform sampler2D tDepth; uniform vec4 sun; uniform float aspect;
void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); vSun=0.; if(sun.z>0.){ for(int i=0;i<16;i++){ float r=sqrt((float(i)+.5)/16.)*.016,a=float(i)*2.4; vec2 p=sun.xy+vec2(cos(a)/aspect,sin(a))*r; if(all(greaterThan(p,vec2(0.)))&&all(lessThan(p,vec2(1.)))) vSun+=step(.99999,textureLod(tDepth,p,0.).r)/16.; } } }`;
const COMP = /* glsl */`precision highp float; varying vec2 vUv; varying float vSun; uniform sampler2D tColor,tBloom; uniform vec4 sun; uniform vec3 sunCol; uniform float aspect,exposure,bloom,vignette;
${TONEMAP}
void main(){
  vec3 c=textureLod(tColor,vUv,0.).rgb,b=textureLod(tBloom,vUv,0.).rgb/BLOOM_NORM; c=mix(c,b,bloom);
  vec2 d=vec2((vUv.x-sun.x)*aspect,vUv.y-sun.y); float r=length(d); // veiling glare: scattering in the lens while the disc is actually visible
  if(vSun>0.){ float an=atan(d.y,d.x),ray=pow(abs(cos(an*3.+.4)),60.)*.6+pow(abs(cos(an*3.+1.05)),110.)*.35; c+=sunCol*vSun*(.026/(1.+r*r*50.)+.010/(.02+r*r*90.)+ray*.06*exp(-r*6.)); }
  c+=sunCol*sun.w*.0006*exp(-r*2.6); // sun just outside the frame still lifts the picture slightly
  vec2 q=(vUv-.5)*vec2(min(aspect,1.9)/1.78,1.); c*=1.-vignette*smoothstep(.12,.62,dot(q,q)*1.35);
  c=hgpTonemap(c*exposure);
  c=mix(c*12.92,1.055*pow(max(c,1e-6),vec3(1./2.4))-.055,step(.0031308,c));
  gl_FragColor=vec4(c,dot(c,vec3(.299,.587,.114)));
}`;
const FINAL = /* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float grain,seed,sharp;
float L(vec2 u){ return textureLod(t,u,0.).a; }
vec3 aa(vec2 uv,out float edge){ // FXAA 3.11 quality, 9 search steps
  edge=0.; vec4 M=textureLod(t,uv,0.); float m=M.a,n=L(uv+vec2(0,px.y)),s=L(uv-vec2(0,px.y)),e=L(uv+vec2(px.x,0)),w=L(uv-vec2(px.x,0)),mx=max(m,max(max(n,s),max(e,w))),mn=min(m,min(min(n,s),min(e,w))),r=mx-mn;
  if(r<max(.035,mx*.11)) return M.rgb; edge=1.;
  float nw=L(uv+vec2(-px.x,px.y)),ne=L(uv+px),sw=L(uv-px),se=L(uv+vec2(px.x,-px.y)),eh=abs(-2.*w+nw+sw)+abs(-2.*m+n+s)*2.+abs(-2.*e+ne+se),ev=abs(-2.*n+nw+ne)+abs(-2.*m+w+e)*2.+abs(-2.*s+sw+se); bool H=eh>=ev;
  float l1=H?s:w,l2=H?n:e,g1=abs(l1-m),g2=abs(l2-m),st=H?px.y:px.x,G=.25*max(g1,g2),la; if(g1>=g2){ st=-st; la=.5*(l1+m); } else la=.5*(l2+m);
  vec2 p=uv; if(H) p.y+=st*.5; else p.x+=st*.5; vec2 o=H?vec2(px.x,0):vec2(0,px.y),a=p-o,b=p+o; float da=L(a)-la,db=L(b)-la; bool ra=abs(da)>=G,rb=abs(db)>=G; float k=1.;
  for(int i=0;i<9;i++){ if(ra&&rb) break; k=i<4?1.:i<6?1.5:i<8?2.:6.; if(!ra){ a-=o*k; da=L(a)-la; ra=abs(da)>=G; } if(!rb){ b+=o*k; db=L(b)-la; rb=abs(db)>=G; } }
  float A=H?uv.x-a.x:uv.y-a.y,B=H?b.x-uv.x:b.y-uv.y,D=min(A,B),off=-D/(A+B)+.5; bool ok=((A<B?da:db)<0.)!=(m<la); off=ok?off:0.;
  float av=(2.*(n+s+e+w)+nw+ne+sw+se)/12.,q=clamp(abs(av-m)/r,0.,1.); q=(-2.*q+3.)*q*q; off=max(off,q*q*.6); if(H) uv.y+=off*st; else uv.x+=off*st; return textureLod(t,uv,0.).rgb; }
void main(){ float e; vec3 c=aa(vUv,e); vec3 n=textureLod(t,vUv+vec2(0,px.y),0.).rgb,s=textureLod(t,vUv-vec2(0,px.y),0.).rgb,r=textureLod(t,vUv+vec2(px.x,0),0.).rgb,l=textureLod(t,vUv-vec2(px.x,0),0.).rgb;
  vec3 hi=max(max(n,s),max(r,l)),lo=min(min(n,s),min(r,l)); c=clamp(c+(c-(n+s+r+l)*.25)*sharp*(1.-e*.8),min(lo,c),max(hi,c)); // contrast-limited sharpening
  vec2 q=gl_FragCoord.xy+seed*vec2(17.13,31.7); float z=fract(sin(dot(q,vec2(12.9898,78.233)))*43758.5453)+fract(sin(dot(q,vec2(39.346,11.135)))*24634.6345)-1.; c+=z*(grain*(1.-abs(dot(c,vec3(.333))*2.-.9))+1./255.);
  gl_FragColor=vec4(c,1.); }`;

export function createPost({ renderer, quality, sunIrradiance }) {
  const Q = quality.post, tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quadScene = new THREE.Scene(), quad = new THREE.Mesh(tri); quad.frustumCulled = false; quadScene.add(quad); quadScene.matrixWorldAutoUpdate = false;
  const shared = { tDepth: { value: null }, proj: { value: new THREE.Vector4() }, nf: { value: new THREE.Vector2() } };
  const mat = (fragmentShader, uniforms, defines = {}, vertexShader = VERT) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const V = (v) => ({ value: v }), v2 = () => V(new THREE.Vector2()), aoOn = V(Q > 0 ? 1 : 0), seed = V(0), mats4 = () => V(Array.from({ length: MAX_CARS }, () => new THREE.Matrix4()));
  const ao = mat(AO, { ...shared, radius: V(1.5) }, { SLICES: 2, STEPS: Q > 2 ? 5 : Q > 1 ? 4 : 3 });
  const gbuf = mat(GBUF, { ...shared, tAO: V(null), aoTexel: v2(), invView: V(new THREE.Matrix4()), prevVP: V(new THREE.Matrix4()), carInv: mats4(), carPrev: mats4(), camPos: V(new THREE.Vector3()), camDelta: V(new THREE.Vector3()), cars: V(0), shutter: V(0), keepSharp: V(0), aoOn });
  const lens = mat(LENS, { ...shared, tColor: V(null), tG: V(null), gSize: v2(), dof: V(new THREE.Vector3(0, 0.008, 10)), aoOn, seed }, { TAPS: Q > 2 ? 18 : Q > 1 ? 12 : 0 });
  const down = mat(DOWN, { t: V(null), px: v2(), first: V(0) }), up = mat(UP, { t: V(null), px: v2(), gain: V(1) }); up.blending = THREE.CustomBlending; up.blendSrc = THREE.OneFactor; up.blendDst = THREE.OneFactor; up.transparent = true;
  const sun = V(new THREE.Vector4()), aspect = V(1), comp = mat(COMP, { tDepth: shared.tDepth, tColor: V(null), tBloom: V(null), sun, sunCol: V(sunIrradiance), aspect, exposure: V(1.0), bloom: V(0.05), vignette: V(0.3) }, { BLOOM_NORM: (Q > 1 ? 3.4 : 2.9).toFixed(1) }, COMP_V);
  const final = mat(FINAL, { t: V(null), px: v2(), grain: V(0.012), seed, sharp: V(0.4) });
  const half = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const sceneRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: Q > 1 ? 4 : 2, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  sceneRT.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); sceneRT.depthTexture.minFilter = sceneRT.depthTexture.magFilter = THREE.NearestFilter;
  const aoRT = new THREE.WebGLRenderTarget(4, 4, { format: THREE.RedFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), gRT = new THREE.WebGLRenderTarget(4, 4, half), lensRT = new THREE.WebGLRenderTarget(4, 4, half), ldrRT = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
  const levels = Array.from({ length: Q > 1 ? 6 : 5 }, () => new THREE.WebGLRenderTarget(4, 4, half));
  let w = 0, h = 0;
  const size = (W, H) => { if (W === w && H === h) return; w = W; h = H; const hw = Math.ceil(W / 2), hh = Math.ceil(H / 2); sceneRT.setSize(W, H); lensRT.setSize(W, H); ldrRT.setSize(W, H); aoRT.setSize(hw, hh); gRT.setSize(hw, hh); let a = W, b = H; for (const l of levels) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); l.setSize(a, b); } };
  const pass = (m, target) => { quad.material = m; renderer.setRenderTarget(target); renderer.render(quadScene, cam); };
  const sp = new THREE.Vector3();
  /** rect = physical pixels on the canvas (GL origin), scale = dynamic resolution factor. */
  function render(scene, view, camera, motion, rect, scale, focus) {
    size(Math.max(8, Math.round(rect.z * scale)), Math.max(8, Math.round(rect.w * scale)));
    renderer.setRenderTarget(sceneRT); renderer.setScissorTest(false); renderer.autoClear = true; renderer.render(scene, camera); renderer.autoClear = false;
    const ty = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / camera.zoom, tx = ty * camera.aspect; shared.tDepth.value = sceneRT.depthTexture; shared.proj.value.set(tx, ty, 1 / w, 1 / h); shared.nf.value.set(camera.near, camera.far); seed.value = (seed.value + 5.588) % 640;
    pass(ao, aoRT);
    const g = gbuf.uniforms; g.tAO.value = aoRT.texture; g.aoTexel.value.set(1 / aoRT.width, 1 / aoRT.height); motion.fill(g, camera); pass(gbuf, gRT);
    const l = lens.uniforms; l.tColor.value = sceneRT.texture; l.tG.value = gRT.texture; l.gSize.value.set(gRT.width, gRT.height);
    if (Q > 1 && focus) l.dof.value.set((focus.aperture || 0) / ty, 0.007, Math.max(1, focus.distance)); else l.dof.value.x = 0;
    pass(lens, lensRT);
    let src = lensRT; for (let i = 0; i < levels.length; i++) { down.uniforms.t.value = src.texture; down.uniforms.px.value.set(1 / src.width, 1 / src.height); down.uniforms.first.value = i ? 0 : 1; pass(down, levels[i]); src = levels[i]; }
    for (let i = levels.length - 1; i > 0; i--) { up.uniforms.t.value = levels[i].texture; up.uniforms.px.value.set(1 / levels[i].width, 1 / levels[i].height); up.uniforms.gain.value = 0.72; pass(up, levels[i - 1]); }
    aspect.value = camera.aspect; sp.copy(SUN_DIR).transformDirection(camera.matrixWorldInverse); const front = sp.z < -0.05; sun.value.set(front ? 0.5 - sp.x / sp.z / tx * 0.5 : 9, front ? 0.5 - sp.y / sp.z / ty * 0.5 : 9, front ? 1 : 0, front ? 1 : 0);
    comp.uniforms.tColor.value = lensRT.texture; comp.uniforms.tBloom.value = levels[0].texture;  pass(comp, ldrRT);
    final.uniforms.t.value = ldrRT.texture; final.uniforms.px.value.set(1 / w, 1 / h); quad.material = final; renderer.setRenderTarget(null); renderer.setViewport(rect.x / renderer.getPixelRatio(), rect.y / renderer.getPixelRatio(), rect.z / renderer.getPixelRatio(), rect.w / renderer.getPixelRatio()); renderer.render(quadScene, cam);
    renderer.autoClear = true;
  }
  return { render, uniforms: { comp: comp.uniforms, final: final.uniforms, gbuf: gbuf.uniforms } };
}
