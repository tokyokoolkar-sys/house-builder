// A platform is a floor raised above its level's floor. Its top is the floor's own triangles at the
// raised height; its sides are one quad per outline edge, from the level floor up to the top.
// Pure except the hook at the end, and tested.
import polygonClipping from 'polygon-clipping'
import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry } from 'three'
import { AUTO_FLOOR_Y, FLOOR_Y, PLATFORM_HEIGHT_MAX, PLATFORM_HEIGHT_STEP } from '../../core/constants'
import { pointInPolygon, signedArea } from '../../core/geometry'
import { levelBase } from '../../core/levels'
import type { FloorShape, HouseDoc, Id, Vec2 } from '../../core/types'
import { besideStretches } from './besideWalls'
import { floorOutline } from './floorOutline'

const NO_BODIES: Vec2[][] = []

/** Overlapping platforms of one height are lifted this much per rank, so their tops never share a plane. */
export const PLATFORM_LIFT_STEP = 0.0005
/** Ranks past this share the last lift. */
export const PLATFORM_MAX_RANKS = 10

/**
 * Where a floor's top stands above its level's floor. A flat floor (height 0) keeps its
 * old height exactly, so nothing about it changes.
 */
export function platformTop(height: number, rank: number): number {
  if (height === 0) return FLOOR_Y
  return height + Math.min(rank, PLATFORM_MAX_RANKS) * PLATFORM_LIFT_STEP
}

const ranksOf = new WeakMap<HouseDoc, Map<Id, number>>()

/**
 * A platform's rank among those of its level and height: one above the highest of those before it in the document
 * that it overlaps, else 0. Each rank is lifted a hair higher, so the later one wins where they overlap; platforms
 * meeting edge to edge stand level (v43 J3; v42 ranked every one before it, a half-millimetre step where they met).
 */
export function platformRank(doc: HouseDoc, id: Id): number {
  const floor = doc.floors[id]
  if (!floor || floor.height === 0) return 0
  let ranks = ranksOf.get(doc)
  if (!ranks) ranksOf.set(doc, (ranks = platformRanks(doc)))
  return ranks.get(id) ?? 0
}

function platformRanks(doc: HouseDoc): Map<Id, number> {
  const ranks = new Map<Id, number>()
  const before: { floor: FloorShape; ring: [number, number][]; box: number[]; rank: number }[] = []
  for (const floor of Object.values(doc.floors)) {
    if (floor.height === 0) continue
    const ring = floorOutline(floor).map((p) => [p.x, p.z] as [number, number])
    const box = [Math.min(...ring.map((p) => p[0])), Math.min(...ring.map((p) => p[1])), Math.max(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[1]))]
    let rank = 0
    for (const other of before) {
      if (other.floor.levelId !== floor.levelId || other.floor.height !== floor.height || other.rank + 1 <= rank) continue
      if (other.box[0] >= box[2] || box[0] >= other.box[2] || other.box[1] >= box[3] || box[1] >= other.box[3]) continue
      if (overlapArea(ring, other.ring) > OVERLAP_MIN) rank = other.rank + 1
    }
    ranks.set(floor.id, rank)
    before.push({ floor, ring, box, rank })
  }
  return ranks
}

/** Platforms sharing less than this, square metres, only meet. */
const OVERLAP_MIN = 1e-6

function overlapArea(a: [number, number][], b: [number, number][]): number {
  try {
    return polygonClipping.intersection([a], [b]).reduce((sum, [outer, ...holes]) => sum + Math.abs(ringArea(outer)) - holes.reduce((h, r) => h + Math.abs(ringArea(r)), 0), 0)
  } catch {
    // The clipper failed on a degenerate outline: treat the two as overlapping, as v42 ranked every one.
    return Infinity
  }
}

const ringArea = (ring: readonly [number, number][]) => ring.reduce((sum, [x, z], i) => sum + (x * ring[(i + 1) % ring.length][1] - ring[(i + 1) % ring.length][0] * z) / 2, 0)

