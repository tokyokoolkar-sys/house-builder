// v48 (SPEC v48 rules 12-20): what a follower's parts are, worked out from its source as the house has it: only the
// fields its pair decides (where each part is and its size), the rest staying each part's own (settle.ts). A pure
// function of a house, so a drag's preview can ask it too.
import {
  COLUMN_HEIGHT_MAX,
  COLUMN_HEIGHT_MIN,
  COLUMN_WIDTH_DEFAULT,
  MANSARD_OVERHANG_MAX,
  RAILING_MIN,
  ROOF_BASE_OFFSET_MAX,
  ROOF_OVERHANG,
  ROOF_PITCH_DEFAULT,
  SCREEN_MAX,
  SLAB_THICKNESS,
  WALL_THICKNESS,
} from '../../core/constants'
import { hasLevelAbove, levelAbove, levelBase, levelHeight, levelIndex, levelTop, wallsOnLevel } from '../../core/levels'
import type { Column, FloorShape, Follower, HouseDoc, Id, Railing, RoofShape, RoomWall, Vec2, Wall } from '../../core/types'
import { storedBulges } from '../floors/floorOutline'
import { hasScreenLength } from '../railings/screen/screenFace'
import { isStraightRectangle } from '../roofs/outline'
import { clearOfCrossings, closedLine, freeLines, lengthOf, middleOf, shortened, type FreeLine } from './freeEdges'
import { eaveSupports } from '../roofs/roofEdges'
import { drawnStyle, reachFromOutline, styleFits } from '../roofs/roofGeometry'
import { drawnRoof } from '../roofs/smoothPoints'
import { flatRoofSlab, roofSurfaces } from '../roofs/surface'
import { distance, pointInPolygon } from '../../core/geometry'
import { partsOf, sourceOf } from './links'
import { floorAlone, insetOutline, offsetPath, outlineArea, roundedAlong, tidyOutline, type Outline } from './path'
import { band, linePoints, passesCentre, rowAlong, splitLoop, tidyPoint } from './shapes'
import { trimmedLine } from './trim'
import { clearOfWalls, withoutOverlap } from './clearOfWalls'
import { edgeWalls, faceAlong, foundRoom, linkOutline, numbered, sameRing, type Ring, type RoomFollower } from './roomLink'
import type { Face } from '../walls/rooms'
import { gableFrame } from '../roofs/geometry'
import { roofOutlineOfRoom } from '../roofs/room'
import { faceDistances, joinedEdges, runLine, runTop, wallRun, type WallEnds } from './wallRun'

/** A floor's fields a pair decides. */
export type FloorMade = Pick<FloorShape, 'levelId' | 'nodes' | 'height'> & { bulges: number[] | undefined }
export type RoofMade = Pick<RoofShape, 'levelId' | 'nodes' | 'bulges' | 'overhangs'> & Partial<Pick<RoofShape, 'style' | 'baseOffset' | 'highEdge' | 'pitchDeg'>>
export type ColumnMade = Pick<Column, 'levelId' | 'at' | 'height'> & { base: number | undefined }
export type RailingMade = Pick<Railing, 'levelId' | 'nodes' | 'height' | 'kind'> & { base: number | undefined }

export type Made =
  | { kind: 'floor'; parts: FloorMade[] }
  | { kind: 'roof'; parts: RoofMade[] }
  | { kind: 'column'; parts: ColumnMade[] }
  | { kind: 'railing'; parts: RailingMade[] }

/**
 * The parts, and when there are none, why (shown in the source's "Followed by" row, SPEC v48 rule 10). v49: `hold`, the
 * parts stay as they are (a room follower whose room is open waits at its last shape, round 2 Q1); `room`, the walls
 * of the room found, for the link to keep.
 */
export type Derived = Made & { reason?: string; hold?: true; room?: RoomWall[] }

export const NO_LEVEL_ABOVE = 'Add a level above first'
export const DOES_NOT_FIT = 'Does not fit'
export const NO_FREE_EDGE = 'No free edge'
/** v49 (round 2 Q1): a room follower waiting at its last shape while its room is open (a wall gone, merged, opened). */
export const ROOM_OPEN = 'Its room is open'
/** A floor's screen with no level above stands this tall, metres (v46 round 4 Q3). */
const FLOOR_SCREEN_HEIGHT = 2.4

/** The follower's parts as its source has them now; none (with the reason) when nothing fits (rule 13). */
/** `ends`: the house's wall ends, shared by every derive of one settle (wallRun). */
export function derive(doc: HouseDoc, follower: Follower, ends: WallEnds = new Map(), before?: HouseDoc | null): Derived {
  const source = sourceOf(doc, follower)
  switch (follower.pair) {
    case 'floor-floor':
      return floorAbove(doc, follower.inset, source as FloorShape)
    case 'wall-floor':
      return wallStrip(doc, follower, source as Wall, ends)
    case 'wall-roof':
      return wallCanopy(doc, follower, source as Wall, ends)
    case 'wall-columns':
      return wallColumns(doc, follower, source as Wall, ends)
    case 'wall-facade':
      return wallScreen(doc, follower, source as Wall, ends)
    case 'floor-roof':
      return floorRoof(doc, follower, source as FloorShape)
    case 'floor-columns':
      return floorColumns(doc, follower, source as FloorShape)
    case 'floor-facade':
      return floorScreen(doc, follower, source as FloorShape)
    case 'roof-columns':
      return roofColumns(doc, follower, source as RoofShape)
    case 'roof-facade':
      return roofScreen(doc, follower, source as RoofShape)
    case 'room-roof':
      return roomRoof(doc, follower, before ?? null)
    case 'room-floor':
      return roomFloor(doc, follower, before ?? null)
  }
}

