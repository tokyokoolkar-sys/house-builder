// v29 DDGI (SPEC v29 rules 2, 3, 5): the compute passes. Each frame every probe traces its rays through the house's BVH
// (three-mesh-bvh's BVHComputeData), shades what they hit, and blends them into its octahedral irradiance and distance
// maps. The maps live in storage buffers shaped like the atlases (border slots unused), so the trace can read last
// frame's light at a hit for further bounces; a last pass copies them into the two textures the materials sample,
// filling each tile's border as it goes. The maths is octahedral.ts's; change both together.
import { Matrix3, Vector3, type CubeTexture, type Texture } from 'three'
import { cubeTexture, Fn, instanceIndex, renderGroup, select, storage, textureStore, uniform, uvec2, vec4 } from 'three/tsl'
import { HalfFloatType, RGBAFormat, StorageBufferAttribute, StorageTexture, type ComputeNode, type Node, type UniformNode } from 'three/webgpu'
import { rayIntersectionResultStruct, rayStruct, wgslTagFn, type BVHComputeData } from 'three-mesh-bvh/webgpu'
import { ATLAS_COLUMNS, DISTANCE_EXPONENT, DISTANCE_TEXELS, IRRADIANCE_TEXELS, SELF_SHADOW_BIAS } from './octahedral'

/** the most probes the atlases hold (probeLayout's cap) */
export const MAX_PROBES = 4096
const ROWS = Math.ceil(MAX_PROBES / ATLAS_COLUMNS)
const IRR_TILE = IRRADIANCE_TEXELS + 2
const DIST_TILE = DISTANCE_TEXELS + 2
export const IRRADIANCE_SIZE = { width: ATLAS_COLUMNS * IRR_TILE, height: ROWS * IRR_TILE }
export const DISTANCE_SIZE = { width: ATLAS_COLUMNS * DIST_TILE, height: ROWS * DIST_TILE }
/** a ray that hits nothing reports this distance; the distance blend clamps it to the volume's longest */
const MISS = 1e27
const WORKGROUP = [64]

/** A WGSL function written as a template, with nodes (buffers, other functions, structs) put in where they are used. */
type WgslCall = (params: Record<string, unknown>) => ReturnType<typeof vec4>
const wgsl = wgslTagFn as unknown as (tokens: TemplateStringsArray, ...args: unknown[]) => WgslCall

/** The volume's values the passes read; the system writes them each frame. */
export interface VolumeUniforms {
  origin: UniformNode<'vec3', Vector3>
  spacing: UniformNode<'vec3', Vector3>
  /** probes per axis, as floats (WGSL converts) */
  counts: UniformNode<'vec3', Vector3>
  probeCount: UniformNode<'uint', number>
  rayCount: UniformNode<'uint', number>
  /** this frame's turn of the ray set, so the probes see new directions every frame */
  rotation: UniformNode<'mat3', Matrix3>
  hysteresis: UniformNode<'float', number>
  /** the longest distance a distance map keeps */
  maxDistance: UniformNode<'float', number>
  /** toward the sun, unit */
  toSun: UniformNode<'vec3', Vector3>
  /** the sun's colour times its intensity, linear; black at night */
  sunRadiance: UniformNode<'vec3', Vector3>
  /**
   * The sky a missed ray sees is the environment map at its full strength times this (1 normally; a dev factor). Not
   * scene.environmentIntensity: v28's 0.6 was set beside a 1.35 hemisphere light, which DDGI turns off, so following
   * it put outdoors 8-12% under v28 (measured), while the full map matched v28 outdoors within 3.5%. The materials'
   * comparison with the open sky (ddgiEnvironment) reads it too, so it is in the render group.
   */
  skyIntensity: UniformNode<'float', number>
  /** scene.environmentRotation as three's PMREMNode applies it (the inverse turn), so a ray sees the sky the
   * materials reflect */
  environmentRotation: UniformNode<'mat3', Matrix3>
  /** 1: the reflections are dimmed where the probes see less than the open sky; 0: not (a dev switch, to compare) */
  reflectionOcclusion: UniformNode<'float', number>
  /** the environment map's mip a missed ray reads: a little blurred, so 64 rays do not speckle */
  skyLevel: UniformNode<'float', number>
}

