// v35 traced glass (design E): the WGSL half of the traced glass, the casts and the hit decoding. One path is one call:
// up to maxCasts first hits on the glass view, crossing glass as it goes (a pane of the unit it left is skipped, a
// pass-through pane tints, a traced unit reflects a little of the sky, tints and moves the ray to its far side in one
// step), to an opaque hit, which is decoded from its hit record and the shading buffer (uv, smooth normal, tangent
// frame, colour) for traceNodes.ts to shade with textures in TSL. The sky a path sees is sampled there too: the casts
// only weigh it. Shadow and visibility rays are the glass view's opaqueAnyHit, which never stops at glass.
//
// The results reach TSL through private variables (TSL vars with names, which three declares at module scope in a
// fragment shader): WGSL has no out parameters a TSL call can read, and a struct returned to TSL is not registered as
// a type in every shader stage (three r187). Each path's call writes all of them before TSL reads them.
import { uint, vec2, vec3, vec4 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { rayIntersectionResultStruct, rayStruct, wgslTagFn } from 'three-mesh-bvh/webgpu'
import { lampLightFn } from '../ddgiKernels'
import type { GlassViews } from './contract'
import { EDGE_COS, GLASS_F0, GLASS_IOR } from './glassMath'
import { HIT, HIT_FLAGS, HIT_VEC4S, PANE, PANE_VEC4S, SHADING, SHADING_WORDS, VEC4 } from './layout'
import { PANE_TRACED } from './unitData'

/** a WGSL function as TSL calls it (its typings: a node of any kind) */
export type WgslCall = (params: Record<string, unknown>) => ReturnType<typeof vec4>
const wgsl = wgslTagFn as unknown as (tokens: TemplateStringsArray, ...args: unknown[]) => WgslCall

/** what a path call returns (castPath's u32) */
export const PATH = { sky: 0, hit: 1, black: 2 } as const
/** a ray leaves a surface it was moved to this far past it (m) */
export const STEP = 0.001
/** v57: past a pane of the unit it starts in (m): the frame may be nearer than STEP, and a longer one would end inside it */
export const HAIR = 5e-5

/** a record word as WGSL reads it from the vec4s of one record (p0, p1, ... or h0, h1, ...): "p1.w" */
const field = (prefix: string, word: number) => `${prefix}${Math.floor(word / VEC4)}.${'xyzw'[word % VEC4]}`

/** The TSL variables a path writes (design E's PathResult), read by traceNodes.ts after the call. */
export interface PathOutputs {
  /** what is left of the path's light after the glass it crossed */
  thru: Node<'vec3'>
  /** the sky reflected off traced units it crossed: weight, and the weighted reflected directions (sampled once) */
  skyWeight: Node<'vec3'>
  skyDirection: Node<'vec3'>
  /** the veil (a unit's own tint, lit by the sky round its normal) of traced units it crossed: weight, normals */
  veilWeight: Node<'vec3'>
  veilDirection: Node<'vec3'>
  /** the opaque hit: world point, smooth normal and geometric normal (both facing back along the ray) */
  point: Node<'vec3'>
  normal: Node<'vec3'>
  geometric: Node<'vec3'>
  /** the hit's tangent frame (world, unnormalised: d position / d u, d position / d v); zero when its uvs are degenerate */
  tangent: Node<'vec3'>
  bitangent: Node<'vec3'>
  /** uv with the record's transform */
  uv: Node<'vec2'>
  /** albedo (record colour x vertex colour), and the path's length to the hit (m) in w */
  albedo: Node<'vec4'>
  /** albedo layer, normal layer (-1 none), normal scale xy */
  layers: Node<'vec4'>
  /** roughness, metalness, the map's largest repeat, 0 */
  surface: Node<'vec4'>
  emissive: Node<'vec3'>
}

/** The drawn pane's record, as readPane leaves it. */
export interface PaneOutputs {
  tint: Node<'vec3'>
  /** opacity, glass (m), depth (m), z (m) */
  shape: Node<'vec4'>
  /** half depth (m), roughness, 0, 0 */
  extra: Node<'vec4'>
  unit: Node<'uint'>
}

export interface GlassCasts {
  /** castPath({ origin, direction, maxCasts, skipUnit }): a PATH value; the path outputs written */
  castPath: WgslCall
  path: PathOutputs
  /** readPane({ pane }): the pane's kind (PaneKind); its record written to the pane outputs */
  readPane: WgslCall
  pane: PaneOutputs
  /** glassExit({ p, d, n, glass, depth }): glassMath.glassExit */
  glassExit: WgslCall
  /** seen({ start, eye }): nothing opaque between (glass passes), stopping 5 cm short of the eye */
  seen: WgslCall
  /** sunSeen({ point, toSun }): nothing opaque toward the sun */
  sunSeen: WgslCall
  /** lampLight({ point, normal, lampCount }): DDGI's lamp maths (ddgiKernels' lampLightFn) on opaqueAnyHit */
  lampLight: WgslCall
}

/** The glass view's parts the casts call (ddgiSystem's GIBVH.glassViewOf). */
interface ViewParts {
  storage: { objects: unknown }
  fns: { raycastFirstHit: unknown; opaqueAnyHit: unknown; getVertexPosition: unknown }
}

/** three-mesh-bvh's oct16 normal (packOct16, as getVertexFn.js unpacks it), as the shading buffer holds it */
const octNormal = wgsl`
  fn glass_octNormal( word: u32 ) -> vec3f {
    let u = unpack2x16snorm( word ).x;
    let v = max( f32( bitcast<i32>( word << 1u ) >> 17u ) / 16383.0, - 1.0 );
    var n = vec3f( u, v, 1.0 - abs( u ) - abs( v ) );
    let t = max( - n.z, 0.0 );
    n.x += select( t, - t, n.x >= 0.0 );
    n.y += select( t, - t, n.y >= 0.0 );
    return normalize( n );
  }
`

/** glassMath.schlick */
const schlick = wgsl`
  fn glass_schlick( cosine: f32 ) -> f32 {
    return ${GLASS_F0} + ${1 - GLASS_F0} * pow( 1.0 - clamp( cosine, 0.0, 1.0 ), 5.0 );
  }
`

/** glassMath.glassExit */
const glassExit = wgsl`
  fn glass_exit( p: vec3f, d: vec3f, n: vec3f, glass: f32, depth: f32 ) -> vec3f {
    let inward = select( - n, n, dot( n, d ) >= 0.0 );
    let cosD = max( dot( d, inward ), ${EDGE_COS} );
    var bent = refract( d, - inward, ${1 / GLASS_IOR} );
    if ( dot( bent, bent ) < 0.5 ) {
      bent = d;
    }
    let cosR = max( dot( bent, inward ), ${EDGE_COS} );
    return p + bent * ( glass / cosR ) + d * ( max( depth - glass, 0.0 ) / cosD );
  }
`

const LUMA = 'vec3f( 0.2126, 0.7152, 0.0722 )'

/** The casts for one set of glass views (made once per views object: traceNodes keeps them). */
export function glassCasts(views: GlassViews, lamps: Node): GlassCasts {
  const view = views.glass as unknown as ViewParts
  const { objects } = view.storage
  const { raycastFirstHit, opaqueAnyHit, getVertexPosition } = view.fns
  const { glassData, shading, paneBase, proxyObject } = views
  const path: PathOutputs = {
    thru: vec3(1).toVar('glass_thru'),
    skyWeight: vec3(0).toVar('glass_skyWeight'),
    skyDirection: vec3(0).toVar('glass_skyDirection'),
    veilWeight: vec3(0).toVar('glass_veilWeight'),
    veilDirection: vec3(0).toVar('glass_veilDirection'),
    point: vec3(0).toVar('glass_hitPoint'),
    normal: vec3(0, 1, 0).toVar('glass_hitNormal'),
    geometric: vec3(0, 1, 0).toVar('glass_hitGeometric'),
    tangent: vec3(0).toVar('glass_hitTangent'),
    bitangent: vec3(0).toVar('glass_hitBitangent'),
    uv: vec2(0).toVar('glass_hitUv'),
    albedo: vec4(0).toVar('glass_hitAlbedo'),
    layers: vec4(-1, -1, 1, 1).toVar('glass_hitLayers'),
    surface: vec4(1, 0, 1, 0).toVar('glass_hitSurface'),
    emissive: vec3(0).toVar('glass_hitEmissive'),
  } as unknown as PathOutputs
  const pane: PaneOutputs = {
    tint: vec3(1).toVar('glass_paneTint'),
    shape: vec4(0).toVar('glass_paneShape'),
    extra: vec4(0).toVar('glass_paneExtra'),
    unit: uint(0).toVar('glass_paneUnit'),
  } as unknown as PaneOutputs
  const p = path
  const shadingOffset = field('h', HIT.shadingOffset)

  const readPane = wgsl`
    fn glass_readPane( pane: u32 ) -> u32 {
      let at = ${paneBase} + pane * ${PANE_VEC4S}u;
      let p0 = ${glassData}[ at ];
      let p1 = ${glassData}[ at + 1u ];
      let p2 = ${glassData}[ at + 2u ];
      ${pane.tint} = p0.xyz;
      ${pane.shape} = vec4f( ${field('p', PANE.opacity)}, ${field('p', PANE.glass)}, ${field('p', PANE.depth)}, ${field('p', PANE.z)} );
      ${pane.extra} = vec4f( ${field('p', PANE.half)}, ${field('p', PANE.roughness)}, 0.0, 0.0 );
      ${pane.unit} = bitcast<u32>( ${field('p', PANE.unitId)} );
      return bitcast<u32>( ${field('p', PANE.kind)} );
    }
  `

  const castPath = wgsl`
    fn glass_castPath( origin: vec3f, direction: vec3f, maxCasts: u32, skipUnit: u32 ) -> u32 {
      var o = origin;
      var skip = skipUnit;
      var travelled = 0.0;
      ${p.thru} = vec3f( 1.0 );
      ${p.skyWeight} = vec3f( 0.0 );
      ${p.skyDirection} = vec3f( 0.0 );
      ${p.veilWeight} = vec3f( 0.0 );
      ${p.veilDirection} = vec3f( 0.0 );
      for ( var i = 0u; i < maxCasts; i = i + 1u ) {
        var hit: ${rayIntersectionResultStruct};
        ${raycastFirstHit}( ${rayStruct}( o, direction, 0.0 ), &hit );
        if ( !hit.didHit ) {
          return ${PATH.sky}u;
        }
        let point = o + direction * hit.dist;
        travelled += hit.dist;
        let record = hit.objectIndex * ${HIT_VEC4S}u;
        if ( hit.objectIndex == ${proxyObject} ) {
          // A glass pane: which one, from its first vertex's shading entry.
          let h3 = ${glassData}[ record + 3u ];
          let paneIndex = ${shading}[ ( bitcast<u32>( ${shadingOffset} ) + hit.indices.x ) * ${SHADING_WORDS}u + ${SHADING.paneIndex}u ];
          let at = ${paneBase} + paneIndex * ${PANE_VEC4S}u;
          let p0 = ${glassData}[ at ];
          let p1 = ${glassData}[ at + 1u ];
          let unit = bitcast<u32>( ${field('p', PANE.unitId)} );
          let ahead = select( ${STEP}, ${HAIR}, unit == skip );
          o = point + direction * ahead;
          travelled += ahead;
          if ( unit == skip ) {
            continue;
          }
          skip = unit;
          if ( bitcast<u32>( ${field('p', PANE.kind)} ) != ${PANE_TRACED}u ) {
            // pass-through glass: crossed straight, with its colour
            ${p.thru} *= p0.xyz;
            continue;
          }
          // a traced unit: a little of the sky off its face, its veil, then to its far side in one step
          let n = hit.normal;
          let f = ${schlick}( abs( dot( direction, n ) ) );
          let reflected = ${p.thru} * f;
          ${p.skyWeight} += reflected;
          ${p.skyDirection} += reflect( direction, n ) * dot( reflected, ${LUMA} );
          let alpha = ${field('p', PANE.opacity)};
          let veil = ${p.thru} * ( ( 1.0 - f ) * alpha ) * p0.xyz;
          ${p.veilWeight} += veil;
          ${p.veilDirection} += n * dot( veil, ${LUMA} );
          ${p.thru} *= ( 1.0 - f ) * ( 1.0 - alpha );
          let far = ${glassExit}( point, direction, n, ${field('p', PANE.glass)}, ${field('p', PANE.depth)} );
          travelled += distance( point, far );
          o = far + direction * ${STEP};
          continue;
        }
        // An opaque hit: kept for the shading, or black when the ray is inside a solid (a back face).
        let h0 = ${glassData}[ record ];
        let flags = bitcast<u32>( h0.w );
        let sides = flags & ${HIT_FLAGS.sidesMask}u;
        var front = hit.side > 0.0;
        if ( sides == 2u ) {
          front = !front;
        } else if ( sides == 1u ) {
          front = true;
        }
        if ( !front ) {
          return ${PATH.black}u;
        }
        let h1 = ${glassData}[ record + 1u ];
        let h2 = ${glassData}[ record + 2u ];
        let h3 = ${glassData}[ record + 3u ];
        let h4 = ${glassData}[ record + 4u ];
        let objectRecord = ${objects}[ hit.objectIndex ];
        let base = bitcast<u32>( ${shadingOffset} );
        let sa = ( base + hit.indices.x ) * ${SHADING_WORDS}u;
        let sb = ( base + hit.indices.y ) * ${SHADING_WORDS}u;
        let sc = ( base + hit.indices.z ) * ${SHADING_WORDS}u;
        let w = hit.barycoord;
        let uvA = vec2f( bitcast<f32>( ${shading}[ sa + ${SHADING.uvX}u ] ), bitcast<f32>( ${shading}[ sa + ${SHADING.uvY}u ] ) );
        let uvB = vec2f( bitcast<f32>( ${shading}[ sb + ${SHADING.uvX}u ] ), bitcast<f32>( ${shading}[ sb + ${SHADING.uvY}u ] ) );
        let uvC = vec2f( bitcast<f32>( ${shading}[ sc + ${SHADING.uvX}u ] ), bitcast<f32>( ${shading}[ sc + ${SHADING.uvY}u ] ) );
        let local = ${octNormal}( ${shading}[ sa + ${SHADING.normal}u ] ) * w.x
          + ${octNormal}( ${shading}[ sb + ${SHADING.normal}u ] ) * w.y
          + ${octNormal}( ${shading}[ sc + ${SHADING.normal}u ] ) * w.z;
        let geometric = hit.normal;
        var shadingNormal = normalize( ( transpose( objectRecord.inverseMatrixWorld ) * vec4f( local, 0.0 ) ).xyz );
        if ( dot( shadingNormal, geometric ) < 0.0 ) {
          shadingNormal = - shadingNormal;
        }
        var colour = vec3f( 1.0 );
        if ( ( flags & ${HIT_FLAGS.vertexColours}u ) != 0u ) {
          colour = unpack4x8unorm( ${shading}[ sa + ${SHADING.colour}u ] ).xyz * w.x
            + unpack4x8unorm( ${shading}[ sb + ${SHADING.colour}u ] ).xyz * w.y
            + unpack4x8unorm( ${shading}[ sc + ${SHADING.colour}u ] ).xyz * w.z;
        }
        // The tangent frame from the triangle's positions and uvs, as three builds one without a tangent attribute.
        let pa = ${getVertexPosition}( hit.indices.x, objectRecord.attributesOffset );
        let e1 = ${getVertexPosition}( hit.indices.y, objectRecord.attributesOffset ) - pa;
        let e2 = ${getVertexPosition}( hit.indices.z, objectRecord.attributesOffset ) - pa;
        let d1 = uvB - uvA;
        let d2 = uvC - uvA;
        let det = d1.x * d2.y - d2.x * d1.y;
        var tangent = vec3f( 0.0 );
        var bitangent = vec3f( 0.0 );
        if ( abs( det ) > 1e-12 ) {
          tangent = ( objectRecord.matrixWorld * vec4f( ( e1 * d2.y - e2 * d1.y ) / det, 0.0 ) ).xyz;
          bitangent = ( objectRecord.matrixWorld * vec4f( ( e2 * d1.x - e1 * d2.x ) / det, 0.0 ) ).xyz;
        }
        ${p.point} = point;
        ${p.normal} = shadingNormal;
        ${p.geometric} = geometric;
        ${p.tangent} = tangent;
        ${p.bitangent} = bitangent;
        ${p.uv} = ( uvA * w.x + uvB * w.y + uvC * w.z ) * h2.xy + h2.zw;
        ${p.albedo} = vec4f( h0.xyz * colour, travelled );
        ${p.layers} = vec4f( f32( bitcast<i32>( h1.x ) ), f32( bitcast<i32>( h1.y ) ), h1.zw );
        ${p.surface} = vec4f( h3.x, h3.y, max( abs( h2.x ), abs( h2.y ) ), 0.0 );
        ${p.emissive} = h4.xyz;
        return ${PATH.hit}u;
      }
      return ${PATH.sky}u;
    }
  `

  const seen = wgsl`
    fn glass_seen( start: vec3f, eye: vec3f ) -> bool {
      let toward = eye - start;
      let reach = length( toward );
      if ( reach < 0.06 ) {
        return true;
      }
      return !${opaqueAnyHit}( ${rayStruct}( start, toward / reach, reach - 0.05 ) );
    }
  `

  const sunSeen = wgsl`
    fn glass_sunSeen( point: vec3f, toSun: vec3f ) -> bool {
      return !${opaqueAnyHit}( ${rayStruct}( point, toSun, 0.0 ) );
    }
  `

  return { castPath, path, readPane, pane, glassExit, seen, sunSeen, lampLight: lampLightFn(opaqueAnyHit, lamps) }
}
