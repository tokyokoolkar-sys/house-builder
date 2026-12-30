// v15 track R: where a railing goes and where its points snap (SPEC v15 rules 6 and 9). Pure: the tool, the card
// button and the tests all call these.
import { LOW_WALL_RAILING } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { pointInPolygon } from '../../core/geometry'
import { levelBase, levelIndex, wallTop } from '../../core/levels'
import { lotSquare } from '../../core/lot'
import { parapetLineIn, roofTop, wallsOutToEdge } from '../../core/parapets'
import { standingBase } from '../../core/standing'
import type { HouseDoc, Id, Railing, RailingKind, Vec2, Wall } from '../../core/types'
import { walkWorld } from '../../scene/walk/walker'
import { topUnder } from '../../scene/walk/meets'
import { floorOutline } from '../floors/floorOutline'
import { drawnOutline } from '../floors/flush'
import { roundnessOf } from '../floors/roundness'
import { flatRoofOutline, roofSurfaceAt } from '../roofs/surface'
import { drawnRoof, hasSmooth } from '../roofs/smoothPoints'
import { roomsFor } from '../walls/useRooms'
import { railingRuns, type Run } from '../voids/railing'

/** Closer than this, metres, a point lies on an edge: a railing run along a wall, or a railing, within 2 cm counts. */
export const ON_EDGE = 0.02
/** Points snap to a corner or an edge this near, metres on the plan. */
export const SNAP_CORNER = 0.25

/** v17: a low wall whose top is under LOW_WALL_RAILING guards no edge: one could fall over it. Other walls count as before. */
const tooLowToGuard = (doc: HouseDoc, wall: Wall): boolean => wall.low !== undefined && wallTop(doc, wall) < LOW_WALL_RAILING - 1e-9

export const distanceToSegment = (p: Vec2, a: Vec2, b: Vec2): number => {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const lengthSq = dx * dx + dz * dz
  const t = lengthSq === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / lengthSq))
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t)
}

/**
 * The outlines a railing can snap to on a level: floors and platforms, and flat roofs (their nodes); v19: and the lot's
 * edge, so a fence can run exactly along it and meet at its corners whatever the lot's size and the grid step.
 */
export function snapOutlines(doc: HouseDoc, levelId: Id): Vec2[][] {
  return [
    lotSquare(doc),
    ...Object.values(doc.floors).filter((f) => f.levelId === levelId).map((f) => floorOutline(f)),
    // v46: a flat roof with Smooth points by its drawn curve.
    ...Object.values(doc.roofs)
      .filter((r) => r.levelId === levelId && r.style === 'flat')
      .map((r) => (hasSmooth(r.smooth) ? floorOutline(r) : r.nodes)),
  ]
}

/**
 * A railing point, snapped to the nearest corner of the level's floors, platforms and flat roofs within SNAP_CORNER;
 * failing that, to the nearest point of an edge within the same reach. Otherwise the point as given. `more`: other lines to
 * catch, such as the edge of a roof one stands on, which is the storey's below.
 */
export function snapRailingPoint(point: Vec2, doc: HouseDoc, levelId: Id, reach = SNAP_CORNER, more: readonly (readonly Vec2[])[] = []): Vec2 {
  const lines = [...snapOutlines(doc, levelId).map((nodes) => [...nodes, nodes[0]]), ...more]
  let corner: Vec2 | null = null
  let cornerDistance = reach
  for (const nodes of lines) {
    for (const node of nodes) {
      const d = Math.hypot(node.x - point.x, node.z - point.z)
      if (d <= cornerDistance) {
        corner = node
        cornerDistance = d
      }
    }
  }
  if (corner) return { x: corner.x, z: corner.z }
  let edge: Vec2 | null = null
  let edgeDistance = reach
  for (const nodes of lines) {
    nodes.slice(1).forEach((b, i) => {
      const a = nodes[i]
      const d = distanceToSegment(point, a, b)
      if (d > edgeDistance) return
      const dx = b.x - a.x
      const dz = b.z - a.z
      const lengthSq = dx * dx + dz * dz
      const t = lengthSq === 0 ? 0 : Math.min(1, Math.max(0, ((point.x - a.x) * dx + (point.z - a.z) * dz) / lengthSq))
      // Along an edge square to the axes the other coordinate is the point's own, exactly (no rounding off a lot's edge).
      edge = dz === 0 ? { x: Math.min(Math.max(a.x, b.x), Math.max(Math.min(a.x, b.x), point.x)), z: a.z } : dx === 0 ? { x: a.x, z: Math.min(Math.max(a.z, b.z), Math.max(Math.min(a.z, b.z), point.z)) } : { x: a.x + dx * t, z: a.z + dz * t }
      edgeDistance = d
    })
  }
  return edge ?? point
}

/** The railing's base for a run that starts at this point: the highest walkable surface under it (SPEC v13 "Stands at"). */
export function railingBaseAt(doc: HouseDoc, levelId: Id, first: Vec2): number {
  return standingBase(doc, levelId, first)
}