/** A part's outline as a ring: every edge's bend, a floor's absent ones straight. */
const ringOf = (part: Pick<FloorShape, 'nodes' | 'bulges'>): Ring => ({ nodes: part.nodes, bulges: part.nodes.map((_, i) => part.bulges?.[i] ?? 0) })

type Shape = Parameters<typeof faceAlong>[3]

/**
 * Round 2 Q1: the room the link follows, found again; while it is open, the face the walls along its part's last shape
 * close (walls drawn back round it link it again, as the roof or floor it was). Null: the part waits.
 */
function roomFound(doc: HouseDoc, follower: RoomFollower, own: Ring | undefined, shape?: Shape) {
  return foundRoom(doc, follower) ?? (own ? faceAlong(doc, follower.source, own, shape) : null)
}

/**
 * The walls under each edge of the part where it last stood: in the house before this commit when the commit left the
 * part as it was (its walls moved without it, so a wall now standing on its old line is not taken for its own), else
 * where it stands now (moved with its walls, or no commit before).
 */
function stoodOn(doc: HouseDoc, before: HouseDoc | null, follower: RoomFollower, own: RoofShape | FloorShape | undefined): Id[][] | undefined {
  if (!own) return undefined
  const then = before && (partsOf(before, follower)[0] as RoofShape | FloorShape | undefined)
  const left = before && then && then.id === own.id && sameRingAs(ringOf(then), ringOf(own)) ? before : null
  const house = left ?? doc
  const link = (left && isRoomFollowerIn(left, follower.id)) || follower
  return edgeWalls(house, ringOf(own), link.room.map((wall) => wall.id))
}

const sameRingAs = (p: Ring, q: Ring) =>
  p.nodes.length === q.nodes.length && p.nodes.every((node, i) => node.x === q.nodes[i].x && node.z === q.nodes[i].z && (p.bulges[i] ?? 0) === (q.bulges[i] ?? 0))

const isRoomFollowerIn = (doc: HouseDoc, id: Id): RoomFollower | undefined => {
  const follower = doc.followers?.[id]
  return follower && (follower.pair === 'room-roof' || follower.pair === 'room-floor') ? follower : undefined
}

/** Whether the commit left every wall of the link where it was (most commits: an edit elsewhere in the house). */
function wallsStayed(doc: HouseDoc, before: HouseDoc | null, follower: RoomFollower): boolean {
  if (!before) return false
  return follower.room.every(({ id }) => {
    const [p, q] = [Object.hasOwn(before.walls, id) ? before.walls[id] : undefined, Object.hasOwn(doc.walls, id) ? doc.walls[id] : undefined]
    return p !== undefined && q !== undefined && p.a.x === q.a.x && p.a.z === q.a.z && p.b.x === q.b.x && p.b.z === q.b.z && (p.bulge ?? 0) === (q.bulge ?? 0)
  })
}

/**
 * The outline the link draws over the face, numbered as the part's edges were (roomLink numbered), and whether slope A
 * of a rectangle on it (a gable's, a butterfly's) now stands on another wall than it did. Where the commit left the
 * link's walls as they were and the part still sits on the outline, the part's own numbering stands: nothing to read.
 */
function linkedOutline(
  doc: HouseDoc,
  before: HouseDoc | null,
  follower: RoomFollower,
  face: Face,
  own: RoofShape | FloorShape | undefined,
  shape: (outline: Face['outline']) => Ring,
): Outline & { turnedOver: boolean } {
  const outline = shape(linkOutline(face.outline))
  if (own && wallsStayed(doc, before, follower) && sameRing(outline, ringOf(own))) return { ...tidyOutline(ringOf(own) as Outline), turnedOver: false }
  const ids = face.walls.map((wall) => wall.id)
  const was = stoodOn(doc, before, follower, own)
  const numberedOutline = tidyOutline(numbered(outline, edgeWalls(doc, outline, ids), was, own && ringOf(own)) as Outline)
  if (!own || !('ridgeAlongFirstEdge' in own)) return { ...numberedOutline, turnedOver: false }
  const then = slopeAWalls(ringOf(own), own.ridgeAlongFirstEdge, was)
  const now = slopeAWalls(numberedOutline, own.ridgeAlongFirstEdge, edgeWalls(doc, numberedOutline, ids))
  return { ...numberedOutline, turnedOver: then.length > 0 && now.length > 0 && !then.some((id) => now.includes(id)) }
}

/**
 * The wall under a rectangle's slope A eave (roofs/geometry gableFrame: slope A lies against `across`, the left of the
 * ridge's edge), or none.
 */
function slopeAWalls(ring: Ring, ridgeAlongFirstEdge: boolean, walls: readonly Id[][] | undefined): readonly Id[] {
  if (!walls || ring.nodes.length !== 4) return []
  const frame = gableFrame(ring.nodes, 0, ridgeAlongFirstEdge, 0)
  const side = (i: number) => {
    const p = ring.nodes[i % 4]
    const q = ring.nodes[(i + 1) % 4]
    return ((p.x + q.x) / 2 - frame.centre.x) * frame.across.x + ((p.z + q.z) / 2 - frame.centre.z) * frame.across.z
  }
  const ridge = ridgeAlongFirstEdge ? 0 : 1
  return walls[side(ridge) < side(ridge + 2) ? ridge : (ridge + 2) % 4] ?? []
}

