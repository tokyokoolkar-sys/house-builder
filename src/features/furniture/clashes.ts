// v18: what does not work in a room (SPEC v18 rule 10), worked out from the house alone: the bodies that clash with
// another body, a wall, a column, a stair or a doorway's passage, and the zones (zones.ts) that something stands in. Nothing is ever blocked;
// this is only shown. Each test is done in the piece's own frame: the other outline is clipped to a rectangle of the
// piece (its body or one zone), shrunk by FURNITURE_CONTACT, so things that only touch (snapped pieces, butted runs)
// leave nothing and are not red.
import { recordsOf } from '../../core/collections'
import { FURNITURE_CONTACT, PLAN_CUT_HEIGHT, STEP_UP } from '../../core/constants'
import { bottomOf, hangsOver, levelBase, levelIndex, stairRise, wallsOnLevel } from '../../core/levels'
import { isHidden } from '../../core/lockFlags'
import { stairFootprint } from '../../core/stairs'
import type { Furniture, HouseDoc, Id, Opening, Vec2, Wall } from '../../core/types'
import { wallSides } from '../../core/wallFaces'
import { isGlassDoor } from '../openings/limit'
import { arcLength, leftNormalAt, pointAt, sampleCount } from '../walls/arc'
import { isMounted, kindInfo } from './furnitureKinds'
import { furnitureCorners, furnitureLift } from './furniturePose'
import { isPlant } from './plants'
import { localRectOnPlan, localZones, type ZoneSide } from './zones'

/** a door's passage reaches this far out from each face of its wall, metres (SPEC v18 rule 10) */
export const DOOR_PASSAGE = 0.9
/** a side zone with no more than this between the piece and what is beside it is dropped, not red: the piece stands against it */
export const SIDE_ZONE_SLACK = 0.05
/** a body whose bottom is this high leaves the floor under it free (a wall cabinet over someone's zone) */
const ZONE_HEADROOM = PLAN_CUT_HEIGHT
/** less than this, in square metres, is no overlap: rounding, or outlines that only touch */
const AREA_EPS = 1e-6
const ROUND_SIDES = 16

export interface Clashes {
  /** pieces whose body is red */
  bodies: Set<Id>
  /** per piece, the sides whose zone is red */
  zones: Map<Id, Set<ZoneSide>>
  /** per piece, the sides whose zone is dropped (the piece stands flush against something there): not drawn */
  dropped: Map<Id, Set<ZoneSide>>
}

/** a wall can drop a front or back zone flush against it; a passage reddens bodies only */
type ObstacleKind = 'wall' | 'solid' | 'passage'
interface Box {
  x0: number
  x1: number
  z0: number
  z1: number
}
interface Obstacle {
  kind: ObstacleKind
  outline: Vec2[]
  /** plan bounds, to skip the far ones quickly */
  box: Box
}
/** v24 (SPEC H12): a wall hanging over the level, and its bottom over the level's floor: only a body reaching it meets it */
interface HighWall extends Obstacle {
  bottom: number
}

const boxOf = (outline: readonly Vec2[]): Box => {
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const p of outline) [x0, x1, z0, z1] = [Math.min(x0, p.x), Math.max(x1, p.x), Math.min(z0, p.z), Math.max(z1, p.z)]
  return { x0, x1, z0, z1 }
}
const boxesMeet = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1
const obstacle = (kind: ObstacleKind, outline: Vec2[]): Obstacle => ({ kind, outline, box: boxOf(outline) })

/** A plan point in a piece's own frame (furniturePoint undone). */
function toLocal(piece: Pick<Furniture, 'at' | 'rotationDeg'>, p: Vec2): Vec2 {
  const turn = (piece.rotationDeg * Math.PI) / 180
  const [c, s] = [Math.cos(turn), Math.sin(turn)]
  const [dx, dz] = [p.x - piece.at.x, p.z - piece.at.z]
  return { x: dx * c + dz * s, z: -dx * s + dz * c }
}

function cut(a: Vec2, b: Vec2, axis: 'x' | 'z', at: number): Vec2 {
  const t = (at - a[axis]) / (b[axis] - a[axis])
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }
}