/**
 * The volume's values. The ones the materials read (the layout, the sky factor and the occlusion switch) are in three's render group,
 * refreshed once per render call: in the default object group, three refreshes a uniform only for an object or
 * material that changed (NodeMaterialObserver), so a wall built before the probes' first layout went on sampling the
 * starting 2 x 2 x 2 grid, probes outside the house that see the sky (seen headless: a sealed room at 75 of 255).
 */
export function volumeUniforms(): VolumeUniforms {
  const shared = <T>(node: T) => (node as T & { setGroup(group: unknown): T }).setGroup(renderGroup)
  return {
    origin: shared(uniform(new Vector3())),
    spacing: shared(uniform(new Vector3(1, 1, 1))),
    counts: shared(uniform(new Vector3(2, 2, 2))),
    probeCount: uniform(8, 'uint'),
    rayCount: uniform(64, 'uint'),
    rotation: uniform(new Matrix3()),
    hysteresis: uniform(0.97),
    maxDistance: uniform(2),
    toSun: uniform(new Vector3(0, 1, 0)),
    sunRadiance: uniform(new Vector3()),
    skyIntensity: shared(uniform(1)),
    environmentRotation: uniform(new Matrix3()),
    reflectionOcclusion: shared(uniform(1)),
    skyLevel: uniform(0),
  } as unknown as VolumeUniforms
}

/** The probes' maps: atlas-shaped buffers (rgba32f) and the two textures (rgba16f) the materials sample. */
export class ProbeMaps {
  readonly irradiance = new StorageBufferAttribute(new Float32Array(IRRADIANCE_SIZE.width * IRRADIANCE_SIZE.height * 4), 4)
  readonly distance = new StorageBufferAttribute(new Float32Array(DISTANCE_SIZE.width * DISTANCE_SIZE.height * 4), 4)
  readonly irradianceTexture = atlasTexture(IRRADIANCE_SIZE)
  readonly distanceTexture = atlasTexture(DISTANCE_SIZE)

  dispose() {
    // A BufferAttribute's dispose event is what makes three free its GPU buffer.
    this.irradiance.dispose()
    this.distance.dispose()
    this.irradianceTexture.dispose()
    this.distanceTexture.dispose()
  }
}

function atlasTexture({ width, height }: { width: number; height: number }): StorageTexture {
  const texture = new StorageTexture(width, height)
  texture.type = HalfFloatType
  texture.format = RGBAFormat
  return texture
}

const count = (attribute: StorageBufferAttribute) => attribute.count
const readOnly = (attribute: StorageBufferAttribute) => storage(attribute, 'vec4', count(attribute)).toReadOnly()
const readWrite = (attribute: StorageBufferAttribute) => storage(attribute, 'vec4', count(attribute))

// ---------------------------------------------------------------- shared functions (octahedral.ts in WGSL)

const signNotZero = wgsl`
  fn ddgi_signNotZero( v: vec2f ) -> vec2f {
    return select( vec2f( -1.0 ), vec2f( 1.0 ), v >= vec2f( 0.0 ) );
  }
`

const octEncode = wgsl`
  fn ddgi_octEncode( v: vec3f ) -> vec2f {
    let l1 = max( abs( v.x ) + abs( v.y ) + abs( v.z ), 1e-8 );
    let r = v.xy / l1;
    if ( v.z >= 0.0 ) {
      return r;
    }
    return ( vec2f( 1.0 ) - abs( r.yx ) ) * ${signNotZero}( r );
  }
`

const octDecode = wgsl`
  fn ddgi_octDecode( o: vec2f ) -> vec3f {
    let z = 1.0 - abs( o.x ) - abs( o.y );
    if ( z >= 0.0 ) {
      return normalize( vec3f( o, z ) );
    }
    return normalize( vec3f( ( vec2f( 1.0 ) - abs( o.yx ) ) * ${signNotZero}( o ), z ) );
  }
`

const fibonacci = wgsl`
  fn ddgi_fibonacci( i: u32, n: u32 ) -> vec3f {
    let phi = 6.283185307179586 * fract( f32( i ) * 0.6180339887498949 );
    let cosTheta = 1.0 - ( 2.0 * f32( i ) + 1.0 ) / f32( n );
    let sinTheta = sqrt( clamp( 1.0 - cosTheta * cosTheta, 0.0, 1.0 ) );
    return vec3f( cos( phi ) * sinTheta, sin( phi ) * sinTheta, cosTheta );
  }
`