/**
 * v49 (round 2 Q1): a roof over the room on its level's wall tops, as a floor's roof (rule 17): the chosen style while it
 * fits, flat meanwhile; the overhangs, high side, height, pitch and finishes its own. Each edge keeps its overhang while
 * the room keeps its corners (an old roof linked with Follow room keeps them all); otherwise every edge takes the first's.
 */
function roomRoof(doc: HouseDoc, follower: Extract<Follower, { pair: 'room-roof' }>, before: HouseDoc | null): Derived {
  const own = partsOf(doc, follower)[0] as RoofShape | undefined
  const face = roomFound(doc, follower, own && ringOf(own), roofOutlineOfRoom)
  if (!face) return { kind: 'roof', parts: [], reason: ROOM_OPEN, hold: true }
  const { nodes, bulges, turnedOver } = linkedOutline(doc, before, follower, face, own, roofOutlineOfRoom)
  const chosen = follower.style ?? 'flat'
  const style = styleFits(chosen, nodes, bulges) ? chosen : 'flat'
  const first = own?.overhangs[0] ?? ROOF_OVERHANG
  const kept = own && own.overhangs.length === nodes.length ? own.overhangs : nodes.map(() => first)
  // A mansard's overhang stays small (roofs/mansard asMansard), whatever the roof had before.
  const overhangs = kept.map((overhang) => Math.min(overhang, style === 'mansard' ? MANSARD_OVERHANG_MAX : Infinity))
  // A gable's or butterfly's pitches stay with their slopes' walls: where the walls alone were mirrored, slope A (the
  // side its ridge's edge has on its left) now faces the other way, as an ordinary roof's mirror swaps them (core/group).
  const swapped = own && turnedOver && (style === 'gable' || style === 'butterfly')
  return {
    kind: 'roof',
    parts: [
      {
        levelId: follower.source,
        nodes,
        bulges,
        overhangs,
        style,
        highEdge: style === 'shed' ? own?.highEdge : undefined,
        ...(swapped ? { pitchDeg: own.pitchDegB, pitchDegB: own.pitchDeg } : {}),
      },
    ],
    room: face.walls.map((wall) => ({ ...wall })),
  }
}

/**
 * v49 (round 2 Q3): a floor over the room on the level directly above, on the room's outline: its edges meet the walls'
 * outer faces as any floor's on a wall's line does (v42 Q2).
 */
function roomFloor(doc: HouseDoc, follower: Extract<Follower, { pair: 'room-floor' }>, before: HouseDoc | null): Derived {
  const above = hasLevelAbove(doc, follower.source) ? levelAbove(doc, follower.source) : null
  if (!above) return { kind: 'floor', parts: [], reason: NO_LEVEL_ABOVE }
  const own = partsOf(doc, follower)[0] as FloorShape | undefined
  const face = roomFound(doc, follower, own && ringOf(own))
  if (!face) return { kind: 'floor', parts: [], reason: ROOM_OPEN, hold: true }
  const { nodes, bulges } = linkedOutline(doc, before, follower, face, own, (outline) => outline)
  return { kind: 'floor', parts: [{ levelId: above.id, nodes, bulges: storedBulges(bulges), height: 0 }], room: face.walls.map((wall) => ({ ...wall })) }
}

/** SPEC v48 rule 15: the source's outline (rule 12), pulled in by Inset, as a floor on the level directly above. */
function floorAbove(doc: HouseDoc, inset: number, source: FloorShape): Derived {
  const above = hasLevelAbove(doc, source.levelId) ? levelAbove(doc, source.levelId) : null
  if (!above) return { kind: 'floor', parts: [], reason: NO_LEVEL_ABOVE }
  const outline = insetOutline(floorAlone(doc, source), inset)
  if (!outline) return { kind: 'floor', parts: [], reason: DOES_NOT_FIT }
  const { nodes, bulges } = tidyOutline(outline)
  return { kind: 'floor', parts: [{ levelId: above.id, nodes, bulges: storedBulges(bulges), height: 0 }] }
}

type WallFollower = Extract<Follower, { pair: 'wall-floor' | 'wall-roof' | 'wall-columns' | 'wall-facade' }>

/** A wall follower's face: an open line going the run's way, or round a closed run a loop; the side it stands out to. */
interface Faces {
  line: Outline
  closed: boolean
  /** +1: out to the line's left; -1: its right */
  side: 1 | -1
  /** the run's lowest top */
  top: number
  pieces: number
}

/**
 * An open line pushed to its left (one push, or one per edge): exact where it can be, else trimmed where it folds (rule
 * 13); none past a curve's centre.
 */
function pushedOpen(line: Outline, d: number | readonly number[]): Outline | null {
  const exact = offsetPath(line, false, d)
  if (exact) return exact
  if (passesCentre(line, d)) return null
  const points = trimmedLine(line, (edge) => (typeof d === 'number' ? d : (d[edge] ?? 0)))
  return points && points.length >= 2 ? { nodes: points, bulges: points.slice(1).map(() => 0) } : null
}

/** Rule 12 and 16: the face on the follower's side of its run's walls, mitred at their corners. */
function wallFaces(doc: HouseDoc, follower: WallFollower, wall: Wall, ends: WallEnds): Faces | null {
  const run = wallRun(doc, wall, follower.side, follower.run === true, ends)
  const centre = runLine(run.pieces)
  const outline = run.closed ? { nodes: centre.nodes.slice(0, -1), bulges: centre.bulges } : centre
  const joined = joinedEdges(outline, faceDistances(run.pieces, follower.side), run.closed)
  const line = run.closed ? offsetPath(joined.line, true, joined.distances) : pushedOpen(joined.line, joined.distances)
  if (!line) return null
  return { line, closed: run.closed, side: follower.side === 'left' ? 1 : -1, top: runTop(doc, run.pieces), pieces: run.pieces.length }
}

