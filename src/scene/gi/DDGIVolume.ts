// v29 DDGI (SPEC v29 rule 6): the probes applied to the house. `volumeIrradiance` samples the eight probes round a
// fragment, weighted as the paper does; the lit materials' environment node (ddgiEnvironment.ts) gives it to three as
// the environment's irradiance. Two textures for the whole volume.
// The maths matches ddgiKernels.ts's ddgi_volumeIrradiance and octahedral.ts; change them together.
import { abs, cameraPosition, float, floor, luminance, max, min, mix, normalWorld, PI, positionWorld, select, smoothstep, texture, vec2, vec3 } from 'three/tsl'
import { MathUtils } from 'three'
import type { Node, StorageTexture } from 'three/webgpu'
import { DISTANCE_SIZE, IRRADIANCE_SIZE, ROOM_FROM, ROOM_WHOLE, type ProbeMaps, type VolumeUniforms } from './ddgiKernels'
import { ATLAS_COLUMNS, DISTANCE_TEXELS, IRRADIANCE_TEXELS, SELF_SHADOW_BIAS } from './octahedral'

type V = Node<'vec3'>
type F = Node<'float'>

/**
 * The probe volume as the materials read it: its maps and uniforms, and a uuid the system marks the materials with
 * (see ddgiEnvironment's PROBE_MARK).
 */
export class DDGIVolume {
  readonly uuid = MathUtils.generateUUID()

  constructor(
    readonly maps: ProbeMaps,
    readonly volume: VolumeUniforms,
  ) {}
}

/** octahedral.ts's octEncode, in TSL */
function octEncode(v: V) {
  const l1 = max(abs(v.x).add(abs(v.y)).add(abs(v.z)), 1e-8)
  const r = v.xy.div(l1)
  const sign = vec2(select(r.x.greaterThanEqual(0), float(1), float(-1)), select(r.y.greaterThanEqual(0), float(1), float(-1)))
  const folded = vec2(1, 1).sub(abs(r.yx)).mul(sign)
  return select(v.z.greaterThanEqual(0), r, folded)
}

interface Atlas {
  map: StorageTexture
  texels: number
  size: { width: number; height: number }
}

/** One probe's map, sampled in a direction with the hardware filter (the border makes the seams blend). */
function sampleTile({ map, texels, size }: Atlas, probe: F, direction: V) {
  const tile = texels + 2
  const corner = vec2(probe.mod(float(ATLAS_COLUMNS)), floor(probe.div(ATLAS_COLUMNS))).mul(tile)
  const uv = corner.add(1).add(octEncode(direction).mul(0.5).add(0.5).mul(texels)).div(vec2(size.width, size.height))
  return texture(map, uv).level(float(0))
}

/**
 * The irradiance the volume gives a surface point with this normal, seen from toViewer (all world space). v54: what a
 * probe has from the sky, straight or bounced, is taken under the sky the point itself has, a room's or the outdoors'
 * (ddgi_skyFor): the wall round a window takes some light from the probes out of doors, and theirs is the weaker sky.
 */