const rayDirection = wgsl`
  fn ddgi_rayDirection( ray: u32, rayCount: u32, rotation: mat3x3f ) -> vec3f {
    return normalize( rotation * ${fibonacci}( ray, rayCount ) );
  }
`

/**
 * Whether all four components are finite, read from the bits: WGSL lets a compiler assume floats are never NaN or
 * infinite, so a float comparison (x == x) may be folded away, but an integer test of the exponent bits may not.
 */
const finite4 = wgsl`
  fn ddgi_finite4( v: vec4f ) -> bool {
    let exponent = bitcast<vec4u>( v ) & vec4u( 0x7f800000u );
    return all( exponent != vec4u( 0x7f800000u ) );
  }
`

const tileOrigin = wgsl`
  fn ddgi_tileOrigin( probe: u32, tile: u32 ) -> vec2u {
    return vec2u( probe % ${ATLAS_COLUMNS}u, probe / ${ATLAS_COLUMNS}u ) * tile;
  }
`

const texelSource = wgsl`
  fn ddgi_texelSource( texel: vec2u, n: u32 ) -> vec2u {
    let edge = n + 1u;
    let onRow = texel.y == 0u || texel.y == edge;
    let onColumn = texel.x == 0u || texel.x == edge;
    if ( onRow && onColumn ) {
      return vec2u( select( n, 1u, texel.x == edge ), select( n, 1u, texel.y == edge ) );
    }
    if ( onRow ) {
      return vec2u( edge - texel.x, select( n, 1u, texel.y == 0u ) );
    }
    if ( onColumn ) {
      return vec2u( select( n, 1u, texel.x == 0u ), edge - texel.y );
    }
    return texel;
  }
`

/** Reads and bilinear samples of one probe's map from its atlas-shaped buffer, the border taken across the seam. */
function mapReader(name: string, buffer: Node, texels: number, tile: number, width: number) {
  const fetch = wgsl`
    fn ddgi_fetch${name}( probe: u32, texel: vec2u ) -> vec4f {
      let at = ${tileOrigin}( probe, ${tile}u ) + ${texelSource}( texel, ${texels}u );
      return ${buffer}[ at.y * ${width}u + at.x ];
    }
  `
  // The same lookup as the materials' hardware filtering of the texture: tile-local texel centres sit at k + 0.5.
  const sample = wgsl`
    fn ddgi_sample${name}( probe: u32, direction: vec3f ) -> vec4f {
      let f = ( ${octEncode}( direction ) * 0.5 + 0.5 ) * ${texels}.0 + 0.5;
      let i = vec2u( floor( f ) );
      let t = fract( f );
      let a = ${fetch}( probe, i );
      let b = ${fetch}( probe, i + vec2u( 1u, 0u ) );
      let c = ${fetch}( probe, i + vec2u( 0u, 1u ) );
      let d = ${fetch}( probe, i + vec2u( 1u, 1u ) );
      return mix( mix( a, b, t.x ), mix( c, d, t.x ), t.y );
    }
  `
  return { fetch, sample }
}

