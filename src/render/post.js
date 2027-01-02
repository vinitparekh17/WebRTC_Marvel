// HDR post chain. One MSAA half-float scene target, then:
//   ao (half res) -> aob (half res: denoised AO + car contact occlusion) -> vel (full res: velocity, object class, depth) -> temporal resolve -> lens (motion blur + DOF, full res)
//   -> bloom pyramid -> composite (glare, tone map, grade) -> FXAA + sharpen + grain to the canvas.
// A light temporal resolve (sub-pixel jitter, reprojection, neighbourhood clip) sits between vel and lens; its history belongs to one view only, so
// split halves and phone pictures never see each other's past. Everything else is shared; per-view motion state lives in motion.js.
import * as THREE from 'three';
import { TONEMAP } from './chunks.js';
import { SUN_DIR } from './atmosphere.js';
export const MAX_CARS = 12;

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
uniform float radius,seed;
void main(){
  vec2 vUv0=snap(vUv); float z=zAt(vUv0); if(z>220.){ gl_FragColor=vec4(1.); return; }
  vec3 P=vpos(vUv0,z); vec2 t=proj.zw;
  float zl=zAt(vUv0-vec2(t.x,0.)),zr=zAt(vUv0+vec2(t.x,0.)),zd=zAt(vUv0-vec2(0.,t.y)),zu=zAt(vUv0+vec2(0.,t.y)); // normal from the nearer neighbour on each axis
  vec3 dx=abs(zl-z)<abs(zr-z)?P-vpos(vUv0-vec2(t.x,0.),zl):vpos(vUv0+vec2(t.x,0.),zr)-P,dy=abs(zd-z)<abs(zu-z)?P-vpos(vUv0-vec2(0.,t.y),zd):vpos(vUv0+vec2(0.,t.y),zu)-P;
  vec3 N=normalize(cross(dx,dy)),V=normalize(-P);
  float rp=radius/(z*proj.y*2.); rp=min(rp,.11); if(rp<t.y*1.5){ gl_FragColor=vec4(1.); return; } float R=rp*z*proj.y*2.;
  vec2 q=mod(floor(gl_FragCoord.xy),4.); float n1=fract((q.x*4.+q.y)*.6180340+q.x*.25),n2=(mod(q.x+2.*q.y,4.)+.5)/4.,vis=0.; n1=fract(n1+seed*.618034); n2=fract(n2+seed*.381966); // a new pattern every frame: the temporal resolve averages it
  for(int s=0;s<SLICES;s++){
    float a=(float(s)+n1)*3.14159265/float(SLICES); vec2 w=vec2(cos(a),sin(a)); vec3 D=vec3(w,0.),O=D-dot(D,V)*V,X=normalize(cross(D,V)),Np=N-X*dot(N,X); float ln=max(length(Np),1e-4);
    float cn=clamp(dot(Np,V)/ln,-1.,1.),n=sign(dot(O,Np))*acos(cn); float h[2];
    for(int k=0;k<2;k++){ float sg=k==0?-1.:1.,low=cos(sg*1.5707963+n),c=low; for(int i=0;i<STEPS;i++){ float u=(float(i)+n2)/float(STEPS); u=u*u+.015; vec2 uv=snap(vUv0+sg*w*u*rp*vec2(proj.y/proj.x,1.)); vec3 S=vpos(uv,zAt(uv))-P; float l=length(S); if(l<1e-3) continue; c=max(c,mix(low,dot(S/l,V)-.05,clamp(1.35-l/R,0.,1.))); } h[k]=acos(clamp(c,-1.,1.)); }
    float h0=n+max(-h[0]-n,-1.5707963),h1=n+min(h[1]-n,1.5707963);
    vis+=ln*(cn+2.*h0*sin(n)-cos(2.*h0-n)+cn+2.*h1*sin(n)-cos(2.*h1-n))*.25;
  }
  vis=vis/float(SLICES); vis=vis>=0.?min(vis,1.):vis<0.?0.:1.; gl_FragColor=vec4(mix(1.,vis,smoothstep(1.5,6.,rp/t.y)*(1.-smoothstep(90.,200.,z))));
}`;
const AOB = COMMON + /* glsl */`
uniform sampler2D tAO; uniform vec2 aoTexel; uniform mat4 invView,carInv[${MAX_CARS}]; uniform int cars; uniform float aoOn;
void main(){ // half res: denoised AO x soft contact occlusion under every car
  vec2 u=snap(vUv); float z=zAt(u),ao=1.,occ=1.;
  if(aoOn>.5){ float w=0.,s=0.; for(int y=0;y<4;y++)for(int x=0;x<4;x++){ vec2 uv=vUv+(vec2(x,y)-1.5)*aoTexel; float k=max(1e-3,1.-abs(zAt(uv)-z)/(z*.025+.03)); float a=textureLod(tAO,uv,0.).r;
  #ifndef SHOWBAD
  if(!(a>=0.&&a<=1.01)) continue;
  #endif
  s+=a*k; w+=k; } ao=s/w; ao=mix(max(ao,.72),ao,smoothstep(2.,7.,w)); /* blades and wires that agree with none of their neighbours cannot be trusted to be dark */ }
  #ifndef SHOWBAD
  if(!(ao>=0.&&ao<=1.01)) ao=1.; /* a one-pixel blade can have no normal: that is no reason to paint it black */
  #endif
  if(z<400.){ vec3 P=mat3(invView)*vpos(u,z); for(int i=0;i<${MAX_CARS};i++){ if(i>=cars) break; vec3 l=(carInv[i]*vec4(P,1.)).xyz; if(dot(l,l)>30.) continue; vec2 e=max(abs(l.xz-vec2(0.,.05))-vec2(.62,2.1),0.); occ*=1.-.62*exp(-dot(e,e)*3.2)*smoothstep(.16,.02,abs(l.y)); } }
  gl_FragColor=vec4(ao,z,occ,1.); // r: occlusion, averaged over time in the resolve. b: the shadow pool under each car, applied afterwards because it moves with the car
}`;
const VEL = COMMON + /* glsl */`
uniform sampler2D tColor; uniform mat4 invView,prevVP,carInv[${MAX_CARS}],carPrev[${MAX_CARS}]; uniform vec3 camDelta; uniform int cars,sharpCars;
float tag(vec2 o){ return textureLod(tColor,vUv+o*proj.zw,0.).a; } // car paint is tagged with alpha 0 (chunks.js)
void main(){ // full res, so silhouettes are exact. xy = motion since the last draw (uv), z = class: 0 scenery, 1 featured car (always sharp), 2 other car, 3 scenery touching a car's edge, w = depth
  float d=textureLod(tDepth,vUv,0.).r,z=viewZ(d),k=0.; vec3 P=mat3(invView)*vpos(vUv,min(z,nf.y*.98)),Q=P; // camera-relative world position
  if(z<480.&&cars>0){ float a=tag(vec2(0.)); bool hit=false;
    if(a<.97) for(int i=0;i<${MAX_CARS};i++){ if(i>=cars) break; vec3 l=(carInv[i]*vec4(P,1.)).xyz; if(abs(l.x)<1.25&&abs(l.z-.1)<3.3&&abs(l.y-.5)<1.1){ Q=(carPrev[i]*vec4(l,1.)).xyz; k=i<sharpCars?1.:2.; hit=true; break; } }
    if(!hit&&min(min(tag(vec2(1,0)),tag(vec2(-1,0))),min(tag(vec2(0,1)),tag(vec2(0,-1))))<.5) k=3.; }
  vec4 c=prevVP*vec4(Q+camDelta,1.); gl_FragColor=vec4(c.w>.05?vUv-(c.xy/c.w*.5+.5):vec2(0.),k,z);
}`;
const TAA = COMMON + /* glsl */`
uniform sampler2D tColor,tHist,tG,tAB; uniform vec2 gSize,abSize; uniform float mode; uniform mat4 holdVP,invView; uniform vec3 holdDelta; // mode 0 reset, 1 follow the velocity buffer, 2 same instant drawn again
vec3 shade(vec3 c,float ao){ float l=dot(c,vec3(.2126,.7152,.0722)); ao=mix(ao,1.,.4*smoothstep(.15,1.2,l)); vec3 t=clamp(c/(l+.02),0.,2.)*.12; return c*mix(vec3(ao),vec3(1.),t*(1.-ao)); } // sunlit surfaces keep most of their light; tinted bounce in the creases
float aoNear(vec2 uv,float z){ vec2 f=uv*abSize-.5,b=floor(f); ivec2 m=ivec2(abSize)-1; float ao=0.,wa=0.; for(int k=0;k<4;k++){ ivec2 o=ivec2(k&1,k>>1); vec4 s=texelFetch(tAB,clamp(ivec2(b)+o,ivec2(0),m),0); vec2 w2=mix(1.-fract(f),fract(f),vec2(o)); float w=w2.x*w2.y*max(1e-3,1.-abs(s.g-z)/z*30.); ao+=s.r*w; wa+=w; } return ao/wa; }
vec3 enc(vec3 c){ c=any(isnan(c))||any(isinf(c))?vec3(0.):max(c,0.); c/=1.+max(c.r,max(c.g,c.b)); return vec3(dot(c,vec3(.25,.5,.25)),c.r*.5-c.b*.5,-c.r*.25+c.g*.5-c.b*.25); }
vec3 dec(vec3 y){ float t=y.x-y.z; vec3 c=max(vec3(t+y.y,y.x+y.z,t-y.y),0.); return c/max(1.-max(c.r,max(c.g,c.b)),.0004); }
vec3 hist(vec2 uv){ // 5-tap Catmull-Rom keeps the picture crisp after many reprojections
  vec2 p=uv/proj.zw,c=floor(p-.5)+.5,f=p-c,w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w=w1+w2,a=(c-1.)*proj.zw,b=(c+2.)*proj.zw,m=(c+w2/w)*proj.zw;
  vec4 s=vec4(enc(textureLod(tHist,vec2(m.x,a.y),0.).rgb),1.)*w.x*w0.y+vec4(enc(textureLod(tHist,vec2(a.x,m.y),0.).rgb),1.)*w0.x*w.y+vec4(enc(textureLod(tHist,m,0.).rgb),1.)*w.x*w.y+vec4(enc(textureLod(tHist,vec2(b.x,m.y),0.).rgb),1.)*w3.x*w.y+vec4(enc(textureLod(tHist,vec2(m.x,b.y),0.).rgb),1.)*w.x*w3.y; return s.rgb/s.a; }
