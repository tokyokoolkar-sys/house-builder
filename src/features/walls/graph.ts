// Adding and bending walls so that every junction is an endpoint.
import { GROUND_LEVEL_ID, OPENING_END_MARGIN } from '../../core/constants'
import { lotHalf, type HasLot } from '../../core/lot'
import { facadesOnPiece } from '../../core/facadePattern'
import { facadeLimits } from '../../core/openingShape'
import { faceLength } from '../facade/wrap/stretch'
import { DEFAULT_FINISH } from '../../core/finishes'
import { distance } from '../../core/geometry'
import { bottomOf, levelHeight, wallRisesInto, wallsOnLevel } from '../../core/levels'
import { putBase, standingBase } from '../../core/standing'
import type { HouseDoc, Id, Opening, Vec2, Wall } from '../../core/types'
import { pullBackFromPlainEnds } from '../openings/cornerEnd'
import { anchored } from '../openings/runs'
import { brokenText, CROSSES_OPENING, newlyBroken, WALL_MEETS } from '../openings/stand'
import { followWall, followWalls, freed, onWallAt, shapesOn } from '../shapes/attach'
import { arcLength, closestAlong, curveBounds, isCovered, liesAlong, mayMeet, meetingPoints, orderAlong, pointAt, subBulge, tangentAt } from './arc'
import { samePoint, TOLERANCE } from './planar'
import { asOneLevel, junctionsOf, type Member } from './wallShape'

export { liesAlong }

/** a, b and the bulge of the arc between them (0, straight, when left out) */
export type Segment = [a: Vec2, b: Vec2, bulge?: number]
export type InsertResult = { doc: HouseDoc } | { error: string } | { unchanged: true }

export const BLOCKED = CROSSES_OPENING
const TOO_FAR = 'A wall can bow into a half circle at most'
const NO_ROOM = 'A door or window would no longer fit on the wall'
const OFF_LOT = 'Walls must stay on the lot'
const SWALLOWED = "A door or window can't be merged into another wall"
const SHARP = "Walls can't meet at less than 30°"
const TALL_HERE = 'A tall wall already stands here'

/** walls that share an end must leave it at least this far apart */
const MIN_JUNCTION_ANGLE = Math.PI / 6
const ANGLE_SLACK = 1e-9

/** Walls, openings, shapes and repeats are replaced, never edited, so shallow copies leave the given doc alone. */
const workingCopy = (doc: HouseDoc): HouseDoc => ({
  ...doc,
  walls: { ...doc.walls },
  openings: { ...doc.openings },
  shapes: { ...doc.shapes },
  repeats: { ...doc.repeats },
})

/**
 * v13 (SPEC rule 15): a repeat keeps a member wall that is split or joined. Every repeat holding `wallId` holds
 * `pieces` in its place instead (those not already in a repeat). Repeats are replaced, never edited in place, so a
 * working copy whose `repeats` record is its own leaves the given doc alone.
 */
export function keepInRepeats(doc: HouseDoc, wallId: Id, pieces: readonly Id[]): void {
  const taken = new Set(
    Object.values(doc.repeats).flatMap((r) => r.members.filter((m) => m.kind === 'wall' && m.id !== wallId).map((m) => m.id)),
  )
  for (const repeat of Object.values(doc.repeats)) {
    if (!repeat.members.some((m) => m.kind === 'wall' && m.id === wallId)) continue
    const members = repeat.members.flatMap((m) =>
      m.kind === 'wall' && m.id === wallId ? pieces.filter((id) => id === wallId || !taken.has(id)).map((id) => ({ kind: 'wall' as const, id })) : [m],
    )
    doc.repeats = { ...doc.repeats, [repeat.id]: { ...repeat, members } }
  }
}

const openingsOn = (doc: HouseDoc, wallId: Id): Opening[] =>
  Object.values(doc.openings).filter((o) => o.wallId === wallId)

/**
 * The walls an edit of this wall can meet: those on its own level and on every level it rises
 * into, tall walls from below included, and none that is too far off to touch it. Splits, covering and junctions go no
 * further.
 */
export function wallsMeeting(doc: HouseDoc, wall: Wall): Wall[] {
  // The boxes first: they leave a handful of a large house's walls to ask the rest of.
  const near = Object.values(doc.walls).filter((other) => mayMeet(wall, other))
  const levels = doc.levels.filter(({ id }) => id === wall.levelId || wallRisesInto(doc, wall, id))
  return [...new Set(levels.flatMap(({ id }) => wallsOnLevel(doc, id, near)))]
}

/**
 * Splits one wall of `doc` (a working copy) at those of `points` that lie
 * strictly inside it, moving its openings and attached shapes onto the pieces, and
 * gives the pieces' ids from a to b. v44 (SPEC v44 F7): a split may fall inside an opening, which then runs on across
 * the joint; the edit is refused at its end (edited) if the opening no longer stands, a wall drawn into it say.
 */