/** Whether a railing (or a wall) of the level already runs along this run of an outline: both ends on its line. */
function alongExisting(run: Run, lines: readonly Vec2[][]): boolean {
  const [a, b] = run
  return lines.some((nodes) =>
    nodes.some((p, i) => {
      const q = nodes[i + 1]
      if (!q) return false
      return distanceToSegment(a, p, q) < ON_EDGE && distanceToSegment(b, p, q) < ON_EDGE
    }),
  )
}

/** Joins runs that meet at a corner, in order, into polylines. */
export function chainRuns(runs: readonly Run[]): Vec2[][] {
  const chains: Vec2[][] = []
  for (const [a, b] of runs) {
    const last = chains.at(-1)
    const end = last?.at(-1)
    if (last && end && Math.hypot(end.x - a.x, end.z - a.z) < 1e-6) last.push(b)
    else chains.push([a, b])
  }
  // A run that wraps round the outline's first corner (its last edge meets its first) joins the first chain: one railing.
  while (chains.length > 1) {
    const first = chains[0]
    const last = chains[chains.length - 1]
    const end = last[last.length - 1]
    if (Math.hypot(end.x - first[0].x, end.z - first[0].z) >= 1e-6) break
    chains.pop()
    chains[0] = [...last, ...first.slice(1)]
  }
  return chains
}

/** A railing goes only where the drop beside its edge is more than this, metres (SPEC v15 rule 9, the advisor's decision). */
export const RAILING_DROP_MIN = 0.6
/** How far outside an edge the drop is read, metres: the walker's surface there is what the edge drops to. */
const DROP_PROBE = 0.1
/** A wall stands on a roof when its level's floor is this near the roof's top, metres. */
const ON_ROOF = 0.05

// v20: roofTop moved next to the parapet rules, which read it too.
export { roofTop } from '../../core/parapets'

/**
 * The walls that cover a roof's edges: those standing on the roof, of the levels whose floor is at its top. A roof's own
 * level's walls stand under it and never cover its edges.
 */
export function wallsOnRoof(doc: HouseDoc, top: number): Wall[] {
  const levels = new Set(doc.levels.filter((l) => Math.abs(levelBase(doc, l.id) - top) <= ON_ROOF).map((l) => l.id))
  return Object.values(doc.walls).filter((w) => levels.has(w.levelId))
}

/**
 * How far from `from`, along the unit direction `way`, the ray first leaves the ring: 0 when it starts outside it.
 * A flat roof's visible rim lies this far out from a point of its drawn edge (SPEC v20 rule 3).
 */
export function reachToRim(from: Vec2, way: Vec2, ring: readonly Vec2[]): number {
  if (ring.length < 3 || !pointInPolygon({ x: from.x + way.x * 1e-6, z: from.z + way.z * 1e-6 }, ring)) return 0
  let nearest = Infinity
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]
    const ex = b.x - a.x
    const ez = b.z - a.z
    const den = way.x * ez - way.z * ex
    if (Math.abs(den) < 1e-12) return
    const t = ((a.x - from.x) * ez - (a.z - from.z) * ex) / den
    const s = ((a.x - from.x) * way.z - (a.z - from.z) * way.x) / den
    if (t > 1e-9 && s >= -1e-9 && s <= 1 + 1e-9) nearest = Math.min(nearest, t)
  })
  return Number.isFinite(nearest) ? nearest : 0
}

/**
 * Whether a run of an outline drops more than RAILING_DROP_MIN below `edgeTop`: the highest walkable surface a
 * step outside its middle (the walker's surfaces; the ground at 0 when nothing is there) is the bottom it drops to.
 * v20: `rim`, a flat roof's mesh outline, which reaches past its drawn edge (the support's reach): the step is taken
 * outside the rim, or the probe would land on the roof's own slab (SPEC v20 rule 3). With -Infinity as the least drop every run does.
 */
function dropsEnough(doc: HouseDoc, outline: readonly Vec2[], edgeTop: number, dropMin: number, rim?: readonly Vec2[]): (run: Run) => boolean {
  if (dropMin === -Infinity) return () => true
  const { surfaces } = walkWorld(doc)
  return ([a, b]) => {
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
    const dx = b.x - a.x
    const dz = b.z - a.z
    const length = Math.hypot(dx, dz) || 1
    // The normal to the run, and which side of it lies outside the outline.
    const normal = { x: dz / length, z: -dx / length }
    const inside = pointInPolygon({ x: mid.x + normal.x * DROP_PROBE / 2, z: mid.z + normal.z * DROP_PROBE / 2 }, outline)
    const side = inside ? -1 : 1
    const out = { x: normal.x * side, z: normal.z * side }
    // Read straight out along the edge's normal, as far as the rim and a probe's step past it. The rim and the drawn
    // edge are not matched edge by edge: their arcs can be sampled differently, a ray finds the rim whatever its nodes.
    const reach = (rim ? reachToRim(mid, out, rim) : 0) + DROP_PROBE
    const probe = { x: mid.x + out.x * reach, z: mid.z + out.z * reach }
    // What it drops to is below the edge: a slab or a flat roof overhead is no bottom (the walker stands on roofs, v15).
    const under = Math.max(0, topUnder(surfaces, probe, edgeTop))
    return edgeTop - under > dropMin
  }
}

