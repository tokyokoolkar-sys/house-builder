// The facade layer's geometry (SPEC v16 rules 13 and 15): where each louvre, board or screen panel stands, in the
// wall's own frame, and the boxes the walker meets. Pure: no three.js, no store.
// Heights are metres above the wall's level floor, as wallTop gives them; a point is (along, out) from the face.
import { FACADE_CLEAR } from '../../core/constants'
import { bottomOf, wallTop } from '../../core/levels'
import { facadeLimits } from '../../core/openingShape'
import type { Facade, HouseDoc, Side, Vec2, Wall } from '../../core/types'
import { holesOf } from '../openings/runs'
import { wallSides } from '../../core/wallFaces'
import { arcLength, arcOf, leftNormalAt, pointAt, tangentAt } from '../walls/arc'
import type { PatternFace } from './pattern/drivers'
import { outerBoxes } from './pattern/outerBoxes'
import { placeCopies } from './pattern/placeCopies'

/** The clear space a layer keeps around each opening's bounding box, metres (v36: kept in core/constants). */
export { FACADE_CLEAR }
/** On a curve, a horizontal member is broken into straight pieces no longer than this, metres. */
export const CURVE_PIECE = 0.25

/** One piece of the layer: a plan quadrilateral (corners in order round it) from y0 up to y1, floor-relative. */
export interface FacadeMember {
  kind: 'fin' | 'bar' | 'panel'
  corners: [Vec2, Vec2, Vec2, Vec2]
  y0: number
  y1: number
}

/** A rectangle in the wall's (along, height) frame. */
interface Rect {
  s0: number
  s1: number
  y0: number
  y1: number
}

const SIGN: Record<Side, 1 | -1> = { left: 1, right: -1 }
const LOUVRE = new Set(['louvreV', 'louvreH'])

/** The point `along` metres from a and `out` metres beyond the wall's face on `side`. */
export function facePoint(wall: Wall, side: Side, along: number, out: number): Vec2 {
  const sides = wallSides(wall)
  const reach = SIGN[side] * ((side === 'left' ? sides.left : sides.right) + out)
  const p = pointAt(wall, along)
  const n = leftNormalAt(wall, along)
  return { x: p.x + n.x * reach, z: p.z + n.z * reach }
}

/** The openings of a wall as rectangles in its frame, each grown by the clear space. */
export function openingClears(doc: HouseDoc, wall: Wall): Rect[] {
  const bottom = bottomOf(wall)
  // v44 (SPEC v44 F2): every opening the wall carries, its neighbours' parts included.
  return holesOf(doc, wall.id)
    .map((opening) => ({
      s0: opening.offset - opening.width / 2 - FACADE_CLEAR,
      s1: opening.offset + opening.width / 2 + FACADE_CLEAR,
      y0: bottom + opening.sill - FACADE_CLEAR,
      y1: bottom + opening.sill + opening.height + FACADE_CLEAR,
    }))
}

/** What a face's line needs of its wall: where it runs and how thick it is. */
export type FaceWall = Pick<Wall, 'a' | 'b' | 'bulge' | 'thickness' | 'offset'>

/** v38 (SPEC v38 rule 8): a concave face line this tight or tighter (metres of radius) carries no pattern. */
export const FACE_RADIUS_MIN = 0.01

/**
 * v38 (SPEC v38 rule 8): a curved wall side's line, its face moved out by `gap`: its radius, that over the centre
 * line's (face metres per centre-line metre), and whether it is the inside of the curve. Null on a straight wall. The
 * left face is the outside of a curve bowing left (positive bulge), the right face the inside, and the other way round.
 */
export function faceLine(wall: FaceWall, side: Side, gap: number): { radius: number; ratio: number; concave: boolean } | null {
  const arc = arcOf(wall)
  if (!arc) return null
  const way = Math.sign(arc.sweep) * SIGN[side]
  const radius = arc.radius + way * (wallSides(wall)[side] + gap)
  return { radius, ratio: radius / arc.radius, concave: way < 0 }
}

/** v38 review: the widest turn one flat piece of a curved face's line spans (so a very tight line still bends). */
export const CURVE_PIECE_TURN = Math.PI / 18

/** How many flat pieces a curved face's line of `length` metres turning `sweep` radians is drawn and handled in. */
export const linePieces = (length: number, sweep: number): number =>
  Math.max(1, Math.ceil(length / CURVE_PIECE - 1e-9), Math.ceil(Math.abs(sweep) / CURVE_PIECE_TURN - 1e-9))

/**
 * v36 (SPEC v36 rule 7): a wall side's face as a pattern covers it: its length, its height from its bottom to its top,
 * and its openings' own outlines, x along from the wall's start and y up from its bottom. v38 (rule 8): on a curved wall
 * x runs along the side's line (the face `gap` out), so the length and the openings (swept along the centre line) are
 * scaled by the line's ratio; a line of FACE_RADIUS_MIN or less has no length. A straight wall's face is as in v36.
 */