/**
 * The face pushed `by` metres further out, as open lines (a loop in its two halves, flush); null when it does not fit.
 * A loop that folds is pushed half by half, each trimmed.
 */
function outLines(faces: Faces, by: number): Outline[] | null {
  if (by === 0) return faces.closed ? splitLoop(faces.line) : [faces.line]
  if (!faces.closed) {
    const line = pushedOpen(faces.line, faces.side * by)
    return line && [line]
  }
  const loop = offsetPath(faces.line, true, faces.side * by)
  if (loop) return splitLoop(loop)
  const halves = splitLoop(faces.line).map((half) => pushedOpen(half, faces.side * by))
  return halves.every((half) => half !== null) ? (halves as Outline[]) : null
}

/**
 * Bands `width` out from the face (a loop's two halves), tidied, each less the walls of the level standing at least
 * `top` high (0: every wall; v49: the piece along the face); null when one does not fit or nothing is left.
 */
function bands(doc: HouseDoc, levelId: Id, faces: Faces, width: number, top = 0): Outline[] | null {
  const lines = outLines(faces, 0)
  const made = lines?.map((line) => band(line, width, faces.side))
  if (!lines || !made || made.some((outline) => outline === null)) return null
  // Cut as made, tidied after: a wall end on the band's side line stays on it (tidied first, it could fall a hair inside
  // and clip as a hole).
  const left = withoutOverlap((made as Outline[]).flatMap((outline, i) => clearOfWalls(doc, levelId, outline, lines[i], top).map(tidyOutline)))
  return left.length ? left : null
}

/** Round 1 Q8: a strip Width out from the face, its whole length, on the floor of the wall's level, its ends square. */
function wallStrip(doc: HouseDoc, follower: Extract<Follower, { pair: 'wall-floor' }>, wall: Wall, ends: WallEnds): Derived {
  const faces = wallFaces(doc, follower, wall, ends)
  const strips = faces && bands(doc, wall.levelId, faces, follower.width)
  if (!strips) return { kind: 'floor', parts: [], reason: DOES_NOT_FIT }
  return { kind: 'floor', parts: strips.map(({ nodes, bulges }) => ({ levelId: wall.levelId, nodes, bulges: storedBulges(bulges), height: 0 })) }
}

/**
 * Round 1 Q10, round 3 Q2: a flat canopy Depth out from the face at the wall's top (held to the roof's base range round
 * its level's wall tops), no overhang. Shed while it is a rectangle on one straight wall, its high edge on the wall.
 */
function wallCanopy(doc: HouseDoc, follower: Extract<Follower, { pair: 'wall-roof' }>, wall: Wall, ends: WallEnds): Derived {
  const faces = wallFaces(doc, follower, wall, ends)
  const canopies = faces && bands(doc, wall.levelId, faces, follower.depth, faces.top)
  if (!faces || !canopies) return { kind: 'roof', parts: [], reason: DOES_NOT_FIT }
  const shed = follower.style === 'shed' && canopies.length === 1 && faces.pieces === 1 && isStraightRectangle(canopies[0].nodes, canopies[0].bulges)
  // A shed leans on the wall: its slope's underside meets the wall top at its high edge (pitched.ts shedPieces: the
  // underside rises at the pitch from half a wall outside its low edge), at the canopy's own pitch.
  const pitch = (partsOf(doc, follower)[0] as RoofShape | undefined)?.pitchDeg ?? ROOF_PITCH_DEFAULT
  const rise = shed ? (follower.depth + WALL_THICKNESS / 2) * Math.tan((pitch * Math.PI) / 180) : 0
  const baseOffset = Math.round(Math.min(ROOF_BASE_OFFSET_MAX, Math.max(-ROOF_BASE_OFFSET_MAX, faces.top - rise - levelHeight(doc, wall.levelId))) * 1e6) / 1e6
  return {
    kind: 'roof',
    parts: canopies.map(({ nodes, bulges }) => ({
      levelId: wall.levelId,
      nodes,
      bulges,
      overhangs: nodes.map(() => 0),
      style: shed ? 'shed' : 'flat',
      highEdge: shed ? 0 : undefined,
      baseOffset,
    })),
  }
}

/** Round 1 Q11: a row Set out from the face, a column at every corner and end, at most Spacing apart, the wall's height. */
function wallColumns(doc: HouseDoc, follower: Extract<Follower, { pair: 'wall-columns' }>, wall: Wall, ends: WallEnds): Derived {
  const faces = wallFaces(doc, follower, wall, ends)
  // A wall lower than the shortest column has none beside it (round 3 Q5); a taller one, columns as tall as they go.
  if (!faces || faces.top < COLUMN_HEIGHT_MIN) return { kind: 'column', parts: [], reason: DOES_NOT_FIT }
  // Round a closed run the row has no ends: its loop whole where it pushes exactly, else its trimmed halves.
  const loop = faces.closed ? (follower.setOut === 0 ? faces.line : offsetPath(faces.line, true, faces.side * follower.setOut)) : null
  const lines = loop ? null : outLines(faces, follower.setOut)
  if (!loop && !lines) return { kind: 'column', parts: [], reason: DOES_NOT_FIT }
  const points = (loop ? rowAlong(loop, true, follower.spacing) : lines!.flatMap((line) => rowAlong(line, false, follower.spacing))).map(tidyPoint)
  const unique = points.filter((p, i) => points.findIndex((q) => q.x === p.x && q.z === p.z) === i)
  const height = Math.min(COLUMN_HEIGHT_MAX, faces.top)
  return { kind: 'column', parts: unique.map((at) => ({ levelId: wall.levelId, at, height, base: undefined })) }
}