/**
 * What of a polygon lies inside an upright rectangle (Sutherland-Hodgman). The polygon need not be convex: what comes
 * back may hold zero-width bridges, which add nothing to its area and still lie inside the rectangle.
 */
export function clipToRect(polygon: readonly Vec2[], r: Box): Vec2[] {
  let out = polygon.slice()
  const edges: [(p: Vec2) => number, (a: Vec2, b: Vec2) => Vec2][] = [
    [(p) => p.x - r.x0, (a, b) => cut(a, b, 'x', r.x0)],
    [(p) => r.x1 - p.x, (a, b) => cut(a, b, 'x', r.x1)],
    [(p) => p.z - r.z0, (a, b) => cut(a, b, 'z', r.z0)],
    [(p) => r.z1 - p.z, (a, b) => cut(a, b, 'z', r.z1)],
  ]
  for (const [inside, meet] of edges) {
    if (out.length === 0) break
    const next: Vec2[] = []
    for (let i = 0; i < out.length; i++) {
      const [a, b] = [out[i], out[(i + 1) % out.length]]
      const [ia, ib] = [inside(a) >= 0, inside(b) >= 0]
      if (ia) next.push(a)
      if (ia !== ib) next.push(meet(a, b))
    }
    out = next
  }
  return out
}

function areaOf(points: readonly Vec2[]): number {
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    const [a, b] = [points[i], points[(i + 1) % points.length]]
    sum += a.x * b.z - b.x * a.z
  }
  return Math.abs(sum) / 2
}

/** A wall's body on the plan, by its own thickness and offset: one quad, or one per sampled piece of a curve. */
function wallOutlines(wall: Wall): Vec2[][] {
  const sides = wallSides(wall)
  const n = wall.bulge === 0 ? 1 : sampleCount(wall)
  const length = arcLength(wall)
  const edge = (along: number): [Vec2, Vec2] => {
    const c = pointAt(wall, along)
    const normal = leftNormalAt(wall, along)
    return [
      { x: c.x + normal.x * sides.left, z: c.z + normal.z * sides.left },
      { x: c.x - normal.x * sides.right, z: c.z - normal.z * sides.right },
    ]
  }
  const out: Vec2[][] = []
  for (let i = 0; i < n; i++) {
    const [l0, r0] = edge((length * i) / n)
    const [l1, r1] = edge((length * (i + 1)) / n)
    out.push([l0, l1, r1, r0])
  }
  return out
}

/** Whether one walks through this opening: a door, or a bare hole, with its sill no higher than a step (not windows). */
export const isPassage = (opening: Pick<Opening, 'fill' | 'sill'>): boolean =>
  (opening.fill === 'door' || opening.fill === 'doubleDoor' || opening.fill === 'none') && opening.sill <= STEP_UP + 1e-9

/** The floor a doorway needs kept free: its width, DOOR_PASSAGE out from each face of the wall (no hinge side is stored). */
export function doorPassage(wall: Wall, opening: Pick<Opening, 'offset' | 'width'>): Vec2[] {
  const sides = wallSides(wall)
  const c = pointAt(wall, opening.offset)
  const n = leftNormalAt(wall, opening.offset)
  // Along the wall at the opening: square to its left normal.
  const t = { x: n.z, z: -n.x }
  const half = opening.width / 2
  const [out, back] = [sides.left + DOOR_PASSAGE, -(sides.right + DOOR_PASSAGE)]
  const p = (along: number, across: number): Vec2 => ({ x: c.x + t.x * along + n.x * across, z: c.z + t.z * along + n.z * across })
  return [p(-half, back), p(half, back), p(half, out), p(-half, out)]
}

const ring = (centre: Vec2, radius: number): Vec2[] =>
  Array.from({ length: ROUND_SIDES }, (_, i) => {
    const angle = (i / ROUND_SIDES) * 2 * Math.PI
    return { x: centre.x + radius * Math.cos(angle), z: centre.z + radius * Math.sin(angle) }
  })

