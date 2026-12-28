// What dragging each handle of a selected roof means. Pure: the components turn the
// pointer into a ray or a point, and these say what the roof becomes.
import { MANSARD_OVERHANG_MAX } from '../../core/constants'
import { distance } from '../../core/geometry'
import { levelTop } from '../../core/levels'
import { fineHeld, snapsOff } from '../../core/noSnap'
import type { HouseDoc, RoofShape, Vec2 } from '../../core/types'
import type { Curve } from '../walls'

/** walls' and voids' bend step */
export const BEND_STEP = 0.25
/** v46 (SPEC v46 rule 14): a floor's and a roof's bend step, and with Shift held */
export const SHAPE_BEND_STEP = 0.05
export const FINE_BEND_STEP = 0.01

/** v46: the step a floor's or roof's bend moves in under this pointer: 5 cm, 1 cm with Shift (v56: or Alt). */
export const shapeBendStep = (event: { shiftKey: boolean }): number => (fineHeld(event) ? FINE_BEND_STEP : SHAPE_BEND_STEP)
/** how close a wall's ends must be to an edge's for the edge to follow its curve */
const SAME_END = 0.01
const WALL_BULGE_SNAP = 0.3

/** A roof's base in the house: its level's wall top raised by its base offset. Thickness grows up from it. */
export const baseOf = (roof: RoofShape, doc: HouseDoc): number => levelTop(doc, roof.levelId) + roof.baseOffset

/**
 * The bulge a drag asks for with the pointer over `point`, seen from above: like a
 * wall bend, except that a wall joining the same two points wins when it is close; v56 (SPEC v56 rule 11): not with Alt held.
 */
export function edgeBulgeUnder(a: Vec2, b: Vec2, point: Vec2, walls: readonly Curve[], step = snapsOff() ? FINE_BEND_STEP : BEND_STEP): number {
  const chord = distance(a, b)
  if (chord === 0) return 0
  // The chord's left normal, as wallLeftNormal has it.
  const left = { x: (b.z - a.z) / chord, z: -(b.x - a.x) / chord }
  const away = (point.x - (a.x + b.x) / 2) * left.x + (point.z - (a.z + b.z) / 2) * left.z

  const joins = (p: Vec2, q: Vec2) => distance(p, a) <= SAME_END && distance(q, b) <= SAME_END
  const matching = (snapsOff() ? [] : walls)
    .flatMap((wall) => {
      if (joins(wall.a, wall.b)) return [wall.bulge]
      // Drawn the other way round, its left is this edge's right.
      return joins(wall.b, wall.a) ? [-wall.bulge + 0] : []
    })
    .filter((bulge) => Math.abs(bulge - away) <= WALL_BULGE_SNAP)
    .sort((p, q) => Math.abs(p - away) - Math.abs(q - away))
  if (matching.length) return matching[0]

  if (Math.abs(away) <= step / 2) return 0
  // Kept to the nanometre, so a 5 cm step gives 0.35 and not 0.35000000000000003.
  const snapped = Math.round(Math.round(Math.abs(away) / step) * step * 1e9) / 1e9
  return Math.sign(away) * Math.min(snapped, chord / 2)
}

/** The roof with one node moved; its two edges keep their bulges, up to the half circle of the new chord. */
export function moveNode(roof: RoofShape, index: number, to: Vec2): RoofShape {
  const nodes = roof.nodes.map((p, i) => (i === index ? { x: to.x, z: to.z } : p))
  const before = (index + nodes.length - 1) % nodes.length
  const bulges = roof.bulges.map((bulge, i) => {
    if (i !== index && i !== before) return bulge
    const half = distance(nodes[i], nodes[(i + 1) % nodes.length]) / 2
    return Math.abs(bulge) <= half ? bulge : Math.sign(bulge) * half
  })
  return { ...roof, nodes, bulges }
}

export const withBulge = (roof: RoofShape, index: number, bulge: number): RoofShape => ({
  ...roof,
  bulges: roof.bulges.map((old, i) => (i === index ? bulge : old)),
})

/** The roof with edge `index`'s overhang changed; a cone has one overhang, so every edge takes it. */
export const withOverhang = (roof: RoofShape, index: number, overhang: number): RoofShape => {
  // v17: a mansard's overhang stays small, so the steep slope stays under the break (SPEC v17 rule 11).
  const value = roof.style === 'mansard' ? Math.min(overhang, MANSARD_OVERHANG_MAX) : overhang
  return { ...roof, overhangs: roof.overhangs.map((old, i) => (roof.style === 'cone' || i === index ? value : old)) }
}

/** The roof with one gable slope's pitch changed: side 0 is slope A (`pitchDeg`), 1 is slope B. */
export const withSlopePitch = (roof: RoofShape, side: 0 | 1, pitchDeg: number): RoofShape =>
  side === 0 ? { ...roof, pitchDeg } : { ...roof, pitchDegB: pitchDeg }

/** A cone's one pitch; its slope B follows, so a restyle to gable starts level. */
export const withConePitch = (roof: RoofShape, pitchDeg: number): RoofShape => ({ ...roof, pitchDeg, pitchDegB: pitchDeg })
