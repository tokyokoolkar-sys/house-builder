// What the new handles of a selected roof do to it (SPEC v9 Q5, Q6, Q10). Pure: the components turn the pointer
// into a value, and these say what the roof becomes, or why it cannot be.
import { lotSpan, onLot, type HasLot } from '../../core/lot'
import { OFF_LOT, pullOutline, tidy } from '../../core/pullEdge'
import type { RoofShape } from '../../core/types'
import { METRE_STEPS, type ValueRule } from '../../scene/arrowMath'
import { CONE_MESSAGE, closingError } from './draft'
import { circleOf } from './outline'
import { drawnStyle } from './roofGeometry'

/** A cone may not be shrunk below this radius, in metres (one that is smaller already may only grow). */
export const CONE_RADIUS_MIN = 0.5
export const CONE_SMALL_MESSAGE = `A cone needs a radius of at least ${CONE_RADIUS_MIN} m`

/**
 * The roof with edge `index` pulled `distance` metres out (in, when negative), or why it cannot be. The
 * outline rules are `pullOutline`'s and the lot's, then the roof's own: a gable pulled this way stays a
 * rectangle, since its sides meet at right angles. Overhangs and bulges stay with their edges.
 */
export function pulledRoof(from: RoofShape, index: number, distance: number, lot: HasLot): RoofShape | string {
  const pulled = pullOutline(from.nodes, from.bulges, index, distance, lot)
  if (typeof pulled === 'string') return pulled
  const next: RoofShape = { ...from, nodes: pulled.nodes, bulges: pulled.bulges }
  return closingError(next.nodes, next.style, next.bulges, next.smooth) ?? next
}

/** The radius of the circle a cone is drawn on; null for a roof not drawn as a cone. */
export function coneRadius(roof: RoofShape): number | null {
  const circle = drawnStyle(roof) === 'cone' ? circleOf(roof.nodes, roof.bulges) : null
  return circle ? circle.radius : null
}

/** The pull a cone's radius arrow allows: in as far as the least radius (not at all for a smaller cone), out to the lot's size. */
export function radiusPullRule(cone: RoofShape, lot: HasLot): ValueRule {
  return { min: Math.min(0, CONE_RADIUS_MIN - (coneRadius(cone) ?? 0)), max: lotSpan(lot), ...METRE_STEPS }
}

/**
 * The cone with its radius grown by `pull` metres (shrunk, when negative), or why it cannot be: every node
 * moves out from the circle's centre by the same factor, and so does every bulge, so it stays a circle.
 */
export function grownCone(from: RoofShape, pull: number, lot: HasLot): RoofShape | string {
  const circle = drawnStyle(from) === 'cone' ? circleOf(from.nodes, from.bulges) : null
  if (!circle) return CONE_MESSAGE
  if (pull === 0) return from
  const radius = circle.radius + pull
  if (radius < Math.min(CONE_RADIUS_MIN, circle.radius) - 1e-9) return CONE_SMALL_MESSAGE
  const factor = radius / circle.radius
  const { center } = circle
  const nodes = from.nodes.map(({ x, z }) => ({ x: tidy(center.x + (x - center.x) * factor), z: tidy(center.z + (z - center.z) * factor) }))
  if (!nodes.every((p) => onLot(lot, p))) return OFF_LOT
  const next: RoofShape = { ...from, nodes, bulges: from.bulges.map((bulge) => tidy(bulge * factor)) }
  return closingError(next.nodes, next.style, next.bulges, next.smooth) ?? next
}

/** The gable with both slopes steepened by `shift` degrees (flatter, when negative): 30° and 40° become 35° and 45° for 5. */
export function shiftedPitches(from: RoofShape, shift: number): RoofShape {
  return { ...from, pitchDeg: tidy(from.pitchDeg + shift), pitchDegB: tidy(from.pitchDegB + shift) }
}