/**
 * The building's obstacles on a level: walls (their own thickness), columns, stairs, and the doorways' passages. v24
 * (SPEC H12, H7): a wall hanging over the level is set apart in `high`, and its doors are no doorways.
 */
function buildingOf(doc: HouseDoc, levelId: Id): { solids: Obstacle[]; passages: Obstacle[]; high: HighWall[] } {
  const solids: Obstacle[] = []
  const passages: Obstacle[] = []
  const high: HighWall[] = []
  const shown = wallsOnLevel(doc, levelId).filter((wall) => !isHidden(doc, 'wall', wall))
  const walls = shown.filter((wall) => !hangsOver(doc, wall, levelId))
  for (const wall of shown) {
    if (!hangsOver(doc, wall, levelId)) continue
    const bottom = levelBase(doc, wall.levelId) + bottomOf(wall) - levelBase(doc, levelId)
    for (const outline of wallOutlines(wall)) high.push({ ...obstacle('wall', outline), bottom })
  }
  const byId = new Map(walls.map((wall) => [wall.id, wall]))
  for (const wall of walls) for (const outline of wallOutlines(wall)) solids.push(obstacle('wall', outline))
  for (const opening of Object.values(doc.openings)) {
    const wall = byId.get(opening.wallId)
    if (!wall || isHidden(doc, 'opening', opening) || !(isPassage(opening) || isGlassDoor(doc, opening))) continue
    passages.push(obstacle('passage', doorPassage(wall, opening)))
  }
  for (const column of Object.values(doc.columns)) {
    if (column.levelId !== levelId || isHidden(doc, 'column', column)) continue
    const h = column.width / 2
    const { x, z } = column.at
    const square = [{ x: x - h, z: z - h }, { x: x + h, z: z - h }, { x: x + h, z: z + h }, { x: x - h, z: z + h }]
    solids.push(obstacle('solid', column.section === 'round' ? ring(column.at, h) : square))
  }
  for (const stair of Object.values(doc.stairs)) {
    if (stair.levelId !== levelId || isHidden(doc, 'stair', stair)) continue
    solids.push(obstacle('solid', stairFootprint(stair, stairRise(doc, stair))))
  }
  return { solids, passages, high }
}

/** What of an outline on the plan lies inside a rectangle of the piece's own frame, or null when nothing does. */
function overlapIn(piece: Furniture, outline: readonly Vec2[], rect: Box): Vec2[] | null {
  const clipped = clipToRect(outline.map((p) => toLocal(piece, p)), rect)
  return clipped.length >= 3 && areaOf(clipped) > AREA_EPS ? clipped : null
}

interface Body {
  piece: Furniture
  outline: Vec2[]
  box: Box
  bottom: number
  top: number
  tuck: boolean
}

const add = (into: Map<Id, Set<ZoneSide>>, id: Id, side: ZoneSide) => into.set(id, (into.get(id) ?? new Set<ZoneSide>()).add(side))