export function splitWall(doc: HouseDoc, wall: Wall, points: readonly Vec2[]): Id[] {
  const length = arcLength(wall)
  const inside = points.filter((p) => {
    const along = closestAlong(wall, p)
    return along > TOLERANCE && along < length - TOLERANCE
  })
  const cuts = orderAlong(wall, inside)
  if (cuts.length === 0) return [wall.id]

  const starts = [0, ...cuts.map((p) => closestAlong(wall, p))]
  const openings = openingsOn(doc, wall.id)

  const ends = [wall.a, ...cuts, wall.b]
  const stops = [...starts, length]
  // The piece at the original a keeps the id.
  const ids: Id[] = [wall.id, ...cuts.map(() => crypto.randomUUID())]
  ids.forEach((id, i) => {
    const bulge = subBulge(wall, stops[i], stops[i + 1])
    // A deep copy: pieces must not share finish objects.
    const piece: Wall = { ...structuredClone(wall), id, a: { ...ends[i] }, b: { ...ends[i + 1] }, bulge }
    // v36 (SPEC v36 rule 5): a pattern is measured from the piece's own start; a band wholly off the piece leaves it none.
    const facade = facadesOnPiece(piece.facade, stops[i], stops[i + 1])
    if (facade) piece.facade = facade
    else delete piece.facade
    // v38 (SPEC v38 rules 12 and 17): each piece of a wrapped face keeps the wrap with its own `at`, the wrap's metres
    // at its own start (at its end when the wrap runs back), along the face's line, so no copy moves.
    for (const side of ['left', 'right'] as const) {
      const layer = piece.facade?.[side]
      if (!layer?.wrap) continue
      const ratio = length > 0 ? faceLength(wall, side, facadeLimits(layer).gap) / length : 1
      const from = layer.wrap.back ? length - stops[i + 1] : stops[i]
      piece.facade = { ...piece.facade, [side]: { ...layer, wrap: { ...layer.wrap, at: layer.wrap.at + ratio * from } } }
    }
    doc.walls[id] = piece
  })
  for (const opening of openings) {
    const piece = starts.findLastIndex((start) => start <= opening.offset)
    // An offset before the wall (only a hand-edited file) stays on the first piece.
    const i = Math.max(0, piece)
    doc.openings[opening.id] = { ...opening, wallId: ids[i], offset: opening.offset - starts[i] }
  }
  // An attached shape goes to the piece holding its offset, as an opening does (SPEC v10 Q14).
  for (const shape of shapesOn(doc, wall.id)) {
    const i = Math.max(0, starts.findLastIndex((start) => start <= shape.attach.offset))
    doc.shapes[shape.id] = followWall(doc, onWallAt(shape, ids[i], shape.attach.offset - starts[i]))
  }
  keepInRepeats(doc, wall.id, ids)
  return ids
}

/** Splits every one of `walls` where `curve` crosses or touches it. Gives the points where `curve` itself has to be split. */
export function splitWallsAlong(doc: HouseDoc, curve: Pick<Wall, 'a' | 'b' | 'bulge'>, walls: readonly Wall[]): Vec2[] {
  const splits: Vec2[] = []
  for (const wall of walls) {
    if (samePoint(wall.a, wall.b)) continue
    const shared = meetingPoints(curve, wall)
    splits.push(...shared)
    splitWall(doc, wall, shared)
  }
  return splits
}

/** The direction the wall leaves that end of it in. */
function leaving({ wall, end }: Member): Vec2 {
  const tangent = tangentAt(wall, end === 0 ? 0 : arcLength(wall))
  return end === 0 ? tangent : { x: -tangent.x, z: -tangent.z }
}

/** Whether an edit leaves a wall it made or changed too close in angle to one it shares an end with. */
function meetsSharply(before: HouseDoc, after: HouseDoc): boolean {
  const isNew = ({ wall }: Member) => before.walls[wall.id] !== after.walls[wall.id]
  const sharp = (meeting: Member[]) =>
    meeting.some((one, i) =>
      meeting.slice(i + 1).some((other) => {
        if (!isNew(one) && !isNew(other)) return false
        const [p, q] = [leaving(one), leaving(other)]
        const angle = Math.atan2(Math.abs(p.x * q.z - p.z * q.x), p.x * q.x + p.z * q.z)
        return angle < MIN_JUNCTION_ANGLE - ANGLE_SLACK
      }),
    )
  // Level by level: a tall wall shares its ends with the walls of every level it rises into.
  return after.levels.some(({ id }) => junctionsOf(asOneLevel(wallsOnLevel(after, id))).some(sharp))
}