/**
 * The free runs of an outline: the edges that no wall runs along (ON_EDGE; the walls default to the level's own) and no
 * railing already does, joined where they meet, one polyline each. `keep` may drop more runs (the drop rule). Read from
 * the outline's own nodes, so a closed outline comes back as an open polyline that ends where it starts.
 */
export function freeRuns(
  doc: HouseDoc,
  levelId: Id,
  nodes: readonly Vec2[],
  options: { walls?: readonly Wall[]; keep?: (run: Run) => boolean } = {},
): Vec2[][] {
  // v17: a low wall under LOW_WALL_RAILING is no wall here: the edge it runs along is free (SPEC v17 rule 10).
  const walls: Wall[] = (options.walls ?? Object.values(doc.walls).filter((w) => w.levelId === levelId)).filter((w) => !tooLowToGuard(doc, w))
  const railed = Object.values(doc.railings)
    .filter((r) => r.levelId === levelId)
    .map((r) => r.nodes)
  const keep = options.keep ?? (() => true)
  const runs = railingRuns(nodes, walls).filter((run) => !alongExisting(run, railed) && keep(run))
  return chainRuns(runs)
}

/** The slab a level stands on, as the rooms it is made of: a railing on each free run of their edges, bars, at the slab's top. */
export function slabFreeEdgeRailings(doc: HouseDoc, levelId: Id, newId: () => Id, dropMin = RAILING_DROP_MIN): Railing[] {
  const top = levelBase(doc, levelId)
  return roomsFor(doc, levelId).flatMap((room) =>
    freeRuns(doc, levelId, room.polygon, { keep: dropsEnough(doc, room.polygon, top, dropMin) }).map((nodes) => railingOf(newId(), levelId, nodes, 'bars', 0)),
  )
}

/**
 * A railing for each free run of a floor, a flat roof or a level's slab that drops more than RAILING_DROP_MIN (or more
 * than `dropMin`, for the reason a button gives): bars on a floor and a slab, solid on a flat roof. One commit's worth.
 */
export function freeEdgeRailings(
  doc: HouseDoc,
  source: { kind: 'floor'; id: Id } | { kind: 'roof'; id: Id } | { kind: 'slab'; levelId: Id },
  newId: () => Id,
  options: { dropMin?: number } = {},
): Railing[] {
  const dropMin = options.dropMin ?? RAILING_DROP_MIN
  if (source.kind === 'slab') return slabFreeEdgeRailings(doc, source.levelId, newId, dropMin)
  if (source.kind === 'floor') {
    const floor = doc.floors[source.id]
    if (!floor) return []
    const base = Math.max(0, floor.height)
    const top = levelBase(doc, floor.levelId) + floor.height
    // v46 (SPEC v46 rule 24): a floor that rounds has its railings on the rounded edge, as drawn.
    const outline = roundnessOf(floor) > 0 ? drawnOutline(doc, floor) : floorOutline(floor)
    const keep = dropsEnough(doc, outline, top, dropMin)
    return freeRuns(doc, floor.levelId, outline, { keep }).map((nodes) => railingOf(newId(), floor.levelId, nodes, 'bars', base))
  }
  const roof = doc.roofs[source.id]
  if (!roof || roof.style !== 'flat') return []
  const top = roofTop(doc, roof)
  // v20: the runs go along the slab's drawn edge, the overhang's, and the drop is read just outside it (SPEC v20 rule 1);
  // with no overhang that edge is the nodes, as before. A wall on the roof along the wall line covers the edge outside it.
  // v46 (SPEC v46 rule 24): rounded alongside the slab's rim when it rounds.
  const edge = parapetLineIn(doc, roof)
  // v20: the drop is read outside the slab's visible rim, which reaches past the drawn edge (SPEC v20 rule 3).
  const keep = dropsEnough(doc, edge, top, dropMin, flatRoofOutline(doc, roof))
  return freeRuns(doc, roof.levelId, edge, { walls: wallsOutToEdge(drawnRoof(roof), wallsOnRoof(doc, top)), keep }).map((nodes) => {
    // A run on the drawn edge can sit right on the slab's rim; its top is the roof's top all the same.
    const surface = roofSurfaceAt(doc, roof, nodes[0])?.top ?? roofTop(doc, roof)
    return railingOf(newId(), roof.levelId, nodes, 'solid', Math.max(0, surface - levelBase(doc, roof.levelId)))
  })
}

/** A railing as a new one is made: the default height, steel finish. */
export function railingOf(id: Id, levelId: Id, nodes: Vec2[], kind: RailingKind, base: number, height = 1): Railing {
  const railing: Railing = { id, levelId, nodes, kind, height, finish: DEFAULT_FINISH.steel() }
  if (base > 0) railing.base = Math.round(base * 1e6) / 1e6
  return railing
}

/** Whether the level exists in the house (a railing on a missing level is dropped by the save). */
export const levelExists = (doc: HouseDoc, levelId: Id): boolean => levelIndex(doc, levelId) >= 0
