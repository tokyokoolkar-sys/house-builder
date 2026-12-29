// The roof tool's in-progress outline, the rules for when an outline may be a roof,
// and where its points snap.
import { SNAP_RADIUS } from '../../core/constants'
import { distance } from '../../core/geometry'
import { clampToLot, type HasLot } from '../../core/lot'
import { levelBelow, wallsOnLevel } from '../../core/levels'
import { shapeStep, snapToGrid, snapToPoints } from '../../core/snap'
import type { HouseDoc, Id, RoofShape, RoofStyle, Side, Vec2, Wall } from '../../core/types'
import { wallSides, wallThickness } from '../../core/wallFaces'
import { snapPlanPoint, snapTargets, wallCorners, type FaceCorner, type SnapTarget } from '../snapping'
import { outsideSide } from '../walls/thickness'
import { curveClosestAlong, curvePointAt, roofEdgeSmoothBends, snapBend, wallMidpoint, type Curve } from '../walls'
import { circleOf, isSimpleOutline, isStraightRectangle } from './outline'
import { hasSmooth, resolveSmooth } from './smoothPoints'
import { hipFits } from './pitched'

const EPSILON = 1e-9

export const CROSSING_MESSAGE = "A roof can't cross itself"
export const GABLE_MESSAGE = 'Gable roofs need a rectangle of 4 points'
export const CONE_MESSAGE = 'Cone roofs need a round outline'
export const TWO_POINT_MESSAGE = 'A roof of 2 points needs both edges curved'
export const SHED_MESSAGE = 'Shed roofs need a rectangle of 4 points'
export const BUTTERFLY_MESSAGE = 'Butterfly roofs need a rectangle of 4 points'
export const HIP_CURVE_MESSAGE = 'A hip roof needs straight edges'
export const HIP_MESSAGE = "A hip roof can't be worked out for this outline"

/** A click on the same spot as the last node adds nothing, so the same array comes back. */
export function addNode(nodes: readonly Vec2[], point: Vec2): Vec2[] {
  const last = nodes.at(-1)
  if (last && distance(last, point) < EPSILON) return nodes as Vec2[]
  return [...nodes, { x: point.x, z: point.z }]
}

/** At least three nodes, and the pointer back on the first one (v56: within `reach`, useClosingReach's). */
export function closesShape(nodes: readonly Vec2[], point: Vec2, reach = SNAP_RADIUS): boolean {
  return nodes.length >= 3 && distance(point, nodes[0]) <= reach
}

/** A click on the first node before the shape can close: nothing to add, so it is ignored. */
export function onFirstNode(nodes: readonly Vec2[], point: Vec2, reach = SNAP_RADIUS): boolean {
  return nodes.length > 0 && distance(point, nodes[0]) <= reach
}

/** Two points on the same grid spot, so a snapped pointer that did not move does not count as a change. */
export function sameSpot(a: Vec2, b: Vec2): boolean {
  return a.x === b.x && a.z === b.z
}

/** Every edge straight, as a drawn outline's are. */
export const straight = (nodes: readonly Vec2[]): number[] => nodes.map(() => 0)

/** Why this outline cannot be a roof of this style, or null when it can. */
export function closingError(nodes: readonly Vec2[], style: RoofStyle, bulges: readonly number[] = straight(nodes), smooth?: readonly boolean[]): string | null {
  if (nodes.length === 2 && (bulges[0] === 0 || bulges[1] === 0)) return TWO_POINT_MESSAGE
  // v46 (SPEC v46 rules 7, 9): a flat roof's curves through Smooth points must not cross; a pitched roof draws them Sharp.
  if (style === 'flat' && hasSmooth(smooth)) {
    const resolved = resolveSmooth([...nodes], [...bulges], smooth)
    return isSimpleOutline(resolved.nodes, resolved.bulges) ? null : CROSSING_MESSAGE
  }
  if (!isSimpleOutline(nodes, bulges)) return CROSSING_MESSAGE
  if (style === 'gable' && !isStraightRectangle(nodes, bulges)) return GABLE_MESSAGE
  if (style === 'cone' && !circleOf(nodes, bulges)) return CONE_MESSAGE
  // v15 (SPEC rules 13–15): a shed and a butterfly stand on a rectangle as a gable does; a hip on straight edges.
  if (style === 'shed' && !isStraightRectangle(nodes, bulges)) return SHED_MESSAGE
  if (style === 'butterfly' && !isStraightRectangle(nodes, bulges)) return BUTTERFLY_MESSAGE
  // v17: a mansard is a hip until track R draws it (SPEC v17 rule 11).
  if ((style === 'hip' || style === 'mansard') && bulges.some((bulge) => bulge !== 0)) return HIP_CURVE_MESSAGE
  if ((style === 'hip' || style === 'mansard') && !hipFits(nodes, bulges)) return HIP_MESSAGE
  return null
}

