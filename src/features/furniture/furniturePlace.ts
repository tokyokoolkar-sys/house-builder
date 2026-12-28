// v18: where a piece placed or dragged to `point` lands (SPEC v18 rule 7): its back against the nearest straight wall
// face within FURNITURE_SNAP, turned to face away from it, then a side against a wall across it (a bed in a corner).
// Pure: the tool's ghost and the drag both call it, so the click places exactly what the ghost shows.
import { FURNITURE_SNAP } from '../../core/constants'
import { snapsOff, toCentimetre } from '../../core/noSnap'
import type { FurnitureKind, HouseDoc, Id, Vec2 } from '../../core/types'
import { straightFaces } from '../../core/wallFaces'
import { hangsFromCeiling, kindInfo, normalDeg } from './furnitureKinds'
import { furnitureCorners } from './furniturePose'
import { isPlant } from './plants'

export interface Placed {
  at: Vec2
  rotationDeg: number
  /** the walls the body was put against: its back's, and a side's */
  snapped: { back?: Id; side?: Id }
}

export interface PlaceOptions {
  /** the body's plan size; absent = the kind's catalogue size (a ghost) */
  size?: { width: number; depth: number }
  /** degrees added to the facing a back snap decides: the user's own turn while the snap holds */
  turnDeg?: number
}

/** One face of a straight wall: a point on it (the a end), along a→b, and its outward normal. */
interface Face {
  wallId: Id
  from: Vec2
  along: Vec2
  normal: Vec2
  length: number
}

/** Walls at 60..120° to the back wall count as a corner: |cos| at most this. */
const CORNER_COS = 0.5

const dot = (a: Vec2, b: Vec2) => a.x * b.x + a.z * b.z
const minus = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, z: a.z - b.z })
const tidy = (metres: number) => Math.round(metres * 1e6) / 1e6 + 0

/** Both faces of every straight wall of the level (low and hidden walls too; arcs are left out), each its own thickness. */
function facesOf(doc: HouseDoc, levelId: Id): Face[] {
  const out: Face[] = []
  for (const wall of Object.values(doc.walls)) {
    if (wall.levelId !== levelId) continue
    const faces = straightFaces(wall)
    if (!faces) continue
    const length = Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z)
    const along = { x: (wall.b.x - wall.a.x) / length, z: (wall.b.z - wall.a.z) / length }
    // The left normal of a→b, as straightFaces has it.
    const left = { x: along.z, z: -along.x }
    out.push({ wallId: wall.id, from: faces[0][0], along, normal: left, length })
    out.push({ wallId: wall.id, from: faces[1][0], along, normal: { x: -left.x, z: -left.z }, length })
  }
  return out
}

/** The turn that puts a piece's front (+z of its frame) along `normal`, so its back faces the wall. */
const facingDeg = (normal: Vec2): number => (Math.atan2(-normal.x, normal.z) * 180) / Math.PI

/** How far the body, centred on 0 and turned, reaches from its centre against `normal` (toward the face). */
function reach(size: { width: number; depth: number }, rotationDeg: number, normal: Vec2): number {
  const corners = furnitureCorners({ at: { x: 0, z: 0 }, rotationDeg, width: size.width, depth: size.depth })
  return Math.max(...corners.map((c) => -dot(c, normal)))
}

/**
 * Where a piece of `kind` lands when placed or dragged with its centre at `point`. A back snap takes the nearest face
 * (the one the body's back edge, turned to face away from it, is closest to; the user's `turnDeg` is applied after) whose wall the point lies along and on
 * whose outer side it is, the back edge no more than FURNITURE_SNAP off; the body then sits flush on it, keeping the
 * point's place along the wall. A side snap then slides it along that wall until its edge is flush with a face across
 * it (60..120°) that lies within FURNITURE_SNAP. With no face in reach the input comes back as it is.
 * `ignoreId`: the piece being dragged (pieces never snap to pieces in v18, so it only names what is left out).
 */