/** v46 round 4 Q2: a screen Set out from the face, the wall's length (a loop's two halves), as tall as the wall. */
function wallScreen(doc: HouseDoc, follower: Extract<Follower, { pair: 'wall-facade' }>, wall: Wall, ends: WallEnds): Derived {
  const faces = wallFaces(doc, follower, wall, ends)
  const lines = faces && outLines(faces, follower.setOut)
  const screens = lines?.map((line) => linePoints(line).map(tidyPoint)).filter(hasScreenLength) ?? []
  if (!faces || screens.length === 0) return { kind: 'railing', parts: [], reason: DOES_NOT_FIT }
  const height = Math.min(SCREEN_MAX, Math.max(RAILING_MIN, faces.top))
  return { kind: 'railing', parts: screens.map((nodes) => ({ levelId: wall.levelId, nodes, height, kind: 'screen', base: undefined })) }
}

/**
 * Rule 17: a roof over the floor's outline (rule 12) on its level's wall tops, in the chosen style while it fits that
 * outline (flat meanwhile, the choice kept). The rest is the roof card's own: the overhang (one for every edge, the card
 * setting it with no edge picked), the high side of a shed, the height, pitch and finishes.
 */
function floorRoof(doc: HouseDoc, follower: Extract<Follower, { pair: 'floor-roof' }>, floor: FloorShape): Derived {
  const outline = insetOutline(floorAlone(doc, floor), 0)
  if (!outline) return { kind: 'roof', parts: [], reason: DOES_NOT_FIT }
  const { nodes, bulges } = tidyOutline(outline)
  const own = partsOf(doc, follower)[0] as RoofShape | undefined
  const chosen = follower.style ?? 'flat'
  const style = styleFits(chosen, nodes, bulges) ? chosen : 'flat'
  // A mansard's overhang stays small (roofs/mansard asMansard), whatever the roof had before.
  const overhang = Math.min(own?.overhangs[0] ?? ROOF_OVERHANG, style === 'mansard' ? MANSARD_OVERHANG_MAX : Infinity)
  return {
    kind: 'roof',
    parts: [{ levelId: floor.levelId, nodes, bulges, overhangs: nodes.map(() => overhang), style, highEdge: style === 'shed' ? own?.highEdge : undefined }],
  }
}

/** The way into the outline, as a push to the left (+1) or right (-1): read from its winding every time. */
const inward = (outline: Outline): 1 | -1 => (outlineArea(outline) > 0 ? -1 : 1)

/**
 * The floor's free lines (rule 18): its outline as drawn alone, less where a wall runs along it: a wall of its level, or
 * of the level its posts stand on (an upper floor's posts stand below it, where a wall under its edge is in their way).
 */
const floorFree = (doc: HouseDoc, floor: FloorShape, levelId: Id = floor.levelId) => {
  const outline = floorAlone(doc, floor)
  return { outline, lines: freeLines(outline, wallsOnLevel(doc, levelId)) }
}

/**
 * Rule 18, as built: where a floor's posts stand. On a floor raised above its level's floor (a platform), on its top up
 * to the level's wall tops, as a column placed there is (core/standing columnRoom); its sides are solid, so none stand
 * under it. Under a floor of an upper level at that level's floor, on the level below up to the slab's underside. On a
 * ground floor (sunken too, as the Column tool stands a column at the level's floor), up to the level's wall tops.
 */
function postsFor(doc: HouseDoc, floor: FloorShape): Pick<ColumnMade, 'levelId' | 'height' | 'base'> | null {
  const index = levelIndex(doc, floor.levelId)
  let stand: Pick<ColumnMade, 'levelId' | 'height' | 'base'>
  if (floor.height > 0) stand = { levelId: floor.levelId, base: floor.height, height: levelHeight(doc, floor.levelId) - floor.height }
  else if (index > 0) {
    const below = doc.levels[index - 1].id
    stand = { levelId: below, base: undefined, height: levelBase(doc, floor.levelId) - SLAB_THICKNESS - levelBase(doc, below) }
  } else stand = { levelId: floor.levelId, base: undefined, height: levelHeight(doc, floor.levelId) }
  if (stand.height < COLUMN_HEIGHT_MIN - 1e-9) return null
  return { ...stand, height: Math.round(Math.min(COLUMN_HEIGHT_MAX, stand.height) * 1e6) / 1e6 }
}

/**
 * Rule 18's row along a free line, in its stretches clear of the walls crossing it (v49 round 1 Q4: no post inside a
 * wall that crosses a free edge; a post at each side of it as at a line's end).
 */
