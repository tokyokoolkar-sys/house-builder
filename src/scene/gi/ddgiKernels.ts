// v29 DDGI (SPEC v29 rules 2, 3, 5): the compute passes. Each frame every probe traces its rays through the house's BVH
// (three-mesh-bvh's BVHComputeData), shades what they hit, and blends them into its octahedral irradiance and distance
// maps. The maps live in storage buffers shaped like the atlases (border slots unused), so the trace can read last
// frame's light at a hit for further bounces; a last pass copies them into the two textures the materials sample,
// filling each tile's border as it goes. The maths is octahedral.ts's; change both together.
import { Matrix3, Vector3, type CubeTexture, type Texture } from 'three'
import { cubeTexture, Fn, If, instanceIndex, renderGroup, select, storage, textureStore, uniform, uvec2, vec4, workgroupArray, workgroupBarrier } from 'three/tsl'
import { HalfFloatType, RGBAFormat, StorageBufferAttribute, StorageTexture, type ComputeNode, type Node, type UniformNode } from 'three/webgpu'
import { rayIntersectionResultStruct, rayStruct, wgslTagFn, type BVHComputeData } from 'three-mesh-bvh/webgpu'
import { ATLAS_COLUMNS, DISTANCE_EXPONENT, DISTANCE_TEXELS, IRRADIANCE_TEXELS, SELF_SHADOW_BIAS } from './octahedral'

/** the most probes the atlases hold (probeLayout's cap) */
export const MAX_PROBES = 16384
const ROWS = Math.ceil(MAX_PROBES / ATLAS_COLUMNS)
const IRR_TILE = IRRADIANCE_TEXELS + 2
const DIST_TILE = DISTANCE_TEXELS + 2
export const IRRADIANCE_SIZE = { width: ATLAS_COLUMNS * IRR_TILE, height: ROWS * IRR_TILE }
export const DISTANCE_SIZE = { width: ATLAS_COLUMNS * DIST_TILE, height: ROWS * DIST_TILE }
/** a ray that hits nothing reports this distance; the distance blend clamps it to the volume's longest */
const MISS = 1e27
/**
 * v54: a point has a room's sky when the probes it takes its light from are in one (1) or not (0), by their weight: none
 * of it up to the first, all of it from the second. A wall lets a little through from the probes behind it.
 */
const ROOM_FROM = 0.25
const ROOM_WHOLE = 0.75
/**
 * v54: how the sky's light is coloured beside the rest of a probe's, the sun's off lawns, floors and walls, at the same
 * brightness (red, green, blue). From four houses at noon, one also at 8h and 17h, traced with the sky and without: 0.4
 * to 0.6, 1.1 to 1.4, 4.7 to 7. Only light that goes from the outdoors into a room, or out of one, is split by it.
 */
const SKY_BESIDE_SUN = [0.5, 1.2, 5] as const
/** a linear colour's brightness, as a WGSL constant */
const LUMINANCE = 'vec3f( 0.2126, 0.7152, 0.0722 )'
const WORKGROUP = [64]
/** the most rays a probe traces in a frame (the ray buffer is sized for it) */
export const MAX_RAYS = 256
/**
 * The blend runs one workgroup per probe, one thread per distance texel (16 x 16). The probe's rays are read into the
 * workgroup's memory once and every texel blends from there: with a thread per texel reading the rays from the buffer,
 * the distance pass read 256 rays for each of 256 texels per probe and worked out each ray's direction again each
 * time, which made the extra rays of the quick blend cost about 26 ms a frame in the browser (40-room house).
 */
const BLEND_GROUP = DISTANCE_TEXELS * DISTANCE_TEXELS
/** the lamps (the house's point lights) the rays' hits are lit by: LightPool's whole pool */
export const MAX_LAMPS = 8
/**
 * A lamp's shadow ray stops this far (m) short of the lamp, so the lamp's own shade or bulb housing (traced like any
 * mesh) does not hide it: v28 draws the lamps' light without shadows, through the shade.
 */
const LAMP_CLEARANCE = 0.3
/** a lamp's light at a hit below this (linear, before the albedo over pi) is left out: about 1e-4 of the screen's white */
const LAMP_FLOOR = 0.001

/** A WGSL function written as a template, with nodes (buffers, other functions, structs) put in where they are used. */
type WgslCall = (params: Record<string, unknown>) => ReturnType<typeof vec4>
const wgsl = wgslTagFn as unknown as (tokens: TemplateStringsArray, ...args: unknown[]) => WgslCall

