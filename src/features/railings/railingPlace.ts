// v15 track R: where a railing goes and where its points snap (SPEC v15 rules 6 and 9). Pure: the tool, the card
// button and the tests all call these.
import { DEFAULT_FINISH } from '../../core/finishes'
import { levelBase, levelIndex } from '../../core/levels'
import { standingBase } from '../../core/standing'
import type { HouseDoc, Id, Railing, RailingKind, Vec2, Wall } from '../../core/types'
import { roofSurfaceAt } from '../roofs/surface'
import { roomsFor } from '../walls/useRooms'
import { railingRuns, type Run } from '../voids/railing'

/** Closer than this, metres, a point lies on an edge: a railing run along a wall, or a railing, within 2 cm counts. */
export const ON_EDGE = 0.02
/** Points snap to a corner or an edge this near, metres on the plan. */
export const SNAP_CORNER = 0.25

const distanceToSegment = (p: Vec2, a: Vec2, b: Vec2): number => {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const lengthSq = dx * dx + dz * dz
  const t = lengthSq === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / lengthSq))
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t)
}

/** The outlines a railing can snap to on a level: floors and platforms, and flat roofs (their nodes). */
export function snapOutlines(doc: HouseDoc, levelId: Id): Vec2[][] {
  return [
    ...Object.values(doc.floors).filter((f) => f.levelId === levelId).map((f) => f.nodes),
    ...Object.values(doc.roofs).filter((r) => r.levelId === levelId && r.style === 'flat').map((r) => r.nodes),
  ]
}

/**
 * A railing point, snapped to the nearest corner of the level's floors, platforms and flat roofs within SNAP_CORNER;
 * failing that, to the nearest point of an edge within the same reach. Otherwise the point as given.
 */
export function snapRailingPoint(point: Vec2, doc: HouseDoc, levelId: Id, reach = SNAP_CORNER): Vec2 {
  const outlines = snapOutlines(doc, levelId)
  let corner: Vec2 | null = null
  let cornerDistance = reach
  for (const nodes of outlines) {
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
  for (const nodes of outlines) {
    nodes.forEach((a, i) => {
      const b = nodes[(i + 1) % nodes.length]
      const d = distanceToSegment(point, a, b)
      if (d > edgeDistance) return
      const dx = b.x - a.x
      const dz = b.z - a.z
      const lengthSq = dx * dx + dz * dz
      const t = lengthSq === 0 ? 0 : Math.min(1, Math.max(0, ((point.x - a.x) * dx + (point.z - a.z) * dz) / lengthSq))
      edge = { x: a.x + dx * t, z: a.z + dz * t }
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
  return chains
}

/**
 * The free runs of an outline: the edges that no wall of the level runs along (ON_EDGE) and no railing already does,
 * joined where they meet, one polyline each. Read from the outline's own nodes, so a closed outline comes back as an
 * open polyline that ends where it starts.
 */
export function freeRuns(doc: HouseDoc, levelId: Id, nodes: readonly Vec2[]): Vec2[][] {
  const walls: Wall[] = Object.values(doc.walls).filter((w) => w.levelId === levelId)
  const railed = Object.values(doc.railings)
    .filter((r) => r.levelId === levelId)
    .map((r) => r.nodes)
  const runs = railingRuns(nodes, walls).filter((run) => !alongExisting(run, railed))
  return chainRuns(runs)
}

/** The slab a level stands on, as the rooms it is made of: a railing on each free run of their edges, bars, at the slab's top. */
export function slabFreeEdgeRailings(doc: HouseDoc, levelId: Id, newId: () => Id): Railing[] {
  return roomsFor(doc, levelId).flatMap((room) => freeRuns(doc, levelId, room.polygon).map((nodes) => railingOf(newId(), levelId, nodes, 'bars', 0)))
}

/** A railing for each free run of a floor, a flat roof or a level's slab: bars on a floor and a slab, solid on a flat roof; one commit's worth. */
export function freeEdgeRailings(
  doc: HouseDoc,
  source: { kind: 'floor'; id: Id } | { kind: 'roof'; id: Id } | { kind: 'slab'; levelId: Id },
  newId: () => Id,
): Railing[] {
  if (source.kind === 'slab') return slabFreeEdgeRailings(doc, source.levelId, newId)
  if (source.kind === 'floor') {
    const floor = doc.floors[source.id]
    if (!floor) return []
    const base = Math.max(0, floor.height)
    return freeRuns(doc, floor.levelId, floor.nodes).map((nodes) => railingOf(newId(), floor.levelId, nodes, 'bars', base))
  }
  const roof = doc.roofs[source.id]
  if (!roof || roof.style !== 'flat') return []
  return freeRuns(doc, roof.levelId, roof.nodes).map((nodes) => {
    const top = roofSurfaceAt(doc, roof, nodes[0])?.top ?? levelBase(doc, roof.levelId)
    return railingOf(newId(), roof.levelId, nodes, 'solid', Math.max(0, top - levelBase(doc, roof.levelId)))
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