const postRow = (walls: readonly Wall[], width: number, spacing: number) => (line: Outline, closed: boolean): Vec2[] => {
  const pieces = clearOfCrossings(line, closed, walls, width / 2)
  if (pieces.length === 1 && pieces[0].line === line) return rowAlong(line, closed, spacing)
  const ends = closed ? [] : [line.nodes[0], line.nodes[line.nodes.length - 1]]
  const cut = (p: Vec2) => !ends.some((q) => distance(p, q) < 1e-6)
  const posts = pieces.flatMap(({ line: piece, closed: loop }) => {
    if (loop) return rowAlong(piece, true, spacing).map((at) => ({ at, beside: false }))
    const [first, last] = [piece.nodes[0], piece.nodes[piece.nodes.length - 1]]
    // A stretch too short for two posts side by side keeps one, in its middle (as shortened keeps a short line's).
    if (lengthOf(piece) < width) return [{ at: middleOf(piece), beside: cut(first) || cut(last) }]
    return rowAlong(piece, false, spacing).map((at) => ({ at, beside: (distance(at, first) < 1e-9 && cut(first)) || (distance(at, last) < 1e-9 && cut(last)) }))
  })
  // A post beside a crossing wall gives way to one nearer than its own width: a corner's, a line end's, the one before.
  const firm = posts.filter((post) => !post.beside).map((post) => post.at)
  const near = (p: Vec2) => (q: Vec2) => distance(p, q) < width - 1e-9
  const besides: Vec2[] = []
  return posts
    .filter((post) => {
      if (!post.beside) return true
      if (firm.some(near(post.at)) || besides.some(near(post.at))) return false
      besides.push(post.at)
      return true
    })
    .map((post) => post.at)
}

/** Round 1 Q11: posts Set in from the floor's free edges, at every corner and end, at most Spacing apart (rule 18). */
function floorColumns(doc: HouseDoc, follower: Extract<Follower, { pair: 'floor-columns' }>, floor: FloorShape): Derived {
  const stand = postsFor(doc, floor)
  const { outline, lines } = floorFree(doc, floor, stand?.levelId)
  if (lines.length === 0) return { kind: 'column', parts: [], reason: NO_FREE_EDGE }
  if (!stand) return { kind: 'column', parts: [], reason: DOES_NOT_FIT }
  const into = inward(outline) * follower.setIn
  // An end post stands clear of the wall its free line meets: half its own width and half a wall back along the line.
  const width = (partsOf(doc, follower)[0] as Column | undefined)?.width ?? COLUMN_WIDTH_DEFAULT
  const clear = width / 2 + WALL_THICKNESS / 2
  const row = postRow(wallsOnLevel(doc, stand.levelId), width, follower.spacing)
  const points = lines.flatMap(({ line, closed }) => {
    if (closed) {
      const loop = offsetPath(line, true, into)
      return loop ? row(loop, true) : []
    }
    const pushed = pushedOpen(line, into)
    const trimmed = pushed && shortened(pushed, clear)
    return trimmed ? row(trimmed, false) : []
  })
  const tidy = points.map(tidyPoint)
  const unique = tidy.filter((p, i) => tidy.findIndex((q) => q.x === p.x && q.z === p.z) === i)
  if (unique.length === 0) return { kind: 'column', parts: [], reason: DOES_NOT_FIT }
  return { kind: 'column', parts: unique.map((at) => ({ ...stand, at })) }
}

/** A screen's height on a floor (v46 round 4 Q3): up to the underside of the level above, else 2.4 m. */
function storeyHeight(doc: HouseDoc, floor: FloorShape): number {
  const bottom = levelBase(doc, floor.levelId) + Math.max(0, floor.height)
  const height = hasLevelAbove(doc, floor.levelId) ? levelBase(doc, levelAbove(doc, floor.levelId)!.id) - SLAB_THICKNESS - bottom : FLOOR_SCREEN_HEIGHT
  return Math.round(Math.min(SCREEN_MAX, Math.max(RAILING_MIN, height)) * 1e6) / 1e6
}

/** v46 round 4 Q3: a screen Set in from each free line of the floor, standing on it, as tall as the storey. */
function floorScreen(doc: HouseDoc, follower: Extract<Follower, { pair: 'floor-facade' }>, floor: FloorShape): Derived {
  const { outline, lines } = floorFree(doc, floor)
  if (lines.length === 0) return { kind: 'railing', parts: [], reason: NO_FREE_EDGE }
  const into = inward(outline) * follower.setIn
  const screens = lines
    .map(({ line, closed }) => {
      const pushed = closed ? offsetPath(line, true, into) : pushedOpen(line, into)
      return pushed && linePoints(closed ? closedLine(pushed) : pushed).map(tidyPoint)
    })
    .filter((nodes): nodes is Vec2[] => nodes !== null && hasScreenLength(nodes))
  if (screens.length === 0) return { kind: 'railing', parts: [], reason: DOES_NOT_FIT }
  const height = storeyHeight(doc, floor)
  const base = floor.height > 0 ? floor.height : undefined
  return { kind: 'railing', parts: screens.map((nodes) => ({ levelId: floor.levelId, nodes, height, kind: 'screen', base })) }
}

/**
 * v49 (Right when): the walls a roof's edge is not free along: those of its level, and those of the level standing on
 * it, rising from its top (a lower roof against a taller wall); the latter's tall walls rising from this level are
 * among the first already.
 */
function roofEdgeWalls(doc: HouseDoc, levelId: Id): Wall[] {
  const own = wallsOnLevel(doc, levelId)
  const above = hasLevelAbove(doc, levelId) ? levelAbove(doc, levelId) : null
  return above ? [...own, ...Object.values(doc.walls).filter((wall) => wall.levelId === above.id)] : own
}

/**
 * Round 3 Q3: a roof's free lines on its outer edge: its drawn line (Smooth points worked out) less where a wall of its
 * level, or of the level above, stands along it, each edge pushed out by its overhang from what holds it up (roofGeometry reachFromOutline), then
 * `setIn` back in; null for a line that does not fit; on a rounded flat roof, rounded alongside its slab's corners.
 */