export function patternFaceOf(doc: HouseDoc, wall: Wall, side: Side, gap: number): PatternFace {
  const line = faceLine(wall, side, gap)
  const ratio = !line ? 1 : line.radius > FACE_RADIUS_MIN ? line.ratio : 0
  return {
    length: lengthOf(wall) * ratio,
    height: Math.max(0, wallTop(doc, wall) - bottomOf(wall)),
    openings: holesOf(doc, wall.id)
      .map((opening) => ({
        x0: (opening.offset - opening.width / 2) * ratio,
        x1: (opening.offset + opening.width / 2) * ratio,
        y0: opening.sill,
        y1: opening.sill + opening.height,
      })),
  }
}

/**
 * v36: where a straight wall's face is, in plan: the point on it at the wall's start, the way along it (a→b) and the way
 * out of it. A pattern's face-local frame is these with y up (mirrored on the left face, whose out is a→b's left).
 */
export function faceFrame(wall: Wall, side: Side): { origin: Vec2; along: Vec2; out: Vec2 } {
  const n = leftNormalAt(wall, 0)
  return { origin: facePoint(wall, side, 0, 0), along: tangentAt(wall, 0), out: { x: SIGN[side] * n.x, z: SIGN[side] * n.z } }
}

/** Whether a kind over the openings is cut around them: every kind but louvres with "over openings" on. */
export const skipsOpenings = (facade: Facade): boolean => !(LOUVRE.has(facade.kind) && facade.overOpenings === true)

/** The rectangle `box` less `hole`, as up to four pieces (left, right, below, above). */
function subtract(box: Rect, hole: Rect): Rect[] {
  if (box.s1 <= hole.s0 || box.s0 >= hole.s1 || box.y1 <= hole.y0 || box.y0 >= hole.y1) return [box]
  const out: Rect[] = []
  if (box.s0 < hole.s0) out.push({ ...box, s1: hole.s0 })
  if (box.s1 > hole.s1) out.push({ ...box, s0: hole.s1 })
  const s0 = Math.max(box.s0, hole.s0)
  const s1 = Math.min(box.s1, hole.s1)
  if (box.y0 < hole.y0) out.push({ s0, s1, y0: box.y0, y1: Math.min(box.y1, hole.y0) })
  if (box.y1 > hole.y1) out.push({ s0, s1, y0: Math.max(box.y0, hole.y1), y1: box.y1 })
  return out
}

function without(rect: Rect, holes: readonly Rect[]): Rect[] {
  return holes.reduce<Rect[]>((pieces, hole) => pieces.flatMap((piece) => subtract(piece, hole)), [rect])
}

/** A straight wall's length, or a curve's arc length; the along range is [0, length]. */
const lengthOf = (wall: Wall) => arcLength(wall)

/** Breaks [from, to] into pieces no longer than CURVE_PIECE on a curve; one piece on a straight wall. */
export function alongPieces(wall: Wall, from: number, to: number): [number, number][] {
  if (!arcOf(wall)) return [[from, to]]
  const count = Math.max(1, Math.ceil((to - from) / CURVE_PIECE - 1e-9))
  return Array.from({ length: count }, (_, i) => [from + ((to - from) * i) / count, from + ((to - from) * (i + 1)) / count])
}

/**
 * The layer's along runs: the whole face, less each opening's clear span where the layer skips openings.
 * The walker stops at each run (rule 15).
 */
export function facadeRuns(doc: HouseDoc, wall: Wall, facade: Facade): [number, number][] {
  const length = lengthOf(wall)
  const clears = skipsOpenings(facade) ? openingClears(doc, wall) : []
  let runs: [number, number][] = [[0, length]]
  for (const clear of clears) {
    runs = runs.flatMap(([from, to]) => {
      const out: [number, number][] = []
      if (from < clear.s0) out.push([from, Math.min(to, clear.s0)])
      if (to > clear.s1) out.push([Math.max(from, clear.s1), to])
      return out.length ? out : []
    })
  }
  return runs.filter(([from, to]) => to - from > 1e-9)
}

