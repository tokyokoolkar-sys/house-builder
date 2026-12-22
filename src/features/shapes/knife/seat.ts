// The flat surface a prism lies on (SPEC v50 rule 7): the floor or roof it belongs to, or, for one on a room's floor or let
// go of by its host, whatever lies right under its face. Pure.
import type { FreeShape, HouseDoc, ShapeHost } from '../../../core/types'
import { levelBase } from '../../../core/levels'
import { FLOOR_Y } from '../../../core/constants'
import { flatMiddle, planOutline } from '../flat'
import { fullDepth } from '../push'
import { outlineWithin, within } from './inside'
import { hostSurface, hostSurfaces, roomSurfaces, type FlatSurface } from './surfaces'

/** Placed points are rounded to a tenth of a millimetre, a floor's and an outline's each on their own, metres. */
export const SEAT_SLACK = 2e-3
/** a floor's top moves this much as rooms and floors come and go under it, metres */
const LEVEL_SLACK = FLOOR_Y + 1e-3

const heightOf = (doc: HouseDoc, shape: FreeShape): number => levelBase(doc, shape.levelId) + shape.lift

/** Whether the shape's outline lies on the surface, and a cut has something to cut there. */
export const fitsOn = (surface: FlatSurface, shape: FreeShape, slack = SEAT_SLACK): boolean =>
  !(surface.into === 'none' && shape.mode === 'cut') && outlineWithin(surface.ring, planOutline(shape), slack)

/** What a flat prism's face lies on, whole or in part; null for one in the air. */
export function surfaceUnder(doc: HouseDoc, shape: FreeShape): FlatSurface | null {
  if (shape.host) return hostSurface(doc, shape.host)
  const [y, middle] = [heightOf(doc, shape), flatMiddle(shape)]
  const all = [...hostSurfaces(doc, shape.levelId), ...roomSurfaces(doc, shape.levelId)]
  return all.find((surface) => Math.abs(surface.y - y) <= LEVEL_SLACK && within(surface.ring, middle)) ?? null
}

const tidy = (metres: number) => Math.round(metres * 1e9) / 1e9 + 0

/**
 * The shape standing on the surface where it is on the plan. One that went right through what it stood on (`was`) goes
 * right through this; a cut goes no deeper than that.
 */
export function seated(doc: HouseDoc, shape: FreeShape, surface: FlatSurface, was: FlatSurface['into'] = false): FreeShape {
  const next: FreeShape = { ...shape, levelId: surface.levelId, lift: tidy(surface.y - levelBase(doc, surface.levelId)) }
  if (surface.on === 'room') delete next.host
  else next.host = { kind: surface.on, id: surface.id } satisfies ShapeHost
  if (shape.mode === 'cut' && typeof surface.into === 'number') {
    const full = fullDepth(surface.into)
    const through = typeof was === 'number' && shape.size.z >= fullDepth(was) - 1e-6
    const depth = through ? full : Math.min(shape.size.z, full)
    if (depth !== shape.size.z) next.size = { ...shape.size, z: depth }
  }
  return next
}

/**
 * The surface of its level a shape set down where it is would stand on: of the floors its whole outline fits, the highest,
 * which hides the others there; of that and the flat roofs over it, the nearest in height. Null for none.
 */
export function seatFor(doc: HouseDoc, shape: FreeShape): FlatSurface | null {
  const y = heightOf(doc, shape)
  const fitting = [...hostSurfaces(doc, shape.levelId), ...roomSurfaces(doc, shape.levelId)].filter((surface) => fitsOn(surface, shape))
  const floors = fitting.filter(({ on }) => on !== 'roof').sort((a, b) => b.y - a.y)
  const seats = [...floors.slice(0, 1), ...fitting.filter(({ on }) => on === 'roof')]
  return seats.sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0] ?? null
}
