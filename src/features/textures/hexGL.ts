// v47 (SPEC v47 rules 6-10), WebGL: hex tiling as a standard material's onBeforeCompile. It reads the colour, normal
// and roughness maps through one uv transform (vMapUv), so it is for a material with a map whose maps all share it: a catalog
// material (its own Textures, at its scale and turn) or the street's (shared maps at 1 / tile). hexTile.ts is the same
// on WebGPU; the two are written from the same equations with the same hash, so both put the same tiles in the same
// places (rule 10).
//
// After Mikkelsen 2022, "Practical Real-Time Hex-Tiling", JCGT 11(2), Listings 1-4, 8, 9 (RESEARCH-TEXTURE-TILING.md).
// The texture plane is cut into a triangle lattice; each lattice point is the centre of a hexagonal tile that reads the
// texture at a random offset (and turn). A fragment blends its three nearest tiles with barycentric weights raised to 7
// and weighted by each sample's metric (luminance for colour and roughness, slope for normals). Every sample takes
// explicit gradients (the continuous uv's, turned with its tile), or the tile borders would drop to the smallest mip.
//
// Phase E (SPEC v47 rule 15): every drawn texture, hex-tiled or not, is brightened and darkened by up to 7% over a few
// metres of its surface: the second hook (variedBeforeCompile) adds only that.
import { ShaderChunk, type Material, type WebGLProgramParametersWithUniforms } from 'three'

/** userData key: 1 turns each tile at random within ±180°, 0 shifts only (SPEC v47 rule 7) */
export const HEX_TURN = 'hexTurn'
/** userData key: the metres one UV unit covers, for the variation (1 where UVs are in metres, as the street's) */
export const SURFACE_UNIT = 'surfaceUnit'

/** The vertex shader's addition: the surface's own UVs, untransformed, for the variation. */
const SURFACE_VERTEX = ['varying vec2 vSurfaceUv;', '#include <uv_vertex>\n\tvSurfaceUv = uv;'] as const

/**
 * Both hooks' fragment additions: three's mxHextileHash (MaterialXHextile.js, arithmetic only, so every GPU gives the
 * same tiles) and the slow variation, two octaves of value noise (4 m and 1.6 m) centred on zero, so the average stays.
 */
export const VARIATION_GLSL = /* glsl */ `
uniform float surfaceUnit;
varying vec2 vSurfaceUv;

vec2 hexHash( vec2 p ) {
	vec3 p3 = fract( vec3( p.x, p.y, p.x ) * vec3( 0.1031, 0.103, 0.0973 ) );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.xx + p3.yz ) * p3.zy );
}

// value noise in -1..1: a hash at each whole point, blended smoothly between them
float hexValue( vec2 p ) {
	vec2 i = floor( p );
	vec2 f = fract( p );
	vec2 u = f * f * ( 3.0 - 2.0 * f );
	float a = hexHash( i ).x;
	float b = hexHash( i + vec2( 1.0, 0.0 ) ).x;
	float c = hexHash( i + vec2( 0.0, 1.0 ) ).x;
	float d = hexHash( i + vec2( 1.0, 1.0 ) ).x;
	return mix( mix( a, b, u.x ), mix( c, d, u.x ), u.y ) * 2.0 - 1.0;
}

float hexVariation() {
	vec2 m = vSurfaceUv * surfaceUnit;
	return 1.0 + 0.07 * ( 0.65 * hexValue( m / 4.0 ) + 0.35 * hexValue( m / 1.6 + vec2( 31.7, 11.3 ) ) );
}
`