/** Where one wall offers snap points: its two ends, plus the arc midpoint when it curves. */
export function wallSnapPoints(wall: Wall): Vec2[] {
  if (wall.bulge === 0) return [wall.a, wall.b]
  return [wall.a, wall.b, wallMidpoint(wall)]
}

/** The points that roof points snap to first: wall ends, curved-wall midpoints and column centres, on one level. */
export function roofSnapPoints(doc: HouseDoc, levelId: Id): Vec2[] {
  return [
    ...Object.values(doc.walls).filter((wall) => wall.levelId === levelId).flatMap(wallSnapPoints),
    ...Object.values(doc.columns)
      .filter((column) => column.levelId === levelId)
      .map((column) => column.at),
  ]
}

/** The nearest point of any of these curves within the snap radius, or null. */
function snapToCurves(point: Vec2, curves: readonly Curve[]): Vec2 | null {
  return snapToPoints(
    point,
    curves.map((curve) => curvePointAt(curve, curveClosestAlong(curve, point))),
  )
}

/** Snap points within 0.3 m, else the nearest curve within 0.3 m, else the points grid, always on the lot. */
export function snapRoofPoint(lot: HasLot, point: Vec2, targets: readonly Vec2[], curves: readonly Curve[] = []): Vec2 {
  const snapped = snapToPoints(point, targets) ?? snapToCurves(point, curves) ?? snapToGrid(point, shapeStep())
  return clampToLot(lot, snapped)
}

/** What a roof point's snap needs from the pointer: the reach there, Ctrl, the plane's height and the roof's own id. */
export interface RoofSnap {
  /** snap reach in metres at the point (useSnapRadius or eventSnapRadius) */
  radius: number
  ctrlKey?: boolean
  /** the height of the plane the point is on */
  y: number
  /** the roof being dragged: its own corners never catch */
  exclude?: ReadonlySet<Id>
}

/** The distance from p to the straight segment a–b, metres. */
function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const length2 = dx * dx + dz * dz
  const t = length2 === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / length2))
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t))
}

/** v42 S3: the walls on this level and, upstairs, those of the level just below that are not on this one too. */
function levelAndBelow(doc: HouseDoc, levelId: Id): Wall[] {
  const own = wallsOnLevel(doc, levelId)
  const under = levelBelow(doc, levelId)
  return under ? [...own, ...wallsOnLevel(doc, under.id).filter((wall) => !own.includes(wall))] : own
}

/**
 * The outer face of each straight wall that p lies beyond: the face on the side with no room (outsideSide), and
 * only from outside it. A wall with no outside offers none. Walls well away from p are skipped, and outsideSide
 * (which reads the rooms) runs at most once per wall.
 */
