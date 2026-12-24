// v53 (SPEC v53 rule 2): WebGL's share of the street's shadow (streetShadow.ts). Its lights have no hook for a second map,
// so the sun, always the first directional light, reads the map of the second as well, the street's, in three's own
// lighting code. A light of no strength is all that is added; without the second one three's code is as it was.
import { ShaderChunk } from 'three'

/** three's line that darkens a directional light by its own map (r187) */
export const SUN_LINE =
  'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;'

const DARKER_OF_BOTH = `${SUN_LINE}
		#if NUM_DIR_LIGHT_SHADOWS > 1 && UNROLLED_LOOP_INDEX == 0
		{
			DirectionalLightShadow streetShadow = directionalLightShadows[ 1 ];
			float streetLit = ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ 1 ], streetShadow.shadowMapSize, streetShadow.shadowIntensity, streetShadow.shadowBias, streetShadow.shadowRadius, vDirectionalShadowCoord[ 1 ] ) : 1.0;
			directLight.color = min( directLight.color, directionalLights[ 0 ].color * streetLit );
		}
		#endif`

/** The lighting code with both maps read; as it was where the line is not found (streetShadowGL.test.ts tells). */
export const withStreetShadow = (chunk: string): string => (chunk.includes('streetShadow') ? chunk : chunk.replace(SUN_LINE, DARKER_OF_BOTH))

ShaderChunk.lights_fragment_begin = withStreetShadow(ShaderChunk.lights_fragment_begin)
