// v43 (SPEC v43 J3): where the walls standing on an upper level's floor meet that level's slabs. A slab's side gives way
// above the floor to the walls' faces there, and a wall's rest (the slab-thick piece it stands on) to the slab under it.
import { SLAB_THICKNESS } from '../../core/constants'
import { pointInPolygon } from '../../core/geometry'
import { bottomOf, levelIndex } from '../../core/levels'
import { isHidden } from '../../core/lockFlags'
import type { HouseDoc, Id, Vec2, Wall } from '../../core/types'
import { houseView } from '../../core/view'
import { openCornerEnds } from '../openings/corner'
import { wallPrisms } from '../walls/footprint'
import { wallBands, type Band } from '../walls/joins'
import { levelSlabOutlines } from './fit'
import { drawnOutline } from './flush'
import { slabHoles, stairHoles } from './slab'

/** how far a wall's face may lie off a slab's side and still be in it */
export const BESIDE_TOUCH = 0.001
/** how high above the floor the walls are read: past the highest top a floor's side reaches there (a patch's) */
const STRIP = 0.05

interface Standing {
  wall: Wall
  band: Band
}

const standingOf = new WeakMap<HouseDoc, Map<Id, Standing[]>>()

/** The walls of an upper level standing on its floor (not on a platform), each with its lowest band. None on the ground. */
function standing(view: HouseDoc, levelId: Id): Standing[] {
  let levels = standingOf.get(view)
  if (!levels) standingOf.set(view, (levels = new Map()))
  let found = levels.get(levelId)
  if (!found) {
    const bands = levelIndex(view, levelId) < 1 ? new Map<Id, Band[]>() : wallBands(view, levelId)
    found = Object.values(view.walls).flatMap((wall) => {
      const band = wall.levelId === levelId && bottomOf(wall) === 0 ? bands.get(wall.id)?.[0] : undefined
      return band && band.bottom <= 1e-9 ? [{ wall, band }] : []
    })
    levels.set(levelId, found)
  }
  return found
}

const bodiesOf = new WeakMap<HouseDoc, Map<Id, Vec2[][]>>()

/**
 * The plan of every piece of the walls drawn on this level's floor, from the floor up, as they are drawn there: each a
 * convex ring, a door or a corner window leaving its stretch open. Hidden walls draw nothing, so are left out.
 */
export function floorWallBodies(doc: HouseDoc, levelId: Id): Vec2[][] {
  const view = houseView(doc)
  let levels = bodiesOf.get(view)
  if (!levels) bodiesOf.set(view, (levels = new Map()))
  let found = levels.get(levelId)
  if (!found) {
    const openings = Object.values(view.openings)
    const open = openCornerEnds(view)
    found = standing(view, levelId)
      .filter(({ wall }) => !isHidden(view, 'wall', wall))
      .flatMap(({ wall, band }) =>
        wallPrisms(wall, openings.filter((o) => o.wallId === wall.id), Math.min(STRIP, band.top), band.ends, 0, null, open.get(wall.id) ?? [])
          .filter((prism) => prism.bottom <= 1e-9)
          .map((prism) => prism.corners.map(({ x, z }) => ({ x, z }))),
      )
    levels.set(levelId, found)
  }
  return found
}

const keysOf = new WeakMap<HouseDoc, Map<Id, string>>()

/** floorWallBodies as text, the same text while they are the same (for a hook's selector). */
export function floorWallBodiesKey(doc: HouseDoc, levelId: Id): string {
  let levels = keysOf.get(doc)
  if (!levels) keysOf.set(doc, (levels = new Map()))
  let key = levels.get(levelId)
  if (key === undefined) levels.set(levelId, (key = JSON.stringify(floorWallBodies(doc, levelId))))
  return key
}

/** sin of the widest angle between a body's edge and a side for the edge to count as running along it */
const ALONG = 0.05

/**
 * The stretches of p→q, as fractions of it in order and not overlapping, that lie in one of these convex rings or on
 * its boundary, a face running along p→q counting up to BESIDE_TOUCH off it. A ring crossing p→q covers it exactly
 * where it does.
 */
