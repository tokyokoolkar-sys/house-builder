// v38 (SPEC v38 rule 11): which wall faces a wrap round corners runs through. Pure: no React, no three.
import { distance } from '../../../core/geometry'
import type { HouseDoc, Id, Side, Vec2, Wall } from '../../../core/types'
import { closestAlong, pointAt } from '../../walls/arc'
import { wallsMeeting } from '../../walls/graph'
import { samePoint } from '../../walls/planar'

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

/** Whether p lies on the wall away from both its ends. */
function onMiddle(wall: Wall, p: Vec2): boolean {
  if (samePoint(wall.a, p) || samePoint(wall.b, p)) return false
  return distance(pointAt(wall, closestAlong(wall, p)), p) <= ON_LINE
}

/**
 * The face the wrap runs on to from `face` through its wall's end ahead (or behind), or null where it stops: a node
 * where other than exactly two walls meet end to end, an end on another wall's middle, a free end, a wall on another
 * level or standing at another base, or a face `canJoin` turns away.
 */
function neighbour(doc: HouseDoc, face: WrapFace, ahead: boolean, canJoin: (face: WrapFace) => boolean): WrapFace | null {
  const wall = doc.walls[face.wallId]
  const p = pointOf(wall, endOf(face, ahead))
  const meeting = wallsMeeting(doc, wall)
  const ends: { wall: Wall; end: 0 | 1 }[] = []
  for (const other of meeting) {
    if (samePoint(other.a, p)) ends.push({ wall: other, end: 0 })
    if (samePoint(other.b, p)) ends.push({ wall: other, end: 1 })
    if (onMiddle(other, p)) return null
  }
  if (ends.length !== 2) return null
  const next = ends.find((e) => e.wall.id !== wall.id)
  if (!next) return null
  const { wall: onto, end } = next
  if (onto.levelId !== wall.levelId || Math.abs((onto.base ?? 0) - (wall.base ?? 0)) > BASE_STEP) return null
  // Going ahead the walk leaves the node along the next wall; going behind it came in along it.
  const back = ahead ? end === 1 : end === 0
  const walked = face.back ? otherSide(face.side) : face.side
  const found: WrapFace = { wallId: onto.id, side: back ? otherSide(walked) : walked, back }
  return canJoin(found) ? found : null
}

/**
 * The faces a wrap started from a face runs through (SPEC v38 rule 11), walked in the face's own direction (a → b):
 * an open chain from its free end behind the face, a ring from the face itself (its seam at the face's start).
 * No faces when the wall is missing or `canJoin` turns the face itself away.
 */
export function wrapChain(doc: HouseDoc, start: { wallId: Id; side: Side }, canJoin: (face: WrapFace) => boolean): WrapChain {
  const first: WrapFace = { wallId: start.wallId, side: start.side, back: false }
  if (!doc.walls[start.wallId] || !canJoin(first)) return { faces: [], closed: false }
  const seen = new Set([first.wallId])
  const ahead: WrapFace[] = []
  for (let face = neighbour(doc, first, true, canJoin); face; face = neighbour(doc, face, true, canJoin)) {
    if (face.wallId === first.wallId) return { faces: [first, ...ahead], closed: face.side === first.side && !face.back }
    if (seen.has(face.wallId)) break
    seen.add(face.wallId)
    ahead.push(face)
  }
  const behind: WrapFace[] = []
  for (let face = neighbour(doc, first, false, canJoin); face && !seen.has(face.wallId); face = neighbour(doc, face, false, canJoin)) {
    seen.add(face.wallId)
    behind.push(face)
  }
  return { faces: [...behind.reverse(), first, ...ahead], closed: false }
}
