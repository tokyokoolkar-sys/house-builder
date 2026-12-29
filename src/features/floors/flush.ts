// The connected house for drawn floors (SPEC v11 Q6). Pure.
// A floor edge that carries on the line of a wall it touches at that wall's end is drawn out to the
// wall's face, so a terrace or balcony meets the house's outer corner instead of stopping at the
// wall's centre line, half a wall short. The saved points never change: only the mesh reads this.
import { AUTO_FLOOR_Y, FLOOR_Y, ON_WALL } from '../../core/constants'
import { wallsOnLevel } from '../../core/levels'
import { isHidden } from '../../core/lockFlags'
import { faceToward, wallReach } from '../../core/wallFaces'
import { pointInPolygon } from '../../core/geometry'
import type { FloorShape, HouseDoc, Id, Vec2, Wall } from '../../core/types'
import { offsetPolygon } from '../roofs/geometry'
import { hasSmooth } from '../roofs/smoothPoints'
import { floorOutline, isCurvedFloor, resolvedFloor } from './floorOutline'
import { freeEnds } from '../walls/freeEnds'
import { blendedOutline, type BlendAsked } from './blend'
import { heldAt, type Held } from './besideWindows'
import { clearOfBeside, grownAlong, restingWalls, SLAB_PROUD } from './slab'

/** closer than this, in metres, counts as on a line or at a point (SPEC v11 Q6); kept in constants, read here as before */
export { ON_WALL }

const dist = (p: Vec2, q: Vec2) => Math.hypot(p.x - q.x, p.z - q.z)

/** Distance from p to the infinite line through a and b (a ≠ b). */
function offLine(p: Vec2, a: Vec2, b: Vec2): number {
  return Math.abs((b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x)) / dist(a, b)
}

/** True when p lies on wall w strictly between its ends (a T junction there). */
function insideSpan(p: Vec2, w: Wall): boolean {
  if (w.bulge !== 0 || dist(w.a, w.b) === 0) return false
  if (offLine(p, w.a, w.b) > ON_WALL) return false
  const length = dist(w.a, w.b)
  const along = ((p.x - w.a.x) * (w.b.x - w.a.x) + (p.z - w.a.z) * (w.b.z - w.a.z)) / length
  return along > ON_WALL && along < length - ON_WALL
}

/** True when wall w has an end at p and runs from there to the side `towards` points at. */
function leavesTowards(w: Wall, p: Vec2, towards: Vec2): boolean {
  const far = dist(w.a, p) <= ON_WALL ? w.b : dist(w.b, p) <= ON_WALL ? w.a : null
  return far !== null && (far.x - p.x) * towards.x + (far.z - p.z) * towards.z > ON_WALL
}

/** True when straight wall w lies along all of edge a→b. */
function covers(w: Wall, a: Vec2, b: Vec2): boolean {
  return w.bulge === 0 && dist(w.a, w.b) > ON_WALL && offLine(a, w.a, w.b) <= ON_WALL && offLine(b, w.a, w.b) <= ON_WALL && !outsideSpan(a, w) && !outsideSpan(b, w)
}

/** True when p, on w's line, lies beyond either end of w by more than ON_WALL. */
function outsideSpan(p: Vec2, w: Wall): boolean {
  const length = dist(w.a, w.b)
  const along = ((p.x - w.a.x) * (w.b.x - w.a.x) + (p.z - w.a.z) * (w.b.z - w.a.z)) / length
  return along < -ON_WALL || along > length + ON_WALL
}

/**
 * How far an edge lying wholly along a wall is pulled back: to just inside that wall's face on the floor's side
 * (2 mm in), so the corner it shares with a grown edge lands at the wall's outer corner instead of in front of
 * it (user report 2026-12-10). Only next to a grown edge; elsewhere the edge stays, hidden in the wall.
 */
