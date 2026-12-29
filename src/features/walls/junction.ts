// Dragging a wall junction (SPEC v9 Q12): every wall of the level that ends at one point moves that end
// with it, then lands the way a moved group does, so it joins and splits what it now touches and is
// refused wherever drawing it there would be.
import { LOCKED, lockedIn, lockedWallChanged } from '../../core/lockFlags'
import { distance } from '../../core/geometry'
import { lotHalf } from '../../core/lot'
import type { FreeShape, HouseDoc, Id, Opening, Vec2, Wall } from '../../core/types'
import { isPublished } from '../../core/untouched'
import { spanEndsAt } from '../openings/corner'
import { specProblem } from '../openings/placement'
import { standingOf } from '../openings/runs'
import { followWalls, onWallAt, shapesOn } from '../shapes/attach'
import { arcLength } from './arc'
import { edited, onLot } from './graph'
import { formatMetres } from './label'
import { healJoints, placeWall } from './place'
import { samePoint } from './planar'

/** a wall end this close to a point is at it, metres */
const SAME_END = 0.001
/** no wall may be left shorter than this, measured end to end */
export const MIN_WALL = 0.1
/** float noise in a distance */
const SLACK = 1e-9
/** v57: 100 m halved so often is under a thousandth of a millimetre */
const ARC_HALVINGS = 40
/** v57: how finely the way to the lot's edge is looked along for the place where a bow leaves the lot */
const BOW_STEPS = 64
/** and how far before that place it stops, metres */
const BOW_CLEAR = 1e-6
export const NO_WALL = 'No wall ends here'
export const TOO_SHORT = 'A wall must be at least 0.1 m long'

export interface WallEnd {
  wallId: Id
  end: 'a' | 'b'
}

/** Walls, openings and shapes are replaced, never edited, so shallow copies leave the given doc alone. */
const workingCopy = (doc: HouseDoc): HouseDoc => ({ ...doc, walls: { ...doc.walls }, openings: { ...doc.openings }, shapes: { ...doc.shapes } })

const near = (p: Vec2, q: Vec2) => distance(p, q) <= SAME_END + SLACK

/** The walls of `levelId` with an end at `point` (within 1 mm). A tall wall belongs to its own level only. */
export function wallsEndingAt(doc: HouseDoc, levelId: Id, point: Vec2): WallEnd[] {
  const found: WallEnd[] = []
  for (const wall of Object.values(doc.walls)) {
    if (wall.levelId !== levelId) continue
    if (near(wall.a, point)) found.push({ wallId: wall.id, end: 'a' })
    else if (near(wall.b, point)) found.push({ wallId: wall.id, end: 'b' })
  }
  return found
}

/** The wall with that end at `to`. Its bulge stays, held to ±(new chord)/2 so that it is a half circle at most. */
function withEndAt(wall: Wall, end: 'a' | 'b', to: Vec2): Wall {
  const moved = structuredClone(wall)
  moved[end] = { ...to }
  const limit = distance(moved.a, moved.b) / 2
  // "+ 0" turns -0 into 0.
  moved.bulge = Math.max(-limit, Math.min(limit, moved.bulge)) + 0
  return moved
}

/**
 * The walls that move with the junction at `from`, as they would stand with it at `to`, before any rule
 * has looked at them: what a drag draws as its ghost, also where it is refused.
 */
export function movedWalls(doc: HouseDoc, levelId: Id, from: Vec2, to: Vec2): Wall[] {
  return wallsEndingAt(doc, levelId, from).map(({ wallId, end }) => withEndAt(doc.walls[wallId], end, to))
}

/** The wall's other end, and the way to this one. */
function chordTo(wall: Wall, end: 'a' | 'b'): { from: Vec2; way: Vec2 } {
  const [from, to] = end === 'a' ? [wall.b, wall.a] : [wall.a, wall.b]
  const chord = distance(from, to)
  return { from, way: { x: (to.x - from.x) / chord, z: (to.z - from.z) / chord } }
}

/**
 * v57 (SPEC v57 rule 14): how short and how long the wall can be made at that end, which goes along its chord: from the shortest
 * wall there is to where it meets the lot's edge. A curved one stops where its bow would leave the lot, as the house refuses it there.
 */
