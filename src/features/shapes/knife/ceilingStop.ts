// The second stop of a cut in a roof's slope (SPEC v50 rule 13): on through the flat ceiling under that roof. Pure.
import { pointInPolygon } from '../../../core/geometry'
import { levelBase, levelTop } from '../../../core/levels'
import type { FreeShape, HouseDoc } from '../../../core/types'
import { roomWalls } from '../../floors/slab'
import { roomsFor } from '../../walls/useRooms'
import { flatCeilingRooms, ROOF_CEILING_DROP } from '../../roofs/roofCeiling'
import { faceRing } from '../../rooms/roomArea'
import type { Room } from '../../walls/rooms'
import { axesOf, laidOutline, leanOf } from '../flat'
import { outlineWithin, within } from './inside'
import { hostTops, topAt, type FlatSurface } from './surfaces'

/** a cut through a ceiling ends this far under it, so the hole opens cleanly, metres */
const PAST = 0.02
/** the way down is looked at this many times: a slope it would meet on the way is metres across */
const LOOKS = 8

/**
 * How far a cut in this slope goes, from its highest corner, to end just under the ceiling; null when there is none under
 * it, when its end would not lie wholly in one room's ceiling, or when it would meet another of the roof's slopes first.
 */
export function ceilingStop(doc: HouseDoc, shape: FreeShape, surface: FlatSurface): number | null {
  const { slope } = surface
  const roof = surface.on === 'roof' ? doc.roofs[surface.id] : undefined
  if (!slope || !roof || !shape.outline) return null
  const rooms = flatCeilingRooms(doc, roof)
  if (rooms.length === 0) return null
  const base = levelBase(doc, shape.levelId)
  const end = levelTop(doc, roof.levelId) - ROOF_CEILING_DROP - PAST - base
  const down = leanOf(shape) === 'upright' ? { x: 0, y: 1, z: 0 } : axesOf(shape.rotation).out
  const ways = laidOutline(shape).map((p) => ({ p, far: (p.y - end) / down.y }))
  const at = (p: { x: number; y: number; z: number }, far: number) => ({ x: p.x - down.x * far, y: p.y - down.y * far, z: p.z - down.z * far })
  if (ways.some(({ far }) => far <= 0)) return null
  const landing = ways.map(({ p, far }) => at(p, far))
  // A room round another has no ceiling where that one is.
  const inside = (room: Room) => roomsFor(doc, roof.levelId).filter((one) => one.id !== room.id && one.polygon.every((p) => pointInPolygon(p, room.polygon))).map(({ polygon }) => polygon)
  if (!rooms.some((room) => outlineWithin({ rings: [faceRing(room.polygon, roomWalls(doc, room.wallIds))], taken: inside(room) }, landing))) return null
  // A cone is all one top, and solid down to its underside.
  const others = surface.cone ? [] : hostTops(doc, { kind: 'roof', id: roof.id }).filter((top) => top.slope?.plane !== slope.plane)
  const clear = ways.every(({ p, far }) =>
    Array.from({ length: LOOKS }, (_, i) => at(p, (far * (i + 1)) / LOOKS)).every((q) => others.every((top) => !within(top, q) || base + q.y < topAt(top, q) - (top.slope?.drop ?? 0))),
  )
  return clear ? Math.max(...ways.map(({ far }) => far)) : null
}