/** The fragment shader's additions for hex tiling, after VARIATION_GLSL: the lattice, the weights and the blends. */
export const HEX_GLSL = /* glsl */ `
uniform float hexTurn;
// each tile's sample point, its turned gradients and its turn (cos, sin); three tiles, written out (no arrays: an
// array indexed in a loop can cost a great deal on some drivers)
vec2 hexSt0, hexSt1, hexSt2;
vec2 hexDx0, hexDx1, hexDx2;
vec2 hexDy0, hexDy1, hexDy2;
vec2 hexRot0, hexRot1, hexRot2;
vec3 hexW;

// q turned by -angle (rot = cos, sin of it), so the texture shows turned by +angle
vec2 hexTurned( vec2 q, vec2 rot ) {
	return vec2( q.x * rot.x + q.y * rot.y, q.y * rot.x - q.x * rot.y );
}

// Listing 3: a tile's centre (the skew undone), its offset and its turn
void hexTile( vec2 vertex, vec2 st, vec2 dSTdx, vec2 dSTdy, out vec2 tileSt, out vec2 tileDx, out vec2 tileDy, out vec2 rot ) {
	vec2 centre = vec2( vertex.x + vertex.y * 0.5, vertex.y * 0.8660254 ) / 3.4641016151377544;
	float angle = ( hexHash( vertex + vec2( 19.19, 7.31 ) ).x * 2.0 - 1.0 ) * ( 3.141592653589793 * hexTurn );
	rot = vec2( cos( angle ), sin( angle ) );
	tileSt = hexTurned( st - centre, rot ) + centre + hexHash( vertex );
	tileDx = hexTurned( dSTdx, rot );
	tileDy = hexTurned( dSTdy, rot );
}

// Listing 1: scale, skew onto the triangle grid (regular hexagons), split into weights and three vertices
void hexLattice( vec2 st ) {
	vec2 dSTdx = dFdx( st );
	vec2 dSTdy = dFdy( st );
	vec2 s = st * 3.4641016151377544;
	vec2 skewed = vec2( s.x - s.y * 0.57735027, s.y * 1.15470054 );
	vec2 base = floor( skewed );
	vec2 f = fract( skewed );
	float z = 1.0 - f.x - f.y;
	float sg = step( 0.0, -z );
	float s2 = sg * 2.0 - 1.0;
	hexW = vec3( -z * s2, sg - f.y * s2, sg - f.x * s2 );
	hexTile( base + vec2( sg, sg ), st, dSTdx, dSTdy, hexSt0, hexDx0, hexDy0, hexRot0 );
	hexTile( base + vec2( sg, 1.0 - sg ), st, dSTdx, dSTdy, hexSt1, hexDx1, hexDy1, hexRot1 );
	hexTile( base + vec2( 1.0 - sg, sg ), st, dSTdx, dSTdy, hexSt2, hexDx2, hexDy2, hexRot2 );
}

// Listing 8: an S-curve on the weights; k = log(1 - r) / log(0.5), r 0.75 gives 2
vec3 hexGain3( vec3 x, float k ) {
	vec3 s = step( vec3( 0.5 ), x ) * 2.0;
	vec3 m = vec3( 2.0 ) - s * 2.0;
	vec3 res = s * 0.5 + m * 0.25 * pow( max( s + x * m, vec3( 0.0 ) ), vec3( k ) );
	return res / ( res.x + res.y + res.z );
}

// §2 Eq. 1: the barycentric weights sharpened, scaled by each sample's metric, renormalised
vec3 hexWeights( vec3 metric ) {
	vec3 dw = mix( vec3( 1.0 ), metric, 0.6 );
	vec3 raw = dw * pow( max( hexW, vec3( 0.0 ) ), vec3( 7.0 ) );
	return raw / ( raw.x + raw.y + raw.z );
}

float hexLuminance( vec3 c ) {
	return dot( c, vec3( 0.299, 0.587, 0.114 ) );
}

#ifdef USE_MAP
vec4 hexColour() {
	vec4 c0 = textureGrad( map, hexSt0, hexDx0, hexDy0 );
	vec4 c1 = textureGrad( map, hexSt1, hexDx1, hexDy1 );
	vec4 c2 = textureGrad( map, hexSt2, hexDx2, hexDy2 );
	vec3 w = hexGain3( hexWeights( vec3( hexLuminance( c0.rgb ), hexLuminance( c1.rgb ), hexLuminance( c2.rgb ) ) ), 2.0 );
	return vec4( ( c0 * w.x + c1 * w.y + c2 * w.z ).rgb, 1.0 );
}
#endif

#ifdef USE_ROUGHNESSMAP
float hexRoughness() {
	float r0 = textureGrad( roughnessMap, hexSt0, hexDx0, hexDy0 ).g;
	float r1 = textureGrad( roughnessMap, hexSt1, hexDx1, hexDy1 ).g;
	float r2 = textureGrad( roughnessMap, hexSt2, hexDx2, hexDy2 ).g;
	vec3 w = hexGain3( hexWeights( vec3( r0, r1, r2 ) ), 2.0 );
	return r0 * w.x + r1 * w.y + r2 * w.z;
}
#endif

#ifdef USE_NORMALMAP_TANGENTSPACE
// Listings 3 and 9: each sample as height derivatives -n.xy / n.z, turned back by its tile's turn; blending them is
// blending heights. Eq. 3's metric is the sine of the slope; no S-curve (r 0.5). In the texture's axes.
vec2 hexDerivative( vec2 tileSt, vec2 tileDx, vec2 tileDy, vec2 rot ) {
	vec3 n = textureGrad( normalMap, tileSt, tileDx, tileDy ).xyz * 2.0 - 1.0;
	vec2 d = -n.xy / max( n.z, 1.0 / 128.0 );
	return vec2( rot.x * d.x - rot.y * d.y, rot.y * d.x + rot.x * d.y );
}
float hexSlope( vec2 d ) {
	float D = dot( d, d );
	return sqrt( D / ( D + 1.0 ) );
}
vec3 hexNormal() {
	vec2 d0 = hexDerivative( hexSt0, hexDx0, hexDy0, hexRot0 );
	vec2 d1 = hexDerivative( hexSt1, hexDx1, hexDy1, hexRot1 );
	vec2 d2 = hexDerivative( hexSt2, hexDx2, hexDy2, hexRot2 );
	vec3 w = hexWeights( vec3( hexSlope( d0 ), hexSlope( d1 ), hexSlope( d2 ) ) );
	return normalize( vec3( -( d0 * w.x + d1 * w.y + d2 * w.z ), 1.0 ) );
}
#endif
`