function roofEdgeLines(doc: HouseDoc, roof: RoofShape, setIn: number, read: () => RoofReading): (FreeLine & { pushed: Outline | null })[] {
  const drawn = drawnRoof(roof)
  const outline: Outline = { nodes: drawn.nodes, bulges: drawn.nodes.map((_, i) => drawn.bulges[i] ?? 0) }
  const free = freeLines(outline, roofEdgeWalls(doc, roof.levelId))
  if (free.length === 0) return []
  // Each edge's overhang from the face it is measured from as the roof is built (RoofReading supports); on a flat roof
  // with Smooth blend the line rounds alongside its slab's corners, so nothing stands past the slab.
  const { supports, arcs } = read()
  const out = -inward(outline)
  return free.map((free) => {
    const d = free.edges.map((edge) => out * (reachFromOutline(drawn.overhangs[edge] ?? 0, supports[edge] ?? 0) - setIn))
    const pushed = free.closed ? offsetPath(free.line, true, d) : pushedOpen(free.line, d)
    return { ...free, pushed: pushed && arcs.length ? roundedAlong(pushed, free.closed, arcs, setIn) : pushed }
  })
}

/**
 * What a roof follower reads of its roof besides its edges: per edge, the face its overhang is measured from as the roof
 * is built (roofs/roofEdges eaveSupports: a flat roof's support, never a post that follows a roof, roofs/ownPosts; a
 * pitched edge's wall face or half a wall); the arcs its slab's corners are rounded by (none unless a rounded flat roof);
 * and its underside straight above a point, metres above the ground, undefined where no roof is above it. A flat roof's
 * underside is its base over its slab (roofs/surface flatSurface), `flat`; its slab worked out once.
 */
interface RoofReading {
  supports: number[]
  arcs: readonly (readonly Vec2[])[]
  under: (p: Vec2) => number | undefined
  flat?: number
}

/** RoofReading, worked out the first time it is asked for: a roof with no free edge needs none of it. */
function roofReading(doc: HouseDoc, roof: RoofShape): () => RoofReading {
  let read: RoofReading | undefined
  return () => {
    if (read) return read
    if (drawnStyle(roof) === 'flat') {
      const flat = levelTop(doc, roof.levelId) + roof.baseOffset
      const { ring, arcs, supports } = flatRoofSlab(doc, roof)
      return (read = { supports, arcs: arcs.map((rounded) => rounded.arc), under: (p) => (pointInPolygon(p, ring) ? flat : undefined), flat })
    }
    const surfaces = roofSurfaces(doc, roof)
    return (read = { supports: eaveSupports(doc, drawnRoof(roof)), arcs: [], under: (p) => surfaces(p)?.under })
  }
}


/**
 * Where a post's footprint reaches (its square's corners, or eight points round its circle) about `at`: a post stops at
 * the lowest underside over all of it, so a slope never runs through its top.
 */
function footprintPoints(at: Vec2, width: number, section: Column['section']): Vec2[] {
  const half = width / 2
  if (section === 'square') return [at, ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => ({ x: at.x + x * half, z: at.z + z * half }))]
  return [at, ...Array.from({ length: 8 }, (_, i) => ({ x: at.x + half * Math.cos((i * Math.PI) / 4), z: at.z + half * Math.sin((i * Math.PI) / 4) }))]
}

/** how far inside the roof's edge a screen cut there ends, metres: points are kept to a micrometre (tidyPoint) */
const CUT_INSIDE = 1e-4

/** how far apart a screen's line is read for the roof above it, metres: a stretch under the roof (or a gap) shorter is missed */
const READ_STEP = 0.1

/**
 * The stretches of a line (its sampled points) under the roof, `isUnder` read along it, each cut where it leaves the
 * roof, CUT_INSIDE in from the edge: as much of a screen as hangs under the roof (as much as fits, rule 13). A stretch
 * keeps the line's own points and its cut ends; the line whole when all of it is under.
 */
function stretchesUnder(nodes: readonly Vec2[], closed: boolean, isUnder: (p: Vec2) => boolean): Vec2[][] {
  const atNodes = nodes.map(isUnder)
  if (atNodes.every(Boolean)) return [nodes.map((p) => ({ ...p }))]
  // A piece with both ends past the slab (its corners cut off, or rounded) can be under the roof between them: read it
  // every READ_STEP. A piece with one end under crosses the edge once, found by halving.
  const samples: { p: Vec2; node: boolean; under: boolean }[] = []
  nodes.forEach((p, i) => {
    const a = nodes[i - 1]
    const steps = a && !atNodes[i - 1] && !atNodes[i] ? Math.ceil(Math.hypot(p.x - a.x, p.z - a.z) / READ_STEP) : 0
    for (let k = 1; k < steps; k++) {
      const q = { x: a.x + ((p.x - a.x) * k) / steps, z: a.z + ((p.z - a.z) * k) / steps }
      samples.push({ p: q, node: false, under: isUnder(q) })
    }
    samples.push({ p, node: true, under: atNodes[i] })
  })
  const inside = samples.map((sample) => sample.under)
  // A loop (its last point its first) is read from a point outside, so no stretch is cut at its start.
  const ring = closed ? samples.slice(0, -1) : samples
  const first = closed ? inside.findIndex((v) => !v) : 0
  const order = closed ? [...ring.slice(first), ...ring.slice(0, first), ring[first]] : [...ring]
  const under = closed ? [...inside.slice(first, ring.length), ...inside.slice(0, first), inside[first]] : inside
  const crossing = (a: Vec2, b: Vec2, aIn: boolean): Vec2 => {
    let [lo, hi] = [0, 1]
    for (let k = 0; k < 24; k++) {
      const mid = (lo + hi) / 2
      const p = { x: a.x + (b.x - a.x) * mid, z: a.z + (b.z - a.z) * mid }
      if (isUnder(p) === aIn) lo = mid
      else hi = mid
    }
    const length = Math.hypot(b.x - a.x, b.z - a.z) || 1
    const t = aIn ? Math.max(0, lo - CUT_INSIDE / length) : Math.min(1, hi + CUT_INSIDE / length)
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }
  }
  const stretches: Vec2[][] = []
  let current: Vec2[] | null = under[0] ? [{ ...order[0].p }] : null
  for (let i = 1; i < order.length; i++) {
    const [a, b] = [order[i - 1].p, order[i].p]
    if (under[i] && !under[i - 1]) current = [crossing(a, b, false)]
    if (under[i] && order[i].node) current!.push({ ...b })
    if (!under[i] && under[i - 1]) {
      current!.push(crossing(a, b, true))
      stretches.push(current!)
      current = null
    }
  }
  if (current) stretches.push(current)
  return stretches
}

