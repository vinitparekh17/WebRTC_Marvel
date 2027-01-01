// Global shader patches. They edit THREE.ShaderChunk before anything compiles, so every built-in material (and every
// onBeforeCompile / ShaderMaterial that #includes the standard chunks) gets cascaded sun shadows and directional haze for free.
import * as THREE from 'three';
import { SUN_DIR } from './atmosphere.js';
export const CASCADES = 3;
const f = (x) => { const s = x.toPrecision(6); return /[.e]/.test(s) ? s : s + '.0'; }, v3 = (a) => `vec3(${a.map(f).join(',')})`;

/** Scene-linear -> display-linear. Filmic curve (toe, straight mid section, very long shoulder) applied half per channel and half to the peak
 *  channel only, which is what keeps saturated paint on its own hue in full sun instead of drifting to salmon. Shared by the direct path and the post chain. */
export const TONEMAP = /* glsl */`
vec3 hgpCurve(vec3 x){ // Uchimura-style with a rational shoulder: 1.0 -> ~0.76, 4 -> ~0.95, 16 -> ~0.995
  const float m=.20,l0=.26,S0=.46,S1=.46,C2=1.852;
  vec3 w0=1.-smoothstep(0.,m,x),w2=step(m+l0,x),w1=1.-w0-w2,t=max(x-S0,0.)*C2/1.9; // toe exponent > 1 sets the blacks
  return m*pow(x/m,vec3(1.28))*w0+x*w1+(1.-(1.-S1)*pow(1.+t,vec3(-1.9)))*w2;
}
vec3 hgpTonemap(vec3 c){
  c=max(c,vec3(0.)); float pk=max(c.r,max(c.g,c.b))+1e-6,l=dot(c,vec3(.2126,.7152,.0722));
  c=max(l+(c-l)*1.06,vec3(0.));
  vec3 a=hgpCurve(c),h=c*(hgpCurve(vec3(pk)).x/pk); // a: film-like crosstalk, h: hue locked
  vec3 o=mix(a,h,.62*(1.-smoothstep(3.,16.,pk)));
  float d=o.b-o.g; if(d>0.&&o.r>o.b) o.b=o.g+d*mix(.3,1.,smoothstep(.18,.6,d/(o.r-o.g+1e-4))); // print-film red: a little sky in red paint reads as red, true magenta is left alone
  float g=dot(o,vec3(.2126,.7152,.0722)); o*=mix(vec3(.965,.995,1.05),vec3(1.02,1.,.965),smoothstep(.02,.55,g)); // cool shadows, warm lights
  return clamp(o,0.,1.);
}
`;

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
  const C = THREE.ShaderChunk; if (C.__hgp) return; C.map_fragment = C.map_fragment.replace('texture2D( map, vMapUv )', 'texture2D( map, vMapUv, HGP_BIAS )'); C.map_pars_fragment += '\n#ifdef HGP_CAR\n#define HGP_BIAS -0.7\n#else\n#define HGP_BIAS 0.0\n#endif\n'; // the temporal resolve supersamples, so liveries can read sharper mips
  // HGP_CAR is set on car materials by casters.js; alpha 0 tags their pixels for the velocity pass
  C.opaque_fragment += '\n#ifdef HGP_CAR\n\tgl_FragColor.a = 0.0;\n#endif\n'; Object.defineProperty(C, '__hgp', { value: true, enumerable: false });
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
	#if defined( STANDARD ) && ! defined( HGP_CAR )
	{ // asphalt into the sun: traffic polishes the tops of the aggregate, a second, tighter lobe that one roughness value cannot give. Dark, neutral, level, rough surfaces only
		vec3 hc = material.diffuseColor; float hm = max( hc.r, max( hc.g, hc.b ) ), hs = ( hm - min( hc.r, min( hc.g, hc.b ) ) ) / ( hm + 1e-4 );
		float hw = smoothstep( .78, .96, dot( geometryNormal, viewMatrix[ 1 ].xyz ) ) * ( 1. - smoothstep( .14, .36, hm ) ) * ( 1. - smoothstep( .25, .6, hs ) ) * smoothstep( .25, .45, material.roughness );
		if ( hw > 0. ) {
			vec3 hh = normalize( directLight.direction + geometryViewDir ); float nh = saturate( dot( geometryNormal, hh ) ), nl = saturate( dot( geometryNormal, directLight.direction ) ), nv = max( dot( geometryNormal, geometryViewDir ), .06 ), vh = saturate( dot( geometryViewDir, hh ) );
			float a2 = .042, dd = nh * nh * ( a2 - 1. ) + 1., D = a2 / ( 3.14159 * dd * dd ), V = .5 / ( nl * sqrt( a2 + ( 1. - a2 ) * nv * nv ) + nv * sqrt( a2 + ( 1. - a2 ) * nl * nl ) ), F = .04 + .96 * pow( 1. - vh, 5. );
			reflectedLight.directSpecular += directLight.color * nl * min( D * V * F, 6. ) * .12 * hw * vec3( .95, 1., 1.08 );
			vec3 hk = mix( vec3( 1. ), vec3( .9, .985, 1.17 ), hw ); reflectedLight.directDiffuse *= hk; reflectedLight.directSpecular *= hk; // binder is faintly blue-black, not brown
		}
	}
	#endif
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
		q *= d / ( d + 380. ); // clear air up close: long lenses looking towards the sun must not turn the first few hundred metres into a veil
		vec3 t = exp( -q * vec3( .86, 1., 1.24 ) - far * far * far * far * 3.2 );
		return col * t + hgpHaze( w ) * ( 1. - t );
	}
#endif`;
  C.fog_fragment = '#ifdef USE_FOG\n\tgl_FragColor.rgb = hgpApplyFog( gl_FragColor.rgb, vHgpFog );\n#endif';
  C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', TONEMAP + 'vec3 CustomToneMapping( vec3 color ) { return hgpTonemap( color * toneMappingExposure ); }');
}