export function lengthsTo(doc: HouseDoc, wall: Wall, end: 'a' | 'b'): { min: number; max: number } {
  const { from, way } = chordTo(wall, end)
  const half = lotHalf(doc)
  const room = (axis: 'x' | 'z') => (way[axis] === 0 ? Infinity : (Math.sign(way[axis]) * half[axis] - from[axis]) / way[axis])
  const reaching = (far: number) => withEndAt(wall, end, { x: from.x + way.x * far, z: from.z + way.z * far })
  const now = distance(wall.a, wall.b)
  const upTo = (last: number): number => {
    if (wall.bulge === 0) return last
    let fits = now
    let off = last
    for (let i = 1; i <= BOW_STEPS; i++) {
      off = i === BOW_STEPS ? last : now + ((last - now) * i) / BOW_STEPS
      if (!onLot(doc, reaching(off))) break
      fits = off
    }
    for (let i = 0; fits !== off && i < ARC_HALVINGS; i++) {
      const middle = (fits + off) / 2
      if (onLot(doc, reaching(middle))) fits = middle
      else off = middle
    }
    // A hair before that: a length is turned back into a place for its end, and is not to be over by a rounding.
    return fits === last ? last : fits + Math.sign(now - fits) * BOW_CLEAR
  }
  return { min: arcLength(reaching(upTo(MIN_WALL))), max: arcLength(reaching(upTo(Math.min(room('x'), room('z'))))) }
}

/** v57 (SPEC v57 rule 14): where that end stands for the wall to be `length` long, along its chord: the other end and how far it bows stay. */
export function endForLength(wall: Wall, end: 'a' | 'b', length: number): Vec2 {
  const { from, way } = chordTo(wall, end)
  const at = (far: number): Vec2 => ({ x: from.x + way.x * far, z: from.z + way.z * far })
  if (wall.bulge === 0) return at(length)
  // The longer the chord, the longer the arc over it, and never shorter than the chord.
  let [short, long] = [0, length]
  for (let i = 0; i < ARC_HALVINGS; i++) {
    const middle = (short + long) / 2
    if (arcLength(withEndAt(wall, end, at(middle))) < length) short = middle
    else long = middle
  }
  return at(long)
}

/** What a drag's label says: the moved walls' new lengths, like "4.5 m · 3 m". */
export const junctionLabel = (walls: readonly Wall[]): string => walls.map((wall) => formatMetres(arcLength(wall))).join(' · ')

/** A point where selected walls end, and those walls. */
export interface Junction {
  point: Vec2
  wallIds: Id[]
}

/** The distinct ends of these walls of `levelId`, each with the walls ending there: a corner two of them share is one. */
export function selectedJunctions(doc: HouseDoc, levelId: Id, wallIds: readonly Id[]): Junction[] {
  const found: Junction[] = []
  for (const id of wallIds) {
    const wall = Object.hasOwn(doc.walls, id) ? doc.walls[id] : undefined
    if (wall?.levelId !== levelId) continue
    for (const end of [wall.a, wall.b]) {
      const here = found.find(({ point }) => near(point, end))
      if (!here) found.push({ point: { ...end }, wallIds: [id] })
      else if (!here.wallIds.includes(id)) here.wallIds.push(id)
    }
  }
  return found
}

type Moved = { doc: HouseDoc } | { error: string }

/** v57 (letting go in time): the last move asked about in a published house, and what came of it. */
let asked: { doc: HouseDoc; levelId: Id; from: Vec2; to: Vec2; moved: Moved } | null = null

/**
 * The doc with the junction at `from` moved to `to`, or the first reason it cannot be. Every wall of
 * `levelId` ending there moves that end, selected or not; each keeps its finishes, bands and height
 * fields, and its bulge as far as the new chord allows. An opening keeps its distance from the wall's
 * other end (v16: one that ended at the moved end keeps ending there), and so does an attached shape (held within the wall's length). The walls then land by
 * placeWall, which is insertWalls' rule for a wall that keeps every field: they split what they now
 * touch and are split by it, and the joints they left behind heal.
 * The given doc is not touched; the caller writes the result as one commit.
 */
/**
 * Moves the corner at `from` to `to`, or says why not. A locked wall never moves, nor is split, joined or removed:
 * a corner it shares is refused "Locked" (SPEC v14 rule 14).
 */
