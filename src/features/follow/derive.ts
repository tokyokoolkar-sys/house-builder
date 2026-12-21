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
import { distance } from '../../core/geometry'
import type { Column, FloorShape, Follower, HouseDoc, Railing, RoofShape, Vec2, Wall } from '../../core/types'
import { storedBulges } from '../floors/floorOutline'
import { hasScreenLength } from '../railings/screen/screenFace'
import { isStraightRectangle } from '../roofs/outline'
import { closedLine, freeLines, shortened, type FreeLine } from './freeEdges'
import { edgeSupports } from '../roofs/edgeSupports'
import { drawnStyle, reachFromOutline, styleFits } from '../roofs/roofGeometry'
import { drawnRoof } from '../roofs/smoothPoints'
import { roofSurfaces } from '../roofs/surface'
import { partsOf, sourceOf } from './links'
import { floorAlone, insetOutline, offsetPath, outlineArea, tidyOutline, type Outline } from './path'
import { band, linePoints, passesCentre, rowAlong, splitLoop, tidyPoint } from './shapes'
import { trimmedLine } from './trim'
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

/** The parts, and when there are none, why (shown in the source's "Followed by" row, SPEC v48 rule 10). */
export type Derived = Made & { reason?: string }

export const NO_LEVEL_ABOVE = 'Add a level above first'
export const DOES_NOT_FIT = 'Does not fit'
export const NO_FREE_EDGE = 'No free edge'
/** A floor's screen with no level above stands this tall, metres (v46 round 4 Q3). */
const FLOOR_SCREEN_HEIGHT = 2.4

/** The follower's parts as its source has them now; none (with the reason) when nothing fits (rule 13). */
/** `ends`: the house's wall ends, shared by every derive of one settle (wallRun). */
export function derive(doc: HouseDoc, follower: Follower, ends: WallEnds = new Map()): Derived {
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
  }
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

/** Bands `width` out from the face (a loop's two halves), tidied; null when one does not fit. */
function bands(faces: Faces, width: number): Outline[] | null {
  const made = outLines(faces, 0)?.map((line) => band(line, width, faces.side))
  return !made || made.some((outline) => outline === null) ? null : (made as Outline[]).map(tidyOutline)
}

/** Round 1 Q8: a strip Width out from the face, its whole length, on the floor of the wall's level, its ends square. */
function wallStrip(doc: HouseDoc, follower: Extract<Follower, { pair: 'wall-floor' }>, wall: Wall, ends: WallEnds): Derived {
  const faces = wallFaces(doc, follower, wall, ends)
  const strips = faces && bands(faces, follower.width)
  if (!strips) return { kind: 'floor', parts: [], reason: DOES_NOT_FIT }
  return { kind: 'floor', parts: strips.map(({ nodes, bulges }) => ({ levelId: wall.levelId, nodes, bulges: storedBulges(bulges), height: 0 })) }
}

/**
 * Round 1 Q10, round 3 Q2: a flat canopy Depth out from the face at the wall's top (held to the roof's base range round
 * its level's wall tops), no overhang. Shed while it is a rectangle on one straight wall, its high edge on the wall.
 */