/** Red bodies and red and dropped zones on one level (SPEC v18 rule 10). */
function computeClashes(doc: HouseDoc, levelId: Id): Clashes {
  const result: Clashes = { bodies: new Set(), zones: new Map(), dropped: new Map() }
  if (levelIndex(doc, levelId) < 0) return result
  // v19: plants are left out both ways (SPEC v19 rule 8): they redden nothing and nothing, a doorway either, reddens them.
  // v21: so are fixtures on a ceiling or a wall (SPEC v21 L3): a ceiling light over a bed is no clash.
  const pieces = Object.values(recordsOf(doc, 'furniture')).filter(
    (piece) => piece.levelId === levelId && !isHidden(doc, 'furniture', piece) && !isPlant(piece.kind) && !isMounted(piece.kind),
  )
  if (pieces.length === 0) return result
  const { solids, passages, high } = buildingOf(doc, levelId)
  const bodies: Body[] = pieces.map((piece) => {
    const outline = furnitureCorners(piece)
    const bottom = furnitureLift(doc, piece)
    return { piece, outline, box: boxOf(outline), bottom, top: bottom + piece.height, tuck: !!kindInfo(piece.kind).tuck }
  })
  const C = FURNITURE_CONTACT
  // Bodies: against the building and the doorways' passages (a wardrobe across a doorway, tuck pieces too), and against
  // each other where they also share heights (a wall cabinet over a run does not).
  for (const body of bodies) {
    const { piece } = body
    const [w, d] = [piece.width / 2 - C, piece.depth / 2 - C]
    if (w <= 0 || d <= 0) continue
    const inner: Box = { x0: -w, x1: w, z0: -d, z1: d }
    const meets = (thing: { outline: Vec2[]; box: Box }) => boxesMeet(thing.box, body.box) && overlapIn(piece, thing.outline, inner) !== null
    if (solids.some(meets) || passages.some(meets)) result.bodies.add(piece.id)
    // A hanging wall only meets a body whose top passes its bottom; it is never in a zone (below).
    if (high.some((wall) => body.top - wall.bottom > C && meets(wall))) result.bodies.add(piece.id)
    for (const other of bodies) {
      if (other === body || Math.min(body.top, other.top) - Math.max(body.bottom, other.bottom) <= C) continue
      if (meets(other)) result.bodies.add(piece.id)
    }
  }
  // Zones: what stands in them: the building and the other non-tuck bodies on the floor. Not a doorway's passage: a zone
  // may share floor with a door's swing (a WC facing a door goes red only where its zone meets the door's wall).
  const standing = bodies.filter((b) => !b.tuck && b.bottom < ZONE_HEADROOM)
  for (const body of bodies) {
    const zones = localZones(body.piece)
    if (zones.length === 0) continue
    const near: Obstacle[] = [...solids, ...standing.filter((b) => b !== body).map((b) => ({ kind: 'solid' as const, outline: b.outline, box: b.box }))]
    for (const zone of zones) {
      const end = zone.side === 'front' || zone.side === 'back'
      // Shrunk by the contact along the body's side and at its outer side, but not at the body's side: the gap to what
      // stands right against the body is read there.
      const r: Box = {
        x0: zone.x0 + (zone.side === 'right' ? 0 : C),
        x1: zone.x1 - (zone.side === 'left' ? 0 : C),
        z0: zone.z0 + (zone.side === 'front' ? 0 : C),
        z1: zone.z1 - (zone.side === 'back' ? 0 : C),
      }
      // Out from the body's side, to the nearest point of what is in the zone.
      const gapOf = (points: readonly Vec2[]): number => {
        if (zone.side === 'front') return Math.min(...points.map((p) => p.z)) - zone.z0
        if (zone.side === 'back') return zone.z1 - Math.max(...points.map((p) => p.z))
        if (zone.side === 'right') return Math.min(...points.map((p) => p.x)) - zone.x0
        return zone.x1 - Math.max(...points.map((p) => p.x))
      }
      const reach = boxOf(localRectOnPlan(body.piece, zone))
      let [red, dropped] = [false, false]
      for (const thing of near) {
        if (!boxesMeet(thing.box, reach)) continue
        const inside = overlapIn(body.piece, thing.outline, r)
        if (!inside) continue
        const gap = gapOf(inside)
        // A piece flush against something on a side needs no room there: that zone is dropped (SPEC v18 rule 10). A side
        // zone is at fault only for a gap over SIDE_ZONE_SLACK; a front or back zone is dropped only flush to a wall.
        const flush = end ? thing.kind === 'wall' && gap <= C : gap <= SIDE_ZONE_SLACK
        if (flush) dropped = true
        else red = true
      }
      if (dropped) add(result.dropped, body.piece.id, zone.side)
      else if (red) add(result.zones, body.piece.id, zone.side)
    }
  }
  return result
}

const memo = new WeakMap<HouseDoc, Map<Id, Clashes>>()

/** Red bodies and zones on a level (SPEC v18 rule 10); worked out once per house and level. */
export function clashesOf(doc: HouseDoc, levelId: Id): Clashes {
  let levels = memo.get(doc)
  if (!levels) memo.set(doc, (levels = new Map()))
  let found = levels.get(levelId)
  if (!found) levels.set(levelId, (found = computeClashes(doc, levelId)))
  return found
}
