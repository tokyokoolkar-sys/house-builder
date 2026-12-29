// v49 (round 2 Q6, round 3 Q5): a round handle in the middle of each slope, halfway between its low edge and its high
// one along the middle of the slope, dragged up to make that slope steeper: a gable and a butterfly two (slope A, slope
// B), a shed one, a hip one (every slope at once), a mansard two (its lower slope and its upper). Each keeps its own
// field's range, in whole degrees. Placed on the slopes as they are drawn (roofPlaneFaces), so a gable drawn flat has
// none. Pure.
import { MANSARD_BREAK_DEFAULT, MANSARD_UPPER_DEFAULT } from '../../core/constants'
import type { RoofShape, Vec2 } from '../../core/types'
import type { Point3, ValueRule } from '../../scene/arrowMath'
import type { EdgeFace } from './edgeSupports'
import { PITCH_RULE, withField } from './fields'
import { BREAK_RULE, LOWER_PITCH_RULE, UPPER_PITCH_RULE, withMansardValue } from './mansard'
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

/**
 * A slope reaching less than this up its slope from its low edge to the handle (m) gets none: a strip narrower than the
 * ball (0.28 m), barely seen (a mansard's upper strip on a narrow wing, a break near its apex). Measured along the slope,
 * so a steep slope tall enough to see keeps its ball however little of the plan it covers. v57: a mansard's slopes only. Any other
 * roof's pitch is set by its ball and nothing else (SPEC v57 rule 16), so it has one however narrow it is.
 */
export const MIN_REACH = 0.3

/** The least a drag's run may be (dragRun): a slope turning about a line closer than this would leap under the pointer. */
export const MIN_RUN = 0.2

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

/** A handle with the slope it stands on. */
type Placed = PitchHandleSpec & { face: SlopeFace }

