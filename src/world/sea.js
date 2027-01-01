// The bay: PBR water on a flat sheet. Depth from a baked sea-bed map drives colour, foam and transparency look; glitter comes from the real sun light.
import * as THREE from 'three';

export function createSea({ scene }, field, tex) {
  const X0 = -1500, Z0 = 300, W = 512, H = 200, C = 6, d = new Uint8Array(W * H * 4); // depth 0..24 m, near shore
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const h = field.height(X0 + (i + 0.5) * C, Z0 + (j + 0.5) * C), k = (j * W + i) * 4, v = Math.sqrt(Math.min(1, Math.max(0, (4 - h) / 28))); d[k] = v * 255; d[k + 1] = (v * 65280) & 255; d[k + 3] = 255; }
  const dep = new THREE.DataTexture(d, W, H); dep.minFilter = dep.magFilter = THREE.LinearFilter; dep.needsUpdate = true;
  const u = { sDep: { value: dep }, sWav: { value: tex.water }, sNoise: { value: tex.noise }, sTime: { value: 0 } };
  const mat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.1, metalness: 0, ior: 1.333 }); mat.name = 'sea';
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
      uniform sampler2D sDep,sWav,sNoise; uniform float sTime; varying vec3 vWp; vec3 wN; float wR,wFoam;
      vec2 wv(vec2 p,float sc,vec2 v,float r){ float c=cos(r),s=sin(r); vec2 q=mat2(c,s,-s,c)*p; vec2 n=texture2D(sWav,q/sc+v*sTime).xy*2.-1.; return mat2(c,-s,s,c)*n; }`)
      .replace('#include <map_fragment>', /* glsl */`
      vec2 p=vWp.xz; float dist=length(vWp-cameraPosition); vec2 duv=(p-vec2(${X0}.,${Z0}.))/vec2(${W * C}.,${H * C}.); float in0=smoothstep(0.,.03,duv.x)*smoothstep(1.,.97,duv.x)*smoothstep(1.,.93,duv.y),v=texture2D(sDep,duv).r; float dp=mix(16.,v*v*28.-4.,in0*step(0.,duv.y));
      vec4 n1=texture2D(sNoise,p/640.+sTime*.0009),n2=texture2D(sNoise,p/97.-sTime*.004);
      float calm=mix(1.,.35,smoothstep(5.,.8,dp)); float gust=.55+.9*smoothstep(.3,.7,n1.r);
      vec2 n=wv(p,61.,vec2(.006,-.013),0.)*.62+wv(p,23.,vec2(-.014,-.022),.5)*.55+wv(p,8.3,vec2(.031,-.038),-.7)*.42*smoothstep(500.,60.,dist)+wv(p,2.9,vec2(-.05,-.075),1.1)*.34*smoothstep(150.,12.,dist)+wv(p,210.,vec2(.0011,-.0034),.25)*.34;
      float fall=1./(1.+dist*dist*2.2e-6); n*=.26*calm*gust*mix(.42,1.,fall); wN=normalize(vec3(-n.x,1.,-n.y));
      wR=mix(.07,.27,smoothstep(20.,1500.,dist))+gust*.02;
      vec3 deep=vec3(.0045,.030,.052),mid=vec3(.012,.115,.135),shal=vec3(.085,.30,.27),bed=vec3(.36,.30,.20); vec3 c=mix(mid,deep,smoothstep(3.,14.,dp+(n1.g-.5)*5.)); c=mix(shal,c,smoothstep(.5,4.5,dp+(n2.r-.5)*1.4)); float posi=smoothstep(.5,.68,n1.b*.4+n2.g*.6)*smoothstep(1.5,4.,dp)*smoothstep(13.,6.,dp); c=mix(c,c*vec3(.35,.5,.6),posi*.75); c=mix(bed,c,smoothstep(-.1,1.1,dp)); 
      float sw=sin(sTime*.55+n1.r*9.+p.x*.012)*.5+.5,edge=dp-.10-.32*sw+(n2.g-.5)*.35; float lace=texture2D(sNoise,p/7.+vec2(0.,sTime*.02)).a,l2=texture2D(sNoise,p/3.1-vec2(sTime*.013,0.)).b;
      float f=smoothstep(.34,.0,abs(edge))*smoothstep(.75,.25,lace*.8+l2*.35); float ph=dp*2.6+sTime*.55+n2.r*3.+n1.r*8.,brk=smoothstep(.86,1.,sin(ph))*smoothstep(2.2,.7,dp)*step(.05,dp)*smoothstep(.36,.62,n2.b*.5+n2.r*.6); f=max(f,brk*smoothstep(.8,.35,lace+l2*.3)); f=max(f,smoothstep(.735,.80,n2.g*.55+l2*.25+texture2D(sNoise,p/33.).r*.3)*.45*smoothstep(4.,9.,dp)*smoothstep(1200.,200.,dist)*smoothstep(.5,.75,n1.r));
      wFoam=clamp(f,0.,1.)*in0; if(edge<-.3&&in0>.5) discard;
      diffuseColor.rgb=mix(c,vec3(.72,.76,.76),wFoam); wR=mix(wR,.75,wFoam); wN=normalize(mix(wN,vec3(0.,1.,0.),wFoam*.6));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=wR;').replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(wN,0.)).xyz);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor*=1.-wFoam*.8;');
  };
  const g = new THREE.PlaneGeometry(24000, 14000, 24, 14).rotateX(-Math.PI / 2).translate(0, 0, 7000 + 330), m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.name = 'sea'; scene.add(m);
  return { mesh: m, update(t) { u.sTime.value = t; } };
}