function wallCanopy(doc: HouseDoc, follower: Extract<Follower, { pair: 'wall-roof' }>, wall: Wall, ends: WallEnds): Derived {
  const faces = wallFaces(doc, follower, wall, ends)
  const canopies = faces && bands(faces, follower.depth)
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

/** The floor's free lines (rule 18): its outline as drawn alone, less where a wall of its level runs along it. */
const floorFree = (doc: HouseDoc, floor: FloorShape) => {
  const outline = floorAlone(doc, floor)
  return { outline, lines: freeLines(outline, wallsOnLevel(doc, floor.levelId)) }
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

/** Round 1 Q11: posts Set in from the floor's free edges, at every corner and end, at most Spacing apart (rule 18). */
function floorColumns(doc: HouseDoc, follower: Extract<Follower, { pair: 'floor-columns' }>, floor: FloorShape): Derived {
  const { outline, lines } = floorFree(doc, floor)
  if (lines.length === 0) return { kind: 'column', parts: [], reason: NO_FREE_EDGE }
  const stand = postsFor(doc, floor)
  if (!stand) return { kind: 'column', parts: [], reason: DOES_NOT_FIT }
  const into = inward(outline) * follower.setIn
  // An end post stands clear of the wall its free line meets: half its own width and half a wall back along the line.
  const width = (partsOf(doc, follower)[0] as Column | undefined)?.width ?? COLUMN_WIDTH_DEFAULT
  const clear = width / 2 + WALL_THICKNESS / 2
  const points = lines.flatMap(({ line, closed }) => {
    if (closed) {
      const loop = offsetPath(line, true, into)
      return loop ? rowAlong(loop, true, follower.spacing) : []
    }
    const pushed = pushedOpen(line, into)
    return pushed ? rowAlong(shortened(pushed, clear), false, follower.spacing) : []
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
 * Round 3 Q3: a roof's free lines on its outer edge: its drawn line (Smooth points worked out) less where a wall of its
 * level stands under it, each edge pushed out by its overhang from what holds it up (roofGeometry reachFromOutline), then
 * `setIn` back in; null for a line that does not fit. The house is read without the follower's own posts: a post on the
 * drawn line would hold the edge up (roofs/edgeSupports) and move the very edge it stands by.
 */
function roofEdgeLines(doc: HouseDoc, follower: Follower, roof: RoofShape, setIn: number): { lines: (FreeLine & { pushed: Outline | null })[]; read: HouseDoc } {
  const drawn = drawnRoof(roof)
  const read = withoutOwnPosts(doc, follower, drawn.nodes)
  const outline: Outline = { nodes: drawn.nodes, bulges: drawn.nodes.map((_, i) => drawn.bulges[i] ?? 0) }
  const free = freeLines(outline, wallsOnLevel(doc, roof.levelId))
  if (free.length === 0) return { lines: [], read }
  const supports = edgeSupports(read, drawn)
  const out = -inward(outline)
  const lines = free.map((free) => {
    const d = free.edges.map((edge) => out * (reachFromOutline(drawn.overhangs[edge] ?? 0, supports[edge] ?? 0) - setIn))
    const pushed = free.closed ? offsetPath(free.line, true, d) : pushedOpen(free.line, d)
    return { ...free, pushed }
  })
  return { lines, read }
}

/**
 * The roof's underside straight above a point under it, metres above the ground. A flat roof's is its base everywhere
 * (roofs/surface flatSurface, without working its outline out again for each point: these points are under it).
 */
function undersideOf(doc: HouseDoc, roof: RoofShape): (p: Vec2) => number | undefined {
  if (drawnStyle(roof) === 'flat') {
    const base = levelTop(doc, roof.levelId) + roof.baseOffset
    return () => base
  }
  const surfaces = roofSurfaces(doc, roof)
  return (p) => surfaces(p)?.under
}

/** nearer a roof's straight edge than this, a column holds it up (roofs/edgeSupports ON_LINE), metres */
const HOLDS_EDGE = 0.01

/**
 * The house without the follower's own posts, when one stands on the roof's drawn line (there it would hold an edge up);
 * else the house itself: a copy of the house is read afresh by what keeps readings per house.
 */
function withoutOwnPosts(doc: HouseDoc, follower: Follower, nodes: readonly Vec2[]): HouseDoc {
  if (follower.pair !== 'roof-columns') return doc
  const own = partsOf(doc, follower) as Column[]
  const onLine = (p: Vec2) =>
    nodes.some((a, i) => {
      const b = nodes[(i + 1) % nodes.length]
      const length = distance(a, b)
      if (length === 0) return false
      const t = ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / length
      return t >= -HOLDS_EDGE && t <= length + HOLDS_EDGE && Math.abs((p.x - a.x) * (b.z - a.z) - (p.z - a.z) * (b.x - a.x)) / length <= HOLDS_EDGE * 2
    })
  if (!own.some((post) => onLine(post.at))) return doc
  const ids = new Set(own.map((post) => post.id))
  return { ...doc, columns: Object.fromEntries(Object.entries(doc.columns).filter(([id]) => !ids.has(id))) }
}

/** Round 3 Q3: posts Set in under the roof's outer edge along its free edges, each up to the underside above it. */
function roofColumns(doc: HouseDoc, follower: Extract<Follower, { pair: 'roof-columns' }>, roof: RoofShape): Derived {
  const { lines, read } = roofEdgeLines(doc, follower, roof, follower.setIn)
  if (lines.length === 0) return { kind: 'column', parts: [], reason: NO_FREE_EDGE }
  const width = (partsOf(doc, follower)[0] as Column | undefined)?.width ?? COLUMN_WIDTH_DEFAULT
  const clear = width / 2 + WALL_THICKNESS / 2
  const points = lines.flatMap(({ pushed, closed }) => (pushed ? rowAlong(closed ? pushed : shortened(pushed, clear), closed, follower.spacing) : []))
  const tidy = points.map(tidyPoint)
  const unique = tidy.filter((p, i) => tidy.findIndex((q) => q.x === p.x && q.z === p.z) === i)
  const under = undersideOf(read, roof)
  const floor = levelBase(doc, roof.levelId)
  const parts = unique.flatMap((at): ColumnMade[] => {
    const above = under(at)
    const height = above === undefined ? 0 : above - floor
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
  const { lines, read } = roofEdgeLines(doc, follower, roof, HANG_SET_IN)
  if (lines.length === 0) return { kind: 'railing', parts: [], reason: NO_FREE_EDGE }
  const under = undersideOf(read, roof)
  const floor = levelBase(doc, roof.levelId)
  const parts = lines.flatMap(({ pushed, closed }): RailingMade[] => {
    if (!pushed) return []
    const nodes = linePoints(closed ? closedLine(pushed) : pushed).map(tidyPoint)
    if (!hasScreenLength(nodes)) return []
    // The underside at each point and halfway between: along a straight stretch of one slope it is lowest at an end.
    const probes = nodes.flatMap((p, i) => (i === 0 ? [p] : [{ x: (p.x + nodes[i - 1].x) / 2, z: (p.z + nodes[i - 1].z) / 2 }, p]))
    const unders = probes.map(under).filter((h): h is number => h !== undefined)
    if (unders.length === 0) return []
    const top = Math.min(...unders) - floor
    const height = Math.min(follower.depth, top)
    if (height < RAILING_MIN - 1e-9) return []
    const base = Math.round((top - height) * 1e6) / 1e6
    return [{ levelId: roof.levelId, nodes, height: Math.round(Math.min(SCREEN_MAX, height) * 1e6) / 1e6, kind: 'screen', base: base > 0 ? base : undefined }]
  })
  if (parts.length === 0) return { kind: 'railing', parts: [], reason: DOES_NOT_FIT }
  return { kind: 'railing', parts }
}