const handleOn = (kind: PitchKind, pieces: readonly SlopeFace[]): Placed[] => {
  const middle = pieces.length > 0 ? middleOf(pieces) : null
  if (!middle) return []
  const { at, run, face } = middle
  const least = kind === 'lower' || kind === 'upper' ? MIN_REACH : 0
  if (!(run * Math.hypot(1, face.g.x, face.g.z) >= least)) return []
  return [{ kind, at: { x: at.x, y: faceTop(face, at), z: at.z }, run, face }]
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

/** The handle on the largest of these planes, by area (the first of equals), that carries one. */
function onLargest(kind: PitchKind, entries: [number, { pieces: SlopeFace[]; area: number }][]): Placed[] {
  const bySize = [...entries].sort(([, p], [, q]) => (Math.abs(q.area - p.area) <= 1e-9 ? 0 : q.area - p.area))
  for (const [, { pieces }] of bySize) {
    const handle = handleOn(kind, pieces)
    if (handle.length > 0) return handle
  }
  return []
}

/** The pitch handles of a roof on a level whose top is `top`, its own base offset added as its slopes are built. */
export function pitchHandles(roof: RoofShape, top: number, faces?: readonly EdgeFace[]): PitchHandleSpec[] {
  return placed(roof, top, faces).map(({ kind, at, run }) => ({ kind, at, run }))
}

function placed(roof: RoofShape, top: number, faces?: readonly EdgeFace[]): Placed[] {
  const style = drawnStyle(roof)
  if (style !== 'gable' && style !== 'butterfly' && style !== 'shed' && style !== 'hip' && style !== 'mansard') return []
  const slopes = roofPlaneFaces(roof, top, faces)
  if (!slopes || slopes.length === 0) return []
  // Slope A is plane 0, B plane 1 (gableSlopeFaces, butterflyPieces; a face cut in two keeps its plane, stopBands).
  const onPlane = (plane: number) => planes(slopes).get(plane)?.pieces ?? []
  if (style === 'gable' || style === 'butterfly') return [...handleOn('a', onPlane(0)), ...handleOn('b', onPlane(1))]
  if (style === 'shed') return handleOn('a', onPlane(0))
  const byPlane = [...planes(slopes)]
  // A hip's pitch is every slope's: one handle, on the largest.
  if (style === 'hip') return onLargest('a', byPlane)
  // A mansard whose split failed is drawn as its hip at its lower pitch, its faces carrying no plane (mansardPieces).
  if (slopes.every((face) => face.plane === undefined)) return onLargest('lower', byPlane)
  // Its edge i is cut at its break into plane 2i below and 2i + 1 above: each on its own largest.
  return [...onLargest('lower', byPlane.filter(([plane]) => plane % 2 === 0)), ...onLargest('upper', byPlane.filter(([plane]) => plane % 2 === 1))]
}

/** where along the break's line its arrow stands, as a share of it: clear of the balls, which stand over the middle */
const BREAK_ALONG = 0.25

export interface BreakSpec {
  at: Point3
  /** how high the break is there, in metres above the wall line: the break's own height, or less where the slopes end under it */
  reach: number
}

/**
 * v57 (SPEC v57 rule 16): where a mansard's break is taken: on the top edge of its largest lower slope, of those that have an upper one
 * first. A break set higher than the roof goes parts no slope, and its arrow stands where the slopes end.
 */
export function breakHandle(roof: RoofShape, top: number, faces?: readonly EdgeFace[]): BreakSpec | null {
  if (drawnStyle(roof) !== 'mansard') return null
  const byPlane = planes(roofPlaneFaces(roof, top, faces) ?? [])
  // Edge i's slope is plane 2i below the break and 2i + 1 above it; whole, as a hip's, it has no plane of its own.
  const split = [...byPlane.values()].every(({ pieces }) => pieces[0].plane !== undefined)
  const lower = [...byPlane].filter(([plane]) => !split || plane % 2 === 0)
  const broken = split ? lower.filter(([plane]) => byPlane.has(plane + 1)) : []
  const slope = (broken.length ? broken : lower).map(([, own]) => own).sort((p, q) => q.area - p.area)[0]
  if (!slope) return null
  const face = slope.pieces[0]
  const tan = Math.hypot(face.g.x, face.g.z)
  const up = { x: face.g.x / tan, z: face.g.z / tan }
  const across = { x: -up.z, z: up.x }
  const corners = slope.pieces.flatMap(({ polygon }) => polygon)
  const high = Math.max(...corners.map((p) => dot(p, up)))
  const line = corners.filter((p) => dot(p, up) > high - 1e-6).map((p) => dot(p, across))
  const from = Math.min(...line)
  const t = from + (Math.max(...line) - from) * BREAK_ALONG
  const at = { x: up.x * high + across.x * t, z: up.z * high + across.z * t }
  const y = faceTop(face, at)
  return { at: { x: at.x, y, z: at.z }, reach: y - face.drop - top - roof.baseOffset }
}

export const breakValue = (roof: RoofShape): number => roof.breakHeight ?? MANSARD_BREAK_DEFAULT
export const withBreak = (roof: RoofShape, value: number): RoofShape => withMansardValue(roof, 'breakHeight', value)
export { BREAK_RULE }

/** The break a pull of `along` metres asks for: one set higher than the roof goes is pulled down from where the roof ends. */
export const breakAfterDrag = (start: number, along: number, reach: number): number => (along < 0 ? Math.min(start, reach + along) : start + along)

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

const RADIANS = Math.PI / 180

/**
 * How far the slope rises where the handle is for one more tan of its pitch (m): a drag holds the slope there to the
 * pointer's height. A slope turns about a line (its eave's wall, a mansard's break), so this is that line's distance and
 * is read off its plane drawn a little steeper (shallower at its limit). The handle itself goes back to the middle of
 * the slope as drawn, which moves when a gable's ridge or a mansard's break does; its own height would hardly follow a
 * steep gable side or a mansard's lower slope. Never under MIN_RUN.
 */
export function dragRun(roof: RoofShape, top: number, kind: PitchKind, faces?: readonly EdgeFace[]): number {
  const now = placed(roof, top, faces).find((handle) => handle.kind === kind)
  if (!now) return MIN_RUN
  const start = pitchValue(roof, kind)
  const tan = Math.tan(start * RADIANS)
  const other = start + 1 > pitchRule(kind).max ? tan - 0.05 : tan + 0.05
  const moved = placed(withPitch(roof, kind, Math.atan(other) / RADIANS), top, faces).find((handle) => handle.kind === kind)
  const rise = moved ? (faceTop(moved.face, now.at) - now.at.y) / (other - tan) : NaN
  return rise >= MIN_RUN ? rise : Math.max(now.run, MIN_RUN)
}

/** The pitch, in degrees, a handle `run` metres up its slope asks for once lifted `along` metres from `start` degrees. */
export function pitchAfterDrag(start: number, along: number, run: number): number {
  return (Math.atan(Math.tan((start * Math.PI) / 180) + along / Math.max(run, 1e-6)) * 180) / Math.PI
}
