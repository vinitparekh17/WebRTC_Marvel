// GPU-baked tileable textures. Every map is generated once at load into a mipmapped render target; nothing is downloaded.
import * as THREE from 'three';

export const NOISE = /* glsl */`
uvec2 hpcg(uvec2 v){ v = v*1664525u + 1013904223u; v.x += v.y*1664525u; v.y += v.x*1664525u; v ^= v>>16u; v.x += v.y*1664525u; v.y += v.x*1664525u; v ^= v>>16u; return v; }
vec2 h2(ivec2 p, int seed){ return vec2(hpcg(uvec2(p.x + seed*131 + 4096, p.y + seed*977 + 4096)) >> 8u) / 16777215.0; }
ivec2 wrapi(ivec2 p, int n){ return ivec2(((p.x % n) + n) % n, ((p.y % n) + n) % n); }
float vnoise(vec2 uv, int n, int seed){ vec2 p = uv*float(n), i = floor(p), f = p-i; ivec2 c = ivec2(i); vec2 u = f*f*f*(f*(f*6.0-15.0)+10.0);
  float a = h2(wrapi(c,n),seed).x, b = h2(wrapi(c+ivec2(1,0),n),seed).x, d = h2(wrapi(c+ivec2(0,1),n),seed).x, e = h2(wrapi(c+ivec2(1,1),n),seed).x; return mix(mix(a,b,u.x),mix(d,e,u.x),u.y); }
float tfbm(vec2 uv, int n, int oct, int seed){ float s=0.0,a=0.5,t=0.0; for(int k=0;k<oct;k++){ s+=a*vnoise(uv,n,seed+k*7); t+=a; a*=0.5; n*=2; } return s/t; }
// x = F1, y = F2 (cell units), zw = cell random
vec4 cells(vec2 uv, int n, int seed, float jitter){ vec2 p = uv*float(n), i = floor(p), f = p-i; float a=9.0,b=9.0; vec2 id=vec2(0);
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ ivec2 o=ivec2(x,y); vec2 r=h2(wrapi(ivec2(i)+o,n),seed); vec2 d=vec2(o)+0.5+(r-0.5)*jitter-f; float q=dot(d,d); if(q<a){ b=a; a=q; id=h2(wrapi(ivec2(i)+o,n),seed+53); } else if(q<b) b=q; } return vec4(sqrt(a),sqrt(b),id); }
`;

