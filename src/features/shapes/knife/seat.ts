// The top a prism lies on (SPEC v50 rules 7, 11, 14): the floor or roof it belongs to, a pitched roof's slope under its
// middle, or, for one on a room's floor or let go of by its host, whatever lies right under its face. Pure.
import type { FreeShape, HouseDoc, ShapeHost } from '../../../core/types'
import { letGoOfHost } from '../../../core/carrier'
import { levelBase } from '../../../core/levels'
import { FLOOR_Y } from '../../../core/constants'
import { FLAT_PITCH, isFlat, isSloped, laidMiddle, leanOf, placeAbout, planOutline, usualLean } from '../flat'
import { fullDepth } from '../push'
import { wrapAngle } from '../rings'
import { ceilingStop } from './ceilingStop'
import { outlineWithin, within } from './inside'
import { hostSurface, hostSurfaces, roomSurfaces, slopeAxes, topAt, type FlatSurface } from './surfaces'

/** Placed points are rounded to a tenth of a millimetre, a floor's and an outline's each on their own, metres. */
export const SEAT_SLACK = 2e-3
/** a floor's top moves this much as rooms and floors come and go under it, metres */
const LEVEL_SLACK = FLOOR_Y + 1e-3

/** What a cut goes through, the way it goes in: square to a slope, or straight down. */
export const intoOf = ({ into, slope }: FlatSurface, shape: FreeShape): FlatSurface['into'] => (slope && leanOf(shape) === 'upright' ? slope.drop : into)

/**
 * Whether the shape's outline lies on the surface, and a cut has something to cut there. A cut square to a slope comes out
 * further up it than it went in, and must still be under the same slope there, not under the next one.
 */
export function fitsOn(surface: FlatSurface, shape: FreeShape, slack = SEAT_SLACK): boolean {
  const { slope, into } = surface
  if (into === 'none' && shape.mode === 'cut') return false
  const plan = planOutline(shape)
  if (!outlineWithin(surface, plan, slack)) return false
  if (!slope || shape.mode === 'solid' || leanOf(shape) === 'upright') return true
  const { out } = slopeAxes(slope)
  const depth = Math.min(shape.size.z, into as number)
  return outlineWithin(surface, plan.map((p) => ({ x: p.x - out.x * depth, z: p.z - out.z * depth })), slack)
}

/** What a shape's face lies on, whole or in part; null for one in the air. */
export function surfaceUnder(doc: HouseDoc, shape: FreeShape): FlatSurface | null {
  const middle = laidMiddle(shape)
  if (shape.host) return hostSurface(doc, shape.host, middle)
  if (!isFlat(shape)) return null
  const y = levelBase(doc, shape.levelId) + shape.lift
  const all = [...hostSurfaces(doc, shape.levelId), ...roomSurfaces(doc, shape.levelId)]
  return all.find((surface) => !surface.slope && Math.abs(surface.y - y) <= LEVEL_SLACK && within(surface, middle)) ?? null
}

const tidy = (metres: number) => Math.round(metres * 1e9) / 1e9 + 0

/**
 * The shape lying on the surface with its middle where it is on the plan: as high as that is, and tilted as a slope is.
 * On a slope it keeps the way it lies to the eave: `turned` is how far it was turned about its upright since it lay on one
 * (nothing for one that lies to this eave already); left out, it keeps the way it lies on the plan.
 */
function laidOn(shape: FreeShape, surface: FlatSurface, base: number, turned?: number): FreeShape {
  const { slope } = surface
  if (!slope && isFlat(shape)) return { ...shape, lift: tidy(surface.y - base) }
  const middle = laidMiddle(shape)
  const { yaw, roll } = shape.rotation
  let rotation = { yaw: wrapAngle(yaw + roll), pitch: FLAT_PITCH, roll: 0 }
  if (slope) {
    const eave = slopeAxes(slope)
    const off = wrapAngle(yaw - eave.yaw)
    const turn = isFlat(shape) || turned === undefined ? off : Math.abs(off) < 1e-6 ? 0 : turned
    rotation = { yaw: eave.yaw, pitch: FLAT_PITCH + eave.angle, roll: tidy(wrapAngle(roll + turn)) }
  }
  const { at, lift } = placeAbout({ rotation, size: shape.size }, { x: middle.x, y: topAt(surface, middle) - base, z: middle.z })
  return { ...shape, rotation, at: { x: tidy(at.x), z: tidy(at.z) }, lift: tidy(lift) }
}

/**
 * The shape standing on the surface where it is on the plan. A cut that goes right through what it is in goes right through
 * this, one that goes on through the ceiling below goes on through the one below this if there is one, and none goes
 * deeper than that.
 */
export function seated(doc: HouseDoc, shape: FreeShape, surface: FlatSurface, turned?: number): FreeShape {
  const next: FreeShape = { ...laidOn(shape, surface, levelBase(doc, surface.levelId), turned), levelId: surface.levelId }
  if (surface.on === 'room') letGoOfHost(next)
  else next.host = { kind: surface.on, id: surface.id } satisfies ShapeHost
  if (surface.on !== 'roof' || next.lean === usualLean(next)) delete next.lean
  const into = intoOf(surface, next)
  if (next.mode === 'cut' && typeof into === 'number') {
    const ceiling = next.through === 'ceiling' ? ceilingStop(doc, next, surface) : null
    const full = ceiling ?? fullDepth(into)
    if (next.through || next.size.z >= full - 1e-6) {
      if (next.host) next.through = ceiling === null ? 'slab' : 'ceiling'
      if (next.size.z !== full) next.size = { ...next.size, z: full }
    }
  }
  return next
}

/** The shape standing on the surface, or null where it does not fit. */
export function seatedIfFits(doc: HouseDoc, shape: FreeShape, surface: FlatSurface | null, turned?: number): FreeShape | null {
  if (!surface) return null
  const next = seated(doc, shape, surface, turned)
  return fitsOn(surface, next) ? next : null
}

/** Whether a shape on a roof's slope has room where it is, as it is; true for any other shape. */
export const hasRoom = (doc: HouseDoc, shape: FreeShape): boolean => !isSloped(shape) || seatedIfFits(doc, shape, hostSurface(doc, shape.host!, laidMiddle(shape))) !== null

/**
 * A shape set down where it is, standing on the top of its level there: of the floors its whole outline fits, the highest,
 * which hides the others there; of that and the roofs over it, the nearest in height. Null for none. A cut made in a roof
 * stands on a roof only (`roofsOnly`): the floor under it is a storey away.
 */
export function seatFor(doc: HouseDoc, shape: FreeShape, turned?: number, roofsOnly = false): FreeShape | null {
  const middle = laidMiddle(shape)
  const y = levelBase(doc, shape.levelId) + middle.y
  const all = roofsOnly ? hostSurfaces(doc, shape.levelId).filter(({ on }) => on === 'roof') : [...hostSurfaces(doc, shape.levelId), ...roomSurfaces(doc, shape.levelId)]
  const fitting = all.flatMap((surface) => {
    const next = seatedIfFits(doc, shape, surface, turned)
    return next ? [{ on: surface.on, y: topAt(surface, middle), next }] : []
  })
  const floors = fitting.filter(({ on }) => on !== 'roof').sort((a, b) => b.y - a.y)
  const seats = [...floors.slice(0, 1), ...fitting.filter(({ on }) => on === 'roof')]
  return seats.sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0]?.next ?? null
}
