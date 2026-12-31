// Car materials. One program each for paint, carbon, misc and tyre; per-car state goes through uniforms.
import * as THREE from 'three';
const VERT = `attribute vec4 aPbr; attribute float aAo; varying vec4 vPbr; varying float vAo; varying vec3 vRest; varying vec3 vRestN;\n`;
const FRAG = `varying vec4 vPbr; varying float vAo; varying vec3 vRest; varying vec3 vRestN;
uniform sampler2D uCarbon; uniform sampler2D uPanel; uniform float uDirt; uniform float uDamage; uniform float uTime; uniform float uGlow[5]; uniform float uRev; uniform vec3 uSuit;
mat3 hFrame(vec3 p, vec3 N, vec2 uv){ vec3 a=dFdx(p), b=dFdy(p); vec2 s=dFdx(uv), t=dFdy(uv); vec3 q1=cross(b,N), q0=cross(N,a); vec3 T=q1*s.x+q0*t.x, B=q1*s.y+q0*t.y; float d=max(dot(T,T),dot(B,B)); float k=d==0.?0.:inversesqrt(d); return mat3(T*k,B*k,N); }
float h31(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
float n3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
vec2 cuv(){ vec3 n=abs(vRestN); vec2 q=n.y>n.x&&n.y>n.z?vRest.xz:n.x>n.z?vRest.zy:vRest.xy; return q*56.; }
vec3 hN0; vec4 hC; float hM; float hDirt; float hGap; float hScr;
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
    s.vertexShader = VERT + (kind === 'tyre' ? 'uniform vec4 uWheelY; varying float vTread;\n' : '') + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vPbr=aPbr; vAo=aAo; vRest=position; vRestN=normal;');
    if (kind === 'tyre') s.vertexShader = s.vertexShader.replace('#include <skinning_vertex>', `#include <skinning_vertex>
      { int wi=int(skinIndex.x)-5; float wy=wi==0?uWheelY.x:wi==1?uWheelY.y:wi==2?uWheelY.z:uWheelY.w; float g=wy-.3515, e=g+.05-transformed.y; if(e>0.){ transformed.x+=sign(vRestN.x)*abs(vRestN.x)*e*e*2.6; } transformed.y=max(transformed.y,g); }`);
    let f = s.fragmentShader;
    const R = (a, b) => { if (!f.includes(a)) throw new Error('car shader: missing ' + a); f = f.replace(a, b); };
    f = FRAG + (kind === 'tyre' ? 'uniform sampler2D uTyre; uniform sampler2D uTyreBlur; uniform float uBlur; uniform float uWear; uniform vec3 uBand;\n' : '') + f;
    R('#include <roughnessmap_fragment>', 'float roughnessFactor=vPbr.x;'); R('#include <metalnessmap_fragment>', 'float metalnessFactor=vPbr.y;');
    const col = {
      paint: `hC=texture2D(uCarbon,cuv()); vec4 pn=texture2D(uPanel,vMapUv); hGap=1.-pn.b; float hl=max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b));\n${DIRT}
        hM=1.-smoothstep(.0014,.0040,hl); hM=max(hM,hScr); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.011,.0115,.0125)*(.55+1.1*hC.b),hM);
        diffuseColor.rgb*=1.-.93*smoothstep(.1,.9,hGap); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.085,.070,.052),hDirt);`,
      carbon: `hC=texture2D(uCarbon,cuv()); hM=1.; hGap=0.;\n${DIRT} hScr=0.; diffuseColor.rgb=vec3(.0125,.013,.0142)*(.5+1.15*hC.b); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.09,.075,.056),hDirt);`,
      misc: `hM=0.; hGap=0.; int gid=int(vPbr.z+.5); if(gid==7){ vec2 q=vRest.y*vec2(1.)*900.+vec2(vRest.x,vRest.z)*900.; diffuseColor.rgb=uSuit*(.93+.09*sin(q.x)*sin(q.y)*smoothstep(1.6,.4,length(fwidth(q))))*(.8+.35*n3(vRest*32.)); }`,
      tyre: `vec4 ty=mix(texture2D(uTyre,vUvT),texture2D(uTyreBlur,vUvT),uBlur); float tr=smoothstep(.30,.33,vUvT.y)*smoothstep(.70,.67,vUvT.y);
        vec3 rub=vec3(.018,.0178,.0182)*(.45+1.15*ty.r)*mix(1.,1.2+uWear*.6,tr); rub=mix(rub,vec3(.07,.062,.052),uDirt*.35*(.4+ty.r*.5)*(1.-tr*.7));
        float ed=smoothstep(.30,.36,vUvT.y)*smoothstep(.70,.64,vUvT.y); rub*=mix(1.,.86,tr*(1.-ed)); diffuseColor.rgb=mix(rub,uBand*.62,ty.g*.92); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.56),ty.b*.9); hM=ty.r; hGap=tr;`,
    }[kind];
    R('#include <color_fragment>', '#include <color_fragment>\n' + col);
    const nrm = {
      paint: `hN0=normal; { mat3 F=hFrame(-vViewPosition,normal,vMapUv); vec2 d=(pn.rg-.502)*2.; normal=normalize(F*vec3(d,1.)); hN0=normal;
        vec2 cu=cuv(); mat3 K=hFrame(-vViewPosition,normal,cu); vec2 cd=(hC.rg-.5)*.75*hM; normal=normalize(K*vec3(cd,1.));
        float px=length(fwidth(vRest)); vec3 cell=floor(vRest*vec3(1050.)); vec3 fl=vec3(h31(cell),h31(cell+17.),h31(cell+41.))-.5; normal=normalize(normal+fl*.075*(1.-hM)*smoothstep(.0013,.0003,px)); }`,
      carbon: `{ vec2 cu=cuv(); mat3 K=hFrame(-vViewPosition,normal,cu); normal=normalize(K*vec3((hC.rg-.5)*.62,1.)); }`,
      misc: '', tyre: `{ mat3 K=hFrame(-vViewPosition,normal,vUvT*vec2(40.,8.)); float e=.004; vec2 g=vec2(0.,texture2D(uTyre,vUvT+vec2(0.,e)).r-texture2D(uTyre,vUvT-vec2(0.,e)).r); normal=normalize(K*vec3(-g*.35,1.)); }`,
    }[kind];
    R('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + nrm);
    if (kind === 'paint') R('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal=hN0;');
    const phys = {
      paint: `material.clearcoat*=vPbr.w*(1.-hM*.72)*(1.-.75*hDirt)*(1.-.9*hGap); material.clearcoatRoughness=clamp(material.clearcoatRoughness+hDirt*.35+hM*.16,.03,1.);`,
      carbon: '', misc: '', tyre: '',
    }[kind];
    R('#include <lights_physical_fragment>', `${kind === 'paint' ? 'roughnessFactor=mix(vPbr.x,.46,hM); metalnessFactor=.06*(1.-hM); roughnessFactor=mix(roughnessFactor,.85,hDirt); metalnessFactor*=1.-hDirt;' : kind === 'carbon' ? 'roughnessFactor=mix(.36,.85,hDirt); metalnessFactor=0.;' : kind === 'tyre' ? 'roughnessFactor=mix(.60,.70,hGap)-.10*ty.b-.08*(hM-.45); metalnessFactor=0.;' : ''}\n#include <lights_physical_fragment>\n${phys}`);
    R('#include <aomap_fragment>', `{ float ao=vAo; reflectedLight.indirectDiffuse*=ao; float nv=saturate(dot(geometryNormal,geometryViewDir)); float so=saturate(pow(nv+ao,exp2(-16.*material.roughness-1.))-1.+ao); so*=mix(.35,1.,smoothstep(.05,.6,ao)); reflectedLight.indirectSpecular*=so; reflectedLight.directDiffuse*=mix(.6,1.,smoothstep(0.,.2,ao)); reflectedLight.directSpecular*=smoothstep(.02,.3,ao);
      #ifdef USE_CLEARCOAT
        clearcoatSpecularIndirect*=so; clearcoatSpecularDirect*=smoothstep(.02,.3,ao);
      #endif
    }`);
    if (kind === 'misc') R('#include <emissivemap_fragment>', `if(gid==1) totalEmissiveRadiance+=vec3(1.,.035,.012)*uGlow[4];
      else if(gid>=2&&gid<=5){ float t=uGlow[gid-2]; float r=length(vec2(vRest.y-.36,abs(vRest.z)-1.75)); t*=mix(.55,1.,smoothstep(.06,.16,r)); totalEmissiveRadiance+=vec3(1.,.09+.13*t*t,.006+.016*t*t*t)*t*t*2.4; }
      else if(gid==6){ float fr=pow(1.-saturate(dot(normal,normalize(vViewPosition))),1.5); diffuseColor.rgb=mix(vec3(.34,.20,.07),vec3(.10,.22,.42),fr)*.9; }
      else if(gid>=10&&gid<25){ float k=float(gid-10), on=step(k+.5,uRev*15.)*(uRev>.985?step(.5,fract(uTime*9.)):1.); totalEmissiveRadiance+=diffuseColor.rgb*on*5.; diffuseColor.rgb*=.25; }`);
    if (kind === 'tyre') { s.vertexShader = 'varying vec2 vUvT;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vUvT=uv;'); f = 'varying vec2 vUvT;\n' + f; }
    s.fragmentShader = f;
  };
  return mat;
}
/** shared: textures common to all cars. Returns this car's four materials with one uniform block. */
export function createMaterials(shared, livery, suit) {
  const U = { uCarbon: { value: shared.carbon }, uPanel: { value: shared.panel }, uDirt: { value: 0.12 }, uDamage: { value: 0 }, uTime: { value: 0 }, uGlow: { value: [0, 0, 0, 0, 0] }, uRev: { value: 0 }, uSuit: { value: new THREE.Color(suit) },
    uTyre: { value: shared.tyre[0] }, uTyreBlur: { value: shared.tyre[1] }, uBlur: { value: 0 }, uWear: { value: 0 }, uBand: { value: new THREE.Color('#e02020') }, uWheelY: { value: new THREE.Vector4(0.36, 0.36, 0.36, 0.36) } };
  return { U,
    paint: inject(new THREE.MeshPhysicalMaterial({ map: livery, clearcoat: 1, clearcoatRoughness: 0.035, specularIntensity: 0.45 }), 'paint', U),
    carbon: inject(new THREE.MeshStandardMaterial({}), 'carbon', U), misc: inject(new THREE.MeshStandardMaterial({ metalness: 0.5 /* real value is per vertex; this opts mirrors and visor into the local reflection probe */ }), 'misc', U), tyre: inject(new THREE.MeshStandardMaterial({}), 'tyre', U) };
}
