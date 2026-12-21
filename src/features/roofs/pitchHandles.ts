// v49 (round 2 Q6, round 3 Q5): a round handle in the middle of each slope, halfway between its low edge and its high
// one along the middle of the slope, dragged up to make that slope steeper: a gable and a butterfly two (slope A, slope
// B), a shed one, a hip one (every slope at once), a mansard two (its lower slope and its upper). Each keeps its own
// field's range, in whole degrees. Placed on the slopes as they are drawn (roofPlaneFaces), so a gable drawn flat has
// none. Pure.
import { MANSARD_UPPER_DEFAULT } from '../../core/constants'
import type { RoofShape, Vec2 } from '../../core/types'
import type { Point3, ValueRule } from '../../scene/arrowMath'
import type { EdgeFace } from './edgeSupports'
import { PITCH_RULE, withField } from './fields'
import { LOWER_PITCH_RULE, UPPER_PITCH_RULE, withMansardValue } from './mansard'
import { faceTop, planeOf, type SlopeFace } from './pitched'
import { drawnStyle, roofPlaneFaces } from './roofGeometry'

/** Which value a handle sets: slope A's pitch (a shed's and a hip's only one), slope B's, a mansard's lower or upper. */
export type PitchKind = 'a' | 'b' | 'lower' | 'upper'

export interface PitchHandleSpec {
  kind: PitchKind
  /** the middle of the slope, on its top */
  at: Point3
  /** how far across the plan the handle stands from the slope's low edge (m): a rise of `run` is one more tan */
  run: number
}

const dot = (a: Vec2, b: Vec2) => a.x * b.x + a.z * b.z

function ringArea(ring: readonly Vec2[]): number {
  let twice = 0
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]
    twice += a.x * b.z - a.z * b.x
  })
  return Math.abs(twice) / 2
}

/**
 * The middle of a slope made of `pieces` (one plane, a mansard's split in parts): across the slope, halfway along its
 * widest reach; up it, halfway from its low edge to its high one on that line. Null for a level face.
 */
function middleOf(pieces: readonly SlopeFace[]): { at: Vec2; run: number; face: SlopeFace } | null {
  const face = pieces[0]
  const tan = Math.hypot(face.g.x, face.g.z)
  if (!(tan > 1e-9)) return null
  const up = { x: face.g.x / tan, z: face.g.z / tan }
  const across = { x: -up.z, z: up.x }
  const spread = pieces.flatMap((piece) => piece.polygon.map((p) => dot(p, across)))
  const t = (Math.min(...spread) + Math.max(...spread)) / 2
  // Where the line across the middle meets each piece's edges, measured up the slope.
  const hits: number[] = []
  for (const { polygon } of pieces) {
    polygon.forEach((a, i) => {
      const b = polygon[(i + 1) % polygon.length]
      const [la, lb] = [dot(a, across) - t, dot(b, across) - t]
      if (Math.abs(la) <= 1e-12) hits.push(dot(a, up))
      else if ((la < 0 && lb > 0) || (la > 0 && lb < 0)) {
        const k = la / (la - lb)
        hits.push(dot({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k }, up))
      }
    })
  }
  if (hits.length < 2) return null
  const [low, high] = [Math.min(...hits), Math.max(...hits)]
  const s = (low + high) / 2
  return { at: { x: up.x * s + across.x * t, z: up.z * s + across.z * t }, run: s - low, face }
}

const handleOn = (kind: PitchKind, pieces: readonly SlopeFace[]): PitchHandleSpec[] => {
  const middle = pieces.length > 0 ? middleOf(pieces) : null
  if (!middle || !(middle.run > 1e-6)) return []
  const { at, run, face } = middle
  return [{ kind, at: { x: at.x, y: faceTop(face, at), z: at.z }, run }]
}

/** The planes of a roof's faces, each with its pieces and their area. */
function planes(faces: readonly SlopeFace[]): Map<number, { pieces: SlopeFace[]; area: number }> {
  const byPlane = new Map<number, { pieces: SlopeFace[]; area: number }>()
  faces.forEach((face, i) => {
    const plane = planeOf(face, i)
    const entry = byPlane.get(plane) ?? { pieces: [], area: 0 }
    entry.pieces.push(face)
    entry.area += ringArea(face.polygon)
    byPlane.set(plane, entry)
  })
  return byPlane
}

/** The largest of these planes, by area; the first of equals. */
const largest = (entries: [number, { pieces: SlopeFace[]; area: number }][]) =>
  entries.reduce<[number, { pieces: SlopeFace[]; area: number }] | null>((best, one) => (!best || one[1].area > best[1].area + 1e-9 ? one : best), null)

/** The pitch handles of a roof on a level whose top is `top`, its own base offset added as its slopes are built. */
export function pitchHandles(roof: RoofShape, top: number, faces?: readonly EdgeFace[]): PitchHandleSpec[] {
  const style = drawnStyle(roof)
  if (style !== 'gable' && style !== 'butterfly' && style !== 'shed' && style !== 'hip' && style !== 'mansard') return []
  const slopes = roofPlaneFaces(roof, top, faces)
  if (!slopes || slopes.length === 0) return []
  // Slope A is the first face, B the second (gableSlopeFaces, butterflyPieces).
  if (style === 'gable' || style === 'butterfly') return [...handleOn('a', slopes.slice(0, 1)), ...handleOn('b', slopes.slice(1, 2))]
  if (style === 'shed') return handleOn('a', slopes.slice(0, 1))
  const byPlane = planes(slopes)
  // A hip's pitch is every slope's: one handle, on the largest.
  if (style === 'hip') return handleOn('a', largest([...byPlane])?.[1].pieces ?? [])
  // A mansard's edge i is cut at its break into plane 2i below and 2i + 1 above (mansardPieces).
  const lower = largest([...byPlane].filter(([plane]) => plane % 2 === 0))
  if (!lower) return []
  return [...handleOn('lower', lower[1].pieces), ...handleOn('upper', byPlane.get(lower[0] + 1)?.pieces ?? [])]
}

/** The value a handle shows and starts a drag from. */
export function pitchValue(roof: RoofShape, kind: PitchKind): number {
  if (kind === 'b') return roof.pitchDegB
  if (kind === 'upper') return roof.pitchDegUpper ?? MANSARD_UPPER_DEFAULT
  return roof.pitchDeg
}

/** Its field's own range (a mansard's lower slope to 75), stepped in whole degrees, Shift or not. */
export function pitchRule(kind: PitchKind): ValueRule {
  const rule = kind === 'lower' ? LOWER_PITCH_RULE : kind === 'upper' ? UPPER_PITCH_RULE : PITCH_RULE
  return { ...rule, fineStep: rule.step }
}

/** The roof with the handle's value set, as its card's field sets it. */
export function withPitch(roof: RoofShape, kind: PitchKind, value: number): RoofShape {
  if (kind === 'lower') return withMansardValue(roof, 'pitchDeg', value)
  if (kind === 'upper') return withMansardValue(roof, 'pitchDegUpper', value)
  return withField(roof, kind === 'b' ? 'pitchDegB' : 'pitchDeg', value, 0)
}

/** The pitch, in degrees, a handle `run` metres up its slope asks for once lifted `along` metres from `start` degrees. */
export function pitchAfterDrag(start: number, along: number, run: number): number {
  return (Math.atan(Math.tan((start * Math.PI) / 180) + along / Math.max(run, 1e-6)) * 180) / Math.PI
}
