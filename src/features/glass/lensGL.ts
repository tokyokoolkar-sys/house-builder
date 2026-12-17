// WebGL's glass lens (SPEC "Glass lens" rules 2, 4-7; the shared parts and the math are in lens.ts). three's WebGL
// transmission target is multisampled with no readable depth (r187 renderTransmissionPass), so the exit ray is taken
// to a fixed distance behind, LENS_FIXED_BEHIND (rule 4): the approximate one of the two renderers.
//
// One shared onBeforeCompile for every lens material: three keys a WebGL program by it (Material.customProgramCacheKey
// is its text), so every lens material shares its programs and none is shared with any other material. Each material
// gets its own uniforms (its block grid, its pattern's strength); the knobs' objects are the uniforms themselves, so a
// knob set from the console reaches every program at its next draw.
import { ShaderChunk, Vector4, type Material, type WebGLProgramParametersWithUniforms } from 'three'
import { BLOCK_MAP_SCALE, HASH_COLUMN, HASH_FLIP, LENS_BLOCK, LENS_FACING_MIN, lensKnobs, lensMarkOf, mapStrengthKnob, PILLOW_SHARE } from './lens'

const float = (x: number) => (Number.isInteger(x) ? `${x}.0` : `${x}`)

/** What three's physical fragment shader includes, and the call in its transmission chunk the lens replaces. */
export const LENS_PARS_AFTER = '#include <transmission_pars_fragment>'
export const LENS_TRANSMISSION = '#include <transmission_fragment>'
export const THREE_REFRACTION_CALL = 'getIBLVolumeRefraction('

/** The lens's uniforms and functions (GLSL), after three's transmission functions, which it calls. */
export const LENS_PARS = /* glsl */ `
#ifdef USE_TRANSMISSION

	uniform float lensCurvature;
	uniform float lensTilt;
	uniform float lensFadeFrom;
	uniform float lensFadeTo;
	uniform float lensBehind;
	uniform float lensMapStrength;
	uniform vec4 lensBlock;

	// The glass's UVs over the tile (the normal map repeats once a tile), or nothing without a map.
	#ifdef USE_NORMALMAP
		#define LENS_TILE vNormalMapUv
	#else
		#define LENS_TILE vec2( 0.0 )
	#endif

	// lens.ts pcg
	uint lensPcg( uint value ) {

		uint state = value * 747796405u + 2891336453u;
		uint word = ( ( state >> ( ( state >> 28u ) + 4u ) ) ^ state ) * 277803737u;
		return ( word >> 22u ) ^ word;

	}

	vec3 lensUnitOrZero( vec3 v ) {

		return dot( v, v ) > 1e-24 ? normalize( v ) : vec3( 0.0 );

	}

	// lens.ts blockSlope, as a lean in world space: the pane's u and v from the screen steps of position and tile.
	vec3 lensBlockLean( vec2 tile, vec3 position ) {

		vec3 dpx = dFdx( position );
		vec3 dpy = dFdy( position );
		vec2 dtx = dFdx( tile );
		vec2 dty = dFdy( tile );
		float det = dtx.x * dty.y - dty.x * dtx.y;
		float side = det < 0.0 ? - 1.0 : 1.0;
		vec3 alongU = lensUnitOrZero( ( dpx * dty.y - dpy * dtx.y ) * side );
		vec3 alongV = lensUnitOrZero( ( dpy * dtx.x - dpx * dty.x ) * side );
		float pixels = min( 1.0 / max( length( vec2( dtx.x, dty.x ) ), 1e-6 ), 1.0 / max( length( vec2( dtx.y, dty.y ) ), 1e-6 ) );
		float ramp = clamp( ( pixels - lensFadeFrom ) / max( lensFadeTo - lensFadeFrom, 1e-3 ), 0.0, 1.0 );
		float fade = ramp * ramp * ( 3.0 - 2.0 * ramp );
		vec2 cell = floor( tile );
		vec2 offset = ( fract( tile ) - 0.5 ) * lensBlock.xy;
		vec2 halfFace = lensBlock.zw * 0.5;
		vec2 ab = abs( offset ) / halfFace;
		float height = min( lensBlock.x, lensBlock.y ) * ${float(PILLOW_SHARE * 2)};
		vec2 pillow = ( ab.x < 1.0 && ab.y < 1.0 )
			? vec2( offset.x * ( 1.0 - ab.y * ab.y ) / ( halfFace.x * halfFace.x ), offset.y * ( 1.0 - ab.x * ab.x ) / ( halfFace.y * halfFace.y ) ) * height
			: vec2( 0.0 );
		uint seed = uint( int( cell.x ) ) * ${HASH_COLUMN}u + uint( int( cell.y ) );
		vec2 tilt = ( vec2( float( lensPcg( seed ) ), float( lensPcg( seed ^ ${HASH_FLIP}u ) ) ) / 4294967296.0 * 2.0 - 1.0 ) * lensTilt;
		vec2 slope = ( offset * lensCurvature - pillow * ( lensMapStrength * ${float(BLOCK_MAP_SCALE)} ) ) * fade + tilt;
		return alongU * slope.x + alongV * slope.y;

	}

	// getIBLVolumeRefraction with the lens: sampled where the exit ray reaches lensBehind (rules 2, 4), or straight
	// through where that is off the screen; the rest is three's.
	vec4 lensVolumeRefraction( const in vec3 faceView, const in vec2 tile, const in vec3 n, const in vec3 v, const in float roughness,
		const in vec3 diffuseColor, const in vec3 specularColor, const in float specularF90, const in vec3 position, const in mat4 modelMatrix,
		const in mat4 viewMatrix, const in mat4 projMatrix, const in float dispersion, const in float ior, const in float thickness,
		const in vec3 attenuationColor, const in float attenuationDistance ) {

		vec3 geometric = transformNormalByInverseViewMatrix( faceView, viewMatrix );
		vec3 face = dot( geometric, v ) < 0.0 ? - geometric : geometric;
		float along = dot( n, face );
		vec3 leaned = face + ( n - face * along ) / max( along, 1e-3 ) * lensMapStrength;
		leaned += lensBlock.x > 0.0 ? lensBlockLean( tile, position ) : vec3( 0.0 );
		vec3 turned = normalize( leaned );
		vec3 lensNormal = dot( turned, v ) > ${float(LENS_FACING_MIN)} ? turned : face;
		vec3 inside = refract( - v, lensNormal, 1.0 / ior );
		vec3 outward = refract( inside, face, ior );
		vec3 exitRay = normalize( dot( outward, outward ) > 0.0 ? outward : inside );

		vec4 straightClip = projMatrix * viewMatrix * vec4( position, 1.0 );
		vec2 straight = ( straightClip.xy / straightClip.w + 1.0 ) / 2.0;
		vec4 landedClip = projMatrix * viewMatrix * vec4( position + exitRay * lensBehind, 1.0 );
		vec2 landed = ( landedClip.xy / landedClip.w + 1.0 ) / 2.0;
		bool off = landedClip.w <= 0.0 || min( landed.x, landed.y ) < 0.0 || max( landed.x, landed.y ) > 1.0;

		vec4 transmittedLight = getTransmissionSample( off ? straight : landed, roughness, ior );
		vec3 transmittance = diffuseColor * volumeAttenuation( thickness, attenuationColor, attenuationDistance );
		vec3 attenuatedColor = transmittance * transmittedLight.rgb;
		vec3 F = EnvironmentBRDF( n, v, specularColor, specularF90, roughness );
		float transmittanceFactor = ( transmittance.r + transmittance.g + transmittance.b ) / 3.0;
		return vec4( ( 1.0 - F ) * attenuatedColor, 1.0 - ( 1.0 - transmittedLight.a ) * transmittanceFactor );

	}

#endif
`