/** The layer's members on one face of a wall, from its bottom to its top (or to `cutTop`, floor-relative). */
export function facadeMembers(doc: HouseDoc, wall: Wall, side: Side, cutTop = Infinity): FacadeMember[] {
  const stored = wall.facade?.[side]
  // v36: a pattern is not drawn as members (SPEC v36 rule 7 draws it in track B).
  if (!stored || stored.kind === 'pattern') return []
  const facade = facadeLimits(stored)
  const length = lengthOf(wall)
  const bottom = bottomOf(wall)
  const top = Math.min(wallTop(doc, wall), cutTop)
  if (top <= bottom) return []
  const holes = skipsOpenings(facade) ? openingClears(doc, wall) : []
  const { gap, size, spacing } = facade
  const out = gap + (facade.kind === 'screen' ? size : facade.depth)
  const members: FacadeMember[] = []
  const emit = (kind: FacadeMember['kind'], rect: Rect) => {
    for (const piece of without(rect, holes)) {
      if (piece.s1 - piece.s0 <= 1e-9 || piece.y1 - piece.y0 <= 1e-9) continue
      members.push({
        kind,
        corners: [facePoint(wall, side, piece.s0, gap), facePoint(wall, side, piece.s1, gap), facePoint(wall, side, piece.s1, out), facePoint(wall, side, piece.s0, out)],
        y0: piece.y0,
        y1: piece.y1,
      })
    }
  }
  if (facade.kind === 'louvreV') {
    // Fins centred every spacing, the first half a spacing from the face's start; each whole inside the face.
    for (let centre = spacing / 2; centre + size / 2 <= length + 1e-9; centre += spacing) {
      emit('fin', { s0: centre - size / 2, s1: centre + size / 2, y0: bottom, y1: top })
    }
  } else if (facade.kind === 'louvreH') {
    for (let centre = bottom + spacing / 2; centre + size / 2 <= top + 1e-9; centre += spacing) {
      for (const [s0, s1] of alongPieces(wall, 0, length)) emit('bar', { s0, s1, y0: centre - size / 2, y1: centre + size / 2 })
    }
  } else if (facade.kind === 'boards') {
    // Boards from the bottom up, each whole under the top: a gap of spacing - size between them.
    for (let low = bottom; low + size <= top + 1e-9; low += spacing) {
      for (const [s0, s1] of alongPieces(wall, 0, length)) emit('bar', { s0, s1, y0: low, y1: low + size })
    }
  } else {
    for (const [s0, s1] of alongPieces(wall, 0, length)) emit('panel', { s0, s1, y0: bottom, y1: top })
  }
  return members
}

export type WalkerBox = { corners: [Vec2, Vec2, Vec2, Vec2]; y0: number; y1: number }

/**
 * v36 (SPEC v36 rule 8): a pattern layer's walker boxes, its outer boxes (one per run, the band's or face's bottom to
 * top, broken at the openings), `gap + cell depth + the most any copy is pushed` deep. v38 (rule 9): on a curved wall
 * each run is broken into pieces of at most CURVE_PIECE, each a plan quadrilateral between the face and the depth.
 */
function patternWalkerBoxes(doc: HouseDoc, wall: Wall, side: Side, facade: Facade): WalkerBox[] {
  if (!facade.pattern) return []
  const face = patternFaceOf(doc, wall, side, facade.gap)
  if (face.height <= 0 || face.length <= 0) return []
  const bottom = bottomOf(wall)
  // Face metres back to the centre line's, where facePoint measures.
  const ratio = faceLine(wall, side, facade.gap)?.ratio ?? 1
  return outerBoxes(facade.pattern, face, placeCopies(facade.pattern, face), facade.gap).flatMap((box) =>
    alongPieces(wall, box.x0 / ratio, box.x1 / ratio).map(([s0, s1]): WalkerBox => ({
      corners: [facePoint(wall, side, s0, 0), facePoint(wall, side, s1, 0), facePoint(wall, side, s1, box.depth), facePoint(wall, side, s0, box.depth)],
      y0: bottom + box.y0,
      y1: bottom + box.y1,
    })),
  )
}

/**
 * The boxes the walker meets from one face's layer: one per run, `gap + depth` deep from the face (`gap + size` for a
 * screen), bottom to top (rule 15). v36: a pattern's are its outer boxes (patternWalkerBoxes).
 */
export function facadeWalkerBoxes(doc: HouseDoc, wall: Wall, side: Side): WalkerBox[] {
  const stored = wall.facade?.[side]
  if (!stored) return []
  const facade = facadeLimits(stored)
  if (facade.kind === 'pattern') return patternWalkerBoxes(doc, wall, side, facade)
  const bottom = bottomOf(wall)
  const top = wallTop(doc, wall)
  if (top <= bottom) return []
  // A screen's walker box is its panel's real thickness (SPEC v16 DECISIONS); louvres and boards use depth.
  const out = facade.gap + (facade.kind === 'screen' ? facade.size : facade.depth)
  return facadeRuns(doc, wall, facade).map(([from, to]) => ({
    corners: [facePoint(wall, side, from, 0), facePoint(wall, side, to, 0), facePoint(wall, side, to, out), facePoint(wall, side, from, out)],
    y0: bottom,
    y1: top,
  }))
}
