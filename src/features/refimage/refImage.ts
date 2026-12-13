// v22 (SPEC v22 22c, I1-I2): the reference image's pure rules: its size, its first placement, its scale and its key.
// Nothing here touches the browser or the store, so the tests run in node.
import type { Vec2 } from '../../core/types'

export interface Placement {
  /** where the image's centre lies on the plan, metres */
  x: number
  z: number
  /** turned about the vertical axis, degrees */
  turn: number
  /** metres along one image pixel */
  metresPerPixel: number
  /** 0.1 to 1 */
  opacity: number
  /** a locked image cannot be moved, turned or rescaled; its opacity and hide stay as they are */
  locked: boolean
  hidden: boolean
}

/** A picture's longer side is kept at most this many pixels (I2). */
export const MAX_SIDE = 4096
/** A new picture's longer side is this many metres until it is scaled. */
export const DEFAULT_LONG_SIDE_M = 20
export const DEFAULT_OPACITY = 0.5
export const MIN_OPACITY = 0.1
/** Two clicks closer than this cannot give a scale. */
export const MIN_SCALE_SPAN_M = 0.01
const ACCEPTED_TYPES = ['image/png', 'image/jpeg']

const isNum = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

/** Only PNG and JPEG pictures are taken (I1). */
export const isAcceptedType = (type: string): boolean => ACCEPTED_TYPES.includes(type)

/** The size a picture is kept at: its longer side at most `max` pixels, the other side by the same factor. */
export function fitSize(width: number, height: number, max = MAX_SIDE): { width: number; height: number } {
  const long = Math.max(width, height)
  if (long <= max) return { width, height }
  const factor = max / long
  return { width: Math.max(1, Math.round(width * factor)), height: Math.max(1, Math.round(height * factor)) }
}

/** A new picture: centred on the origin, its longer side DEFAULT_LONG_SIDE_M metres, shown at half strength. */
export function defaultPlacement(width: number, height: number): Placement {
  return {
    x: 0,
    z: 0,
    turn: 0,
    metresPerPixel: DEFAULT_LONG_SIDE_M / Math.max(width, height, 1),
    opacity: DEFAULT_OPACITY,
    locked: false,
    hidden: false,
  }
}

export const clampOpacity = (value: number): number => Math.min(1, Math.max(MIN_OPACITY, value))

/**
 * The part of a change that may be applied. Lock, hide and opacity always may; position, turn and scale only while the
 * picture is not locked. Bad numbers are dropped, never stored.
 */
export function placementPatch(current: Placement, patch: Partial<Placement>): Partial<Placement> {
  const out: Partial<Placement> = {}
  if (typeof patch.locked === 'boolean') out.locked = patch.locked
  if (typeof patch.hidden === 'boolean') out.hidden = patch.hidden
  if (isNum(patch.opacity)) out.opacity = clampOpacity(patch.opacity)
  if (current.locked) return out
  if (isNum(patch.x)) out.x = patch.x
  if (isNum(patch.z)) out.z = patch.z
  if (isNum(patch.turn)) out.turn = patch.turn
  if (isNum(patch.metresPerPixel) && patch.metresPerPixel > 0) out.metresPerPixel = patch.metresPerPixel
  return out
}

/**
 * The placement once the picture is scaled so that the two clicked points, a and b, are `realMetres` apart. The scale
 * grows or shrinks about the midpoint of the two clicks, which stays where it was. Null when the distance is not above 0
 * or the clicks are too close to measure.
 */
export function rescale(placement: Placement, a: Vec2, b: Vec2, realMetres: number): Placement | null {
  if (!isNum(realMetres) || realMetres <= 0) return null
  const span = Math.hypot(b.x - a.x, b.z - a.z)
  if (!(span >= MIN_SCALE_SPAN_M)) return null
  const factor = realMetres / span
  const mx = (a.x + b.x) / 2
  const mz = (a.z + b.z) / 2
  return {
    ...placement,
    metresPerPixel: placement.metresPerPixel * factor,
    x: mx + factor * (placement.x - mx),
    z: mz + factor * (placement.z - mz),
  }
}

/** The key a level's picture is stored under: project and level (I2). A project id has no colon, so one prefix finds a project's keys. */
export const imageKey = (projectId: string, levelId: string): string => `${projectId}:${levelId}`