/** three's transmission chunk with its refraction call turned to the lens's (the flat face and the tile passed first). */
export const LENS_TRANSMISSION_CHUNK = ShaderChunk.transmission_fragment.replace(
  THREE_REFRACTION_CALL,
  'lensVolumeRefraction( nonPerturbedNormal, LENS_TILE, ',
)

/** A physical fragment shader with the lens in it; a shader missing either include comes back as it was. */
export function lensFragment(source: string): string {
  if (!source.includes(LENS_PARS_AFTER) || !source.includes(LENS_TRANSMISSION)) return source
  return source.replace(LENS_PARS_AFTER, `${LENS_PARS_AFTER}\n${LENS_PARS}`).replace(LENS_TRANSMISSION, LENS_TRANSMISSION_CHUNK)
}

/** The uniforms a lens material's program reads: the shared knobs and this material's own grid and strength. */
export function lensUniforms(material: Material) {
  const mark = lensMarkOf(material) ?? 'none'
  const block = (material as unknown as Record<string, unknown>)[LENS_BLOCK]
  return {
    lensCurvature: lensKnobs.curvature,
    lensTilt: lensKnobs.tilt,
    lensFadeFrom: lensKnobs.fadeFrom,
    lensFadeTo: lensKnobs.fadeTo,
    lensBehind: lensKnobs.fixedBehind,
    lensMapStrength: mapStrengthKnob(mark),
    lensBlock: { value: block instanceof Vector4 ? block : new Vector4() },
  }
}

/** The onBeforeCompile every lens material shares (see the top of the file); three calls it with the material as `this`. */
export function lensBeforeCompile(this: Material, shader: WebGLProgramParametersWithUniforms): void {
  Object.assign(shader.uniforms, lensUniforms(this))
  shader.fragmentShader = lensFragment(shader.fragmentShader)
}