/** The volume's irradiance (as stored: cosine-weighted mean radiance) at a point, as DDGIVolume's light node does it. */
function volumeIrradianceFn(irradiance: Node, distance: Node) {
  const irr = mapReader('Irradiance', irradiance, IRRADIANCE_TEXELS, IRR_TILE, IRRADIANCE_SIZE.width)
  const dist = mapReader('Distance', distance, DISTANCE_TEXELS, DIST_TILE, DISTANCE_SIZE.width)
  return wgsl`
    fn ddgi_volumeIrradiance( p: vec3f, n: vec3f, toViewer: vec3f, origin: vec3f, spacing: vec3f, countsF: vec3f ) -> vec3f {
      let minSpacing = min( spacing.x, min( spacing.y, spacing.z ) );
      let biased = p + ( n * 0.2 + toViewer * 0.8 ) * ( 0.75 * minSpacing * ${SELF_SHADOW_BIAS} );
      let last = countsF - vec3f( 1.0 );
      let rel = ( biased - origin ) / spacing;
      let base = clamp( floor( rel ), vec3f( 0.0 ), last );
      let alpha = clamp( rel - base, vec3f( 0.0 ), vec3f( 1.0 ) );
      let counts = vec3u( countsF );
      var sum = vec3f( 0.0 );
      var total = 0.0;
      for ( var i = 0u; i < 8u; i = i + 1u ) {
        let offset = vec3f( f32( i & 1u ), f32( ( i >> 1u ) & 1u ), f32( ( i >> 2u ) & 1u ) );
        let cell = min( base + offset, last );
        let c = vec3u( cell );
        let probe = c.x + counts.x * ( c.y + counts.y * c.z );
        let probePosition = origin + cell * spacing;
        let toProbe = probePosition - p;
        let toProbeLength = length( toProbe );
        let dirToProbe = select( n, toProbe / max( toProbeLength, 1e-5 ), toProbeLength > 1e-5 );
        let facing = ( dot( dirToProbe, n ) + 1.0 ) * 0.5;
        var weight = facing * facing + 0.2;
        let fromProbe = biased - probePosition;
        let distance = length( fromProbe );
        let moments = ${dist.sample}( probe, fromProbe / max( distance, 1e-5 ) ).xy;
        var visibility = 1.0;
        if ( distance > moments.x ) {
          let variance = abs( moments.x * moments.x - moments.y );
          let past = distance - moments.x;
          let bound = variance / max( variance + past * past, 1e-8 );
          visibility = max( bound * bound * bound, 0.0 );
        }
        weight = weight * max( 0.05, visibility );
        weight = max( 1e-6, weight );
        if ( weight < 0.2 ) {
          weight = weight * weight * weight / ( 0.2 * 0.2 );
        }
        let trilinear = max( vec3f( 0.001 ), mix( vec3f( 1.0 ) - alpha, alpha, offset ) );
        weight = weight * trilinear.x * trilinear.y * trilinear.z;
        sum += weight * ${irr.sample}( probe, n ).xyz;
        total += weight;
      }
      return sum / max( total, 1e-6 );
    }
  `
}

// ---------------------------------------------------------------- the passes

export interface TraceInputs {
  bvh: BVHComputeData
  /** per BVH object: linear base colour, and w = 0 one-sided, 1 two-sided, 2 one-sided and mirrored */
  surfaces: StorageBufferAttribute
  maps: ProbeMaps
  environment: Texture
  uniforms: VolumeUniforms
  rays: StorageBufferAttribute
}

/**
 * One thread per ray: from its probe, along this frame's turn of its Fibonacci direction, to the first triangle. A hit
 * returns what leaves that point toward the probe (its base colour over pi times the sun through a shadow ray, plus its
 * base colour times last frame's probe light there); a back face returns a short negative distance (the probe is inside
 * something); a miss returns the sky in that direction.
 */
export function traceKernel({ bvh, surfaces, maps, environment, uniforms: u, rays }: TraceInputs): { node: ComputeNode; sky: Node & { value: Texture } } {
  const surfaceBuffer = storage(surfaces, 'vec4', surfaces.count).toReadOnly()
  const volumeIrradiance = volumeIrradianceFn(readOnly(maps.irradiance), readOnly(maps.distance))
  const fns = bvh.fns as unknown as { raycastFirstHit: unknown; raycastAnyHit: unknown }
  const trace = wgsl`
    fn ddgi_trace( index: u32, rayCount: u32, rotation: mat3x3f, origin: vec3f, spacing: vec3f, countsF: vec3f, toSun: vec3f, sunRadiance: vec3f ) -> vec4f {
      let probe = index / rayCount;
      let counts = vec3u( countsF );
      let cell = vec3u( probe % counts.x, ( probe / counts.x ) % counts.y, probe / ( counts.x * counts.y ) );
      let start = origin + vec3f( cell ) * spacing;
      let direction = ${rayDirection}( index % rayCount, rayCount, rotation );
      var hit: ${rayIntersectionResultStruct};
      ${fns.raycastFirstHit}( ${rayStruct}( start, direction, 0.0 ), &hit );
      if ( !hit.didHit ) {
        return vec4f( 0.0, 0.0, 0.0, ${MISS} );
      }
      let surface = ${surfaceBuffer}[ hit.objectIndex ];
      var front = hit.side > 0.0;
      if ( surface.w > 1.5 ) {
        front = !front;
      } else if ( surface.w > 0.5 ) {
        front = true;
      }
      if ( !front ) {
        return vec4f( 0.0, 0.0, 0.0, -0.2 * hit.dist );
      }
      let point = start + direction * hit.dist;
      let normal = hit.normal;
      var sun = vec3f( 0.0 );
      let facing = dot( normal, toSun );
      if ( facing > 0.0 && max( sunRadiance.x, max( sunRadiance.y, sunRadiance.z ) ) > 0.0 ) {
        if ( !${fns.raycastAnyHit}( ${rayStruct}( point + normal * 0.02, toSun, 0.0 ) ) ) {
          sun = sunRadiance * facing;
        }
      }
      let bounce = ${volumeIrradiance}( point, normal, -direction, origin, spacing, countsF );
      return vec4f( surface.xyz * ( sun / 3.141592653589793 + bounce ), hit.dist );
    }
  `
  // The sky node is made here, outside the kernel's function (which runs only when the kernel is built), so the
  // system can point it at each new environment map.
  const direction = rayDirection({ ray: instanceIndex.mod(u.rayCount), rayCount: u.rayCount, rotation: u.rotation })
  const sky = cubeTexture(environment as CubeTexture, u.environmentRotation.mul(direction), u.skyLevel)
  const rayBuffer = readWrite(rays)
  const node = Fn(() => {
    const hit = trace({
      index: instanceIndex,
      rayCount: u.rayCount,
      rotation: u.rotation,
      origin: u.origin,
      spacing: u.spacing,
      countsF: u.counts,
      toSun: u.toSun,
      sunRadiance: u.sunRadiance,
    }).toVar()
    const seen = sky.rgb.mul(u.skyIntensity)
    rayBuffer.element(instanceIndex).assign(select(hit.w.greaterThan(MISS / 10), vec4(seen, hit.w), hit))
  })().compute(1, WORKGROUP)
  return { node, sky: sky as unknown as Node & { value: Texture } }
}

