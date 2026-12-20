// The ceiling under a pitched roof and its beams (SPEC v17 rules 5-6): which roofs take them, the rooms a flat
// ceiling covers, and the roof with either one changed. Pure.
import { hasLevelAbove } from '../../core/levels'
import { pointInPolygon } from '../../core/geometry'
import type { HouseDoc, RoofShape, RoofStyle, TrimFinish, Vec2 } from '../../core/types'
import { BEAM_SIZE_DEFAULT, BEAM_SPACING_DEFAULT } from '../../core/constants'
import type { Room } from '../walls'
import { roomsFor } from '../walls/useRooms'
import { floorOutline } from '../floors/floorOutline'
import { hasSmooth } from './smoothPoints'

/** Every pitched style has a ceiling choice; a flat roof is its own ceiling. */
export const CEILING_STYLES: readonly RoofStyle[] = ['gable', 'hip', 'shed', 'butterfly', 'cone', 'mansard']
/** Beams come only with an open ceiling on these (SPEC v17 rule 6). */
export const BEAM_STYLES: readonly RoofStyle[] = ['gable', 'shed', 'butterfly']

/** A flat ceiling hangs this far under the walls' top, so it does not fight the wall's own top (as RoomCeiling does). */
export const ROOF_CEILING_DROP = 0.004

/** The timber a new set of beams takes. */
export const BEAM_FINISH_DEFAULT: TrimFinish = { kind: 'wood', color: 'sand' }

/** The roof with its ceiling flat or open (open is the key left out, as a save does). */
export function withCeiling(roof: RoofShape, flat: boolean): RoofShape {
  const next = { ...roof }
  if (flat) next.ceiling = 'flat'
  else delete next.ceiling
  return next
}

/** The roof with its beams set, or none (the key left out). */
export function withBeams(roof: RoofShape, beams: RoofShape['beams'] | undefined): RoofShape {
  const next = { ...roof }
  if (beams) next.beams = beams
  else delete next.beams
  return next
}

/** A fresh set of beams with the defaults. */
export function defaultBeams(): NonNullable<RoofShape['beams']> {
  return { spacing: BEAM_SPACING_DEFAULT, size: BEAM_SIZE_DEFAULT, finish: { ...BEAM_FINISH_DEFAULT } }
}

/**
 * The rooms of the roof's own level that a flat ceiling covers: those whose whole outline lies inside the roof's
 * outline on the plan. None when the ceiling is open, or when a level stands on the roof's level (its ceilings
 * already give one, so none is drawn twice).
 */
export function flatCeilingRooms(doc: HouseDoc, roof: RoofShape): Room[] {
  if (roof.ceiling !== 'flat' || hasLevelAbove(doc, roof.levelId)) return []
  // v46: a flat roof with Smooth points by its drawn curve.
  const outline = roof.style === 'flat' && hasSmooth(roof.smooth) ? floorOutline(roof) : roof.nodes
  return roomsFor(doc, roof.levelId).filter((room) => roomInside(room.polygon, outline))
}

/**
 * Every corner and every edge's middle of the room is inside the outline or on its boundary (a room drawn on the roof's
 * own walls touches it), so a room bridging an edge is not.
 */
export function roomInside(room: readonly Vec2[], outline: readonly Vec2[]): boolean {
  const inside = (p: Vec2) => pointInPolygon(p, outline) || onBoundary(p, outline)
  return room.every((p, i) => {
    const q = room[(i + 1) % room.length]
    return inside(p) && inside({ x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 })
  })
}

const EDGE_EPS = 1e-6

function onBoundary(p: Vec2, polygon: readonly Vec2[]): boolean {
  return polygon.some((a, i) => {
    const b = polygon[(i + 1) % polygon.length]
    const d = { x: b.x - a.x, z: b.z - a.z }
    const len2 = d.x * d.x + d.z * d.z
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * d.x + (p.z - a.z) * d.z) / len2))
    return Math.hypot(p.x - (a.x + d.x * t), p.z - (a.z + d.z * t)) < EDGE_EPS
  })
}