function insetAlongWall(walls: readonly Wall[], a: Vec2, b: Vec2, outward?: Vec2): number {
  const under = walls.filter((w) => covers(w, a, b))
  // v12: the face on the floor's own side, which an uneven wall may hold nearer or farther than its middle.
  const inward = outward && { x: -outward.x, z: -outward.z }
  const face = (w: Wall) => (inward ? faceToward(w, inward) : wallReach(w))
  return under.length ? -(Math.max(...under.map(face)) - SLAB_PROUD) : 0
}

/** True when some straight wall lies along part of edge a→b (collinear, overlapping by more than ON_WALL). */
function alongAWall(walls: readonly Wall[], a: Vec2, b: Vec2): boolean {
  const length = dist(a, b)
  const at = (p: Vec2) => ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / length
  return walls.some((w) => {
    if (w.bulge !== 0 || offLine(w.a, a, b) > ON_WALL || offLine(w.b, a, b) > ON_WALL) return false
    const from = Math.max(0, Math.min(at(w.a), at(w.b)))
    const to = Math.min(length, Math.max(at(w.a), at(w.b)))
    return to - from > ON_WALL
  })
}

/**
 * How far edge a→b is drawn out past its line: to the wall's face (v43 J3: exactly; v42 SLAB_PROUD past it) when the
 * edge carries on a straight wall's line from one of
 * that wall's ends (touching it there and running away from it), else 0.
 * Never grown: an edge that lies along a wall for part of its length (it is hidden in that wall), and an end
 * that sits inside another wall's span (a partition meeting an outer wall in a T: no face is exposed there).
 */
export function edgeGrowth(walls: readonly Wall[], a: Vec2, b: Vec2, outward?: Vec2): number {
  if (dist(a, b) <= ON_WALL || alongAWall(walls, a, b)) return 0
  let grow = 0
  for (const wall of walls) {
    if (wall.bulge !== 0 || dist(wall.a, wall.b) <= ON_WALL) continue
    if (offLine(a, wall.a, wall.b) > ON_WALL || offLine(b, wall.a, wall.b) > ON_WALL) continue
    for (const [end, other] of [
      [wall.a, wall.b],
      [wall.b, wall.a],
    ] as const) {
      // The edge touches the wall at this end...
      const touching = dist(a, end) <= ON_WALL ? b : dist(b, end) <= ON_WALL ? a : null
      if (!touching) continue
      // ...and runs away from the wall, not back along it.
      const away = (touching.x - end.x) * (end.x - other.x) + (touching.z - end.z) * (end.z - other.z)
      if (away <= 0) continue
      if (walls.some((w) => w !== wall && insideSpan(end, w))) continue
      // At an L corner the exposed face is the one away from the other wall: growing towards that wall would
      // line the floor up with the inner face and leave a strip past the corner.
      if (outward && walls.some((w) => w !== wall && leavesTowards(w, end, outward))) continue
      grow = Math.max(grow, outward ? faceToward(wall, outward) : wallReach(wall))
    }
  }
  return grow
}

/** The unit normal of edge a→b pointing out of the outline (the side a point 2 cm off the middle is not inside). */
function outwardNormal(nodes: readonly Vec2[], a: Vec2, b: Vec2): Vec2 | undefined {
  const length = dist(a, b)
  if (length === 0) return undefined
  const n = { x: (b.z - a.z) / length, z: -(b.x - a.x) / length }
  const probe = { x: (a.x + b.x) / 2 + n.x * 0.02, z: (a.z + b.z) / 2 + n.z * 0.02 }
  return pointInPolygon(probe, nodes) ? { x: -n.x, z: -n.z } : n
}