/** bake(name) -> { map: rgb sqrt-encoded linear albedo + a=height, nrm: rg = -dh/dx,-dh/dy (0.5 bias), b = occlusion, a = roughness } */
export function createBaker(renderer, aniso) {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), scene = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); scene.add(quad); quad.frustumCulled = false;
  const vs = 'out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', keep = [];
  const run = (size, fs, uniforms, o = {}) => {
    const rt = new THREE.WebGLRenderTarget(size, size, { type: o.half ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: false, generateMipmaps: !o.half, minFilter: o.half ? THREE.NearestFilter : THREE.LinearMipmapLinearFilter, magFilter: o.half ? THREE.NearestFilter : THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
    rt.texture.anisotropy = o.half ? 1 : aniso;
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: `precision highp float; precision highp int; in vec2 vUv; layout(location=0) out vec4 outC;\n${NOISE}\n${fs}`, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
    quad.material = m; const prev = renderer.getRenderTarget(), vp = renderer.autoClear; renderer.autoClear = true; renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(prev); renderer.autoClear = vp; m.dispose(); return rt;
  };
  return {
    // fs defines vec4 surf(vec2 uv): linear albedo, height in metres; and float rough(vec2 uv, vec4 s)
    surface(size, tile, fs) {
      const raw = run(size, `${fs}\n void main(){ outC = surf(vUv); }`, {}, { half: true }), u = { t: { value: raw.texture }, px: { value: 1 / size }, tile: { value: tile } };
      const map = run(size, `uniform sampler2D t; uniform float px; void main(){ vec4 c = texture(t, vUv); outC = vec4(sqrt(clamp(c.rgb,0.0,1.0)), clamp(c.a*${(1 / 0.03).toFixed(3)},0.0,1.0)); }`, u);
      const nrm = run(size, `uniform sampler2D t; uniform float px, tile; ${fs.includes('float rough(') ? fs : 'float rough(vec2 uv, vec4 s){ return 0.9; }'}
        void main(){ vec4 c = texture(t, vUv); float e = texture(t, vUv+vec2(px,0)).a, w = texture(t, vUv-vec2(px,0)).a, n = texture(t, vUv+vec2(0,px)).a, s = texture(t, vUv-vec2(0,px)).a;
        float m = 0.5/(px*tile); vec2 g = -vec2(e-w, n-s)*m; float avg = 0.0; for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++) avg += texture(t, vUv+vec2(x,y)*px*3.0).a; avg /= 25.0;
        float ao = clamp(1.0 - (avg - c.a)*160.0, 0.25, 1.0); outC = vec4(clamp(g*0.25+0.5,0.0,1.0), ao, clamp(rough(vUv,c),0.0,1.0)); }`, u);
      raw.dispose(); keep.push(map, nrm); return { map: map.texture, nrm: nrm.texture };
    },
    noise(size) { const rt = run(size, `void main(){ outC = vec4(tfbm(vUv,4,6,1), tfbm(vUv,16,4,20), tfbm(vUv,64,3,40), tfbm(vUv,5,5,60)); }`, {}); keep.push(rt); return rt.texture; },
    dispose() { keep.forEach((r) => r.dispose()); quad.geometry.dispose(); },
  };
}

export function bakeAll(renderer, quality) {
  const aniso = Math.min(16, renderer.capabilities.getMaxAnisotropy()), B = createBaker(renderer, aniso), S = Math.min(1024, quality.textures);
  const noise = B.noise(512);
  // asphalt: 1.6 m tile, crushed aggregate 5 to 14 mm in dark binder
  const asphalt = B.surface(S, 1.6, `
    vec4 surf(vec2 uv){ vec2 w = uv + (vec2(vnoise(uv,48,3),vnoise(uv,48,4))-0.5)*0.006; vec4 a = cells(w,128,1,0.95), b = cells(w+0.37,230,2,0.95); float pit = tfbm(uv,40,3,9);
      float sa = smoothstep(0.52,0.2,a.x)*step(0.30,a.z), sb = smoothstep(0.5,0.18,b.x)*step(0.25,b.z); float h = max(sa*(0.6+0.4*a.w), sb*0.55); h *= mix(0.72,1.0,smoothstep(0.3,0.5,pit));
      vec3 stone = mix(vec3(0.052,0.052,0.054), vec3(0.150,0.143,0.134), pow(a.w,2.2)); stone = mix(stone, vec3(0.128,0.108,0.088), step(0.93,a.z)); stone = mix(stone, vec3(0.032), step(a.z,0.45));
      vec3 st2 = mix(vec3(0.050),vec3(0.105,0.102,0.097),b.w); vec3 c = mix(vec3(0.026,0.026,0.027), st2, sb*0.85); c = mix(c, stone, sa*0.9); c *= 0.86+0.28*pit; return vec4(c, h*0.0030); }
    float rough(vec2 uv, vec4 s){ return 0.93 - 0.18*clamp(s.a/0.003,0.0,1.0); }`);
  // grass: 2.4 m tile, layered blade strokes
  const grass = B.surface(S, 2.4, `
    vec4 surf(vec2 uv){ float clump = tfbm(uv,10,4,5), dry = tfbm(uv,7,4,90); vec3 col = mix(vec3(0.030,0.026,0.016), vec3(0.060,0.050,0.030), vnoise(uv,120,8)); float h = 0.0;
      for(int L=0;L<7;L++){ int n = 26+L*7; vec2 p = (uv+vec2(L)*0.137)*float(n), i = floor(p), f = p-i; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ ivec2 o = ivec2(x,y), id = wrapi(ivec2(i)+o,n); for(int q=0;q<2;q++){ vec2 r = h2(id,L*13+q*5+100), r2 = h2(id,L*13+q*5+300);
        float an = r.x*6.2832, len = 0.55+0.6*r2.x; vec2 d = vec2(cos(an),sin(an)), c = vec2(o)+h2(id,L*13+q+500)-f; vec2 e = -c; e += vec2(-d.y,d.x)*0.25*(r2.y-0.5)*pow(dot(e,d)/len,2.0); float al = dot(e,d), t = al/len, ac = abs(dot(e,vec2(-d.y,d.x))); float wd = 0.085*(1.0-abs(t)*0.9);
        if(abs(t)<1.0 && ac<wd){ float hh = (float(L)+1.0)/7.0*(0.45+0.55*clump)*(0.75+0.25*(1.0-t*t)) + 0.05*r.y; if(hh>h){ h=hh; vec3 g = mix(vec3(0.034,0.060,0.012), vec3(0.085,0.128,0.028), r.y*0.7+0.3*clump); g = mix(g, vec3(0.180,0.150,0.066), smoothstep(0.62,0.95,r2.y*0.55+dry*0.62)); g *= 0.55+0.6*hh; g *= 0.82+0.3*(1.0-ac/wd); col = g; } } } } }
      return vec4(col, h*0.028); }
    float rough(vec2 uv, vec4 s){ return 0.82 - 0.12*s.a/0.03; }`);
  // gravel trap: 1.5 m tile, rounded 15 to 45 mm stones, three sizes
  const gravel = B.surface(S, 1.5, `
    void stones(vec2 uv, int n, int seed, float keep, float hs, inout vec3 c, inout float h){ vec2 w = uv + (vec2(vnoise(uv,n,seed+70),vnoise(uv,n,seed+71))-0.5)*0.5/float(n); vec4 k = cells(w,n,seed,0.85); vec2 r = h2(ivec2(k.zw*8191.0),seed+9); if(r.x>keep) return; float R = 0.24+0.30*r.y, d = k.x/R, e = smoothstep(0.02,0.30,k.y-k.x);
      float dome = sqrt(max(0.0,1.0-d*d)); dome = min(dome, 0.80+0.06*r.x)*e; float hh = dome*hs + hs*0.35*r.x*step(0.05,dome); if(dome>0.03 && hh>h){ h = hh; vec3 a = mix(vec3(0.19,0.165,0.130), vec3(0.47,0.42,0.34), k.w*k.w*0.6+0.4*k.w); a = mix(a, vec3(0.20,0.19,0.18), step(0.74,k.z)); a = mix(a, vec3(0.36,0.25,0.17), step(k.z,0.13)); a = mix(a, vec3(0.60,0.57,0.52), step(0.93,k.w)); a = mix(a, vec3(0.12,0.115,0.11), step(k.w,0.07)); a *= 0.72+0.28*smoothstep(0.0,0.7,dome); c = a*(0.80+0.35*vnoise(uv,n*7,seed+3)); } }
    vec4 surf(vec2 uv){ vec3 c = vec3(0.255,0.215,0.160)*(0.7+0.6*vnoise(uv,200,2)); float h = 0.0; stones(uv,104,11,0.92,0.005,c,h); stones(uv+0.21,66,12,0.80,0.010,c,h); stones(uv+0.43,41,13,0.50,0.017,c,h); stones(uv+0.77,24,14,0.16,0.024,c,h); return vec4(c, h); }
    float rough(vec2 uv, vec4 s){ return 0.86; }`);
  // concrete and general grime: 2 m tile; albedo is a neutral multiplier around 0.5
  const concrete = B.surface(Math.min(512, S), 2.0, `
    vec4 surf(vec2 uv){ float a = tfbm(uv,5,6,3), b = tfbm(uv,90,2,8); vec4 k = cells(uv,60,5,1.0); float pore = smoothstep(0.17,0.08,k.x)*step(0.72,k.z); float v = 0.42+0.22*(a-0.5)*2.0+0.10*(b-0.5); v *= 1.0-0.45*pore; float stain = smoothstep(0.55,0.75,tfbm(uv+0.3,7,5,33)); v *= 1.0-0.20*stain; return vec4(vec3(v,v*0.99,v*0.965), 0.003+0.0009*b-0.002*pore+0.0012*a); }
    float rough(vec2 uv, vec4 s){ return 0.70+0.5*(0.5-s.r); }`);
  return { noise, asphalt, grass, gravel, concrete, aniso };
}
