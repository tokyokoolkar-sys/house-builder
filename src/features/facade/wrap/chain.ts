// v38 (SPEC v38 rule 11): which wall faces a wrap round corners runs through. Pure: no React, no three.
import { distance } from '../../../core/geometry'
import type { HouseDoc, Id, Side, Vec2, Wall } from '../../../core/types'
import { wallRisesInto, wallsOnLevel } from '../../../core/levels'
import { arcLength, closestAlong, curveBounds, pointAt, type Bounds } from '../../walls/arc'
import { pointKey, samePoint } from '../../walls/planar'

/** One face of a wrap: a wall's side, and whether the wrap runs along it b → a. */
export interface WrapFace {
  wallId: Id
  side: Side
  back: boolean
}
/** The faces in the order the wrap runs; a ring's last face meets its first. */
export interface WrapChain {
  faces: WrapFace[]
  closed: boolean
}

/** Walls standing at bottoms further apart than this do not share a wrap. */
const BASE_STEP = 0.001
/** A wall end this close to another wall's line, away from its ends, meets it there (a T). */
const ON_LINE = 1e-4

export const otherSide = (side: Side): Side => (side === 'left' ? 'right' : 'left')
export const faceKey = (face: { wallId: Id; side: Side }) => `${face.wallId}:${face.side}`

/** The end of the face's wall the walk reaches going ahead (or, `ahead` false, the one it came from). */
const endOf = (face: WrapFace, ahead: boolean): 0 | 1 => (ahead !== face.back ? 1 : 0)
const pointOf = (wall: Wall, end: 0 | 1): Vec2 => (end === 0 ? wall.a : wall.b)

/** Whether p lies on the wall away from both its ends (an end that only comes near p is not its middle). */
function onMiddle(wall: Wall, p: Vec2): boolean {
  if (samePoint(wall.a, p) || samePoint(wall.b, p)) return false
  const along = closestAlong(wall, p)
  if (along <= ON_LINE || along >= arcLength(wall) - ON_LINE) return false
  return distance(pointAt(wall, along), p) <= ON_LINE
}

type End = { wall: Wall; end: 0 | 1 }
/** The walls a wall can meet (wallsMeeting), their ends by point and their bounds, made once per set of levels. */
interface Meeting {
  ends: Map<string, End[]>
  walls: { wall: Wall; bounds: Bounds }[]
}
/** The ends at p, or null where p lies on a wall's middle (a T). */
type EndsAt = (wall: Wall, p: Vec2) => End[] | null

/** endsAt for one walk: each set of levels' walls indexed once, so a long walk stays near linear in its length. */
function meetingsOf(doc: HouseDoc): EndsAt {
  const kept = new Map<string, Meeting>()
  const meetingOf = (wall: Wall): Meeting => {
    // The levels it stands on or rises into: their walls are the ones it can meet (graph's wallsMeeting, which the
    // store's wraps cannot import).
    const levels = doc.levels.filter(({ id }) => id === wall.levelId || wallRisesInto(doc, wall, id))
    const key = levels.map(({ id }) => id).join('\n')
    let meeting = kept.get(key)
    if (!meeting) {
      meeting = { ends: new Map(), walls: [] }
      for (const other of new Set(levels.flatMap(({ id }) => wallsOnLevel(doc, id)))) {
        for (const end of [0, 1] as const) {
          const at = pointKey(end === 0 ? other.a : other.b)
          meeting.ends.set(at, [...(meeting.ends.get(at) ?? []), { wall: other, end }])
        }
        meeting.walls.push({ wall: other, bounds: curveBounds(other) })
      }
      kept.set(key, meeting)
    }
    return meeting
  }
  return (wall, p) => {
    const { ends, walls } = meetingOf(wall)
    for (const { wall: other, bounds } of walls) {
      const near = p.x >= bounds.minX - ON_LINE && p.x <= bounds.maxX + ON_LINE && p.z >= bounds.minZ - ON_LINE && p.z <= bounds.maxZ + ON_LINE
      if (near && onMiddle(other, p)) return null
    }
    return ends.get(pointKey(p)) ?? []
  }
}

/**
 * The face the wrap runs on to from `face` through its wall's end ahead (or behind), or null where it stops: a node
 * where other than exactly two walls meet end to end, an end on another wall's middle, a free end, a wall on another
 * level or standing at another base, or a face `canJoin` turns away.
 */
function neighbour(doc: HouseDoc, endsAt: EndsAt, face: WrapFace, ahead: boolean, canJoin: (face: WrapFace) => boolean): WrapFace | null {
  const wall = doc.walls[face.wallId]
  const p = pointOf(wall, endOf(face, ahead))
  const ends = endsAt(wall, p)
  if (ends?.length !== 2) return null
  const next = ends.find((e) => e.wall.id !== wall.id)
  if (!next) return null
  const { wall: onto, end } = next
  // The node as the other wall sees it too (a tall wall meets the levels it rises into), so a walk agrees both ways.
  if (endsAt(onto, p)?.length !== 2) return null
  if (onto.levelId !== wall.levelId || Math.abs((onto.base ?? 0) - (wall.base ?? 0)) > BASE_STEP) return null
  // Going ahead the walk leaves the node along the next wall; going behind it came in along it.
  const back = ahead ? end === 1 : end === 0
  const walked = face.back ? otherSide(face.side) : face.side
  const found: WrapFace = { wallId: onto.id, side: back ? otherSide(walked) : walked, back }
  return canJoin(found) ? found : null
}

/**
 * The face a walk from `face` reaches through its wall's end ahead (or behind) by the rules of rule 11 whatever face
 * it is (so a face in a wrap too), or null where a walk stops there.
 */
export const faceBeyond = (doc: HouseDoc, face: WrapFace, ahead: boolean): WrapFace | null =>
  doc.walls[face.wallId] ? neighbour(doc, meetingsOf(doc), face, ahead, () => true) : null

/**
 * The faces a wrap started from a face runs through (SPEC v38 rule 11), walked in the face's own direction (a → b):
 * an open chain from its free end behind the face, a ring from the face itself (its seam at the face's start).
 * No faces when the wall is missing or `canJoin` turns the face itself away. `canJoin` must answer the same for a face
 * each time it is asked (it is asked again of the first face when a ring comes back round).
 */
export function wrapChain(doc: HouseDoc, start: { wallId: Id; side: Side }, canJoin: (face: WrapFace) => boolean): WrapChain {
  const first: WrapFace = { wallId: start.wallId, side: start.side, back: false }
  if (!doc.walls[start.wallId] || !canJoin(first)) return { faces: [], closed: false }
  const endsAt = meetingsOf(doc)
  const seen = new Set([first.wallId])
  const ahead: WrapFace[] = []
  for (let face = neighbour(doc, endsAt, first, true, canJoin); face; face = neighbour(doc, endsAt, face, true, canJoin)) {
    if (face.wallId === first.wallId) return { faces: [first, ...ahead], closed: face.side === first.side && !face.back }
    if (seen.has(face.wallId)) break
    seen.add(face.wallId)
    ahead.push(face)
  }
  const behind: WrapFace[] = []
  for (let face = neighbour(doc, endsAt, first, false, canJoin); face && !seen.has(face.wallId); face = neighbour(doc, endsAt, face, false, canJoin)) {
    seen.add(face.wallId)
    behind.push(face)
  }
  return { faces: [...behind.reverse(), first, ...ahead], closed: false }
}