export function snapPlacement(
  doc: HouseDoc,
  levelId: Id,
  kind: FurnitureKind,
  point: Vec2,
  rotationDeg: number,
  ignoreId?: Id,
  options: PlaceOptions = {},
): Placed {
  void ignoreId
  // v19: a plant never snaps to a wall: it stands where it is put, turned as the user turned it (SPEC v19 rule 8).
  if (isPlant(kind)) return { at: point, rotationDeg, snapped: {} }
  // v21: nor does a fixture hanging from the ceiling: it is put where the light is wanted (the wall light does snap, as
  // the wall cabinet does).
  if (hangsFromCeiling(kind)) return { at: point, rotationDeg, snapped: {} }
  const size = options.size ?? kindInfo(kind)
  const turn = options.turnDeg ?? 0
  const faces = facesOf(doc, levelId)

  let back: { face: Face; rotation: number; push: number; gap: number } | null = null
  for (const face of faces) {
    const offset = minus(point, face.from)
    const out = dot(offset, face.normal)
    const along = dot(offset, face.along)
    if (out < 0 || along < 0 || along > face.length) continue
    // Which wall is in reach is decided with the body facing away from it, so a turn of the user's own never
    // moves the piece off the wall it is against; the turned body is then put flush.
    const facing = facingDeg(face.normal)
    const gap = out - reach(size, facing, face.normal)
    if (gap > FURNITURE_SNAP) continue
    if (!back || Math.abs(gap) < Math.abs(back.gap)) back = { face, rotation: facing + turn, push: 0, gap }
  }
  if (!back) return { at: point, rotationDeg, snapped: {} }
  back.push = reach(size, back.rotation, back.face.normal) - dot(minus(point, back.face.from), back.face.normal)

  let at = { x: point.x + back.face.normal.x * back.push, z: point.z + back.face.normal.z * back.push }
  const snapped: Placed['snapped'] = { back: back.face.wallId }

  let side: { face: Face; slide: number; gap: number } | null = null
  for (const face of faces) {
    if (face.wallId === back.face.wallId) continue
    const across = dot(back.face.along, face.normal)
    if (Math.abs(dot(back.face.along, face.along)) > CORNER_COS) continue
    const offset = minus(at, face.from)
    const out = dot(offset, face.normal)
    const along = dot(offset, face.along)
    if (out < 0 || along < 0 || along > face.length) continue
    const gap = out - reach(size, back.rotation, face.normal)
    if (Math.abs(gap) > FURNITURE_SNAP) continue
    // Sliding along the back wall by `slide` changes the distance to this face by slide × across.
    if (!side || Math.abs(gap) < Math.abs(side.gap)) side = { face, slide: -gap / across, gap }
  }
  if (side) {
    at = { x: at.x + back.face.along.x * side.slide, z: at.z + back.face.along.z * side.slide }
    snapped.side = side.face.wallId
  }
  return { at: { x: tidy(at.x), z: tidy(at.z) }, rotationDeg: normalDeg(Math.round(back.rotation * 1e6) / 1e6), snapped }
}

/**
 * The user's own turn on a snapped piece (SPEC v18 rule 7): R on a piece against a wall turns it from the facing the
 * snap decides, and that turn holds while the piece stays against the same wall. Leaving that wall forgets it.
 */
export interface TurnMemory {
  back?: Id
  turnDeg: number
}

/**
 * snapPlacement with the user's turn kept, and the memory as it stands after this place. v56 (SPEC v56 rule 11): with Alt held no wall
 * takes hold: the piece is where the pointer is, turned as it was `shown`, and the memory waits for Alt to be let go.
 */
export function snapWithTurn(
  doc: HouseDoc,
  levelId: Id,
  kind: FurnitureKind,
  point: Vec2,
  rotationDeg: number,
  memory: TurnMemory,
  ignoreId?: Id,
  size?: PlaceOptions['size'],
  shown = rotationDeg,
): { placed: Placed; memory: TurnMemory } {
  if (snapsOff()) return { placed: { at: toCentimetre(point), rotationDeg: shown, snapped: {} }, memory }
  const placed = snapPlacement(doc, levelId, kind, point, rotationDeg, ignoreId, { size, turnDeg: memory.turnDeg })
  if (placed.snapped.back === memory.back) return { placed, memory }
  // Another wall, or none: the snap decides afresh.
  const fresh = memory.turnDeg === 0 ? placed : snapPlacement(doc, levelId, kind, point, rotationDeg, ignoreId, { size })
  return { placed: fresh, memory: { back: fresh.snapped.back, turnDeg: 0 } }
}

/**
 * The memory a piece already standing somewhere starts a drag with: when its place snaps to a wall, the turn it has
 * from the facing that wall gives (a piece the user turned stays turned while it is dragged along that wall).
 */
export function turnMemoryOf(doc: HouseDoc, piece: { levelId: Id; kind: FurnitureKind; at: Vec2; rotationDeg: number; width: number; depth: number; id: Id }): TurnMemory {
  const size = { width: piece.width, depth: piece.depth }
  const placed = snapPlacement(doc, piece.levelId, piece.kind, piece.at, piece.rotationDeg, piece.id, { size })
  if (!placed.snapped.back) return { turnDeg: 0 }
  return { back: placed.snapped.back, turnDeg: normalDeg(Math.round((piece.rotationDeg - placed.rotationDeg) * 1e6) / 1e6) }
}