/** The volume's values the passes and the materials read; the system writes them each frame. */
export interface VolumeUniforms {
  /** the probe grid as the materials read it (render group; see volumeUniforms) */
  origin: UniformNode<'vec3', Vector3>
  spacing: UniformNode<'vec3', Vector3>
  /** probes per axis, as floats (WGSL converts) */
  counts: UniformNode<'vec3', Vector3>
  /** the same grid for the compute passes, in the default group, which three refreshes on every compute call */
  probeOrigin: UniformNode<'vec3', Vector3>
  probeSpacing: UniformNode<'vec3', Vector3>
  probeCounts: UniformNode<'vec3', Vector3>
  probeCount: UniformNode<'uint', number>
  rayCount: UniformNode<'uint', number>
  /** the rays this frame of a probe outside the edited region (rayCount is that of one inside, and the buffer's stride) */
  baseRays: UniformNode<'uint', number>
  /** this frame's turn of the ray set, so the probes see new directions every frame */
  rotation: UniformNode<'mat3', Matrix3>
  /** how much of its old value a texel keeps this frame */
  hysteresis: UniformNode<'float', number>
  /**
   * the same for the probes inside fastMin..fastMax: the region an edit changed, which settles faster (v51: while the whole
   * house catches up, only where the extra rays are, and the two are the same)
   */
  fastHysteresis: UniformNode<'float', number>
  fastMin: UniformNode<'vec3', Vector3>
  fastMax: UniformNode<'vec3', Vector3>
  /**
   * How far the grid has moved under light the probes kept (DDGISystem.carries), axis by axis and never negative: its
   * first probe and its last. The probes a surface passed on the way are marked (ddgi_passedBy) in the one frame where
   * movedNow is 1, the first after the move, and blend with movedHysteresis for as long as movedKeep is 1.
   */
  moved: UniformNode<'vec3', Vector3>
  movedLast: UniformNode<'vec3', Vector3>
  movedNow: UniformNode<'float', number>
  movedKeep: UniformNode<'float', number>
  movedHysteresis: UniformNode<'float', number>
  /** how many lamps the lamp buffer holds this frame (0..MAX_LAMPS) */
  lampCount: UniformNode<'uint', number>
  /** the longest distance a distance map keeps */
  maxDistance: UniformNode<'float', number>
  /** toward the sun, unit */
  toSun: UniformNode<'vec3', Vector3>
  /** the sun's colour times its intensity, linear; black at night */
  sunRadiance: UniformNode<'vec3', Vector3>
  /**
   * The sky a missed ray sees is the environment map at its full strength times this (1 normally; a dev factor). Not
   * scene.environmentIntensity: v28's 0.6 was set beside a 1.35 hemisphere light, which DDGI turns off, so following
   * it put outdoors 8-12% under v28 (measured), while the full map matched v28 outdoors within 3.5% (v28's fill and sky,
   * before v50 lowered both). The materials'
   * comparison with the open sky (ddgiEnvironment) reads it too, so it is in the render group; the trace reads
   * raySkyIntensity, the same value in the default group.
   */
  skyIntensity: UniformNode<'float', number>
  raySkyIntensity: UniformNode<'float', number>
  /** v50: what the map's sky was multiplied by (sunLight's skyLight); divided out where the sky itself is looked at */
  skyTint: UniformNode<'vec3', Vector3>
  /** v54: how many times the map's sky a room takes, by channel (sunLight's MapSky): 1 but in Walk */
  roomSky: UniformNode<'vec3', Vector3>
  /** the same value in the default group, for the compute passes */
  rayRoomSky: UniformNode<'vec3', Vector3>
  /** scene.environmentRotation as three's PMREMNode applies it (the inverse turn), so a ray sees the sky the
   * materials reflect */
  environmentRotation: UniformNode<'mat3', Matrix3>
  /** 1: the reflections are dimmed where the probes see less than the open sky; 0: not (a dev switch, to compare) */
  reflectionOcclusion: UniformNode<'float', number>
  /** 0: the marked materials draw exactly as v28 (while they are switched over); 1: they take the probes */
  probeShare: UniformNode<'float', number>
  /** the environment map's mip a missed ray reads: a little blurred, so 64 rays do not speckle */
  skyLevel: UniformNode<'float', number>
}

/**
 * The volume's values. The ones the materials read (the layout, the sky factor, the occlusion switch and the share) are in three's render group,
 * refreshed once per render call: in the default object group, three refreshes a uniform only for an object or
 * material that changed (NodeMaterialObserver), so a wall built before the probes' first layout went on sampling the
 * starting 2 x 2 x 2 grid, probes outside the house that see the sky (seen headless: a sealed room at 75 of 255).
 * The compute passes read their own copies in the default group: a compute call refreshes those every time, and
 * whether it refreshes render-group values between renders is three's internal business, so the passes do not rely on it.
 */
