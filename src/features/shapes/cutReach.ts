// Whether a cut reaches what cuts leave whole for now (SPEC v10 Q17): a roof, or the slab of a level above the
// ground. The card says so. Boxes round each are enough to tell.
import { Box3, Vector3, type BufferGeometry } from 'three'
import { SLAB_THICKNESS } from '../../core/constants'
import { hasLevelAbove, levelBase, levelTop } from '../../core/levels'
import type { FreeShape, HouseDoc } from '../../core/types'
import { roomWalls, slabOutline, tallInto } from '../floors/slab'
import { edgeSupports } from '../roofs/edgeSupports'
import { roofGeometry } from '../roofs/roofGeometry'
import { roomsFor } from '../walls/useRooms'
import { shapeWorldGeometry } from './geometry'

/** Boxes that only touch (a cut up to a wall's top, under the slab resting on it) do not overlap. */
const TOUCH = 1e-6

function overlap(a: Box3, b: Box3): boolean {
  return (['x', 'y', 'z'] as const).every((axis) => a.min[axis] < b.max[axis] - TOUCH && a.max[axis] > b.min[axis] + TOUCH)
}

/** The box round a built geometry, which is then let go. */
function boxOf(geometry: BufferGeometry): Box3 {
  geometry.computeBoundingBox()
  const box = geometry.boundingBox!.clone()
  geometry.dispose()
  return box
}

/** Every roof as drawn, on its level's wall tops. */
function roofBoxes(doc: HouseDoc): Box3[] {
  return Object.values(doc.roofs).map((roof) =>
    boxOf(roofGeometry(roof, levelTop(doc, roof.levelId), hasLevelAbove(doc, roof.levelId), edgeSupports(doc, roof))),
  )
}

/** Every slab above the ground, a room's own or a flat drawn floor's: its outline on plan, the slab's thickness under the level's floor. */
function slabBoxes(doc: HouseDoc): Box3[] {
  return doc.levels.slice(1).flatMap(({ id }) => {
    const base = levelBase(doc, id)
    const tall = tallInto(doc, id)
    // A drawn floor of no height up here is a slab too; a platform stands on the level and cuts carve it.
    const drawn = Object.values(doc.floors).filter((floor) => floor.levelId === id && floor.height === 0)
    const outlines = [...roomsFor(doc, id).map((room) => slabOutline(room.polygon, tall, roomWalls(doc, room.wallIds))), ...drawn.map((floor) => floor.nodes)]
    return outlines.map((outline) =>
      new Box3().setFromPoints(outline.flatMap(({ x, z }) => [new Vector3(x, base - SLAB_THICKNESS, z), new Vector3(x, base, z)])),
    )
  })
}

/** True for a cut whose box overlaps a roof's or an upper slab's: the card's note that it leaves them whole. */
export function reachesRoofOrSlab(doc: HouseDoc, shape: FreeShape): boolean {
  if (shape.mode !== 'cut') return false
  const box = boxOf(shapeWorldGeometry(doc, shape))
  return [...roofBoxes(doc), ...slabBoxes(doc)].some((other) => overlap(box, other))
}
