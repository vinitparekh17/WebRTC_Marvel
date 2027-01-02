// Car materials. One program each for paint, carbon, misc and tyre; per-car state goes through uniforms.
import * as THREE from 'three';
import { ARM, WHEEL_C, WHEEL_TILT } from './cockpit.js';
const V3 = (a) => `vec3(${a.map((v) => v.toFixed(5)).join(',')})`, armL = Math.hypot(...ARM.W.map((v, i) => v - ARM.E[i]));
const VERT = `uniform vec4 uBlur; flat varying int vWi; varying float vBl; varying vec3 vAx;
attribute vec4 aPbr; attribute float aAo; varying vec4 vPbr; varying float vAo; varying vec3 vRest; varying vec3 vRestN;\n`;
const FRAG = `flat varying int vWi; varying float vBl; varying vec3 vAx; float hAo;
varying vec4 vPbr; varying float vAo; varying vec3 vRest; varying vec3 vRestN;
uniform sampler2D uCarbon; uniform sampler2D uPanel; uniform float uDirt; uniform float uDamage; uniform float uTime; uniform float uGlow[5]; uniform float uRev; uniform vec3 uSuit; uniform vec3 uBody; uniform vec3 uAcc;
mat3 hFrame(vec3 p, vec3 N, vec2 uv){ vec3 a=dFdx(p), b=dFdy(p); vec2 s=dFdx(uv), t=dFdy(uv); vec3 q1=cross(b,N), q0=cross(N,a); vec3 T=q1*s.x+q0*t.x, B=q1*s.y+q0*t.y; float d=max(dot(T,T),dot(B,B)); float k=d==0.?0.:inversesqrt(d); return mat3(T*k,B*k,N); }
float h31(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
float n3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
vec2 clothUV(float k){ return (abs(vRestN.y)>.6?vRest.xz:vec2(vRest.x+vRest.z,vRest.y))*k; }
#define ARM_L ${armL.toFixed(5)}
bool armUV(out vec3 o){ vec3 p=vec3(abs(vRest.x),vRest.yz)-${V3(ARM.E)}, f=normalize(${V3(ARM.W)}-${V3(ARM.E)}), u=normalize(${V3(ARM.E)}-${V3(ARM.S)}); bool fo=dot(p,f+u)>0.; vec3 d=fo?f:u; float al=dot(p,d); vec3 r=p-al*d, a=normalize(vec3(0.,1.,0.)-d*d.y), b=cross(d,a); o=vec3(atan(dot(r,b),dot(r,a))*.035,al,fo?1.:0.); return dot(r,r)<.0049&&al<ARM_L+.022; }
vec3 gloveP(){ vec3 p=vec3(abs(vRest.x),vRest.yz)-${V3(WHEEL_C)}; float c=${Math.cos(WHEEL_TILT).toFixed(5)}, s=${Math.sin(-WHEEL_TILT).toFixed(5)}; return vec3(p.x,p.y*c+p.z*s,-p.y*s+p.z*c); }
float clothFade(vec2 q){ return smoothstep(2.4,.8,length(fwidth(q))); }
vec2 cuv(){ vec3 n=abs(vRestN); vec2 q=n.y>n.x&&n.y>n.z?vRest.xz:n.x>n.z?vRest.zy:vRest.xy; bool in_=abs(vRest.x)<.262&&vRest.z>-.36&&vRest.z<.72&&vRest.y>.1; return q*(in_?104.:62.); }
float hVar(vec3 n){ vec3 a=dFdx(n), b=dFdy(n); return min(.10,.45*(dot(a,a)+dot(b,b))); } // normal variance inside the pixel, folded into roughness
float wheelR(){ return length(vec2(vRest.y-.36,abs(vRest.z)-1.75)); }
vec3 hN0; vec4 hC; float hM; float hDirt; float hGap; float hScr; float hWear;
`;
const DIRT = `
 { float a=n3(vRest*vec3(9.,9.,3.)), b=n3(vRest*vec3(46.,46.,17.)), c=n3(vRest*160.);
   float low=smoothstep(.62,.05,vRest.y), spray=smoothstep(.35,.9,abs(vRest.x))*smoothstep(1.5,.3,abs(vRest.z-.2));
   hDirt=clamp(uDirt*(.25+1.1*low+.5*spray)*(.35+1.2*a*b+.55*step(.80,c)*b),0.,.85);
   hScr=smoothstep(1.04-uDamage*.36,1.08-uDamage*.36,n3(vRest*vec3(11.,24.,3.))*.42+n3(vRest*vec3(90.,190.,9.))*.55+smoothstep(.8,2.8,abs(vRest.z))*.12+smoothstep(.55,1.,abs(vRest.x))*.05)*step(.001,uDamage); }
`;
function inject(mat, kind, U) {
  mat.vertexColors = true; mat.shadowSide = THREE.DoubleSide; mat.userData.uniforms = U; mat.defines = { ...(mat.defines || {}), ['HGP_' + kind.toUpperCase()]: '' };
  mat.customProgramCacheKey = () => 'hgp-car-' + kind + (mat.clearcoat > 0 ? 'c' : '');
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = VERT + (kind === 'tyre' ? 'uniform vec4 uWheelY; varying float vTread;\n' : '') + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vPbr=aPbr; vAo=aAo; vRest=position; vRestN=normal; vWi=int(skinIndex.x+.5)-5; if(vWi<0||vWi>3) vWi=-1; vBl=vWi<0?0.:uBlur[vWi]; vAx=vec3(0.);' + (kind === 'misc' ? `
      { int g=int(aPbr.z+.5); if(g==9&&vBl<.03) transformed=vec3(0.,.36,0.); if(g==26) transformed.x-=sign(position.x)*.014*smoothstep(0.,.6,vBl); if(g==8) transformed.x-=sign(position.x)*.022*smoothstep(.45,.95,vBl);
        if(vWi>=0) vAx=normalize(normalMatrix*(bindMatrixInverse*(boneMatX*(bindMatrix*vec4(sign(position.x),0.,0.,0.)))).xyz); else vAx=normalMatrix*vec3(1.,0.,0.); }` : ''));
    if (kind === 'tyre') s.vertexShader = s.vertexShader.replace('#include <skinning_vertex>', `#include <skinning_vertex>
      { int wi=int(skinIndex.x)-5; float wy=wi==0?uWheelY.x:wi==1?uWheelY.y:wi==2?uWheelY.z:uWheelY.w; float g=wy-.3515, e=g+.05-transformed.y; if(e>0.){ transformed.x+=sign(vRestN.x)*abs(vRestN.x)*e*e*2.6; } transformed.y=max(transformed.y,g); }`);
    let f = s.fragmentShader;
    const R = (a, b) => { if (!f.includes(a)) throw new Error('car shader: missing ' + a); f = f.replace(a, b); };
    f = FRAG + (kind === 'tyre' ? 'uniform sampler2D uTyre; uniform sampler2D uTyreBlur; uniform float uWear; uniform vec3 uBand;\n' : '') + f;
    R('#include <roughnessmap_fragment>', 'float roughnessFactor=vPbr.x;'); R('#include <metalnessmap_fragment>', 'float metalnessFactor=vPbr.y;');
    const col = {
      paint: `if(vBl>.01){ // printed wheel cover: integrate the artwork along the arc swept during the exposure
          const vec2 A=vec2(5.,4.5), cc=vec2(3.7,4.18); vec2 d=vMapUv*A-cc; float st=6.2832*min(1.,vBl*1.2)/16.; vec2 tg=vec2(-d.y,d.x)*st*1.1/A, rd=normalize(d+1e-5)*.004/A; vec3 acc=vec3(0.); for(int i=0;i<16;i++){ float a=(float(i)-7.5)*st, c=cos(a), s=sin(a); acc+=textureGrad(map,(cc+mat2(c,s,-s,c)*d)/A,mat2(c,s,-s,c)*tg,mat2(c,s,-s,c)*rd).rgb; } diffuseColor.rgb=mix(diffuseColor.rgb,acc/16.*mix(1.,.8,vBl),min(1.,vBl*6.)); }
        hC=texture2D(uCarbon,cuv()); vec4 pn=texture2D(uPanel,vMapUv); pn=mix(pn,vec4(.502,.502,1.,1.),vBl); hGap=1.-pn.b; float hl=max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b));\n${DIRT}
        hM=1.-smoothstep(.0014,.0040,hl); hM=max(hM,hScr); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.0070,.0074,.0084)*(.30+1.55*hC.b),hM);
        diffuseColor.rgb*=1.-.93*smoothstep(.1,.9,hGap); hDirt*=mix(.75,.4,hM); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.060,.051,.041),hDirt);`,
      carbon: `hC=texture2D(uCarbon,cuv()); hM=1.; hGap=0.;\n${DIRT} hScr=0.; diffuseColor.rgb=vec3(.0120,.0125,.0138)*(.42+1.35*hC.b); hDirt*=.55; if(abs(vRest.x)<.262&&vRest.z>-.36&&vRest.z<.72&&vRest.y<.70&&vRest.y>.1){ hAo=max(hAo,.36); diffuseColor.rgb*=1.8; } diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.064,.058,.050),hDirt);`,
      misc: `hM=0.; hGap=0.; int gid=int(vPbr.z+.5); float wr=0., cov=0.; if(gid==8||gid==9){ wr=wheelR(); cov=clamp(.034/max(wr,.05),.14,.66); if(gid==9) diffuseColor.rgb=vec3(.004); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.046,.047,.052)*(.45+1.3*cov),vBl); hAo=mix(hAo,.62,vBl); } if(gid==25){ hAo=1.; float sd=sign(vRest.x); vec2 m=vec2((vRest.x*sd-.6)/.09,(vRest.y-.755)/.0275); // own flank and rear tyre, which the shared probe leaves out
          float bd=smoothstep(.06,-.06,m.y+.30+(m.x+.35)*.85), ty=smoothstep(1.25,.8,length(pow(abs(m-vec2(-.26,-.52))/vec2(.25,.72),vec2(1.8)))); hM=max(bd,ty); diffuseColor.rgb=mix(diffuseColor.rgb,mix(uBody*.42,vec3(.014)*(1.+1.5*smoothstep(-.4,.2,m.y)),ty),hM); }
        bool tubIn=abs(vRest.x)<.27&&vRest.z>-.36&&vRest.z<.74&&vRest.y<.70&&vWi<0; if(tubIn) hAo=max(hAo,.34);
        if(gid==27||gid==31){ float w=n3(vRest*60.); diffuseColor.rgb*=.82+.36*w; } if(gid==28) diffuseColor.rgb=uAcc*.85; if(gid==30) diffuseColor.rgb*=.35; if(gid==29){ vec2 p=vRest.xy*150.; vec2 h=vec2(1.,1.7320508), a=mod(p,h)-h*.5, b=mod(p-h*.5,h)-h*.5, c=dot(a,a)<dot(b,b)?a:b; c=abs(c); float e=max(c.x,dot(c,vec2(.5,.8660254))), w=length(fwidth(p)); float wire=mix(smoothstep(.36-w*.5,.40+w*.5,e),.3,smoothstep(.5,1.6,w)); float fin=.5+.5*cos(vRest.x*2100.); diffuseColor.rgb=mix(vec3(.0035)*(.5+fin),vec3(.020,.021,.023),wire); hAo=.10; } if(gid==7||gid==32){ diffuseColor.rgb=uSuit*1.06*(.80+.35*n3(vRest*32.)); }`,
      tyre: `vec4 ty=mix(texture2D(uTyre,vUvT),texture2D(uTyreBlur,vUvT),vBl); float tr=smoothstep(.30,.33,vUvT.y)*smoothstep(.70,.67,vUvT.y), tv=abs(vUvT.y-.5)/.2;
        hWear=smoothstep(.80,.52,tv+.10*(ty.r-.5)); // contact band polished by the road, matt torn rubber on the shoulders
        float side=.0135*(.45+1.15*ty.r), face=mix(.0056,.0118,hWear)*(.02+2.05*ty.r)*(1.+uWear*.35); vec3 rub=vec3(1.,.985,.98)*mix(side,face,tr); rub*=mix(1.,.72,smoothstep(.10,0.,abs(tv-.98))*tr);
        rub=mix(rub,vec3(.060,.053,.045),uDirt*.30*(.3+ty.r*.7)*mix(1.,.45*smoothstep(.45,.95,tv),tr)); diffuseColor.rgb=mix(rub,uBand*.62,ty.g*.92); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.56),ty.b*.9); hM=ty.r; hGap=tr;`,
    }[kind];
    R('#include <color_fragment>', '#include <color_fragment>\nhAo=vAo;\n' + col);
    const nrm = {
      paint: `hN0=normal; { mat3 F=hFrame(-vViewPosition,normal,vMapUv); vec2 d=(pn.rg-.502)*2.; normal=normalize(F*vec3(d,1.)); hN0=normal;
        vec2 cu=cuv(); mat3 K=hFrame(-vViewPosition,normal,cu); vec2 cd=(hC.rg-.5)*.75*hM; normal=normalize(K*vec3(cd,1.));
        float px=length(fwidth(vRest)); vec3 cell=floor(vRest*vec3(1050.)); vec3 fl=vec3(h31(cell),h31(cell+17.),h31(cell+41.))-.5; normal=normalize(normal+fl*.075*(1.-hM)*smoothstep(.0013,.0003,px)*smoothstep(.7,1.8,length(vViewPosition))); }`,
      carbon: `hN0=normal; { vec2 cu=cuv(); mat3 K=hFrame(-vViewPosition,normal,cu); normal=normalize(K*vec3((hC.rg-.5)*.80,1.)); }`,
      misc: `if(gid==8||gid==9) normal=normalize(mix(normal,normalize(vAx),vBl*.97));
        if(gid==25){ vec3 ux=normalize(vAx), uy=normalize(cross(normal,ux)); uy*=sign(dot(uy,(viewMatrix*vec4(0.,1.,0.,0.)).xyz)); vec2 m=vec2(vRest.x-sign(vRest.x)*.6,vRest.y-.755); normal=normalize(normal+ux*m.x*2.6+uy*m.y*5.5); } // convex glass
        float clothK=0., grip=0.;
        if(gid==27||gid==31||gid==7||gid==28||gid==32){ // cloth: folds, a woven thread pattern that fades before it can alias, seams
          bool gl=gid==27||gid==31; vec3 au=vec3(0.); bool arm=!gl&&armUV(au); vec2 q=arm?au.xy:clothUV(1.); mat3 K=hFrame(-vViewPosition,normal,q*100.); float alb=1.; clothK=1.;
          vec3 P=vRest*vec3(22.,34.,22.); float e=.22; float f0=n3(P), fx=n3(P+vec3(e,0.,e))-f0, fy=n3(P+vec3(0.,e,0.))-f0; vec2 g=vec2(fx,fy)*(gl?.45:1.0);
          bool cuff=gid==32;
          if(!cuff){ vec2 w=q*(gl?1750.:1130.), sw=sin(w); float fd=smoothstep(1.7,.5,length(fwidth(w))), m=smoothstep(-.2,.2,sw.x*sw.y), h=mix(abs(sw.x),abs(sw.y),m);
            g-=vec2((1.-m)*cos(w.x)*sign(sw.x),m*cos(w.y)*sign(sw.y))*(gl?.30:.17)*fd; alb*=mix(1.,(gl?.50:.68)+(gl?.76:.49)*h,fd); }
          if(arm&&(gid==7||cuff)){ float an=au.x/.035; if(cuff){ float rb=sin(an*34.); g.x-=cos(an*34.)*.40; alb*=.80+.20*rb; }
            else { float al=au.y, fw=.16+.84*exp(-al*al*330.)+(au.z>.5?.55*exp(-pow((ARM_L-al)/.034,2.)):0.), ph=al*235.+1.7*sin(an*1.4+sign(vRest.x))+4.5*n3(vRest*vec3(24.)); g.y-=cos(ph)*fw*.50; alb*=1.-.40*fw*smoothstep(.15,-1.,sin(ph)); } }
          if(gl){ vec3 l=gloveP(); if(gid==27&&l.z<-.030&&l.z>-.096){ float cy=mix(-.046,-.004,smoothstep(-.09,-.036,l.z)), y=abs((l.y-cy)/mix(.6,1.,smoothstep(-.09,-.04,l.z))), d=min(y,abs(y-.0212)); alb*=1.-.55*smoothstep(.0016,.0004,d); float st=smoothstep(.0009,.0004,abs(d-.0027))*smoothstep(.35,.5,abs(fract(l.z*230.)-.5)*2.); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.20,.21,.23),st*.8); }
            if(gid==31){ float j=dot(l-vec3(.1345,.0362,-.0410),vec3(-.547,.547,.633)), cw=exp(-j*j*30000.); g.y+=.55*cw*cos(j*1500.); alb*=1.-.35*cw*smoothstep(.2,-1.,sin(j*1500.));
              vec2 p=q*400., hx=vec2(1.,1.7320508), aa=mod(p,hx)-hx*.5, bb=mod(p-hx*.5,hx)-hx*.5; float d=sqrt(min(dot(aa,aa),dot(bb,bb))), pw=length(fwidth(p)); grip=smoothstep(.34+pw*.5,.30-pw*.5,d)*smoothstep(1.,.4,pw)*smoothstep(.010,.018,l.y)*(1.-cw); } }
          diffuseColor.rgb=mix(diffuseColor.rgb*alb,vec3(.007,.0075,.009),grip*.9); normal=normalize(K*vec3(g,1.)); diffuseColor.rgb*=mix(.68,1.,smoothstep(0.,.85,saturate(dot(normal,normalize(vViewPosition))))); }`,
      tyre: `{ mat3 K=hFrame(-vViewPosition,normal,vUvT*vec2(11.,4.)); float e=.0035, eu=.0008; vec2 g=mix(vec2(texture2D(uTyre,vUvT+vec2(eu,0.)).r-texture2D(uTyre,vUvT-vec2(eu,0.)).r,texture2D(uTyre,vUvT+vec2(0.,e)).r-texture2D(uTyre,vUvT-vec2(0.,e)).r),vec2(0.,texture2D(uTyreBlur,vUvT+vec2(0.,e)).r-texture2D(uTyreBlur,vUvT-vec2(0.,e)).r),vBl); normal=normalize(K*vec3(-g*mix(.22,.34,hGap),1.)); }`,
    }[kind];
    R('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + nrm);
    if (kind === 'paint' || kind === 'carbon') R('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal=hN0;');
    const phys = {
      paint: `material.clearcoat*=vPbr.w*(1.-hM*.72)*(1.-.75*hDirt)*(1.-.9*hGap); material.clearcoatRoughness=sqrt(clamp(pow(.045+hDirt*.35+hM*.10,2.)+hVar(hN0),.002,1.)); material.clearcoatF90=.26; material.specularF90=.07;`,
      carbon: 'bool inC=abs(vRest.x)<.262&&vRest.z>-.36&&vRest.z<.72&&vRest.y<.70&&vRest.y>.1; material.clearcoat*=(1.-.8*hDirt)*(inC?.45:.9); material.clearcoatRoughness=sqrt(clamp(pow(.13+hDirt*.5,2.)+hVar(hN0),.002,1.)); material.clearcoatF90=.45; material.specularF90=.5;', misc: 'if(clothK>.5){ material.specularColor*=mix(.30,1.,grip); material.specularColorBlended=material.specularColor; material.roughness=mix(max(material.roughness,.85),.40,grip); }', tyre: 'material.specularColor*=.42; material.specularColorBlended=material.specularColor;',
    }[kind];
    R('#include <lights_physical_fragment>', `${kind === 'paint' ? 'roughnessFactor=mix(vPbr.x,.46,hM); { float nv=saturate(dot(normal,normalize(vViewPosition))); float sat=max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b))-min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b)); metalnessFactor=(.04+.28*smoothstep(.02,.30,sat))*(1.-hM); diffuseColor.rgb*=mix(1.,mix(.46,.84,nv),smoothstep(.02,.2,sat)*(1.-hM)); } roughnessFactor=mix(roughnessFactor,.85,hDirt); roughnessFactor=sqrt(min(1.,roughnessFactor*roughnessFactor+hVar(normal))); metalnessFactor*=1.-hDirt;' : kind === 'carbon' ? 'roughnessFactor=sqrt(min(1.,pow(mix(.37,.85,hDirt),2.)+hVar(normal))); metalnessFactor=0.;' : kind === 'tyre' ? 'roughnessFactor=clamp(mix(.66,mix(.94,.64,hWear),hGap)-.10*ty.b-.22*(hM-.45),.4,.95); metalnessFactor=0.;' : 'if(gid==25&&hM>.0){ metalnessFactor*=1.-hM; roughnessFactor=mix(roughnessFactor,.4,hM); } if(gid==8||gid==9){ roughnessFactor=mix(roughnessFactor,.52,vBl); metalnessFactor=mix(gid==9?0.:metalnessFactor,.35,vBl); }'}\n#include <lights_physical_fragment>\n${phys}`);
    R('#include <aomap_fragment>', `{ float ao=hAo; reflectedLight.indirectDiffuse*=ao; float nv=saturate(dot(geometryNormal,geometryViewDir)); float so=saturate(pow(nv+ao,exp2(-16.*material.roughness-1.))-1.+ao); so*=mix(.35,1.,smoothstep(.05,.6,ao)); reflectedLight.indirectSpecular*=so; reflectedLight.directDiffuse*=mix(.6,1.,smoothstep(0.,.2,ao)); reflectedLight.directSpecular*=smoothstep(.02,.3,ao);
      #ifdef USE_CLEARCOAT
        // sun and bright horizon on upward panels: roll the highlight off so the paint underneath keeps its colour and decals stay readable
        { float upw=smoothstep(.25,.85,inverseTransformDirection(hN0,viewMatrix).y)*(1.-smoothstep(.35,.75,nv)); vec3 L3=vec3(.2126,.7152,.0722); float cl=dot(clearcoatSpecularDirect+clearcoatSpecularIndirect,L3), sl=dot(reflectedLight.directSpecular+reflectedLight.indirectSpecular,L3); float kc=mix(1.,1./(1.+5.*cl),upw), ks=mix(1.,1./(1.+7.*sl),upw); clearcoatSpecularDirect*=kc; clearcoatSpecularIndirect*=kc; reflectedLight.directSpecular*=ks; reflectedLight.indirectSpecular*=ks; }
        clearcoatSpecularIndirect*=so; clearcoatSpecularDirect*=smoothstep(.02,.3,ao);
      #endif
    }`);
    if (kind === 'misc') R('#include <emissivemap_fragment>', `if(gid==1) totalEmissiveRadiance+=vec3(1.,.035,.012)*uGlow[4];
      else if(gid==8||gid==9){ float t=uGlow[max(vWi,0)]*smoothstep(.055,.15,wr); totalEmissiveRadiance+=vec3(1.,.09+.13*t*t,.006)*t*t*1.5*(1.-cov)*vBl; }
      else if(gid>=2&&gid<=5){ float t=uGlow[gid-2]; float r=length(vec2(vRest.y-.36,abs(vRest.z)-1.75)); t*=mix(.55,1.,smoothstep(.06,.16,r)); totalEmissiveRadiance+=vec3(1.,.09+.13*t*t,.006+.016*t*t*t)*t*t*2.4; }
      else if(gid==6){ float fr=pow(1.-saturate(dot(normal,normalize(vViewPosition))),1.5); diffuseColor.rgb=mix(vec3(.34,.20,.07),vec3(.10,.22,.42),fr)*.9; }
      else if(gid>=10&&gid<25){ float k=float(gid-10), on=step(k+.5,uRev*15.)*(uRev>.985?step(.5,fract(uTime*9.)):1.); totalEmissiveRadiance+=diffuseColor.rgb*on*5.; diffuseColor.rgb*=.25; }`);
    if (kind === 'tyre') { s.vertexShader = 'varying vec2 vUvT;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vUvT=uv;'); f = 'varying vec2 vUvT;\n' + f; }
    s.fragmentShader = f;
  };
  return mat;
}
/** shared: textures common to all cars. Returns this car's four materials with one uniform block. */
export function createMaterials(shared, livery, suit, paint, accent) {
  const U = { uCarbon: { value: shared.carbon }, uPanel: { value: shared.panel }, uDirt: { value: 0.12 }, uDamage: { value: 0 }, uTime: { value: 0 }, uGlow: { value: [0, 0, 0, 0, 0] }, uRev: { value: 0 }, uSuit: { value: new THREE.Color(suit) }, uBody: { value: new THREE.Color(paint) }, uAcc: { value: new THREE.Color(accent) },
    uTyre: { value: shared.tyre[0] }, uTyreBlur: { value: shared.tyre[1] }, uBlur: { value: new THREE.Vector4() }, uWear: { value: 0 }, uBand: { value: new THREE.Color('#e02020') }, uWheelY: { value: new THREE.Vector4(0.36, 0.36, 0.36, 0.36) } };
  return { U,
    paint: inject(new THREE.MeshPhysicalMaterial({ map: livery, clearcoat: 1, clearcoatRoughness: 0.035, specularIntensity: 0.45 }), 'paint', U),
    carbon: inject(new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.13, specularIntensity: 0.8 }), 'carbon', U), misc: inject(new THREE.MeshStandardMaterial({ metalness: 0.5 /* real value is per vertex; this opts mirrors and visor into the local reflection probe */ }), 'misc', U), tyre: inject(new THREE.MeshStandardMaterial({}), 'tyre', U) };
}