export interface SideMesh {
  /** x, y, z per vertex: four per edge, so every quad has its own normal */
  positions: Float32Array
  normals: Float32Array
  indices: Uint32Array
}

/**
 * One quad per outline edge, from y = 0 (the level floor) up to `top`. Each quad's normal
 * points out of the solid, whichever way the outline winds. The bottom is not drawn. v43 (SPEC v43 J3): an edge is
 * left out where one of `beside` (the walls standing on the level's floor, floorWallBodies) lies along it: that wall's
 * face is there.
 */
export function platformSides(nodes: readonly Vec2[], top: number, bottom = 0, inward = false, beside: readonly (readonly Vec2[])[] = []): SideMesh {
  const count = nodes.length
  const positions: number[] = []
  const normals: number[] = []
  const indices: number[] = []
  // Shoelace: positive when the outline runs anticlockwise in x/z, which puts the interior on the left of each edge.
  // v13: a sunken floor's sides face in, into the pit, so their sign is flipped.
  const sign = (shoelace(nodes) > 0 ? -1 : 1) * (inward ? -1 : 1)

  nodes.forEach((a, i) => {
    const b = nodes[(i + 1) % count]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const length = Math.hypot(dx, dz)
    const nx = (sign * -dz) / length
    const nz = (sign * dx) / length
    const quad = (p: Vec2, q: Vec2) => {
      const v = positions.length / 3
      for (const corner of [
        [p.x, bottom, p.z],
        [q.x, bottom, q.z],
        [q.x, top, q.z],
        [p.x, top, p.z],
      ]) {
        positions.push(...corner)
        normals.push(nx, 0, nz)
      }
      // The first triangle's front face points along the left of a→b; when the outward side is the right, wind it the other way.
      indices.push(...(sign > 0 ? [v, v + 1, v + 2, v, v + 2, v + 3] : [v, v + 2, v + 1, v, v + 3, v + 2]))
    }
    const gone = inward ? [] : besideStretches(beside, a, b)
    let from = 0
    for (const [s, t] of [...gone, [1, 1] as [number, number]]) {
      if (s > from + 1e-9) quad({ x: a.x + dx * from, z: a.z + dz * from }, { x: a.x + dx * s, z: a.z + dz * s })
      from = Math.max(from, t)
    }
  })
  return { positions: Float32Array.from(positions), normals: Float32Array.from(normals), indices: Uint32Array.from(indices) }
}

function shoelace(nodes: readonly Vec2[]): number {
  let sum = 0
  nodes.forEach((a, i) => {
    const b = nodes[(i + 1) % nodes.length]
    sum += a.x * b.z - b.x * a.z
  })
  return sum / 2
}

/** The sides as a geometry; the caller disposes it. */
export function platformSideGeometry(nodes: readonly Vec2[], top: number, bottom = 0, inward = false, beside: readonly (readonly Vec2[])[] = []): BufferGeometry {
  const { positions, normals, indices } = platformSides(nodes, top, bottom, inward, beside)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new BufferAttribute(normals, 3))
  geometry.setIndex(new BufferAttribute(indices, 1))
  return geometry
}

/** The sides of a platform, rebuilt when its outline or top changes; v43: left out beside these walls (platformSides). */
export function usePlatformSides(nodes: readonly Vec2[], top: number, beside: readonly (readonly Vec2[])[] = NO_BODIES): BufferGeometry {
  const geometry = useMemo(() => platformSideGeometry(nodes, top, 0, false, beside), [nodes, top, beside])
  useEffect(() => () => geometry.dispose(), [geometry])
  return geometry
}

/**
 * The walls of a sunken floor's pit, from its top up to `rim`, facing into the pit (v13): the lot's ground level
 * (0), or in a room the room floor's top around it (SPEC v14 rule 21), so no ground shows between the two.
 */
export function usePitSides(nodes: readonly Vec2[], top: number, rim = 0): BufferGeometry {
  const geometry = useMemo(() => platformSideGeometry(nodes, rim, top, true), [nodes, top, rim])
  useEffect(() => () => geometry.dispose(), [geometry])
  return geometry
}

