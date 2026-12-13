import { Spherical, Vector3 } from 'three'
import { LOT_DEFAULT } from '../core/constants'
import { lotSpan } from '../core/lot'
import { extentSpan, hasContext, viewExtent, type HasExtent } from './viewExtent'

const DEG = Math.PI / 180

export const MIN_DISTANCE = 6
export const MAX_DISTANCE = 60

/** v19: the farthest the orbit camera may stand, for this lot: MAX_DISTANCE on the 24 m lot or smaller, growing with a larger one. */
export const maxDistance = (doc: HasExtent): number =>
  hasContext(doc) ? Math.min(STREET_MAX_DISTANCE, (MAX_DISTANCE * extentSpan(doc)) / LOT_DEFAULT) : MAX_DISTANCE * Math.max(1, lotSpan(doc) / LOT_DEFAULT)
/**
 * v23 (SPEC v23 S3): in a street the orbit backs off as far as the extent needs, but never past this: today's sum on a
 * 120 m extent would put the camera at 300 m, past the 250 m far plane.
 */
export const STREET_MAX_DISTANCE = 180

/** The perspective camera's far plane, metres, for a lot standing alone (as it has always been). */
export const FAR = 250
/** what the street's far plane keeps beyond the farthest corner, metres */
const FAR_MARGIN = 20

/**
 * v23: the perspective camera's far plane. In a street the orbit centre may sit on one corner of the extent with the
 * camera backed off as far as it may go, so the opposite corner is up to the extent's diagonal beyond the centre: the
 * far plane reaches that, and a margin. A lot standing alone keeps FAR.
 */
export function streetFar(doc: HasExtent): number {
  if (!hasContext(doc)) return FAR
  const box = viewExtent(doc)
  const diagonal = Math.hypot(box.maxX - box.minX, box.maxZ - box.minZ)
  return Math.max(FAR, maxDistance(doc) + diagonal + FAR_MARGIN)
}
export const MIN_POLAR = 10 * DEG
export const MAX_POLAR = 80 * DEG
/** "0" for a view straight down; exactly 0 would lose the azimuth. */
export const TOP_POLAR = 1e-4

// Far enough to see the whole floating block, soil showing on two sides.
export const START_POSITION = new Vector3().setFromSpherical(new Spherical(54, 57 * DEG, 36 * DEG))
/** how long a glide from one view to another takes (mixViews) */
export const TRANSITION_SECONDS = 0.55

/** Where the camera is, relative to the point it orbits. */
export interface CameraView {
  radius: number
  polar: number
  azimuth: number
  target: Vector3
}

export function readView(position: Vector3, target: Vector3): CameraView {
  const s = new Spherical().setFromVector3(position.clone().sub(target))
  return { radius: s.radius, polar: s.phi, azimuth: s.theta, target: target.clone() }
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** t in [0, 1]; the azimuth turns the short way round. */
export function mixViews(from: CameraView, to: CameraView, t: number): CameraView {
  const turn = Math.atan2(Math.sin(to.azimuth - from.azimuth), Math.cos(to.azimuth - from.azimuth))
  return {
    radius: lerp(from.radius, to.radius, t),
    polar: lerp(from.polar, to.polar, t),
    azimuth: from.azimuth + turn * t,
    target: from.target.clone().lerp(to.target, t),
  }
}

export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

/** The view the app opens with: START_POSITION, orbiting the lot centre. */
export const START_VIEW: CameraView = readView(START_POSITION, new Vector3())