/** Per edge of a floor's outline (edge i runs from node i to the next): how far it is drawn out. */
export function floorEdgeGrowth(doc: HouseDoc, levelId: Id, nodes: readonly Vec2[]): number[] {
  const walls = wallsOnLevel(doc, levelId)
  const count = nodes.length
  const edge = (i: number) => [nodes[i], nodes[(i + 1) % count]] as const
  const grown = nodes.map((_, i) => edgeGrowth(walls, ...edge(i), outwardNormal(nodes, ...edge(i))))
  return grown.map((g, i) =>
    g === 0 && (grown[(i - 1 + count) % count] > 0 || grown[(i + 1) % count] > 0) ? insetAlongWall(walls, ...edge(i), outwardNormal(nodes, ...edge(i))) : g,
  )
}

/** The outline a floor's mesh is drawn from: its nodes, with every edge that carries on a wall drawn out to the face. */
export function flushOutline(doc: HouseDoc, levelId: Id, nodes: readonly Vec2[]): Vec2[] {
  if (nodes.length < 3) return [...nodes]
  const growth = floorEdgeGrowth(doc, levelId, nodes)
  if (growth.every((g) => g === 0)) return [...nodes]
  return offsetPolygon(nodes, growth)
}

/**
 * v19: the outline a floor is drawn and walked on. A floor with a curved edge is never flushed to the walls of its own
 * level (SPEC v19 rule 6), so it is its curve as drawn; a straight one is flushOutline of its nodes, as before. v42 (SPEC
 * v42 rule F2): on an upper level a floor that is not a platform then reaches the far face of the walls below it
 * wherever its edge runs along one, curved edges chord by chord. v46 (SPEC v46 rules 18-22): with Smooth blend on, that
 * outline rounded (blendedOutline: alone, or its share of the floors it fuses with), last, so nothing before it (the
 * floors beside) reads the rounding.
 */
export function drawnOutline(doc: HouseDoc, floor: BlendAsked): Vec2[] {
  const grow = growing(floor.levelId)
  return blendedOutline(doc, floor, grow(doc, floor), grow)
}

/** grownOutline for one reading of this level's floors: what they stop at (heldAt) is looked up once a house, also in a working copy, for which nobody keeps it. */
export function growing(levelId: Id): (doc: HouseDoc, floor: BlendAsked) => Vec2[] {
  const known = new Map<HouseDoc, Held>()
  return (doc, floor) => {
    let held = known.get(doc)
    if (!held) known.set(doc, (held = heldAt(doc, levelId)))
    return grownOutline(doc, floor, held)
  }
}

/** A floor's drawn outline before any rounding (drawnOutline): flushed or curved, and over the walls below; `held`: as overWallsBelow. */
export function grownOutline(doc: HouseDoc, floor: BlendAsked, held?: Pick<Held, 'rising' | 'through'>): Vec2[] {
  const curved = isCurvedFloor(floor)
  const own = ownOutline(doc, floor)
  // Beside is read around its outline with its curves (the meshes' `nodes`), so both find the same floors.
  return overWallsBelow(doc, floor.levelId, floor.height ?? 0, own, curved ? straightEdges(floor) : undefined, () => floorsBeside(doc, floor, curved ? own : floor.nodes), held)
}

/** A floor's outline before it reaches over the walls below: its curves sampled, or its edges flush to its level's walls. */
function ownOutline(doc: HouseDoc, floor: Pick<FloorShape, 'levelId' | 'nodes' | 'bulges' | 'smooth'>): Vec2[] {
  return isCurvedFloor(floor) ? [...floorOutline(floor)] : flushOutline(doc, floor.levelId, floor.nodes)
}

/** how far around a floor's outline another floor's points (and bends) may lie and still be beside it, metres */
const BESIDE = 1