/**
 * A room inside a room is not a hole in the outer one (v1 has no holes), so both floors cover the inner area.
 * Smaller rooms sit a hair higher, so the inner floor wins instead of flickering, and every step stays under FLOOR_Y.
 */
const NEST_STEP = 0.0005
const MAX_NEST = Math.floor((FLOOR_Y - AUTO_FLOOR_Y) / NEST_STEP) - 1

/**
 * Each room's floor height above its level's floor, by its id: a hair higher for each larger room it lies in, so rooms
 * side by side all stand at AUTO_FLOOR_Y, level with the slab and the drawn floors they meet (v43 J3; v42 lifted every
 * room but the largest by its rank in size, a half-millimetre step where a drawn floor met one).
 */
export function roomFloorHeights(rooms: readonly { id: string; polygon: readonly Vec2[] }[]): Map<string, number> {
  const area = new Map(rooms.map((room) => [room.id, Math.abs(signedArea(room.polygon))]))
  const centre = (polygon: readonly Vec2[]) => polygon.reduce((sum, p) => ({ x: sum.x + p.x / polygon.length, z: sum.z + p.z / polygon.length }), { x: 0, z: 0 })
  const within = (inner: { polygon: readonly Vec2[] }, outer: { polygon: readonly Vec2[] }) =>
    pointInPolygon(centre(inner.polygon), outer.polygon) && inner.polygon.every((p) => onOrInside(p, outer.polygon))
  return new Map(
    rooms.map((room) => {
      const depth = rooms.filter((other) => other.id !== room.id && area.get(other.id)! > area.get(room.id)! && within(room, other)).length
      return [room.id, AUTO_FLOOR_Y + Math.min(depth, MAX_NEST) * NEST_STEP]
    }),
  )
}

/** Inside the polygon or on its edge (the ray test alone counts a point on a +x or +z edge as outside). */
function onOrInside(p: Vec2, polygon: readonly Vec2[]): boolean {
  if (pointInPolygon(p, polygon)) return true
  return polygon.some((a, i) => {
    const b = polygon[(i + 1) % polygon.length]
    const [dx, dz] = [b.x - a.x, b.z - a.z]
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)))
    return Math.hypot(a.x + t * dx - p.x, a.z + t * dz - p.z) < 1e-6
  })
}

/**
 * Where a sunken floor's pit sides end at the top (SPEC v14 rule 21): the top of the room floor the pit lies in
 * (the highest, where rooms nest), as the room floors open a hole for it (`pitsInRoom`); 0 outside every room.
 */
export function pitRim(rooms: readonly { id: string; polygon: readonly Vec2[] }[], outline: readonly Vec2[]): number {
  const heights = roomFloorHeights(rooms)
  const holding = rooms.filter((room) => outline.every((p) => onOrInside(p, room.polygon)))
  return holding.reduce((rim, room) => Math.max(rim, heights.get(room.id) ?? 0), 0)
}

/** Steps a platform height by one 0.05 m stop, clamped to min..1.2 m (0..1.2 unless a sunken floor on the ground, v13). */
export function stepPlatformHeight(height: number, direction: 1 | -1, min = 0): number {
  const stops = Math.round(height / PLATFORM_HEIGHT_STEP) + direction
  const top = Math.round(PLATFORM_HEIGHT_MAX / PLATFORM_HEIGHT_STEP)
  const clamped = Math.min(Math.max(stops, Math.round(min / PLATFORM_HEIGHT_STEP)), top)
  return Math.round(clamped * PLATFORM_HEIGHT_STEP * 100) / 100
}

/** The height as the card shows it: `Flat` at 0, else metres. */
export function formatPlatformHeight(height: number): string {
  return height === 0 ? 'Flat' : `${height.toFixed(2)} m`
}

/** The plane a dragged node of this floor moves on: the top of its platform, or the level floor when flat. */
export function handlePlaneY(doc: HouseDoc, floor: FloorShape): number {
  return levelBase(doc, floor.levelId) + floor.height
}
