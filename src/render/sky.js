// Sky dome (atmosphere LUT + sun disc + baked cloudscape) and the image-based light derived from the same radiance.
import * as THREE from 'three';
import { SUN_DIR } from './atmosphere.js';

const cloudURL = new URL('./clouds.webp', import.meta.url).href; // baked by bake/clouds.c
const VERT = /* glsl */`
varying vec3 vDir;
void main(){ vDir=(modelMatrix*vec4(position,0.)).xyz; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(vDir,1.); gl_Position=p.xyww; }`;
const FRAG = /* glsl */`
uniform sampler2D lut; uniform sampler2D clouds; uniform float hasClouds,isEnv,drift,sunAz; uniform vec3 sunDir,sunE,skyE,ground;
varying vec3 vDir;
vec3 atmo(vec3 d){ float el=asin(clamp(d.y,-1.,1.))/1.5707963,az=acos(clamp(dot(normalize(d.xz+1e-6),normalize(sunDir.xz)),-1.,1.))/3.14159265; float q=sign(el)*sqrt(abs(el)); return texture2D(lut,vec2((sqrt(az)*47.+.5)/48.,(((q*.5+.5)*95.)+.5)/96.)).rgb; }
void main(){
  vec3 d=normalize(vDir); vec3 dh=normalize(vec3(d.x,max(d.y,.002),d.z)),c=atmo(dh); float cs=dot(d,sunDir);
  if(isEnv<.5){ float r=acos(clamp(cs,-1.,1.)); float disc=smoothstep(.0068,.0056,r); c+=sunE*(disc*260.+.9*exp(-r*95.)); }
  if(hasClouds>.5&&d.y>0.){
    float az=atan(d.x,d.z)/6.2831853+drift,v=clamp(sqrt(asin(d.y)/1.5707963),.0015,.9985)/3.;
    float S=textureLod(clouds,vec2(az,v+2./3.),0.).r,A=textureLod(clouds,vec2(az,v+1./3.),0.).r,T=textureLod(clouds,vec2(az,v),0.).r; S*=S; A*=A;
    vec3 lit=sunE*S*CLOUD_S+mix(skyE*vec3(.92,.97,1.1),dot(skyE,vec3(.2126,.7152,.0722))*vec3(1.12,1.,.95),.7)*A*.27; /* light from land and sea below greys and warms the bases */ float haze=1.-exp(-.16/max(d.y,.01)*.35); lit=mix(lit,c,clamp(haze,0.,1.)*vec3(.74,.76,.78)); c=c*T+lit*(1.-T);
  }
  if(isEnv>.5) c=mix(c,vec3(dot(c,vec3(.2126,.7152,.0722)))*vec3(1.02,1.,.96),.38); // lighting copy of the sky is less blue: stands in for the warm bounce of a whole landscape and keeps red paint red
  if(isEnv>.5) c=mix(c,ground,smoothstep(.0,-.12,d.y));
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export function createSky({ scene, renderer, atmo }) {
  const uniforms = { lut: { value: atmo.lut }, clouds: { value: null }, hasClouds: { value: 0 }, isEnv: { value: 0 }, drift: { value: 0 }, sunAz: { value: atmo.sunAzimuth }, sunDir: { value: SUN_DIR }, sunE: { value: atmo.sunIrradiance }, skyE: { value: atmo.skyIrradiance }, ground: { value: atmo.groundRadiance } };
  const make = (env) => new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, defines: { CLOUD_S: '0.62' }, uniforms: { ...uniforms, isEnv: { value: env } }, side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth, fog: false }));
  const dome = make(0); dome.name = 'sky'; dome.frustumCulled = false; dome.renderOrder = 1000; dome.matrixAutoUpdate = false; dome.raycast = () => {}; scene.add(dome); // drawn after the opaque scene so hidden sky costs nothing
  const envScene = new THREE.Scene(), envDome = make(1); envScene.add(envDome);
  const pmrem = new THREE.PMREMGenerator(renderer); let env = null;
  const bakeEnv = () => { const old = env; env = pmrem.fromScene(envScene, 0, 0.1, 100); scene.environment = env.texture; old?.dispose(); };
  bakeEnv();
  const ready = new THREE.TextureLoader().loadAsync(cloudURL).then((t) => { t.colorSpace = THREE.NoColorSpace; t.wrapS = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; uniforms.clouds.value = t; uniforms.hasClouds.value = 1; bakeEnv(); }, () => {}); // a missing file just means a clear sky
  return { ready, dome, uniforms, bakeEnv, get environment() { return env.texture; }, pmrem };
}