void main(){
  vec3 m=vec3(0.),q=vec3(0.),c=vec3(0.),lo=vec3(9.),hi=vec3(-9.); float cnt=0.,rim=9.,r0=9.; bool good=true; for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec3 t=textureLod(tColor,vUv+vec2(x,y)*proj.zw,0.).rgb; bool ok=!(any(isnan(t))||any(isinf(t))); if(x==0&&y==0) good=ok; if(!ok) continue; vec2 at=vUv+vec2(x,y)*proj.zw; t=shade(t,aoNear(at,zAt(at))); vec3 s=enc(t); if(x==0&&y==0) c=s; else if(s.x<r0){ rim=r0; r0=s.x; } else rim=min(rim,s.x); cnt+=1.; m+=s; q+=s*s; lo=min(lo,s); hi=max(hi,s); } if(cnt<.5){ gl_FragColor=vec4(0.,0.,0.,1.); return; } m/=cnt; q/=cnt; if(!good) c=m; if(c.x<rim*.55&&good){ m-=c/cnt; q-=c*c/cnt; m*=cnt/(cnt-1.); q*=cnt/(cnt-1.); c*=rim/max(c.x,1e-4); if(c.x<=0.||rim<1e-4||c.x>rim*1.01) c=m; lo.x=max(lo.x,rim); } /* darker than seven of its eight neighbours (they come in pairs too): a broken blade edge, not detail */ /* one broken sample is filled from its neighbours instead of turning black */
  #ifdef SHOWBAD
  if(!good){ gl_FragColor=vec4(9.,0.,9.,1.); return; }
  #endif
  if(mode<.5){ gl_FragColor=vec4(dec(c),1.); return; }
  vec2 v; float cls=0.; if(mode<1.5){ ivec2 b=ivec2(vUv*gSize),e=ivec2(gSize)-1; float n=1e9; for(int k=0;k<5;k++){ vec4 g=texelFetch(tG,clamp(b+(k==0?ivec2(0):k==1?ivec2(1,0):k==2?ivec2(-1,0):k==3?ivec2(0,1):ivec2(0,-1)),ivec2(0),e),0); if(g.w<n){ n=g.w; v=g.xy; cls=g.z; } } } // nearest neighbour's motion: silhouettes carry the object, not the background
  else { vec2 u=snap(vUv); vec4 h=holdVP*vec4(mat3(invView)*vpos(u,min(zAt(u),nf.y*.98))+holdDelta,1.); v=u-(h.xy/h.w*.5+.5); }
  vec2 uv=vUv-v; if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)))){ gl_FragColor=vec4(dec(c),1.); return; }
  vec3 sd=sqrt(max(q-m*m,0.))*1.25+.002,h=hist(uv),d=h-m; vec3 r=abs(d)/sd; float k=max(r.x,max(r.y,r.z)); if(k>1.) h=m+d/k; h=clamp(h,min(lo,c),max(hi,c));
  float sp=length(v/proj.zw); gl_FragColor=vec4(dec(mix(h,c,max(mix(.1,.22,smoothstep(2.,40.,sp)),cls>.5?.17:0.))),1.);
}`;
const LENS = COMMON + /* glsl */`
uniform sampler2D tColor,tG; uniform vec2 gSize; uniform vec3 dof; uniform float aoOn,seed,shutter;
uniform sampler2D tAB; uniform vec2 abSize; uniform float dofR;
vec4 gb(vec2 uv){ return texelFetch(tG,clamp(ivec2(uv*gSize),ivec2(0),ivec2(gSize)-1),0); }
float abAt(vec2 uv){ return texelFetch(tAB,clamp(ivec2(uv*abSize),ivec2(0),ivec2(abSize)-1),0).b; }
vec2 streak(vec4 g){ if(g.z>.5&&g.z<1.5) return vec2(0.); float far=smoothstep(35.,120.,g.w); vec2 v=g.xy*shutter/proj.zw*(g.z>1.5&&g.z<2.5?.5:mix(1.,.62,far)); float L=length(v); return v*min(1.,mix(.042,.026,far)/proj.w/max(L,1e-4)); } // pixels: at most 4.2% of the height on the road and verges, 2.6% on far boards so they stay readable
vec3 safe(vec3 c){ return any(isnan(c))||any(isinf(c))?vec3(0.):clamp(c,0.,3000.); } // one bad pixel from any material must not poison the bloom pyramid
float coc(float z){ return min(dof.y,dof.x*max(0.,abs(1./dof.z-1./z)-dofR/(dof.z*dof.z))*(z>dof.z?1.:.35)); } // dofR metres either side of the subject are fully sharp
vec3 shade(vec3 c,float ao){ float l=dot(c,vec3(.2126,.7152,.0722)); ao=mix(ao,1.,.4*smoothstep(.15,1.2,l)); vec3 t=clamp(c/(l+.02),0.,2.)*.12; return c*mix(vec3(ao),vec3(1.),t*(1.-ao)); } // sunlit surfaces keep most of their light; tinted bounce in the creases
void main(){
  vec3 c=safe(textureLod(tColor,vUv,0.).rgb); float z=zAt(vUv);
  vec4 g=gb(vUv); vec2 f=vUv*abSize-.5,b=floor(f); ivec2 m=ivec2(abSize)-1; // depth-aware AO out of the 4 half-res neighbours keeps silhouettes clean
  float ao=0.,wa=0.; for(int k=0;k<4;k++){ ivec2 o=ivec2(k&1,k>>1); vec4 s=texelFetch(tAB,clamp(ivec2(b)+o,ivec2(0),m),0); vec2 w2=mix(1.-fract(f),fract(f),vec2(o)); float w=w2.x*w2.y*max(1e-4,1.-abs(s.g-z)/z*30.); ao+=s.b*w; wa+=w; } ao/=wa;
  #ifdef SHOWBAD
  if(!(ao>=0.&&ao<=1.01)){ gl_FragColor=vec4(9.,0.,9.,0.); return; }
  #endif
  c=shade(c,ao); float soft=0.;
  #if TAPS > 0
  vec2 v=streak(g); float C=dof.x>0.&&!(g.z>.5&&g.z<1.5)?coc(z):0.,len=length(v);
  if(len>.7||C>.0006){
    float j=ign(gl_FragCoord.xy+seed),a=j*6.2831853,W=1./float(TAPS); vec3 A=c*W; int n=int(clamp(max(len/1.7,C/proj.w*3.2),8.,float(TAPS))); // taps follow the streak, never more than ~1.7 px apart
    for(int i=0;i<TAPS;i++){ if(i>=n) break;
      float u=(float(i)+j)/float(n),an=a+float(i)*2.3999632; vec2 uv=vUv+v*proj.zw*(u-.5)+vec2(cos(an)*proj.y/proj.x,sin(an))*C*sqrt((float(i)+fract(j*7.31))/float(n));
      if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)))) continue;
      vec4 s=gb(uv); if(s.z>.5&&s.z<1.5||s.z>2.5&&g.z<.5) continue; // the featured cars and their anti-aliased rim never leak into the blur around them
      float front=clamp((z-s.w)/(z*.04+.05),0.,1.),back=clamp((s.w-z)/(z*.04+.05),0.,1.),sv=length(streak(s)),keep=max(clamp(sv/max(len,.01),0.,1.)*step(.7,len),C>.0006?clamp(coc(s.w)/C,0.,1.):0.); // nearer, sharper things never smear over what is behind them
      float w=mix(1.,keep,front)*mix(1.,.3,back*step(.7,len))*(len>.7?.5-.5*cos(6.2831853*u)+.02:1.); vec3 q=min(safe(textureLod(tColor,uv,0.).rgb),vec3(60.)); A+=shade(q,abAt(uv))*w; W+=w; // posts and wires stay solid: what lies behind them counts less. Soft shutter: a box one turns lettering into double images
    }
    c=A/W; soft=clamp(max((len-.7)/3.,C/proj.w/2.5),0.,1.);
  }
  #endif
  gl_FragColor=vec4(safe(c),soft); /* alpha = how blurred this pixel is, for the final pass */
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
const FINAL = /* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D t,tSoft; uniform vec2 px; uniform float grain,seed,sharp;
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
void main(){ float e,soft=textureLod(tSoft,vUv,0.).a; vec3 c=aa(vUv,e); vec3 n=textureLod(t,vUv+vec2(0,px.y),0.).rgb,s=textureLod(t,vUv-vec2(0,px.y),0.).rgb,r=textureLod(t,vUv+vec2(px.x,0),0.).rgb,l=textureLod(t,vUv-vec2(px.x,0),0.).rgb;
  vec3 hi=max(max(n,s),max(r,l)),lo=min(min(n,s),min(r,l)); if(soft>.02){ vec3 d=textureLod(t,vUv+px*1.5*vec2(1,1),0.).rgb+textureLod(t,vUv+px*1.5*vec2(-1,1),0.).rgb+textureLod(t,vUv+px*1.5*vec2(1,-1),0.).rgb+textureLod(t,vUv-px*1.5,0.).rgb; float sa=min(min(textureLod(tSoft,vUv+vec2(px.x*2.,0),0.).a,textureLod(tSoft,vUv-vec2(px.x*2.,0),0.).a),min(textureLod(tSoft,vUv+vec2(0,px.y*2.),0.).a,textureLod(tSoft,vUv-vec2(0,px.y*2.),0.).a)); c=mix(c,(c*2.+(n+s+r+l)*1.5+d)/12.,min(soft,sa)*.45); } /* blurred areas: average the sampling noise away, never across a sharp subject's edge */ c=clamp(c+(c-(n+s+r+l)*.25)*sharp*(1.-e*.8)*(1.-soft),min(lo,c),max(hi,c)); // contrast-limited sharpening
  vec2 q=gl_FragCoord.xy+seed*vec2(17.13,31.7); float z=fract(sin(dot(q,vec2(12.9898,78.233)))*43758.5453)+fract(sin(dot(q,vec2(39.346,11.135)))*24634.6345)-1.; c+=z*(grain*(1.-abs(dot(c,vec3(.333))*2.-.9))+1./255.);
  gl_FragColor=vec4(c,1.); }`;

export function createPost({ renderer, quality, sunIrradiance }) {
  const Q = quality.post, tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quadScene = new THREE.Scene(), quad = new THREE.Mesh(tri); quad.frustumCulled = false; quadScene.add(quad); quadScene.matrixWorldAutoUpdate = false;
  const shared = { tDepth: { value: null }, proj: { value: new THREE.Vector4() }, nf: { value: new THREE.Vector2() } };
  const mat = (fragmentShader, uniforms, defines = {}, vertexShader = VERT) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const V = (v) => ({ value: v }), v2 = () => V(new THREE.Vector2()), aoOn = V(Q > 0 ? 1 : 0), seed = V(0), shutter = V(0), mats4 = () => V(Array.from({ length: MAX_CARS }, () => new THREE.Matrix4()));
  const ao = mat(AO, { ...shared, seed, radius: V(1.5) }, { SLICES: 2, STEPS: Q > 2 ? 5 : Q > 1 ? 4 : 3 });
  const carInv = mats4(), invView = V(new THREE.Matrix4()), nCars = V(0);
  const aob = mat(AOB, { ...shared, tAO: V(null), aoTexel: v2(), invView, carInv, cars: nCars, aoOn });
  const gbuf = mat(VEL, { ...shared, tColor: V(null), invView, prevVP: V(new THREE.Matrix4()), carInv, carPrev: mats4(), camPos: V(new THREE.Vector3()), camDelta: V(new THREE.Vector3()), cars: nCars, sharpCars: V(1), shutter });
  const taa = mat(TAA, { ...shared, tAB: V(null), abSize: v2(), tColor: V(null), tHist: V(null), tG: V(null), gSize: v2(), mode: V(0), holdVP: V(null), invView: V(null), holdDelta: V(null) });
  const lens = mat(LENS, { ...shared, tColor: V(null), tG: V(null), gSize: v2(), tAB: V(null), abSize: v2(), dofR: V(5), dof: V(new THREE.Vector3(0, 0.008, 10)), aoOn, seed, shutter }, { TAPS: Q > 2 ? 32 : Q > 1 ? 24 : 0 });
  const down = mat(DOWN, { t: V(null), px: v2(), first: V(0) }), up = mat(UP, { t: V(null), px: v2(), gain: V(1) }); up.blending = THREE.CustomBlending; up.blendSrc = THREE.OneFactor; up.blendDst = THREE.OneFactor; up.transparent = true;
  const sun = V(new THREE.Vector4()), aspect = V(1), comp = mat(COMP, { tDepth: shared.tDepth, tColor: V(null), tBloom: V(null), sun, sunCol: V(sunIrradiance), aspect, exposure: V(1.0), bloom: V(0.05), vignette: V(0.3) }, { BLOOM_NORM: (Q > 1 ? 3.4 : 2.9).toFixed(1) }, COMP_V);
  const final = mat(FINAL, { t: V(null), tSoft: V(null), px: v2(), grain: V(0.012), seed, sharp: V(0.55) });
  const half = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  // Render targets are pooled by size, because PC panes and phone pictures of different shapes alternate every frame and must never reallocate.
  const pool = []; let w = 0, h = 0, tick = 0, sceneRT, aoRT, abRT, gRT, lensRT, ldrRT, levels;
  const debug = { mode: null, noBlur: false, noAO: false, showBad(on) { for (const m of [taa, aob, lens]) { on ? m.defines.SHOWBAD = 1 : delete m.defines.SHOWBAD; m.needsUpdate = true; } } }; /* tools: mode 0 switches the temporal history off */
  const makeTargets = (W, H) => {
    const hw = Math.ceil(W / 2), hh = Math.ceil(H / 2), sc = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: Q > 1 ? 4 : 2, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); sc.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedIntType); sc.depthTexture.minFilter = sc.depthTexture.magFilter = THREE.NearestFilter;
    const t = { w: W, h: H, used: 0, sc, ao: new THREE.WebGLRenderTarget(hw, hh, { format: THREE.RedFormat, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), ab: new THREE.WebGLRenderTarget(hw, hh, { ...half, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), g: new THREE.WebGLRenderTarget(W, H, { ...half, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), lens: new THREE.WebGLRenderTarget(W, H, half), ldr: new THREE.WebGLRenderTarget(W, H, { depthBuffer: false }), lv: [] };
    let a = W, b = H; for (let i = 0; i < (Q > 1 ? 6 : 5); i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); t.lv.push(new THREE.WebGLRenderTarget(a, b, half)); } return t;
  };
  const drop = (t) => { t.sc.depthTexture.dispose(); for (const r of [t.sc, t.ao, t.ab, t.g, t.lens, t.ldr, ...t.lv]) r.dispose(); };
  const size = (W, H) => { tick++; let t = pool.find((x) => x.w === W && x.h === H); if (!t) pool.push(t = makeTargets(W, H)); t.used = tick; for (let i = pool.length - 1; i >= 0; i--) if (tick - pool[i].used > 240 || (pool.length > 4 && pool[i] !== t && tick - pool[i].used > 8)) { drop(pool[i]); pool.splice(i, 1); } w = W; h = H; sceneRT = t.sc; aoRT = t.ao; abRT = t.ab; gRT = t.g; lensRT = t.lens; ldrRT = t.ldr; levels = t.lv; };
  const pass = (m, target) => { quad.material = m; renderer.setRenderTarget(target); renderer.render(quadScene, cam); };
  const sp = new THREE.Vector3(), pasts = new Map(), halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r - 0.5; }, JITTER = Array.from({ length: 8 }, (_, i) => [halton(i + 1, 2), halton(i + 1, 3)]);
  const pastOf = (view) => { let p = pasts.get(view); if (!p) pasts.set(view, p = { a: null, b: null, n: 0, used: 0 }); p.used = tick; for (const [k, q] of pasts) if (tick - q.used > 240) { q.a?.dispose(); q.b?.dispose(); pasts.delete(k); } return p; }; // a view that left the layout gives its memory back
  /** rect = physical pixels on the canvas (GL origin), scale = dynamic resolution factor. */
  function render(scene, view, camera, motion, rect, scale, focus, lod = 1) {
    size(Math.max(8, Math.round(rect.z * scale)), Math.max(8, Math.round(rect.w * scale)));
    renderer.setRenderTarget(sceneRT); renderer.setScissorTest(false); renderer.autoClear = true; const past = pastOf(view), J = JITTER[past.n++ % 8], P = camera.projectionMatrix.elements, p8 = P[8], p9 = P[9], zoom = camera.zoom; P[8] += J[0] * 2 / w; P[9] += J[1] * 2 / h; camera.zoom = zoom * lod; renderer.render(scene, camera); camera.zoom = zoom; P[8] = p8; P[9] = p9; renderer.autoClear = false; // lod < 1 makes THREE.LOD objects pick cheaper levels; the projection is already built
    const ty = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / camera.zoom, tx = ty * camera.aspect; shared.tDepth.value = sceneRT.depthTexture; shared.proj.value.set(tx, ty, 1 / w, 1 / h); shared.nf.value.set(camera.near, camera.far); seed.value = (seed.value + 5.588) % 640;
    pass(ao, aoRT);
    const g = gbuf.uniforms; g.tColor.value = sceneRT.texture; motion.fill(g, camera); aob.uniforms.tAO.value = aoRT.texture; aob.uniforms.aoTexel.value.set(1 / aoRT.width, 1 / aoRT.height); pass(aob, abRT); pass(gbuf, gRT);
    if (!past.b || past.b.width !== w || past.b.height !== h) { past.b?.dispose(); past.b = new THREE.WebGLRenderTarget(w, h, half); } // history of another size still works, it is read by uv
    const t = taa.uniforms; t.tAB.value = abRT.texture; t.abSize.value.set(abRT.width, abRT.height); t.tColor.value = sceneRT.texture; t.tHist.value = past.a?.texture || null; t.tG.value = gRT.texture; t.gSize.value.set(gRT.width, gRT.height); t.mode.value = !past.a || motion.history === 'reset' || debug.mode === 0 ? 0 : motion.history === 'flow' ? 1 : 2; t.holdVP.value = motion.holdVP; t.holdDelta.value = motion.holdDelta; t.invView.value = camera.matrixWorld; pass(taa, past.b);
    const now = past.b; past.b = past.a; past.a = now;
    const l = lens.uniforms; l.tColor.value = now.texture; l.tG.value = gRT.texture; l.gSize.value.set(gRT.width, gRT.height); l.tAB.value = abRT.texture; l.abSize.value.set(abRT.width, abRT.height); l.dofR.value = focus?.range || 5;
    if (Q > 1 && focus) l.dof.value.set((focus.aperture || 0) / ty, 0.007, Math.max(1, focus.distance)); else l.dof.value.x = 0;
    aoOn.value = Q > 0 && !debug.noAO ? 1 : 0;
    if (debug.noBlur) { shutter.value = 0; l.dof.value.x = 0; }
    pass(lens, lensRT);
    let src = lensRT; for (let i = 0; i < levels.length; i++) { down.uniforms.t.value = src.texture; down.uniforms.px.value.set(1 / src.width, 1 / src.height); down.uniforms.first.value = i ? 0 : 1; pass(down, levels[i]); src = levels[i]; }
    for (let i = levels.length - 1; i > 0; i--) { up.uniforms.t.value = levels[i].texture; up.uniforms.px.value.set(1 / levels[i].width, 1 / levels[i].height); up.uniforms.gain.value = 0.72; pass(up, levels[i - 1]); }
    aspect.value = camera.aspect; sp.copy(SUN_DIR).transformDirection(camera.matrixWorldInverse); const front = sp.z < -0.05; sun.value.set(front ? 0.5 - sp.x / sp.z / tx * 0.5 : 9, front ? 0.5 - sp.y / sp.z / ty * 0.5 : 9, front ? 1 : 0, front ? 1 : 0);
    comp.uniforms.tColor.value = lensRT.texture; comp.uniforms.tBloom.value = levels[0].texture;  pass(comp, ldrRT);
    final.uniforms.t.value = ldrRT.texture; final.uniforms.tSoft.value = lensRT.texture; final.uniforms.px.value.set(1 / w, 1 / h); quad.material = final; renderer.setRenderTarget(null); renderer.setViewport(rect.x / renderer.getPixelRatio(), rect.y / renderer.getPixelRatio(), rect.z / renderer.getPixelRatio(), rect.w / renderer.getPixelRatio()); renderer.render(quadScene, cam);
    renderer.autoClear = true;
  }
  return { render, debug, get classes() { return gRT.texture; }, uniforms: { comp: comp.uniforms, final: final.uniforms, gbuf: gbuf.uniforms } };
}