function outerFaceTargets(doc: HouseDoc, levelId: Id, p: Vec2, radius: number, exclude?: ReadonlySet<Id>): SnapTarget[] {
  const targets: SnapTarget[] = []
  const own = wallsOnLevel(doc, levelId)
  const under = levelBelow(doc, levelId)
  for (const wall of levelAndBelow(doc, levelId)) {
    if (exclude?.has(wall.id)) continue
    // v56 (SPEC v56 rule 7): each face to the corner it is drawn to.
    const { faces: drawn, joints } = wallCorners(doc, own.includes(wall) ? levelId : under!.id)
    const faces = drawn.get(wall.id)
    if (!faces) continue
    const dx = wall.b.x - wall.a.x
    const dz = wall.b.z - wall.a.z
    const length = Math.hypot(dx, dz)
    // Across the wall, measured towards its left (as in wallFaces.ts).
    const across = ((p.x - wall.a.x) * dz - (p.z - wall.a.z) * dx) / length
    const sides = wallSides(wall)
    const side: Side | null = across > sides.left ? 'left' : across < -sides.right ? 'right' : null
    if (!side) continue
    if (distanceToSegment(p, wall.a, wall.b) > radius + wallThickness(wall) + 0.5) continue
    if (outsideSide(doc, wall) !== side) continue
    const [a, b] = side === 'left' ? faces[0] : faces[1]
    const joined = [wall.a, wall.b].filter((_, end) => joints.get(wall.id)?.[end] != null)
    targets.push({ kind: 'line', a, b, mark: 'face', owner: wall.id, ...(joined.length ? { joined } : {}) })
  }
  return targets
}

/** v56 (SPEC v56 rule 7): whether p lies outside the house at a corner of walls' faces, so a roof point may catch it as it may their outer faces. */
function outsideCorner(doc: HouseDoc, faces: FaceCorner['faces'], p: Vec2): boolean {
  let beyond = false
  for (const { wall: id, side } of faces) {
    const wall = doc.walls[id]
    if (!wall || outsideSide(doc, wall) !== side) return false
    const [dx, dz] = [wall.b.x - wall.a.x, wall.b.z - wall.a.z]
    const across = ((p.x - wall.a.x) * dz - (p.z - wall.a.z) * dx) / (Math.hypot(dx, dz) || 1)
    const sides = wallSides(wall)
    if (side === 'left' ? across > sides.left : across < -sides.right) beyond = true
  }
  return beyond
}

/**
 * Where a roof point placed at `point` goes on this level of the house (SPEC v11 rule 1): object snaps to wall
 * ends, faces and guides, floors' and roofs' corners and column centres first, then the curved walls, then the grid.
 * A straight wall offers its centre line along its whole run, and never its inner face: a face lies half a wall's
 * thickness off the line, so a roof point on it would miss the wall's support (SPEC roof case 3). Its outer face
 * is offered only to a pointer beyond it, so a porch roof can still catch the face from outside.
 */
export const snapInHouse = (point: Vec2, doc: HouseDoc, levelId: Id, snap: RoofSnap): Vec2 => {
  const curves = levelAndBelow(doc, levelId).filter((wall) => wall.bulge !== 0)
  const columnCentres = Object.values(doc.columns)
    .filter((column) => column.levelId === levelId)
    .map((column): SnapTarget => ({ kind: 'point', at: column.at, mark: 'end', owner: column.id }))
  const wallTargets = snapTargets(doc, levelId, { profile: 'shapes', exclude: snap.exclude })
    .filter((target) => !(target.kind === 'line' && target.mark === 'face'))
    .filter((target) => target.kind !== 'point' || !target.faces || (Math.hypot(target.at.x - point.x, target.at.z - point.z) <= snap.radius && outsideCorner(doc, target.faces, point)))
    .map((target): SnapTarget => (target.kind === 'line' ? { ...target, beyond: false } : target))
  return clampToLot(
    doc,
    snapPlanPoint({
      point,
      y: snap.y,
      levelId,
      radius: snap.radius,
      ctrlKey: snap.ctrlKey,
      // The targets come from this doc, not the store, so the house passed in is the one caught on.
      targets: [...wallTargets, ...outerFaceTargets(doc, levelId, point, snap.radius, snap.exclude), ...columnCentres],
      grid: (p) => snapToCurves(p, curves) ?? snapToGrid(p, shapeStep()),
    }),
  )
}

/**
 * The bulge a bend drag lands on when the raw bulge is within `radius` of a smooth bend (tangent to a neighbouring
 * edge, SPEC v11 rule 7); null when none is, so the raw bulge stays.
 */
export function snapRoofBend(raw: number, roof: Pick<RoofShape, 'nodes' | 'bulges'>, index: number, radius: number): number | null {
  return snapBend(raw, roofEdgeSmoothBends(roof, index), radius)
}