export function moveJunction(doc: HouseDoc, levelId: Id, from: Vec2, to: Vec2): Moved {
  if (samePoint(from, to)) return { doc }
  // v57: the ghost asks at every step of the hand, and letting go asks for its last step once more. It is given out that once and
  // no more: the house it holds is then written into.
  const last = asked
  asked = null
  if (last && last.doc === doc && last.levelId === levelId && [last.from.x === from.x, last.from.z === from.z, last.to.x === to.x, last.to.z === to.z].every(Boolean)) return last.moved
  const moved = moveChecked(doc, levelId, from, to)
  if (isPublished(doc)) asked = { doc, levelId, from: { ...from }, to: { ...to }, moved }
  return moved
}

function moveChecked(doc: HouseDoc, levelId: Id, from: Vec2, to: Vec2): Moved {
  if (wallsEndingAt(doc, levelId, from).some(({ wallId }) => lockedIn(doc, { kind: 'wall', id: wallId }))) return { error: LOCKED }
  const result = moveUnlocked(doc, levelId, from, to)
  if ('doc' in result && lockedWallChanged(doc, result.doc)) return { error: LOCKED }
  return result
}

function moveUnlocked(doc: HouseDoc, levelId: Id, from: Vec2, to: Vec2): Moved {
  if (samePoint(from, to)) return { doc }
  const ending = wallsEndingAt(doc, levelId, from)
  if (ending.length === 0) return { error: NO_WALL }

  const next = workingCopy(doc)
  const moved: Wall[] = []
  const carried: Opening[] = []
  const carriedShapes: FreeShape[] = []
  const vacated: Vec2[] = []
  for (const { wallId, end } of ending) {
    const old = doc.walls[wallId]
    const wall = withEndAt(old, end, to)
    if (distance(wall.a, wall.b) < MIN_WALL - SLACK) return { error: TOO_SHORT }
    // Offsets run from a, so only a moved a end shifts them: the new length less the old puts each
    // opening the same distance from b as before.
    const shift = end === 'a' ? arcLength(wall) - arcLength(old) : 0
    for (const opening of Object.values(doc.openings)) {
      if (opening.wallId !== wallId) continue
      // v16: one whose span ended at the moved end still ends there, as a corner window does (SPEC v16 rule 11).
      const stuck = spanEndsAt(old, opening, end === 'a' ? 0 : 1)
      // v44: one from end to end keeps its far end too, as wide as the wall now is (SPEC v44 F6).
      const both = stuck && spanEndsAt(old, opening, end === 'a' ? 1 : 0)
      const offset = both ? arcLength(wall) / 2 : !stuck ? opening.offset + shift : end === 'a' ? opening.width / 2 : arcLength(wall) - opening.width / 2
      carried.push({ ...structuredClone(opening), offset, ...(both ? { width: arcLength(wall) } : {}) })
      delete next.openings[opening.id]
    }
    for (const shape of shapesOn(doc, wallId)) {
      carriedShapes.push(onWallAt(shape, wallId, shape.attach.offset + shift))
      delete next.shapes[shape.id]
    }
    delete next.walls[wallId]
    moved.push(wall)
    vacated.push(old[end])
  }

  // Each opening must still fit its wall, by the rule that placed it.
  const probe = workingCopy(doc)
  for (const wall of moved) probe.walls[wall.id] = wall
  for (const opening of carried) probe.openings[opening.id] = opening
  for (const opening of carried) {
    // v44 (SPEC v44 F7): one that stood on its wall alone on its own storey, as every opening did before, by that rule
    // as today (one up through a floor too); one that runs on past its wall stays where it is, red if it no longer stands.
    if (standingOf(doc, doc.openings[opening.id]).carriers.filter((c) => c.storey === 0).length > 1) continue
    // An opening already above its wall's top (SPEC v5) is not refused for that: it may stand as it is.
    const problem = specProblem(probe, opening.wallId, opening, opening.offset, opening.id, opening.sill + opening.height)
    if (problem) return { error: problem }
  }

  // Only the ends that moved are left behind: at the far ends the same walls stand again.
  healJoints(next, vacated)
  for (const opening of carried) next.openings[opening.id] = opening
  for (const shape of carriedShapes) next.shapes[shape.id] = shape
  for (const wall of moved) {
    const placed = placeWall(next, wall)
    if ('error' in placed) return placed
  }
  // A shape is never refused (SPEC v10 Q23): one past a shortened wall's end stays at that end.
  followWalls(next, carriedShapes.map((shape) => shape.id))
  // v44 (SPEC v44 F7): an opening it leaves where it may not stand stays, red; one left with a wall ending on it is refused.
  const result = edited(doc, next, 'keep')
  return 'error' in result ? result : { doc: next }
}