export function volumeIrradiance(volume: DDGIVolume, point: V, normal: V, toViewer: V) {
  const { origin, spacing, counts, roomSky } = volume.volume
  const skyFor = (inRoom: F) => mix(vec3(1), roomSky, smoothstep(ROOM_FROM, ROOM_WHOLE, inRoom))
  const irradiance: Atlas = { map: volume.maps.irradianceTexture, texels: IRRADIANCE_TEXELS, size: IRRADIANCE_SIZE }
  const distances: Atlas = { map: volume.maps.distanceTexture, texels: DISTANCE_TEXELS, size: DISTANCE_SIZE }
  const minSpacing = min(spacing.x, min(spacing.y, spacing.z))
  // The paper's bias: off the surface toward the normal and the viewer, so a probe just behind it does not shadow it.
  const biased = point.add(normal.mul(0.2).add(toViewer.mul(0.8)).mul(minSpacing.mul(0.75 * SELF_SHADOW_BIAS))).toVar()
  const last = counts.sub(1)
  const rel = biased.sub(origin).div(spacing)
  const base = floor(rel).clamp(vec3(0), last).toVar()
  const alpha = rel.sub(base).clamp(0, 1).toVar()
  const sum = vec3(0).toVar()
  const skySum = vec3(0).toVar()
  const inRoom = float(0).toVar()
  const total = float(0).toVar()
  for (let i = 0; i < 8; i++) {
    const offset = vec3(i & 1, (i >> 1) & 1, (i >> 2) & 1)
    const cell = base.add(offset).min(last)
    const probe = cell.x.add(counts.x.mul(cell.y.add(counts.y.mul(cell.z))))
    const probePosition = origin.add(cell.mul(spacing))
    const toProbe = probePosition.sub(point)
    const toProbeLength = toProbe.length()
    const dirToProbe = select(toProbeLength.greaterThan(1e-5), toProbe.div(max(toProbeLength, 1e-5)), normal)
    const facing = dirToProbe.dot(normal).add(1).mul(0.5)
    const fromProbe = biased.sub(probePosition)
    const distance = fromProbe.length()
    const moments = sampleTile(distances, probe, fromProbe.div(max(distance, 1e-5)))
    const variance = abs(moments.x.mul(moments.x).sub(moments.y))
    const past = distance.sub(moments.x)
    const bound = variance.div(max(variance.add(past.mul(past)), 1e-8))
    const visibility = select(distance.greaterThan(moments.x), max(bound.mul(bound).mul(bound), 0), float(1))
    const weighed = max(facing.mul(facing).add(0.2).mul(max(visibility, 0.05)), 1e-6)
    const crushed = select(weighed.lessThan(0.2), weighed.mul(weighed).mul(weighed).div(0.04), weighed)
    const trilinear = max(mix(vec3(1).sub(alpha), alpha, offset), vec3(0.001))
    const weight = crushed.mul(trilinear.x).mul(trilinear.y).mul(trilinear.z)
    const light = sampleTile(irradiance, probe, normal)
    const fromSky = light.w.div(max(luminance(light.rgb), 1e-8)).clamp(0, 1)
    sum.addAssign(light.rgb.mul(weight).mul(fromSky.oneMinus()))
    skySum.addAssign(light.rgb.mul(weight).mul(fromSky).div(skyFor(moments.z)))
    inRoom.addAssign(moments.z.mul(weight))
    total.addAssign(weight)
  }
  // The maps keep the cosine-weighted mean radiance (irradiance over pi); three's indirect diffuse takes irradiance.
  const whole = max(total, 1e-6).toVar()
  return sum.add(skySum.mul(skyFor(inRoom.div(whole)))).div(whole).mul(PI)
}

/** The volume's irradiance at the fragment being shaded, seen from the camera. */
export function fragmentIrradiance(volume: DDGIVolume) {
  const toViewer = cameraPosition.sub(positionWorld).normalize()
  return volumeIrradiance(volume, positionWorld, normalWorld, toViewer)
}


/**
 * Past the probe box the eight probes round a point are the box's edge ones, which never saw that far: the visibility
 * test drops most of their light and the ground came out darker than with Bounced light Off, a lit square round the
 * house. The probes' share fades out over this many probe spacings past the box's sides and top.
 */
export const REACH_FADE = 0.5

/** How much of the probes' light a point takes: 1 in the probe box, 0 from REACH_FADE spacings past its sides or top. */
export function volumeReach(volume: DDGIVolume, point: V): F {
  const { origin, spacing, counts } = volume.volume
  const far = origin.add(counts.sub(1).mul(spacing))
  const sideways = max(max(origin.x.sub(point.x), point.x.sub(far.x)), max(origin.z.sub(point.z), point.z.sub(far.z)))
  const past = max(max(sideways, point.y.sub(far.y)), 0)
  return float(1).sub(smoothstep(0, min(spacing.x, spacing.z).mul(REACH_FADE), past))
}

/** The volume's reach at the fragment being shaded. */
export const fragmentReach = (volume: DDGIVolume) => volumeReach(volume, positionWorld)