export function volumeUniforms(): VolumeUniforms {
  const shared = <T>(node: T) => (node as T & { setGroup(group: unknown): T }).setGroup(renderGroup)
  return {
    origin: shared(uniform(new Vector3())),
    spacing: shared(uniform(new Vector3(1, 1, 1))),
    counts: shared(uniform(new Vector3(2, 2, 2))),
    probeOrigin: uniform(new Vector3()),
    probeSpacing: uniform(new Vector3(1, 1, 1)),
    probeCounts: uniform(new Vector3(2, 2, 2)),
    probeCount: uniform(8, 'uint'),
    rayCount: uniform(64, 'uint'),
    baseRays: uniform(64, 'uint'),
    rotation: uniform(new Matrix3()),
    hysteresis: uniform(0.97),
    fastHysteresis: uniform(0.97),
    fastMin: uniform(new Vector3()),
    fastMax: uniform(new Vector3()),
    moved: uniform(new Vector3()),
    movedLast: uniform(new Vector3()),
    movedNow: uniform(0),
    movedKeep: uniform(0),
    movedHysteresis: uniform(0.97),
    lampCount: uniform(0, 'uint'),
    maxDistance: uniform(2),
    toSun: uniform(new Vector3(0, 1, 0)),
    sunRadiance: uniform(new Vector3()),
    skyIntensity: shared(uniform(1)),
    raySkyIntensity: uniform(1),
    skyTint: shared(uniform(new Vector3(1, 1, 1))),
    roomSky: shared(uniform(new Vector3(1, 1, 1))),
    rayRoomSky: uniform(new Vector3(1, 1, 1)),
    environmentRotation: uniform(new Matrix3()),
    reflectionOcclusion: shared(uniform(1)),
    probeShare: shared(uniform(0)),
    skyLevel: uniform(0),
  } as unknown as VolumeUniforms
}

/** The probes' maps: atlas-shaped buffers (rgba32f) and the two textures (rgba16f) the materials sample. */
export class ProbeMaps {
  readonly irradiance = new StorageBufferAttribute(new Float32Array(IRRADIANCE_SIZE.width * IRRADIANCE_SIZE.height * 4), 4)
  readonly distance = new StorageBufferAttribute(new Float32Array(DISTANCE_SIZE.width * DISTANCE_SIZE.height * 4), 4)
  /** v54: 1 for a probe that stands in a room, 0 for one out of doors (sky/indoors.ts) */
  readonly rooms = new StorageBufferAttribute(new Float32Array(MAX_PROBES), 1)
  readonly irradianceTexture = atlasTexture(IRRADIANCE_SIZE)
  readonly distanceTexture = atlasTexture(DISTANCE_SIZE)

  dispose() {
    // A BufferAttribute's dispose event is what makes three free its GPU buffer.
    this.irradiance.dispose()
    this.distance.dispose()
    this.rooms.dispose()
    this.irradianceTexture.dispose()
    this.distanceTexture.dispose()
  }
}

