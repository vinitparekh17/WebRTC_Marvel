// Global shader patches. They edit THREE.ShaderChunk before anything compiles, so every built-in material (and every
// onBeforeCompile / ShaderMaterial that #includes the standard chunks) gets cascaded sun shadows and directional haze for free.
import * as THREE from 'three';
import { SUN_DIR } from './atmosphere.js';
export const CASCADES = 3;
const f = (x) => { const s = x.toPrecision(6); return /[.e]/.test(s) ? s : s + '.0'; }, v3 = (a) => `vec3(${a.map(f).join(',')})`;

/** Scene-linear -> display-linear. AgX-style log sigmoid with a warm, slightly contrasty look. Shared by the direct path and the post chain. */
export const TONEMAP = /* glsl */`
vec3 hgpTonemap(vec3 c){
  const mat3 I=mat3(0.856627153315983,0.137318972929847,0.11189821299995,0.0951212405381588,0.761241990602591,0.0767994186031903,0.0482516061458583,0.101439036467562,0.811302368396859);
  const mat3 O=mat3(1.1271005818144368,-0.1413297634984383,-0.14132976349843826,-0.11060664309660323,1.157823702216272,-0.11060664309660294,-0.016493938717834573,-0.016493938717834257,1.2519364065950405);
  const mat3 toR=mat3(0.6274,0.0691,0.0164,0.3293,0.9195,0.0880,0.0433,0.0113,0.8956),fromR=mat3(1.6605,-0.1246,-0.0182,-0.5876,1.1329,-0.1006,-0.0728,-0.0083,1.1187);
  c=I*(toR*max(c,vec3(0.)));
  c=clamp((log2(max(c,1e-10))+12.47393)/16.5,0.,1.);
  vec3 a=c*c,b=a*a; c=15.5*b*a-40.14*b*c+31.96*b-6.868*a*c+0.4298*a+0.1191*c-0.00232;
  float l=dot(c,vec3(0.2126,0.7152,0.0722)); // look: a touch of contrast and saturation, warm highlights over neutral-cool shadows
  c=pow(max(c,0.),vec3(HGP_POWER)); l=pow(max(l,0.),HGP_POWER); c=l+(c-l)*HGP_SAT;
  c*=mix(vec3(0.985,0.998,1.03),vec3(1.025,1.0,0.965),smoothstep(0.1,0.75,l));
  c=pow(max(O*c,0.),vec3(2.2));
  return clamp(fromR*c,0.,1.);
}
`.replaceAll('HGP_POWER', '1.18').replaceAll('HGP_SAT', '1.32');