/** Round 3 Q3: posts Set in under the roof's outer edge along its free edges, each up to the underside above it. */
function roofColumns(doc: HouseDoc, follower: Extract<Follower, { pair: 'roof-columns' }>, roof: RoofShape): Derived {
  const read = roofReading(doc, roof)
  const lines = roofEdgeLines(doc, roof, follower.setIn, read)
  if (lines.length === 0) return { kind: 'column', parts: [], reason: NO_FREE_EDGE }
  const own = partsOf(doc, follower)[0] as Column | undefined
  const width = own?.width ?? COLUMN_WIDTH_DEFAULT
  const clear = width / 2 + WALL_THICKNESS / 2
  const row = postRow(wallsOnLevel(doc, roof.levelId), width, follower.spacing)
  const points = lines.flatMap(({ pushed, closed }) => {
    const line = pushed && (closed ? pushed : shortened(pushed, clear))
    return line ? row(line, closed) : []
  })
  const tidy = points.map(tidyPoint)
  const unique = tidy.filter((p, i) => tidy.findIndex((q) => q.x === p.x && q.z === p.z) === i)
  const { under, flat } = read()
  const floor = levelBase(doc, roof.levelId)
  const parts = unique.flatMap((at): ColumnMade[] => {
    // None where no roof is above it (past a corner the slab cuts off, or set in further than the roof is deep); up to
    // the lowest underside over its footprint (a flat roof's is its base).
    if (under(at) === undefined) return []
    const unders = flat !== undefined ? [flat] : footprintPoints(at, width, own?.section ?? 'square').map(under).filter((h): h is number => h !== undefined)
    const height = Math.min(...unders) - floor
    if (height < COLUMN_HEIGHT_MIN - 1e-9) return []
    return [{ levelId: roof.levelId, at, height: Math.round(Math.min(COLUMN_HEIGHT_MAX, height) * 1e6) / 1e6, base: undefined }]
  })
  if (parts.length === 0) return { kind: 'column', parts: [], reason: DOES_NOT_FIT }
  return { kind: 'column', parts }
}

/** How far in from the roof's outer edge a hanging screen stands, metres: under the slab, not proud of its edge. */
const HANG_SET_IN = 0.05

/**
 * v46 round 4 Q4, round 3 Q3: a screen under each free line of the roof's outer edge, hanging Depth down from the
 * underside, at most to its level's floor. One top for each screen: the lowest underside along it (under a rake it
 * stops below the slope), so it never cuts into the roof.
 */
function roofScreen(doc: HouseDoc, follower: Extract<Follower, { pair: 'roof-facade' }>, roof: RoofShape): Derived {
  const read = roofReading(doc, roof)
  const lines = roofEdgeLines(doc, roof, HANG_SET_IN, read)
  if (lines.length === 0) return { kind: 'railing', parts: [], reason: NO_FREE_EDGE }
  const { under, flat } = read()
  const floor = levelBase(doc, roof.levelId)
  const parts = lines.flatMap(({ pushed, closed }): RailingMade[] => {
    if (!pushed) return []
    // As much of the line as is under the roof: a corner the slab cuts off (an acute one) leaves the screen there.
    const stretches = stretchesUnder(linePoints(closed ? closedLine(pushed) : pushed), closed, (p) => under(p) !== undefined)
    return stretches.flatMap((stretch): RailingMade[] => {
      const nodes = stretch.map(tidyPoint)
      if (!hasScreenLength(nodes)) return []
      // The underside at each point and halfway between: along a straight stretch of one slope it is lowest at an end
      // (a flat roof's is its base).
      const probes = nodes.flatMap((p, i) => (i === 0 ? [p] : [{ x: (p.x + nodes[i - 1].x) / 2, z: (p.z + nodes[i - 1].z) / 2 }, p]))
      const unders = flat !== undefined ? [flat] : probes.map(under).filter((h): h is number => h !== undefined)
      if (unders.length === 0) return []
      const top = Math.min(...unders) - floor
      const height = Math.min(follower.depth, top, SCREEN_MAX)
      if (height < RAILING_MIN - 1e-9) return []
      const base = Math.round((top - height) * 1e6) / 1e6
      return [{ levelId: roof.levelId, nodes, height: Math.round(height * 1e6) / 1e6, kind: 'screen', base: base > 0 ? base : undefined }]
    })
  })
  if (parts.length === 0) return { kind: 'railing', parts: [], reason: DOES_NOT_FIT }
  return { kind: 'railing', parts }
}