export function besideStretches(bodies: readonly (readonly Vec2[])[], p: Vec2, q: Vec2): [number, number][] {
  const d = { x: q.x - p.x, z: q.z - p.z }
  const length = Math.hypot(d.x, d.z)
  if (length < 1e-9 || !bodies.length) return []
  const [x0, x1, z0, z1] = [Math.min(p.x, q.x) - BESIDE_TOUCH, Math.max(p.x, q.x) + BESIDE_TOUCH, Math.min(p.z, q.z) - BESIDE_TOUCH, Math.max(p.z, q.z) + BESIDE_TOUCH]
  const found: [number, number][] = []
  for (const ring of bodies) {
    if (ring.length < 3 || ring.every((c) => c.x < x0) || ring.every((c) => c.x > x1) || ring.every((c) => c.z < z0) || ring.every((c) => c.z > z1)) continue
    const centre = { x: ring.reduce((s, c) => s + c.x, 0) / ring.length, z: ring.reduce((s, c) => s + c.z, 0) / ring.length }
    let [from, to] = [0, 1]
    for (let i = 0; i < ring.length && from < to; i++) {
      const a = ring[i]
      const b = ring[(i + 1) % ring.length]
      const edge = Math.hypot(b.x - a.x, b.z - a.z)
      if (edge < 1e-9) continue
      // The edge's normal into the ring, and how far outside it a point may be: BESIDE_TOUCH for an edge along p→q.
      let n = { x: -(b.z - a.z) / edge, z: (b.x - a.x) / edge }
      if ((centre.x - a.x) * n.x + (centre.z - a.z) * n.z < 0) n = { x: -n.x, z: -n.z }
      const slack = Math.abs(d.x * n.x + d.z * n.z) / length < ALONG ? BESIDE_TOUCH : 0
      // In the half-plane where (p + t·d - a)·n >= -slack.
      const start = (p.x - a.x) * n.x + (p.z - a.z) * n.z + slack
      const rate = d.x * n.x + d.z * n.z
      if (Math.abs(rate) < 1e-12) {
        if (start < 0) from = to
        continue
      }
      const t = -start / rate
      if (rate > 0) from = Math.max(from, t)
      else to = Math.min(to, t)
    }
    if (to - from > 1e-9) found.push([from, to])
  }
  found.sort(([s], [t]) => s - t)
  const merged: [number, number][] = []
  for (const [s, t] of found) {
    const last = merged.at(-1)
    if (last && s <= last[1] + 1e-9) last[1] = Math.max(last[1], t)
    else merged.push([s, t])
  }
  return merged
}

/** how far apart the points a wall's rest is tried at lie along each edge of its pieces, at most */
const SAMPLE = 0.25
/** how far inside a piece's edge those points lie */
const INSET = 0.001

const restsOf = new WeakMap<HouseDoc, Set<Id>>()

/**
 * The walls of the upper levels whose rest is not drawn: every piece of it stands on the level's slabs, the rooms'
 * (where no void or stair opens them) or the floors drawn flat on the level (where no stair opens them). The slab
 * fills that strip; a wall only partly over them keeps its rest.
 */
export function coveredRests(doc: HouseDoc): Set<Id> {
  const view = houseView(doc)
  let found = restsOf.get(view)
  if (found) return found
  found = new Set()
  for (const level of view.levels.slice(1)) {
    const walls = standing(view, level.id)
    if (!walls.length) continue
    const outlines = levelSlabOutlines(view, level.id)
    const holes = slabHoles(view, level.id)
    const drawn = Object.values(view.floors)
      .filter((floor) => floor.levelId === level.id && floor.height === 0 && floor.nodes.length >= 3 && !isHidden(view, 'floor', floor))
      .map((floor) => drawnOutline(view, floor))
    const stairs = stairHoles(view, level.id)
    const on = (p: Vec2) =>
      (outlines.some((o) => pointInPolygon(p, o)) && !holes.some((h) => pointInPolygon(p, h))) ||
      (drawn.some((o) => pointInPolygon(p, o)) && !stairs.some((h) => pointInPolygon(p, h)))
    for (const { wall, band } of walls) {
      const pieces = wallPrisms(wall, [], SLAB_THICKNESS, band.ends, 0).map((prism) => prism.corners)
      if (pieces.length && pieces.every((ring) => samplesIn(ring).every(on))) found.add(wall.id)
    }
  }
  restsOf.set(view, found)
  return found
}

/** Points just inside a convex ring, along every edge (its corners included) and at its middle. */
function samplesIn(ring: readonly Vec2[]): Vec2[] {
  const centre = { x: ring.reduce((s, c) => s + c.x, 0) / ring.length, z: ring.reduce((s, c) => s + c.z, 0) / ring.length }
  const points = [centre]
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    if (length < 1e-9) return
    const u = { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
    let n = { x: -u.z, z: u.x }
    if ((centre.x - a.x) * n.x + (centre.z - a.z) * n.z < 0) n = { x: -n.x, z: -n.z }
    const count = Math.max(1, Math.ceil(length / SAMPLE))
    for (let k = 0; k <= count; k++) {
      // Along the edge, held INSET off its ends, INSET in from it, and INSET on towards the middle: at a sharp corner
      // the first two alone can land back on the neighbouring edge.
      const s = Math.min(length - INSET, Math.max(INSET, (length * k) / count))
      const point = { x: a.x + u.x * s + n.x * INSET, z: a.z + u.z * s + n.z * INSET }
      const towards = Math.hypot(centre.x - point.x, centre.z - point.z)
      const step = towards > INSET ? INSET / towards : 0
      points.push({ x: point.x + (centre.x - point.x) * step, z: point.z + (centre.z - point.z) * step })
    }
  })
  return points
}