/** The other floors flat on the floor's level, drawn (not hidden in any way), whose box comes within BESIDE of `outline`'s. */
function floorsNear(doc: HouseDoc, floor: Pick<FloorShape, 'levelId'> & { id?: Id; height?: number }, outline: readonly Vec2[]): FloorShape[] {
  if ((floor.height ?? 0) > 0 || !outline.length) return []
  const xs = outline.map((p) => p.x)
  const zs = outline.map((p) => p.z)
  const [x0, z0, x1, z1] = [Math.min(...xs) - BESIDE, Math.min(...zs) - BESIDE, Math.max(...xs) + BESIDE, Math.max(...zs) + BESIDE]
  return floorBoxes(doc)
    .filter(({ floor: other, box: [ox0, oz0, ox1, oz1] }) => {
      if (other.id === floor.id || other.levelId !== floor.levelId || other.height > 0 || other.nodes.length < 3) return false
      return ox0 <= x1 && ox1 >= x0 && oz0 <= z1 && oz1 >= z0 && !isHidden(doc, 'floor', other)
    })
    .map(({ floor: other }) => other)
}

const boxes = new WeakMap<HouseDoc['floors'], { floor: FloorShape; box: [number, number, number, number] }[]>()
/**
 * Each floor's points' box, grown by its largest bend (a curve bows out at most that far); once per house as it is. A
 * house in the store is never changed in place (commit copies it); one that is, a floor added, removed or swapped in
 * its floors since, has its boxes made again. A floor's points changed in place are not seen.
 */
function floorBoxes(doc: HouseDoc): { floor: FloorShape; box: [number, number, number, number] }[] {
  let found = boxes.get(doc.floors)
  const ids = Object.keys(doc.floors)
  if (found && (found.length !== ids.length || found.some(({ floor }) => doc.floors[floor.id] !== floor))) found = undefined
  if (!found) {
    found = Object.values(doc.floors).map((floor) => {
      // v46 (SPEC v46 rule 6): a curve through Smooth points may bow further than any stored bend: its drawn outline's box.
      const smooth = hasSmooth(floor.smooth)
      const bend = smooth ? 0 : Math.max(0, ...(floor.bulges ?? []).map(Math.abs))
      const points = smooth ? floorOutline(floor) : floor.nodes
      const xs = points.map((p) => p.x)
      const zs = points.map((p) => p.z)
      return { floor, box: [Math.min(...xs) - bend, Math.min(...zs) - bend, Math.max(...xs) + bend, Math.max(...zs) + bend] }
    })
    boxes.set(doc.floors, found)
  }
  return found
}

/** v43 (SPEC v43 rule W4): the outlines, before they reach over the walls below, of the floors beside this one (floorsNear). */
export function floorsBeside(doc: HouseDoc, floor: Pick<FloorShape, 'levelId'> & { id?: Id; height?: number }, outline: readonly Vec2[]): Vec2[][] {
  return floorsNear(doc, floor, outline).map((other) => ownOutline(doc, other))
}

/**
 * What floorsBeside reads, as a key: the floors beside this one, their points and bends. By content, not by object: every
 * commit copies the whole house, so a floor nobody touched is a new object with the same key.
 */
export function besideKey(doc: HouseDoc, floor: Pick<FloorShape, 'levelId'> & { id?: Id; height?: number }, outline: readonly Vec2[]): string {
  return JSON.stringify(floorsNear(doc, floor, outline).map((other) => [other.id, other.nodes, other.bulges ?? null, other.smooth ?? null]))
}

/** A floor's straight edges, node to node: those whose bulge is 0; v46, of its drawn edges, curves through Smooth points worked out. */
export function straightEdges(floor: Pick<FloorShape, 'nodes' | 'bulges' | 'smooth'>): [Vec2, Vec2][] {
  const { nodes, bulges } = hasSmooth(floor.smooth) ? resolvedFloor(floor) : { nodes: floor.nodes, bulges: floor.bulges ?? [] }
  return nodes.flatMap((p, i): [Vec2, Vec2][] => ((bulges[i] ?? 0) === 0 ? [[p, nodes[(i + 1) % nodes.length]]] : []))
}