function atlasTexture({ width, height }: { width: number; height: number }): StorageTexture {
  const texture = new StorageTexture(width, height)
  // v57: three makes the smaller sizes of a texture by itself, 23 passes for the two maps each time the light is worked out anew, and the
  // probes are read at full size only (DDGIVolume's sampleTile).
  texture.generateMipmaps = false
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

/** WGSL lines that set `result` to `base` to a whole power, by repeated squaring. */
function powerBySquaring(base: string, exponent: number, result: string): string {
  const lines: string[] = []
  const factors: string[] = []
  let square = base
  for (let bit = 1, step = 0; bit <= exponent; bit *= 2, step++) {
    if (step > 0) {
      const next = `${base}_${bit}`
      lines.push(`let ${next} = ${square} * ${square};`)
      square = next
    }
    if (exponent & bit) factors.push(square)
  }
  lines.push(`let ${result} = ${factors.length > 0 ? factors.join(' * ') : '1.0'};`)
  return lines.join('\n        ')
}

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

/**
 * v54: a hit's fourth number holds two: its distance in whole steps of 1/256 m, and after the point how much of its light
 * began as the sky's (0..1), however often it bounced since. Read back as both: a miss is all sky, a back face none.
 */
const packHit = wgsl`
  fn ddgi_packHit( distance: f32, fromSky: f32 ) -> f32 {
    return floor( distance * 256.0 + 0.5 ) + 0.99 * fromSky;
  }
`
const unpackHit = wgsl`
  fn ddgi_unpackHit( packed: f32 ) -> vec2f {
    if ( packed >= 0.0 && packed < ${MISS / 10} ) {
      return vec2f( floor( packed ) / 256.0, fract( packed ) / 0.99 );
    }
    return vec2f( packed, select( 0.0, 1.0, packed > 0.0 ) );
  }
`

const distanceReader = (distance: Node) => mapReader('Distance', distance, DISTANCE_TEXELS, DIST_TILE, DISTANCE_SIZE.width)

/** v54: how many times the map's sky is taken here: a room's roomSky, out of doors 1. */
export const skyFor = wgsl`
  fn ddgi_skyFor( inRoom: f32, roomSky: vec3f ) -> vec3f {
    return mix( vec3f( 1.0 ), roomSky, smoothstep( ${ROOM_FROM}, ${ROOM_WHOLE}, inRoom ) );
  }
`

/** v54: the sky's share of each channel of a light that owes this share of its brightness to it. */
const skyShare = wgsl`
  fn ddgi_skyShare( share: f32 ) -> vec3f {
    let sky = share * vec3f( ${SKY_BESIDE_SUN.join(', ')} );
    return sky / ( sky + vec3f( 1.0 - share ) );
  }
`

/** v54: a light whose fourth number is how bright the sky's part of it is, with that part taken `times` as strong. */
const withSky = wgsl`
  fn ddgi_withSky( light: vec4f, times: vec3f ) -> vec4f {
    let open = light.xyz * ${skyShare}( clamp( light.w / max( dot( light.xyz, ${LUMINANCE} ), 1e-8 ), 0.0, 1.0 ) );
    let before = max( dot( open, ${LUMINANCE} ), 1e-8 );
    return vec4f( light.xyz + open * ( times - 1.0 ), light.w * dot( open * times, ${LUMINANCE} ) / before );
  }
`

/**
 * v54: what a point takes of the probes round it, under a sky `sky` times the map's: `all` of their light, `rooms` the
 * part of it from probes in a room. Those keep theirs under a room's sky and the others under the map's, so in a room,
 * and out of doors, the light stays as it is; only what comes from the other side is taken under the point's own sky.
 */
export const underSky = wgsl`
  fn ddgi_underSky( all: vec4f, rooms: vec4f, sky: vec3f, roomSky: vec3f ) -> vec4f {
    return ${withSky}( rooms, sky / roomSky ) + ${withSky}( all - rooms, sky );
  }
`

/**
 * The volume's irradiance (as stored: cosine-weighted mean radiance) at a point, as DDGIVolume's light node does it. v54:
 * under a sky `sky` times the map's, whatever the probes there take: to a room's probe the lawn is lit by the sky of its
 * own window. The fourth number is the brightness of the part that began as the sky's.
 */
function volumeIrradianceFn(irradiance: Node, dist: ReturnType<typeof mapReader>) {
  const irr = mapReader('Irradiance', irradiance, IRRADIANCE_TEXELS, IRR_TILE, IRRADIANCE_SIZE.width)
  return wgsl`
    fn ddgi_volumeIrradiance( p: vec3f, n: vec3f, toViewer: vec3f, origin: vec3f, spacing: vec3f, countsF: vec3f, roomSky: vec3f, sky: vec3f ) -> vec4f {
      let minSpacing = min( spacing.x, min( spacing.y, spacing.z ) );
      let biased = p + ( n * 0.2 + toViewer * 0.8 ) * ( 0.75 * minSpacing * ${SELF_SHADOW_BIAS} );
      let last = countsF - vec3f( 1.0 );
      let rel = ( biased - origin ) / spacing;
      let base = clamp( floor( rel ), vec3f( 0.0 ), last );
      let alpha = clamp( rel - base, vec3f( 0.0 ), vec3f( 1.0 ) );
      let counts = vec3u( countsF );
      var sum = vec4f( 0.0 );
      var rooms = vec4f( 0.0 );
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
        let moments = ${dist.sample}( probe, fromProbe / max( distance, 1e-5 ) ).xyz;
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
        let light = weight * ${irr.sample}( probe, n );
        sum += light;
        rooms += moments.z * light;
        total += weight;
      }
      return ${underSky}( sum, rooms, sky, roomSky ) / max( total, 1e-6 );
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
  /** two entries per lamp (see lampBuffer) */
  lamps: StorageBufferAttribute
}

/**
 * The lamps the hits are lit by, two vec4 each: the position and the light's distance (0: no cut-off), then the colour
 * times the intensity and the decay; as three's PointLight lights a surface, so the bounce matches what v28 draws.
 */
export const lampBuffer = () => new StorageBufferAttribute(new Float32Array(MAX_LAMPS * 2 * 4), 4)

/**
 * One thread per ray: from its probe, along this frame's turn of its Fibonacci direction, to the first triangle. A hit
 * returns what leaves that point toward the probe (its base colour over pi times the sun and the lamps, each through
 * a shadow ray, plus its base colour times last frame's probe light there, v54: in the sky this probe takes, so a room
 * sees the lawn as bright as its own window's sky); a back face returns a short negative
 * distance (the probe is inside something); a miss returns the sky in that direction.
 */
/**
 * Which probe and which of its ray slots a thread of the trace works on: every probe's own baseRays first, the extra
 * slots (skipped by most probes) after them all. With each probe's slots side by side the card dealt its workgroups out
 * in turn, one to trace and three to skip, and half of it stood idle: an edit's 256 slots took 1.8 times as long as
 * the rays traced in them (v51, an RTX 3060).
 */
const raySlot = wgsl`
  fn ddgi_raySlot( index: u32, probes: u32, rayCount: u32, baseRays: u32 ) -> vec2u {
    let own = probes * baseRays;
    if ( index < own ) {
      return vec2u( index / baseRays, index % baseRays );
    }
    let extra = rayCount - baseRays;
    return vec2u( ( index - own ) / extra, baseRays + ( index - own ) % extra );
  }
`

/**
 * How many rays a probe traces this frame: rayCount inside fastMin..fastMax (during a fast window, when rayCount is several
 * times baseRays: what an edit changed, or round the camera), baseRays elsewhere. Extra rays only where the light changed keep the quick
 * blend from flickering there without paying for them over the whole house.
 */
const probeRays = wgsl`
  fn ddgi_probeRays( probe: u32, origin: vec3f, spacing: vec3f, countsF: vec3f, fastMin: vec3f, fastMax: vec3f, rayCount: u32, baseRays: u32 ) -> u32 {
    let counts = vec3u( countsF );
    let cell = vec3u( probe % counts.x, ( probe / counts.x ) % counts.y, probe / ( counts.x * counts.y ) );
    let at = origin + vec3f( cell ) * spacing;
    let inside = all( at >= fastMin ) && all( at <= fastMax );
    return select( baseRays, rayCount, inside );
  }
`

/**
 * The lamps' light at a surface point (irradiance: no albedo), each lamp through a shadow ray on `anyHit` (a BVH
 * any-hit, Ray -> bool): three's punctual light (PointLightNode with getDistanceAttenuation): colour times intensity,
 * over the distance to the decay, faded to nothing at the light's distance, times the cosine. `lampSource` holds two
 * vec4 a lamp as lampBuffer has them, indexable in WGSL (the probes' storage buffer; v35's traced glass passes a
 * uniform array). Its WGSL function is named ddgi_lampLight, so a shader holds one.
 */
export function lampLightFn(anyHit: unknown, lampSource: unknown): WgslCall {
  return wgsl`
    fn ddgi_lampLight( point: vec3f, normal: vec3f, lampCount: u32 ) -> vec3f {
      var light = vec3f( 0.0 );
      for ( var i = 0u; i < lampCount; i = i + 1u ) {
        let place = ${lampSource}[ 2u * i ];
        let colour = ${lampSource}[ 2u * i + 1u ];
        let toLamp = place.xyz - point;
        let d = length( toLamp );
        if ( d < 1e-4 || max( colour.x, max( colour.y, colour.z ) ) <= 0.0 ) {
          continue;
        }
        let l = toLamp / d;
        let nl = dot( normal, l );
        if ( nl <= 0.0 ) {
          continue;
        }
        var falloff = 1.0 / max( pow( d, colour.w ), 0.01 );
        if ( place.w > 0.0 ) {
          let edge = clamp( 1.0 - pow( d / place.w, 4.0 ), 0.0, 1.0 );
          falloff = falloff * edge * edge;
        }
        // A lamp too faint here to matter (beyond its distance, or nearly) costs no shadow ray.
        if ( falloff * nl * max( colour.x, max( colour.y, colour.z ) ) < ${LAMP_FLOOR} ) {
          continue;
        }
        let reach = d - ${LAMP_CLEARANCE};
        if ( reach > 0.02 && ${anyHit}( ${rayStruct}( point + normal * 0.02, l, reach ) ) ) {
          continue;
        }
        light += colour.xyz * ( nl * falloff );
      }
      return light;
    }
  `
}

export function traceKernel({ bvh, surfaces, maps, environment, uniforms: u, rays, lamps }: TraceInputs): { node: ComputeNode; sky: Node & { value: Texture } } {
  const surfaceBuffer = storage(surfaces, 'vec4', surfaces.count).toReadOnly()
  const lampData = storage(lamps, 'vec4', lamps.count).toReadOnly()
  const distances = distanceReader(readOnly(maps.distance))
  const volumeIrradiance = volumeIrradianceFn(readOnly(maps.irradiance), distances)
  const fns = bvh.fns as unknown as { raycastFirstHit: unknown; raycastAnyHit: unknown }
  const lampLight = lampLightFn(fns.raycastAnyHit, lampData)
  const trace = wgsl`
    fn ddgi_trace( probe: u32, direction: vec3f, origin: vec3f, spacing: vec3f, countsF: vec3f, toSun: vec3f, sunRadiance: vec3f, lampCount: u32, roomSky: vec3f ) -> vec4f {
      let counts = vec3u( countsF );
      let cell = vec3u( probe % counts.x, ( probe / counts.x ) % counts.y, probe / ( counts.x * counts.y ) );
      let start = origin + vec3f( cell ) * spacing;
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
      var direct = vec3f( 0.0 );
      let facing = dot( normal, toSun );
      if ( facing > 0.0 && max( sunRadiance.x, max( sunRadiance.y, sunRadiance.z ) ) > 0.0 ) {
        if ( !${fns.raycastAnyHit}( ${rayStruct}( point + normal * 0.02, toSun, 0.0 ) ) ) {
          direct = sunRadiance * facing;
        }
      }
      direct += ${lampLight}( point, normal, lampCount );
      let sky = ${skyFor}( ${distances.fetch}( probe, vec2u( 1u ) ).z, roomSky );
      let bounce = ${volumeIrradiance}( point, normal, -direction, origin, spacing, countsF, roomSky, sky );
      let light = surface.xyz * ( direct / 3.141592653589793 + bounce.xyz );
      let share = clamp( bounce.w / max( dot( bounce.xyz, ${LUMINANCE} ), 1e-8 ), 0.0, 1.0 );
      let open = dot( surface.xyz * bounce.xyz * ${skyShare}( share ), ${LUMINANCE} );
      let fromSky = clamp( open / max( dot( light, ${LUMINANCE} ), 1e-8 ), 0.0, 1.0 );
      return vec4f( light, ${packHit}( hit.dist, fromSky ) );
    }
  `
  // The sky node is made here, outside the kernel's function (which runs only when the kernel is built), so the
  // system can point it at each new environment map.
  // One thread per ray slot: the buffer holds rayCount slots a probe, and a probe outside the edited region uses only
  // its first baseRays (its directions spread over the sphere for that count).
  const probes = u.probeCounts.x.mul(u.probeCounts.y).mul(u.probeCounts.z).toUint()
  const thread = raySlot({ index: instanceIndex, probes, rayCount: u.rayCount, baseRays: u.baseRays }) as unknown as Node<'uvec2'>
  const probe = thread.x
  const slot = thread.y
  const count = probeRays({
    probe,
    origin: u.probeOrigin,
    spacing: u.probeSpacing,
    countsF: u.probeCounts,
    fastMin: u.fastMin,
    fastMax: u.fastMax,
    rayCount: u.rayCount,
    baseRays: u.baseRays,
  })
  const direction = rayDirection({ ray: slot, rayCount: count, rotation: u.rotation })
  const sky = cubeTexture(environment as CubeTexture, u.environmentRotation.mul(direction), u.skyLevel)
  const rayBuffer = readWrite(rays)
  const node = Fn(() => {
    If(slot.lessThan(count as unknown as Node<'uint'>), () => {
      const hit = trace({
        probe,
        direction,
        origin: u.probeOrigin,
        spacing: u.probeSpacing,
        countsF: u.probeCounts,
        toSun: u.toSun,
        sunRadiance: u.sunRadiance,
        lampCount: u.lampCount,
        roomSky: u.rayRoomSky,
      }).toVar()
      const seen = sky.rgb.mul(u.raySkyIntensity)
      rayBuffer.element(probe.mul(u.rayCount).add(slot)).assign(select(hit.w.greaterThan(MISS / 10), vec4(seen, hit.w), hit))
    })
  })().compute(1, WORKGROUP)
  return { node, sky: sky as unknown as Node & { value: Texture } }
}

/**
 * Both maps of every probe from this frame's rays, one workgroup per probe (see BLEND_GROUP):
 * 1. each thread reads one ray (its light, its distance and the sky's part of it) and works out its direction, into the
 *    workgroup's memory;
 * 2. each thread blends one distance texel (the mean distance and mean square, gathered tightly) over all the rays,
 *    and a quarter of the rays for one irradiance texel (the cosine-weighted mean of their light);
 * 3. the first 64 threads add up their irradiance texel's four quarters and blend it.
 * A probe inside the region an edit changed (fastMin..fastMax) blends with fastHysteresis, the rest with hysteresis.
 * v54: the sky's own light is taken roomSky times by a probe in a room (ddgi_skyFor), so a room has Walk's sky and the
 * lawn beside it the outdoors'. Which probes are, the house's plan says (maps.rooms); it is passed on with the distances,
 * as their third number, to all who read the probes.
 */
export function blendKernel(maps: ProbeMaps, rays: StorageBufferAttribute, u: VolumeUniforms): ComputeNode {
  const irradiance = readWrite(maps.irradiance)
  const distance = readWrite(maps.distance)
  const rooms = storage(maps.rooms, 'float', maps.rooms.count).toReadOnly()
  const rayBuffer = readOnly(rays)
  const light = workgroupArray('vec4', MAX_RAYS)
  const directions = workgroupArray('vec4', MAX_RAYS)
  const quarters = workgroupArray('vec4', BLEND_GROUP)
  const skyQuarters = workgroupArray('float', BLEND_GROUP)
  const passed = workgroupArray('uint', 1).toAtomic()
  const irradianceSlot = slotFn('Irradiance', IRRADIANCE_TEXELS, IRR_TILE, IRRADIANCE_SIZE.width)
  const distanceSlot = slotFn('Distance', DISTANCE_TEXELS, DIST_TILE, DISTANCE_SIZE.width)
  const QUARTERS = BLEND_GROUP / (IRRADIANCE_TEXELS * IRRADIANCE_TEXELS)

  const load = wgsl`
    fn ddgi_loadRays( index: u32, stride: u32, rayCount: u32, rotation: mat3x3f ) -> f32 {
      let probe = index / ${BLEND_GROUP}u;
      let local = index % ${BLEND_GROUP}u;
      if ( local < rayCount ) {
        let ray = ${rayBuffer}[ probe * stride + local ];
        let hit = ${unpackHit}( ray.w );
        let direction = ${rayDirection}( local, rayCount, rotation );
        // Under the horizon a missed ray meets the map's lawn, which is the same for a room and the outdoors.
        let lawn = hit.x > ${MISS / 10} && direction.y < 0.0;
        ${light}[ local ] = vec4f( ray.xyz, hit.x );
        ${directions}[ local ] = vec4f( direction, select( hit.y, 0.0, lawn ) );
      }
      return 0.0;
    }
  `
  // The hysteresis of this thread's probe: the fast one inside the edited region, a quick one where a surface passed it
  // (mark, see ddgi_passedBy).
  const probeHysteresis = wgsl`
    fn ddgi_probeHysteresis( probe: u32, origin: vec3f, spacing: vec3f, countsF: vec3f, hysteresis: f32, movedHysteresis: f32, fastHysteresis: f32, fastMin: vec3f, fastMax: vec3f, mark: f32 ) -> f32 {
      let counts = vec3u( countsF );
      let cell = vec3u( probe % counts.x, ( probe / counts.x ) % counts.y, probe / ( counts.x * counts.y ) );
      let at = origin + vec3f( cell ) * spacing;
      let inside = all( at >= fastMin ) && all( at <= fastMax );
      return select( select( hysteresis, movedHysteresis, mark > 1.5 ), fastHysteresis, inside );
    }
  `
  // The probes keep their light when the grid moves a little, but not one that came out of a slab or went through a
  // wall: what it holds is from the other side. Such a surface, whatever its slope, was no further from the probe along
  // its own normal than the probe moved along that: so each thread asks it of its own direction. Two and a half times the
  // move, as a texel is the mean of a cone and 1/256 m is the finest a ray's distance is kept. One whose room changed
  // with the move (rooms) holds the other's sky, and counts too.
  // Asked once, of the map as it was before the move, for the quick blend writes over it: the answer is kept beside the
  // distances (2: passed, 1: not) for as long as movedKeep says.
  const passedBy = wgsl`
    fn ddgi_passedBy( index: u32, countsF: vec3f, moved: vec3f, movedLast: vec3f, now: f32, inRoom: f32 ) -> f32 {
      if ( now < 0.5 ) {
        return 0.0;
      }
      let n = ${DISTANCE_TEXELS}u;
      let local = index % ${BLEND_GROUP}u;
      let probe = index / ${BLEND_GROUP}u;
      let counts = vec3u( countsF );
      let cell = vec3u( probe % counts.x, ( probe / counts.x ) % counts.y, probe / ( counts.x * counts.y ) );
      let way = mix( moved, movedLast, vec3f( cell ) / max( countsF - vec3f( 1.0 ), vec3f( 1.0 ) ) );
      let toward = ${octDecode}( ( vec2f( vec2u( local % n, local / n ) ) + 0.5 ) / f32( n ) * 2.0 - 1.0 );
      let before = ${distance}[ ${distanceSlot}( probe, local ) ];
      if ( before.x < 2.5 * dot( abs( toward ), way ) || before.z != inRoom ) {
        atomicStore( &${passed}[ 0 ], 1u );
      }
      return 0.0;
    }
  `
  const markOf = wgsl`
    fn ddgi_mark( index: u32, keep: f32 ) -> f32 {
      let before = ${distance}[ ${distanceSlot}( index / ${BLEND_GROUP}u, index % ${BLEND_GROUP}u ) ].w;
      return select( 1.0, 2.0, atomicLoad( &${passed}[ 0 ] ) > 0u || ( keep > 0.5 && before > 1.5 ) );
    }
  `
  // A texel that holds a non-finite value is written afresh (with this frame's value, or nothing if no ray reached it):
  // the blend would keep it there for ever, and so would a frame where no ray reached it.
  const settle = wgsl`
    fn ddgi_settle( previous: vec4f, fresh: vec4f, reached: bool, h: f32 ) -> vec4f {
      if ( !${finite4}( previous ) ) {
        return select( vec4f( 0.0 ), fresh, reached );
      }
      if ( !reached ) {
        return previous;
      }
      return mix( fresh, previous, h );
    }
  `
  const blendDistance = wgsl`
    fn ddgi_blendDistance( index: u32, rayCount: u32, h: f32, maxDistance: f32, inRoom: f32, mark: f32 ) -> vec4f {
      let n = ${DISTANCE_TEXELS}u;
      let local = index % ${BLEND_GROUP}u;
      let texel = vec2u( local % n, local / n );
      let texelDirection = ${octDecode}( ( vec2f( texel ) + 0.5 ) / f32( n ) * 2.0 - 1.0 );
      var sum = vec2f( 0.0 );
      var total = 0.0;
      for ( var r = 0u; r < rayCount; r = r + 1u ) {
        let ray = ${light}[ r ];
        let c = max( 0.0, dot( texelDirection, ${directions}[ r ].xyz ) );
        if ( c <= 0.0 || !${finite4}( vec4f( ray.w ) ) ) {
          continue;
        }
        // c to the DISTANCE_EXPONENT, by squaring (pow is two transcendentals per ray and texel)
        ${powerBySquaring('c', DISTANCE_EXPONENT, 'weight')}
        let d = min( abs( ray.w ), maxDistance );
        sum += weight * vec2f( d, d * d );
        total += weight;
      }
      let previous = ${distance}[ ${distanceSlot}( index / ${BLEND_GROUP}u, local ) ];
      let reached = total > 1e-4;
      let next = ${settle}( vec4f( previous.xy, 0.0, 1.0 ), vec4f( sum / max( total, 1e-8 ), 0.0, 1.0 ), reached, h );
      return vec4f( next.xy, inRoom, mark );
    }
  `
  const quarterIrradiance = wgsl`
    fn ddgi_quarterIrradiance( index: u32, rayCount: u32, sky: vec3f ) -> f32 {
      let n = ${IRRADIANCE_TEXELS}u;
      let local = index % ${BLEND_GROUP}u;
      let texelIndex = local % ( n * n );
      let quarter = local / ( n * n );
      let texel = vec2u( texelIndex % n, texelIndex / n );
      let texelDirection = ${octDecode}( ( vec2f( texel ) + 0.5 ) / f32( n ) * 2.0 - 1.0 );
      var sum = vec3f( 0.0 );
      var total = 0.0;
      var fromSky = 0.0;
      for ( var r = quarter; r < rayCount; r = r + ${QUARTERS}u ) {
        let ray = ${light}[ r ];
        if ( ray.w < 0.0 || !${finite4}( ray ) ) {
          continue;
        }
        let weight = max( 0.0, dot( texelDirection, ${directions}[ r ].xyz ) );
        let light = weight * ray.xyz * select( vec3f( 1.0 ), sky, ray.w > ${MISS / 10} && ${directions}[ r ].w > 0.0 );
        sum += light;
        fromSky += dot( light, ${LUMINANCE} ) * ${directions}[ r ].w;
        total += weight;
      }
      ${quarters}[ local ] = vec4f( sum, total );
      ${skyQuarters}[ local ] = fromSky;
      return 0.0;
    }
  `
  const blendIrradiance = wgsl`
    fn ddgi_blendIrradiance( index: u32, h: f32 ) -> vec4f {
      let n = ${IRRADIANCE_TEXELS}u;
      let local = index % ${BLEND_GROUP}u;
      var summed = vec4f( 0.0 );
      var fromSky = 0.0;
      for ( var q = 0u; q < ${QUARTERS}u; q = q + 1u ) {
        summed += ${quarters}[ local + q * n * n ];
        fromSky += ${skyQuarters}[ local + q * n * n ];
      }
      let previous = ${irradiance}[ ${irradianceSlot}( index / ${BLEND_GROUP}u, local ) ];
      let reached = summed.w > 1e-4;
      return ${settle}( previous, vec4f( summed.xyz, fromSky ) / max( summed.w, 1e-8 ), reached, h );
    }
  `
  return Fn(() => {
    const probe = instanceIndex.div(BLEND_GROUP)
    const local = instanceIndex.mod(BLEND_GROUP)
    // These write workgroup memory and return nothing of use: a call whose value is kept in a variable is what
    // makes three write it out (a void call put on the stack is dropped from the shader).
    const count = probeRays({
      probe,
      origin: u.probeOrigin,
      spacing: u.probeSpacing,
      countsF: u.probeCounts,
      fastMin: u.fastMin,
      fastMax: u.fastMax,
      rayCount: u.rayCount,
      baseRays: u.baseRays,
    }).toVar()
    load({ index: instanceIndex, stride: u.rayCount, rayCount: count, rotation: u.rotation }).toVar()
    const inRoom = rooms.element(probe)
    passedBy({ index: instanceIndex, countsF: u.probeCounts, moved: u.moved, movedLast: u.movedLast, now: u.movedNow, inRoom }).toVar()
    workgroupBarrier()
    const mark = markOf({ index: instanceIndex, keep: u.movedKeep }).toVar()
    const h = probeHysteresis({
      probe,
      origin: u.probeOrigin,
      spacing: u.probeSpacing,
      countsF: u.probeCounts,
      hysteresis: u.hysteresis,
      movedHysteresis: u.movedHysteresis,
      fastHysteresis: u.fastHysteresis,
      fastMin: u.fastMin,
      fastMax: u.fastMax,
      mark,
    }).toVar()
    distance
      .element(distanceSlot({ probe, texel: local }))
      .assign(blendDistance({ index: instanceIndex, rayCount: count, h, maxDistance: u.maxDistance, inRoom, mark }))
    quarterIrradiance({ index: instanceIndex, rayCount: count, sky: skyFor({ inRoom, roomSky: u.rayRoomSky }) }).toVar()
    workgroupBarrier()
    If(local.lessThan(IRRADIANCE_TEXELS * IRRADIANCE_TEXELS), () => {
      irradiance.element(irradianceSlot({ probe, texel: local })).assign(blendIrradiance({ index: instanceIndex, h }))
    })
  })().compute(1, [BLEND_GROUP])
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

/** Where one interior texel of one probe's map (texel: its index in the map, row by row) sits in the atlas-shaped buffer. */
function slotFn(name: string, texels: number, tile: number, width: number) {
  return wgsl`
    fn ddgi_slot${name}( probe: u32, texel: u32 ) -> u32 {
      let n = ${texels}u;
      let at = ${tileOrigin}( probe, ${tile}u ) + vec2u( texel % n, texel / n ) + vec2u( 1u );
      return at.y * ${width}u + at.x;
    }
  `
}

/** Threads each pass needs for this many probes and rays: the system sets them as each kernel's count every frame. */
export function passCounts(probes: number, rays: number) {
  const tileRows = Math.ceil(probes / ATLAS_COLUMNS)
  return {
    trace: probes * rays,
    blend: probes * BLEND_GROUP,
    copyIrradiance: IRRADIANCE_SIZE.width * tileRows * IRR_TILE,
    copyDistance: DISTANCE_SIZE.width * tileRows * DIST_TILE,
  }
}