/**
 * How an edit treats an opening that stood and would no longer stand (SPEC v44 F7): `refuse` it (drawing a wall, a
 * split, a height), or `keep` it in its place, drawn red (rule 4: moving, bending or healing walls, a group's move),
 * still refusing a wall left ending on its glass.
 */
export type Breaking = 'refuse' | 'keep'

/**
 * The edited doc, unless it holds a junction too sharp to build, or (v44, SPEC v44 F7) leaves an opening that stood
 * where it may not, as `breaking` says. v44 (SPEC v44 F5): each opening is then anchored again on the wall under its
 * centre.
 */
export function edited(before: HouseDoc, after: HouseDoc, breaking: Breaking = 'refuse'): InsertResult {
  if (meetsSharply(before, after)) return { error: SHARP }
  const broken = newlyBroken(before, after, breaking === 'keep' ? (problem) => problem === WALL_MEETS : undefined)
  if (broken) return { error: brokenText(after, broken) }
  // v16: a wall end this edit made no longer a corner end lets go of the openings that ended there.
  pullBackFromPlainEnds(after, before)
  for (const opening of Object.values(after.openings)) {
    const again = anchored(after, opening)
    if (again !== opening) after.openings[opening.id] = again
  }
  return { doc: after }
}

/** How a new wall comes to stand; the tools ask for it. */
export interface WallHow {
  /** v13 (SPEC rule 10): on the platform under its middle */
  stand?: boolean
  /** v57 (SPEC v57 rule 8): a low wall, this tall over what it stands on; one as high as its level or higher is no low wall */
  low?: number
}

/** A wall of the default finish on that line, as the tools lay it. */
export function newWall(doc: HouseDoc, line: Omit<Wall, 'finish'>, { stand = false, low }: WallHow): Wall {
  const wall: Wall = { ...line, finish: { left: DEFAULT_FINISH.wall(), right: DEFAULT_FINISH.wall() } }
  if (stand) putBase(wall, standingBase(doc, wall.levelId, pointAt(wall, arcLength(wall) / 2)))
  const top = low === undefined ? Infinity : Math.round((bottomOf(wall) + low) * 1e6) / 1e6
  if (top < levelHeight(doc, wall.levelId)) wall.low = top
  return wall
}

/**
 * Inserts the segments on one level, in order, splitting new and existing walls of that
 * level (tall walls rising into it included) wherever they meet and never duplicating a
 * stretch of wall. Refused along a tall wall from below. The given doc is not touched.
 */
export function insertWalls(
  doc: HouseDoc,
  segments: Segment[],
  levelId: Id = GROUND_LEVEL_ID,
  /** the thickness and body new walls take; none = a 15 cm wall centred (SPEC v12 rule 11) */
  fields: Pick<Wall, 'thickness' | 'offset'> = {},
  how: WallHow = {},
): InsertResult {
  const next = workingCopy(doc)
  let added = false

  for (const [from, to, bulge = 0] of segments) {
    const drawn = { a: from, b: to, bulge }
    if (samePoint(from, to)) continue
    const met = wallsOnLevel(next, levelId)
    if (liesAlong(drawn, met.filter((wall) => wall.levelId !== levelId))) return { error: TALL_HERE }
    // A segment that adds nothing must not split anything either.
    if (isCovered(drawn, met)) continue

    const splits = splitWallsAlong(next, drawn, met)

    const existing = wallsOnLevel(next, levelId)
    const points = orderAlong(drawn, [from, to, ...splits])
    for (let i = 0; i + 1 < points.length; i++) {
      const [a, b] = [points[i], points[i + 1]]
      const piece = { a, b, bulge: subBulge(drawn, closestAlong(drawn, a), closestAlong(drawn, b)) }
      if (isCovered(piece, existing)) continue
      const id = crypto.randomUUID()
      next.walls[id] = newWall(doc, { id, levelId, a: { ...a }, b: { ...b }, bulge: piece.bulge, ...fields }, how)
      added = true
    }
  }

  return added ? edited(doc, next) : { unchanged: true }
}

/** Why the wall's own openings cannot stay at their offsets on the bent wall, if they cannot. */
function openingTrouble(bent: Wall, openings: readonly Opening[]): string | null {
  const length = arcLength(bent)
  // Offsets stay put, so openings that were clear of each other still are.
  for (const { width, offset } of openings) {
    const start = offset - width / 2
    const end = offset + width / 2
    // v16: every fill bends with the wall (SPEC v16 rule 7), so no curve is too tight for one.
    if (start < OPENING_END_MARGIN - TOLERANCE || end > length - OPENING_END_MARGIN + TOLERANCE) return NO_ROOM
  }
  return null
}