/** One thread per interior texel of every probe's irradiance map: the cosine-weighted mean of its rays' light. */
export function blendIrradianceKernel(maps: ProbeMaps, rays: StorageBufferAttribute, u: VolumeUniforms): ComputeNode {
  const target = readWrite(maps.irradiance)
  const slot = slotFn('Irradiance', IRRADIANCE_TEXELS, IRR_TILE, IRRADIANCE_SIZE.width)
  const blend = wgsl`
    fn ddgi_blendIrradiance( index: u32, rayCount: u32, rotation: mat3x3f, hysteresis: f32 ) -> vec4f {
      let n = ${IRRADIANCE_TEXELS}u;
      let probe = index / ( n * n );
      let texel = vec2u( index % n, ( index / n ) % n );
      let texelDirection = ${octDecode}( ( vec2f( texel ) + 0.5 ) / f32( n ) * 2.0 - 1.0 );
      var sum = vec3f( 0.0 );
      var total = 0.0;
      for ( var r = 0u; r < rayCount; r = r + 1u ) {
        let ray = ${readOnly(rays)}[ probe * rayCount + r ];
        if ( ray.w < 0.0 || !${finite4}( ray ) ) {
          continue;
        }
        let weight = max( 0.0, dot( texelDirection, ${rayDirection}( r, rayCount, rotation ) ) );
        sum += weight * ray.xyz;
        total += weight;
      }
      let previous = ${target}[ ${slot}( index ) ].xyz;
      var next = previous;
      if ( total > 1e-4 ) {
        // A texel that holds a non-finite value is written afresh: the blend would keep it there for ever.
        next = select( mix( sum / total, previous, hysteresis ), sum / total, !${finite4}( vec4f( previous, 0.0 ) ) );
      }
      return vec4f( next, 1.0 );
    }
  `
  return Fn(() => {
    target.element(slot({ index: instanceIndex })).assign(blend({ index: instanceIndex, rayCount: u.rayCount, rotation: u.rotation, hysteresis: u.hysteresis }))
  })().compute(1, WORKGROUP)
}