/** three r187's chunks as they are, and what each becomes; a chunk that is not found is an error, not a silent miss. */
const REPLACED: readonly (readonly [string, string])[] = [
  ['#include <map_fragment>', '#ifdef USE_MAP\n\thexLattice( vMapUv );\n\tdiffuseColor *= hexColour();\n\tdiffuseColor.rgb *= hexVariation();\n#endif'],
  ['#include <roughnessmap_fragment>', 'float roughnessFactor = roughness;\n#ifdef USE_ROUGHNESSMAP\n\troughnessFactor *= hexRoughness();\n#endif'],
]
const NORMAL_LINE = 'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;'

const VARIED_MAP = '#include <map_fragment>\n#ifdef USE_MAP\n\tdiffuseColor.rgb *= hexVariation();\n#endif'

function replaced(shader: string, chunk: string, replacement: string): string {
  if (!shader.includes(chunk)) throw new Error(`hex tiling: ${chunk} not in the shader`)
  return shader.replace(chunk, replacement)
}

/** The vertex shader passing the surface's UVs on. */
export function surfaceVertex(vertex: string): string {
  return replaced(replaced(vertex, 'void main() {', `${SURFACE_VERTEX[0]}\nvoid main() {`), '#include <uv_vertex>', SURFACE_VERTEX[1])
}

/** The fragment shader with hex tiling in place of three's map, roughness map and tangent-space normal map reads. */
export function hexFragment(fragment: string, normalChunk: string): string {
  let out = replaced(fragment, 'void main() {', `${VARIATION_GLSL}${HEX_GLSL}\nvoid main() {`)
  for (const [chunk, replacement] of REPLACED) out = replaced(out, chunk, replacement)
  if (!normalChunk.includes(NORMAL_LINE)) throw new Error('hex tiling: the normal map read changed')
  return out.replace('#include <normal_fragment_maps>', normalChunk.replace(NORMAL_LINE, 'vec3 mapN = hexNormal();'))
}

/** The fragment shader with three's own map read, then the variation. */
export function variedFragment(fragment: string): string {
  return replaced(replaced(fragment, 'void main() {', `${VARIATION_GLSL}\nvoid main() {`), '#include <map_fragment>', VARIED_MAP)
}

/**
 * The hex hook (SPEC v47 rule 9): one function for every hex-tiled material, so they share one program (three keys a
 * program by its onBeforeCompile's source); each reads its own turn and unit from its userData, live.
 */
export function hexBeforeCompile(this: Material, shader: WebGLProgramParametersWithUniforms): void {
  const { userData } = this
  shader.uniforms.hexTurn = {
    get value() {
      return Number(userData[HEX_TURN] ?? 1)
    },
  }
  shader.uniforms.surfaceUnit = {
    get value() {
      return Number(userData[SURFACE_UNIT] ?? 1)
    },
  }
  shader.vertexShader = surfaceVertex(shader.vertexShader)
  shader.fragmentShader = hexFragment(shader.fragmentShader, ShaderChunk.normal_fragment_maps)
}

/**
 * The variation hook (SPEC v47 rule 15), for a drawn texture with hex tiling off: three's own reads, then the slow
 * variation. A function of its own (its source differs), so its program is apart from the hex one and from three's.
 */
export function variedBeforeCompile(this: Material, shader: WebGLProgramParametersWithUniforms): void {
  const { userData } = this
  shader.uniforms.surfaceUnit = {
    get value() {
      return Number(userData[SURFACE_UNIT] ?? 1)
    },
  }
  shader.vertexShader = surfaceVertex(shader.vertexShader)
  shader.fragmentShader = variedFragment(shader.fragmentShader)
}