/** Whether the whole curve, bow included, is on the doc's lot. */
export function onLot(lot: HasLot, curve: Wall): boolean {
  const { minX, maxX, minZ, maxZ } = curveBounds(curve)
  const half = lotHalf(lot)
  return Math.max(-minX, maxX) <= half.x + TOLERANCE && Math.max(-minZ, maxZ) <= half.z + TOLERANCE
}

/**
 * Gives the wall a new bulge, splitting it and any wall it now crosses or
 * touches. Stretches another wall already draws are dropped, and the first piece
 * left keeps the id. The given doc is not touched.
 */
export function bendWall(doc: HouseDoc, wallId: Id, bulge: number): InsertResult {
  const wall = doc.walls[wallId]
  if (!wall || samePoint(wall.a, wall.b) || Math.abs(bulge - wall.bulge) <= TOLERANCE) return { unchanged: true }
  if (Math.abs(bulge) > distance(wall.a, wall.b) / 2 + TOLERANCE) return { error: TOO_FAR }

  const bent = { ...wall, bulge }
  const trouble = openingTrouble(bent, openingsOn(doc, wallId))
  if (trouble) return { error: trouble }
  if (!onLot(doc, bent)) return { error: OFF_LOT }

  const next = workingCopy(doc)
  delete next.walls[wallId]
  const met = wallsMeeting(next, bent)
  // Walls never merge across levels, so lying along one of another level is refused outright.
  if (liesAlong(bent, met.filter((other) => other.levelId !== wall.levelId))) return { error: TALL_HERE }
  const splits = splitWallsAlong(next, bent, met)
  const others = wallsMeeting(next, bent).filter((other) => other.levelId === wall.levelId)
  next.walls[wallId] = bent
  const pieces = splitWall(next, bent, splits)

  const covered = new Set(pieces.filter((id) => isCovered(next.walls[id], others)))
  if (covered.size > 0) {
    if (Object.values(next.openings).some((o) => covered.has(o.wallId))) return { error: SWALLOWED }
    // A shape on a stretch that another wall already draws stays where it stands, attached to nothing.
    for (const id of covered) for (const shape of shapesOn(next, id)) next.shapes[shape.id] = freed(next, followWall(next, shape))
    for (const id of covered) delete next.walls[id]
    const heir = pieces.find((id) => !covered.has(id))
    if (heir && covered.has(wallId)) {
      next.walls[wallId] = { ...next.walls[heir], id: wallId }
      delete next.walls[heir]
      for (const opening of openingsOn(next, heir)) next.openings[opening.id] = { ...opening, wallId }
      for (const shape of shapesOn(next, heir)) next.shapes[shape.id] = onWallAt(shape, wallId, shape.attach.offset)
    }
  }
  // The shapes keep their offsets, as the openings do, and stand where the bent wall now puts them.
  for (const id of new Set([wallId, ...pieces])) followWalls(next, shapesOn(next, id).map((shape) => shape.id))
  // v44 (SPEC v44 decision Q5): a joint under a window bent out of line keeps the window, red.
  return edited(doc, next, 'keep')
}

/**
 * Gives the wall new tall fields. Rising into a level splits it and the walls there wherever they
 * meet, as drawing it there would, so every junction stays a wall end; a junction too sharp, or a
 * split inside an opening, is refused. The given doc is not touched.
 */
export function raiseWall(doc: HouseDoc, wallId: Id, fields: TallFields): InsertResult {
  const raised = raisedWall(doc, wallId, fields)
  return 'doc' in raised ? edited(doc, raised.doc) : raised
}

type TallFields = Pick<Wall, 'height' | 'heightTo' | 'low'>

/** v57: the same before the house is looked over (edited), which takes longest: raising many walls does that once, after them all. */
export function raisedWall(doc: HouseDoc, wallId: Id, fields: TallFields): InsertResult {
  const wall = doc.walls[wallId]
  if (!wall) return { unchanged: true }
  const changed: Wall = { ...wall }
  delete changed.height
  delete changed.heightTo
  delete changed.low
  // v17: a low wall stops under its level's top, so it cannot also follow the roof (SPEC v17 rule 1).
  if (fields.low !== undefined) delete changed.toRoof
  Object.assign(changed, fields)

  const next = workingCopy(doc)
  delete next.walls[wallId]
  // Only the levels it newly rises into hold walls it has not met yet.
  const met = wallsMeeting(next, changed).filter((other) => other.levelId !== wall.levelId && !wallRisesInto(doc, wall, other.levelId))
  if (liesAlong(changed, met)) return { error: 'A wall upstairs already stands here; delete it first' }
  const splits = splitWallsAlong(next, changed, met)
  next.walls[wallId] = changed
  splitWall(next, changed, splits)
  return { doc: next }
}