/** One thread per interior texel of every distance map: the mean distance and mean square, gathered tightly. */
export function blendDistanceKernel(maps: ProbeMaps, rays: StorageBufferAttribute, u: VolumeUniforms): ComputeNode {
  const target = readWrite(maps.distance)
  const slot = slotFn('Distance', DISTANCE_TEXELS, DIST_TILE, DISTANCE_SIZE.width)
  const blend = wgsl`
    fn ddgi_blendDistance( index: u32, rayCount: u32, rotation: mat3x3f, hysteresis: f32, maxDistance: f32 ) -> vec4f {
      let n = ${DISTANCE_TEXELS}u;
      let probe = index / ( n * n );
      let texel = vec2u( index % n, ( index / n ) % n );
      let texelDirection = ${octDecode}( ( vec2f( texel ) + 0.5 ) / f32( n ) * 2.0 - 1.0 );
      var sum = vec2f( 0.0 );
      var total = 0.0;
      for ( var r = 0u; r < rayCount; r = r + 1u ) {
        let ray = ${readOnly(rays)}[ probe * rayCount + r ];
        if ( !${finite4}( vec4f( ray.w ) ) ) {
          continue;
        }
        let d = min( abs( ray.w ), maxDistance );
        let weight = pow( max( 0.0, dot( texelDirection, ${rayDirection}( r, rayCount, rotation ) ) ), ${DISTANCE_EXPONENT}.0 );
        sum += weight * vec2f( d, d * d );
        total += weight;
      }
      let previous = ${target}[ ${slot}( index ) ].xy;
      var next = previous;
      if ( total > 1e-4 ) {
        next = select( mix( sum / total, previous, hysteresis ), sum / total, !${finite4}( vec4f( previous, 0.0, 0.0 ) ) );
      }
      return vec4f( next, 0.0, 1.0 );
    }
  `
  return Fn(() => {
    target
      .element(slot({ index: instanceIndex }))
      .assign(blend({ index: instanceIndex, rayCount: u.rayCount, rotation: u.rotation, hysteresis: u.hysteresis, maxDistance: u.maxDistance }))
  })().compute(1, WORKGROUP)
}

/** One thread per atlas texel in use: the buffer into the texture, each tile's border filled across its seam. */
export function copyKernel(which: 'irradiance' | 'distance', maps: ProbeMaps, u: VolumeUniforms): ComputeNode {
  const irradiance = which === 'irradiance'
  const buffer = readOnly(irradiance ? maps.irradiance : maps.distance)
  const texels = irradiance ? IRRADIANCE_TEXELS : DISTANCE_TEXELS
  const tile = irradiance ? IRR_TILE : DIST_TILE
  const width = irradiance ? IRRADIANCE_SIZE.width : DISTANCE_SIZE.width
  const texture = irradiance ? maps.irradianceTexture : maps.distanceTexture
  const name = irradiance ? 'Irradiance' : 'Distance'
  const copy = wgsl`
    fn ddgi_copy${name}( index: u32, probeCount: u32 ) -> vec4f {
      let at = vec2u( index % ${width}u, index / ${width}u );
      let tile = at / ${tile}u;
      let probe = tile.y * ${ATLAS_COLUMNS}u + tile.x;
      if ( probe >= probeCount ) {
        return vec4f( 0.0 );
      }
      let source = tile * ${tile}u + ${texelSource}( at % ${tile}u, ${texels}u );
      return ${buffer}[ source.y * ${width}u + source.x ];
    }
  `
  return Fn(() => {
    textureStore(texture, uvec2(instanceIndex.mod(width), instanceIndex.div(width)), copy({ index: instanceIndex, probeCount: u.probeCount }))
  })().compute(1, WORKGROUP)
}

/** Where a blend thread's texel (one interior texel of one probe) sits in the atlas-shaped buffer. */
function slotFn(name: string, texels: number, tile: number, width: number) {
  return wgsl`
    fn ddgi_slot${name}( index: u32 ) -> u32 {
      let n = ${texels}u;
      let probe = index / ( n * n );
      let texel = vec2u( index % n, ( index / n ) % n );
      let at = ${tileOrigin}( probe, ${tile}u ) + texel + vec2u( 1u );
      return at.y * ${width}u + at.x;
    }
  `
}

/** Threads each pass needs for this many probes and rays: the system sets them as each kernel's count every frame. */
export function passCounts(probes: number, rays: number) {
  const tileRows = Math.ceil(probes / ATLAS_COLUMNS)
  return {
    trace: probes * rays,
    irradiance: probes * IRRADIANCE_TEXELS * IRRADIANCE_TEXELS,
    distance: probes * DISTANCE_TEXELS * DISTANCE_TEXELS,
    copyIrradiance: IRRADIANCE_SIZE.width * tileRows * IRR_TILE,
    copyDistance: DISTANCE_SIZE.width * tileRows * DIST_TILE,
  }
}