/**
 * F2 alone: the outline carried out over the walls of the level below (restingWalls); a platform's stays as it is.
 * F2b: its edges also reach the faces of those walls' free ends (freeEnds). A curved floor's outline is its sampled
 * curve: only the pieces on its straight edges (`straight`) do, never the chords of a curve (as a flat roof's curved
 * edge does not). Left out, every piece is straight. v43 (W4): less what that growth covers of the floors `beside` it.
 * `held`: what it stops at inside the walls and openings that go on up through the level (heldAt).
 */
export function overWallsBelow(
  doc: HouseDoc,
  levelId: Id,
  height: number,
  outline: readonly Vec2[],
  straight?: readonly [Vec2, Vec2][],
  beside: () => readonly (readonly Vec2[])[] = () => [],
  held: Pick<Held, 'rising' | 'through'> = heldAt(doc, levelId),
): Vec2[] {
  if (height > 0 || outline.length < 3) return [...outline]
  const walls = restingWalls(doc, levelId)
  if (!walls.length) return [...outline]
  const grown = grownAlong(outline, walls, freeEnds(doc, walls), straight, held.rising, held.through)
  // v43 (SPEC v43 rule W4): what a whole edge moved out would cover of another floor flat on the level stays that floor's.
  return grown.length === outline.length && grown.every((p, i) => p.x === outline[i].x && p.z === outline[i].z) ? grown : clearOfBeside(outline, grown, beside())
}

/** Points just inside the outline beside each edge's midpoint (2 cm in), plus the centroid when it falls inside. */
function insidePoints(nodes: readonly Vec2[]): Vec2[] {
  const beside = nodes.flatMap((a, i) => {
    const b = nodes[(i + 1) % nodes.length]
    const length = dist(a, b) || 1
    const n = { x: (b.z - a.z) / length, z: -(b.x - a.x) / length }
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
    return [1, -1].map((s) => ({ x: mid.x + n.x * 0.02 * s, z: mid.z + n.z * 0.02 * s }))
  })
  const centroid = {
    x: nodes.reduce((s, p) => s + p.x, 0) / nodes.length,
    z: nodes.reduce((s, p) => s + p.z, 0) / nodes.length,
  }
  return [...beside, centroid].filter((p) => pointInPolygon(p, nodes))
}

/**
 * True when a drawn floor covers part of a room (SPEC v11 Q6): then it keeps its lift above the room's own
 * floor, so the two never flicker. A floor that covers no room (a terrace, a balcony) sits at the room
 * floor's height instead, with no lip at the door.
 */
export function overlapsRoom(rooms: readonly { polygon: readonly Vec2[] }[], nodes: readonly Vec2[]): boolean {
  if (nodes.length < 3) return false
  const probes = insidePoints(nodes)
  return rooms.some(
    (room) => probes.some((p) => pointInPolygon(p, room.polygon)) || room.polygon.some((p) => strictlyInside(p, nodes)),
  )
}

/**
 * The height a flat drawn floor's top stands at (SPEC v11 rule 3). Over a room it keeps FLOOR_Y; a floor that
 * covers no room (a terrace) stands level with the room floor, so it has no lip at the door. v43 (SPEC v43 J3): level,
 * where v42 set it 2 mm under so the two tops never shared a plane; F3 cuts it where it lies over the level's slabs.
 */
export function drawnFloorTop(rooms: readonly { polygon: readonly Vec2[] }[], nodes: readonly Vec2[]): number {
  return overlapsRoom(rooms, nodes) ? FLOOR_Y : AUTO_FLOOR_Y
}

/** Distance from p to segment a–b. */
function toSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const length2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / length2))
  return dist(p, { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })
}

/** Inside the outline and not on its boundary: a room corner on a terrace's edge is touching, not covered. */
function strictlyInside(p: Vec2, nodes: readonly Vec2[]): boolean {
  if (nodes.some((a, i) => toSegment(p, a, nodes[(i + 1) % nodes.length]) <= ON_WALL)) return false
  return pointInPolygon(p, nodes)
}
