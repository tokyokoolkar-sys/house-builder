// The sizes of a rectangle or a circle the knife drew (SPEC v50 rule 9): its outline scaled about its middle, on a
// wall its foot kept where it is, refused where it would leave the face it is on.
import { wallTop, bottomOf } from '../../../core/levels'
import type { FreeShape, HouseDoc } from '../../../core/types'
import { arcLength } from '../../walls/arc'
import { followWall, isAttached } from '../attach'
import { faceScale } from '../bend'
import { isLaid, laidMiddle, placeAbout } from '../flat'
import { outlineForm } from './outline'
import { fitsOn, surfaceUnder } from './seat'

export const NO_ROOM = "That size doesn't fit there"

const SLACK = 1e-6

/** What of its outline has sizes: a rectangle's two sides or a circle's diameter; null for any other outline. */
export const sizedForm = ({ kind, outline }: FreeShape): ReturnType<typeof outlineForm> => (kind === 'prism' && outline ? outlineForm(outline) : null)

/** The shape at another width (along the face) and length (across it), about its middle; null where it has no room. */
export function resized(doc: HouseDoc, shape: FreeShape, x: number, y: number): FreeShape | null {
  const { size, outline = [] } = shape
  const next: FreeShape = { ...shape, size: { ...size, x, y }, outline: outline.map((p) => ({ x: (p.x * x) / size.x, z: (p.z * y) / size.y })) }
  if (isAttached(next)) {
    const wall = doc.walls[next.attach.wallId]
    // v50: in metres of its face, as its width is.
    const scale = faceScale(wall, next.attach.side)
    const offset = next.attach.offset * scale
    const fits = offset - x / 2 >= -SLACK && offset + x / 2 <= arcLength(wall) * scale + SLACK && next.lift >= bottomOf(wall) - SLACK && next.lift + y <= wallTop(doc, wall) + SLACK
    return fits ? followWall(doc, next) : null
  }
  if (!isLaid(shape)) return next
  Object.assign(next, placeAbout(next, laidMiddle(shape)))
  const surface = surfaceUnder(doc, shape)
  return !surface || fitsOn(surface, next) ? next : null
}