const SHADOW = /* glsl */`
#if NUM_DIR_LIGHT_SHADOWS >= ${CASCADES}
// 9 bilinear compare taps = a 5x5 texel tent: smooth, no noise, stable while driving
float hgpPCF(sampler2DShadow m,vec2 size,vec3 c){
  vec2 t=1./size,uv=c.xy*size,b=floor(uv+.5),s=uv+.5-b; b=(b-.5)*t;
  vec2 w0=4.-3.*s,w1=vec2(7.),w2=1.+3.*s,u0=((3.-2.*s)/w0-2.)*t,u1=((3.+s)/w1)*t,u2=(s/w2+2.)*t; float r=0.;
  r+=w0.x*w0.y*texture(m,vec3(b+vec2(u0.x,u0.y),c.z)); r+=w1.x*w0.y*texture(m,vec3(b+vec2(u1.x,u0.y),c.z)); r+=w2.x*w0.y*texture(m,vec3(b+vec2(u2.x,u0.y),c.z));
  r+=w0.x*w1.y*texture(m,vec3(b+vec2(u0.x,u1.y),c.z)); r+=w1.x*w1.y*texture(m,vec3(b+vec2(u1.x,u1.y),c.z)); r+=w2.x*w1.y*texture(m,vec3(b+vec2(u2.x,u1.y),c.z));
  r+=w0.x*w2.y*texture(m,vec3(b+vec2(u0.x,u2.y),c.z)); r+=w1.x*w2.y*texture(m,vec3(b+vec2(u1.x,u2.y),c.z)); r+=w2.x*w2.y*texture(m,vec3(b+vec2(u2.x,u2.y),c.z));
  return r/144.;
}
float hgpEdge(vec3 c){ vec2 e=abs(c.xy-.5)*2.; return max(max(e.x,e.y),step(1.,c.z)*2.); }
float hgpSunShadow(){
  vec3 c0=vDirectionalShadowCoord[0].xyz,c1=vDirectionalShadowCoord[1].xyz,c2=vDirectionalShadowCoord[2].xyz; float e0=hgpEdge(c0),e1=hgpEdge(c1),e2=hgpEdge(c2),s=1.,k=0.;
  c0.z+=directionalLightShadows[0].shadowBias; c1.z+=directionalLightShadows[1].shadowBias; c2.z+=directionalLightShadows[2].shadowBias;
  if(e0<.97){ s=hgpPCF(directionalShadowMap[0],directionalLightShadows[0].shadowMapSize,c0); k=smoothstep(.97,.85,e0); if(k>=1.) return s; }
  if(e1<.98){ float q=hgpPCF(directionalShadowMap[1],directionalLightShadows[1].shadowMapSize,c1); s=mix(q,s,k); k=max(k,smoothstep(.98,.88,e1)); if(k>=1.) return s; }
  if(e2<.99){ float q=mix(1.,hgpPCF(directionalShadowMap[2],directionalLightShadows[2].shadowMapSize,c2),smoothstep(.99,.85,e2)); s=mix(q,s,k); k=1.; }
  return mix(1.,s,k);
}
#endif
`;
export function installChunks(atmo) {
  const C = THREE.ShaderChunk; if (C.__hgp) return; Object.defineProperty(C, '__hgp', { value: true, enumerable: false });
  C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.replace(/#endif\s*$/, SHADOW + '\n#endif\n');
  // Sun = directional light 0; lights 1..CASCADES-1 only carry the outer shadow cascades and emit nothing.
  const start = C.lights_fragment_begin.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'), end = C.lights_fragment_begin.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
  if (start < 0 || end < 0) throw new Error('three.js lights_fragment_begin changed; update render/chunks.js');
  C.lights_fragment_begin = C.lights_fragment_begin.slice(0, start) + /* glsl */`
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
	DirectionalLight directionalLight;
	directionalLight = directionalLights[ 0 ];
	getDirectionalLightInfo( directionalLight, directLight );
	#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS >= ${CASCADES}
	directLight.color *= ( receiveShadow && dot( geometryNormal, directLight.direction ) > -0.35 ) ? hgpSunShadow() : 1.0;
	#endif
	RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
		#if UNROLLED_LOOP_INDEX >= ${CASCADES}
		directionalLight = directionalLights[ i ];
		getDirectionalLightInfo( directionalLight, directLight );
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
		#endif
	}
	#pragma unroll_loop_end
#endif
` + C.lights_fragment_begin.slice(end);
  C.shadowmask_pars_fragment = /* glsl */`float getShadowMask(){
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS >= ${CASCADES}
  return receiveShadow ? hgpSunShadow() : 1.0;
  #else
  return 1.0;
  #endif
}`;
  // Aerial perspective: wavelength-dependent extinction towards the real horizon radiance in that direction.
  const [a, b, c] = atmo.hazeFit, s = Math.hypot(SUN_DIR.x, SUN_DIR.z);
  C.fog_pars_vertex = '#ifdef USE_FOG\n\tvarying vec3 vHgpFog;\n\tvarying float vFogDepth;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\n\tvHgpFog = transpose( mat3( viewMatrix ) ) * mvPosition.xyz;\n\tvFogDepth = - mvPosition.z;\n#endif';
  C.fog_pars_fragment = /* glsl */`#ifdef USE_FOG
	uniform vec3 fogColor;
	varying vec3 vHgpFog;
	varying float vFogDepth;
	#ifdef FOG_EXP2
		uniform float fogDensity;
	#else
		uniform float fogNear; uniform float fogFar;
	#endif
	vec3 hgpHaze( vec3 d ) { float m = .5 + .5 * dot( normalize( d.xz + 1e-5 ), vec2( ${f(SUN_DIR.x / s)}, ${f(SUN_DIR.z / s)} ) ); return max( ${v3(a)} + ${v3(b)} * m * m + ${v3(c)} * pow( m, 12. ), 0. ); }
	vec3 hgpApplyFog( vec3 col, vec3 w ) {
		float d = length( w ), far = d / 7600.;
		#ifdef FOG_EXP2
		float q = d * fogDensity * exp( -max( 0., w.y ) * .0011 );
		#else
		float q = d * 1e-4;
		#endif
		vec3 t = exp( -q * vec3( .86, 1., 1.24 ) - far * far * far * far * 3.2 );
		return col * t + hgpHaze( w ) * ( 1. - t );
	}
#endif`;
  C.fog_fragment = '#ifdef USE_FOG\n\tgl_FragColor.rgb = hgpApplyFog( gl_FragColor.rgb, vHgpFog );\n#endif';
  C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', TONEMAP + 'vec3 CustomToneMapping( vec3 color ) { return hgpTonemap( color * toneMappingExposure ); }');
}
