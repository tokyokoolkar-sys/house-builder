// What each consumer of a roof reads about the walls under its edges (SPEC R2 rule P2): a flat roof reads the flat rule
// (edgeSupports), a pitched one the faces of the walls it is built on (pitchedEdgeFaces). Never the other's: a flat
// rule's support never reaches a pitched builder, so a column or a wall too short to hold a pitched edge cannot move it.
import type { HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { edgeSupports, flatCornerWalls, type EdgeFace } from './edgeSupports'
import { pitchedEdgeFaces } from './pitchedFaces'
import { effectiveOuters } from './outline'
import { builtFaces, coneSupport, drawnStyle } from './roofGeometry'

type Outline = Pick<RoofShape, 'levelId' | 'nodes' | 'bulges' | 'style'>

/** A flat roof's edge supports (edgeSupports); none for a pitched roof. */
export const flatSupportsOf = (doc: HouseDoc, roof: Outline): number[] | undefined =>
  drawnStyle(roof) === 'flat' ? edgeSupports(doc, roof) : undefined

/** R3 corners: a flat roof's walls' joined corners at its sharp walled corners (flatCornerWalls); none for a pitched roof. */
export const flatCornersOf = (doc: HouseDoc, roof: Outline): (Vec2[] | null)[] | undefined =>
  drawnStyle(roof) === 'flat' ? flatCornerWalls(doc, roof) : undefined

/** The faces of the walls a pitched roof is built on (pitchedEdgeFaces); none for a flat roof. */
export const roofFacesOf = (doc: HouseDoc, roof: RoofShape): EdgeFace[] | undefined =>
  drawnStyle(roof) === 'flat' ? undefined : pitchedEdgeFaces(doc, roof)

/**
 * Per edge, how far out of the drawn line lies the face its overhang is measured from: a flat roof's support; a
 * pitched edge's outer face as the roof is really built (builtFaces, effectiveOuters: after the shallow-corner rule,
 * and half a plain wall everywhere when it falls back to its drawn outline); and on a cone (one circle) the largest
 * outer face on every edge.
 */
export function eaveSupports(doc: HouseDoc, roof: RoofShape): number[] {
  const style = drawnStyle(roof)
  if (style === 'flat') return edgeSupports(doc, roof)
  const faces = builtFaces(roof, pitchedEdgeFaces(doc, roof))
  if (style === 'cone') return roof.nodes.map(() => coneSupport(faces))
  return effectiveOuters(roof.nodes, faces) ?? roof.nodes.map(() => coneSupport())
}
