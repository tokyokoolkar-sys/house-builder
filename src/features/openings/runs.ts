// v44 (SPEC v44 F1, F2): where an opening stands. The walls under it along its anchor's run (walls that carry on
// across a joint) and up through floors onto walls above, the part of it each of those walls cuts, and the top it may
// reach. Pure, and memoized per document: the walls, levels and openings records are never changed in place.
import { CARRY_ON_TURN, SLAB_THICKNESS } from '../../core/constants'
import { bottomOf, levelBase, levelHeight, wallTop } from '../../core/levels'
import { openingShape } from '../../core/openingShape'
import type { HouseDoc, Id, Opening, OpeningDepth, Vec2, Wall } from '../../core/types'
import { wallSides } from '../../core/wallFaces'
import { arcLength, arcOf, pointAt, tangentAt } from '../walls/arc'
import { openingTopOver } from './limit'

/** ends, points and heights this close are the same (v16's 1 mm) */
export const SAME = 0.001
const EPS = 1e-9

export type EndIndex = 0 | 1
export interface WallEnd {
  wall: Wall
  end: EndIndex
}

/** Why a run stops at one of its ends: no wall there, a third wall, a bend, another body or bottom, or the run closing on itself. */
export type Stop = 'free' | 'third' | 'bend' | 'body' | 'bottom' | 'loop'

/** What lies past a wall's end: the wall it carries on into, or why it does not. */
export type Joint = { kind: 'on'; next: Wall; nextEnd: EndIndex } | { kind: Exclude<Stop, 'loop'>; others: WallEnd[] }

/** One wall of a run: its stretch in the run's metres (the anchor's a at 0, along its a→b), and whether it runs the other way. */
export interface Segment {
  wall: Wall
  from: number
  to: number
  reversed: boolean
}

/** A piece of wall under an opening, in that wall's own frame. */
export interface Carrier {
  wall: Wall
  /** 0 on the opening's own storey, 1 the storey above, ... */
  storey: number
  /** metres along the wall that the opening covers, from its a end, low first */
  from: number
  to: number
  reversed: boolean
  /** the opening as this wall cuts it: offset, depth and flip on this wall, sill from this wall's bottom */
  hole: Opening
}

/** Where an opening stands: its carriers, why it may not (null when it may), and the top it may reach from its wall's bottom. */
export interface Standing {
  carriers: Carrier[]
  /** each storey's run, the own storey first */
  runs: Segment[][]
  /** why the span runs past an end of its run, at the start and the end (null where it does not) */
  past: [Stop | null, Stop | null]
  /** how far the span stays inside its run's ends, metres (negative: past them) */
  inside: [number, number]
  /** the highest the opening may reach, in metres from its own wall's bottom (as its sill is) */
  topLimit: number
  /** its sill or head ends inside a floor between two storeys */
  inFloor: boolean
}

const key = (levelId: Id, p: Vec2, dx = 0, dz = 0) => `${levelId}|${Math.round(p.x * 100) + dx}|${Math.round(p.z * 100) + dz}`
export const endPoint = (wall: Wall, end: EndIndex): Vec2 => (end === 0 ? wall.a : wall.b)
const near = (p: Vec2, q: Vec2) => Math.hypot(p.x - q.x, p.z - q.z) <= SAME + EPS

const endsCache = new WeakMap<Record<Id, Wall>, Map<string, WallEnd[]>>()

/** Every wall end, by level and by 1 cm cell, so the ends meeting at a point are found without a scan. */
function endsIndex(walls: Record<Id, Wall>): Map<string, WallEnd[]> {
  const cached = endsCache.get(walls)
  if (cached) return cached
  const index = new Map<string, WallEnd[]>()
  for (const wall of Object.values(walls)) {
    for (const end of [0, 1] as const) {
      const k = key(wall.levelId, endPoint(wall, end))
      index.set(k, [...(index.get(k) ?? []), { wall, end }])
    }
  }
  endsCache.set(walls, index)
  return index
}

/** The wall ends of a level within 1 mm of a point. */
export function endsAt(walls: Record<Id, Wall>, levelId: Id, p: Vec2): WallEnd[] {
  const index = endsIndex(walls)
  const found: WallEnd[] = []
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) for (const one of index.get(key(levelId, p, dx, dz)) ?? []) if (near(endPoint(one.wall, one.end), p)) found.push(one)
  }
  return found
}

/** The direction from a wall's end into its body. */
export function intoWall(wall: Wall, end: EndIndex): Vec2 {
  const t = tangentAt(wall, end === 0 ? 0 : arcLength(wall))
  return end === 0 ? t : { x: -t.x, z: -t.z }
}

const sameNumber = (p: number, q: number) => Math.abs(p - q) <= 1e-6

/** Whether two walls meeting end to end have the same body, read facing the same way (thickness and line offset). */
function sameBody(wall: Wall, other: Wall, sameWay: boolean): boolean {
  const [s, t] = [wallSides(wall), wallSides(other)]
  return sameWay ? sameNumber(s.left, t.left) && sameNumber(s.right, t.right) : sameNumber(s.left, t.right) && sameNumber(s.right, t.left)
}

/** What lies past a wall's end (SPEC v44 "carry on"). */
export function jointAt(walls: Record<Id, Wall>, wall: Wall, end: EndIndex): Joint {
  const others = endsAt(walls, wall.levelId, endPoint(wall, end)).filter((one) => one.wall.id !== wall.id)
  if (others.length === 0) return { kind: 'free', others }
  if (others.length > 1) return { kind: 'third', others }
  const [{ wall: next, end: nextEnd }] = others
  const [out, into] = [intoWall(wall, end), intoWall(next, nextEnd)]
  // Carrying on, the way out of this wall is the way into the next one: the two "into" directions are opposite.
  const cos = -(out.x * into.x + out.z * into.z)
  if (cos < Math.cos((CARRY_ON_TURN * Math.PI) / 180) - EPS) return { kind: 'bend', others }
  // Out of a's end into the next one's b end (or b into a), both run the same way.
  if (!sameBody(wall, next, nextEnd !== end)) return { kind: 'body', others }
  if (!sameNumber(bottomOf(wall), bottomOf(next))) return { kind: 'bottom', others }
  return { kind: 'on', next, nextEnd }
}

/** Metres along a segment's wall at a point of the run, and back. */
export const localAt = (seg: Segment, s: number): number => (seg.reversed ? seg.to - s : s - seg.from)
export const runAt = (seg: Segment, local: number): number => (seg.reversed ? seg.to - local : seg.from + local)

/**
 * The run through `first` (its stretch in the run's metres as given) carried on both ways until it covers `from`..`to`,
 * and why it stopped where it falls short (null where it does not).
 */
function runFrom(walls: Record<Id, Wall>, first: Segment, from: number, to: number): { segments: Segment[]; stops: [Stop | null, Stop | null] } {
  const segments = [first]
  const seen = new Set([first.wall.id])
  const stops: [Stop | null, Stop | null] = [null, null]
  let last = first
  while (last.to < to - EPS) {
    const joint = jointAt(walls, last.wall, last.reversed ? 0 : 1)
    if (joint.kind !== 'on' || seen.has(joint.next.id)) {
      stops[1] = joint.kind === 'on' ? 'loop' : joint.kind
      break
    }
    const length = arcLength(joint.next)
    last = { wall: joint.next, from: last.to, to: last.to + length, reversed: joint.nextEnd === 1 }
    segments.push(last)
    seen.add(last.wall.id)
  }
  let head = first
  while (head.from > from + EPS) {
    const joint = jointAt(walls, head.wall, head.reversed ? 1 : 0)
    if (joint.kind !== 'on' || seen.has(joint.next.id)) {
      stops[0] = joint.kind === 'on' ? 'loop' : joint.kind
      break
    }
    const length = arcLength(joint.next)
    head = { wall: joint.next, from: head.from - length, to: head.from, reversed: joint.nextEnd === 0 }
    segments.unshift(head)
    seen.add(head.wall.id)
  }
  return { segments, stops }
}

/** A point of the run and its direction there (the run's own sense: the anchor's a→b). */
export function runPoint(segments: readonly Segment[], s: number): { point: Vec2; tangent: Vec2 } | null {
  const seg = segments.find((one) => s >= one.from - EPS && s <= one.to + EPS) ?? (s < segments[0].from ? segments[0] : segments.at(-1))
  if (!seg) return null
  const along = localAt(seg, s)
  const t = tangentAt(seg.wall, along)
  return { point: pointAt(seg.wall, along), tangent: seg.reversed ? { x: -t.x, z: -t.z } : t }
}

/** A wall's metres along at a point near its line, not held to its ends (an arc's angle carried round). */
function alongLine(wall: Wall, p: Vec2): number {
  const arc = arcOf(wall)
  if (!arc) {
    const length = Math.hypot(wall.b.x - wall.a.x, wall.b.z - wall.a.z) || 1
    return ((p.x - wall.a.x) * (wall.b.x - wall.a.x) + (p.z - wall.a.z) * (wall.b.z - wall.a.z)) / length
  }
  let turn = Math.atan2(p.z - arc.center.z, p.x - arc.center.x) - arc.startAngle
  const sign = Math.sign(arc.sweep)
  // Into the sweep's sense, then held within half a turn either side of the arc's middle.
  turn *= sign
  const mid = Math.abs(arc.sweep) / 2
  while (turn - mid > Math.PI) turn -= 2 * Math.PI
  while (turn - mid < -Math.PI) turn += 2 * Math.PI
  return turn * arc.radius
}

const swapped = (depth: OpeningDepth | undefined): OpeningDepth | undefined => (depth === 'left' ? 'right' : depth === 'right' ? 'left' : depth)

/** The opening as `wall` cuts it, the run's point `s` its centre there. On its own wall, its own self. */
function holeOn(opening: Opening, seg: Segment, s: number, sill: number): Opening {
  const offset = localAt(seg, s)
  if (seg.wall.id === opening.wallId && !seg.reversed && Math.abs(offset - opening.offset) <= EPS && Math.abs(sill - opening.sill) <= EPS) return opening
  const hole: Opening = { ...opening, wallId: seg.wall.id, offset, sill }
  if (seg.reversed) {
    hole.flip = !opening.flip
    const depth = swapped(opening.depth)
    if (depth) hole.depth = depth
  }
  return hole
}

/** Metres above the lot of a wall's bottom and top. */
const worldBottom = (doc: HouseDoc, wall: Wall) => levelBase(doc, wall.levelId) + bottomOf(wall)
const worldTop = (doc: HouseDoc, wall: Wall) => levelBase(doc, wall.levelId) + wallTop(doc, wall)

/** Whether a window may pass up out of this wall's top: it reaches its level's height, neither low, tall nor raised. */
const passesUp = (doc: HouseDoc, wall: Wall) =>
  wall.low === undefined && wall.height === undefined && wall.heightTo === undefined && !wall.toRoof && sameNumber(wallTop(doc, wall), levelHeight(doc, wall.levelId))

/** Whether an opening may cross a joint or a floor line at all (SPEC v44 rule 3b: rectangles only). */
export const crosses = (opening: Pick<Opening, 'shape'>): boolean => openingShape(opening as Opening) === 'rect'
const isDoor = (opening: Pick<Opening, 'fill'>) => opening.fill === 'door' || opening.fill === 'doubleDoor'

/**
 * The run of the storey above lying on `below` over `from`..`to`: walls of the next level on the same line, the same
 * body facing the same way, on their floor exactly a slab above the walls below. Null where it does not cover it all.
 */
function runAbove(doc: HouseDoc, below: readonly Segment[], from: number, to: number, levelId: Id): { segments: Segment[] } | null {
  const centre = (from + to) / 2
  const at = runPoint(below, centre)
  if (!at) return null
  const lowerTop = Math.max(...below.map((seg) => worldTop(doc, seg.wall)))
  for (const wall of Object.values(doc.walls)) {
    if (wall.levelId !== levelId || !sameNumber(bottomOf(wall), 0)) continue
    if (Math.abs(worldBottom(doc, wall) - (lowerTop + SLAB_THICKNESS)) > SAME) continue
    const u = alongLine(wall, at.point)
    const length = arcLength(wall)
    if (u < -SAME || u > length + SAME) continue
    if (!near(pointAt(wall, u), at.point)) continue
    const t = tangentAt(wall, u)
    const dot = t.x * at.tangent.x + t.z * at.tangent.z
    if (Math.abs(dot) < Math.cos((CARRY_ON_TURN * Math.PI) / 180) - EPS) continue
    const reversed = dot < 0
    const first: Segment = reversed ? { wall, from: centre + u - length, to: centre + u, reversed } : { wall, from: centre - u, to: centre - u + length, reversed }
    const { segments, stops } = runFrom(doc.walls, first, from, to)
    if (stops[0] || stops[1]) return null
    // Each wall above lies on the run below where they overlap, with the same body: checked at its stretch's ends and middle.
    for (const seg of segments) {
      const lo = Math.max(seg.from, from)
      const hi = Math.min(seg.to, to)
      if (hi - lo <= EPS) continue
      if (!sameNumber(bottomOf(seg.wall), 0) || Math.abs(worldBottom(doc, seg.wall) - (lowerTop + SLAB_THICKNESS)) > SAME) return null
      for (const s of [lo, (lo + hi) / 2, hi]) {
        const upper = pointAt(seg.wall, localAt(seg, s))
        const lower = runPoint(below, s)
        if (!lower || !near(upper, lower.point)) return null
        const under = below.find((one) => s >= one.from - EPS && s <= one.to + EPS)
        if (!under || !sameBody(under.wall, seg.wall, under.reversed === seg.reversed)) return null
      }
    }
    return { segments }
  }
  return null
}

const standingCache = new WeakMap<Record<Id, Wall>, WeakMap<object, WeakMap<Opening, Standing>>>()

/**
 * Where `opening` stands (SPEC v44 F1). `doc` gives the walls and levels (and roofs, for raised tops); the opening
 * need not be one of its openings (a ghost, a resize preview).
 */
export function standingOf(doc: HouseDoc, opening: Opening): Standing {
  const byLevels = standingCache.get(doc.walls) ?? new WeakMap<object, WeakMap<Opening, Standing>>()
  standingCache.set(doc.walls, byLevels)
  // Roofs shape a raised wall's top, so they key the cache with the levels.
  const levelsKey = doc.levels
  const byOpening = byLevels.get(levelsKey) ?? new WeakMap<Opening, Standing>()
  byLevels.set(levelsKey, byOpening)
  const cached = byOpening.get(opening)
  if (cached && cachedRoofs.get(cached) === doc.roofs) return cached
  const standing = computeStanding(doc, opening)
  cachedRoofs.set(standing, doc.roofs)
  byOpening.set(opening, standing)
  return standing
}
const cachedRoofs = new WeakMap<Standing, unknown>()

function computeStanding(doc: HouseDoc, opening: Opening): Standing {
  const wall = doc.walls[opening.wallId]
  const none: Standing = { carriers: [], runs: [], past: ['free', 'free'], inside: [-Infinity, -Infinity], topLimit: 0, inFloor: false }
  if (!wall) return none
  const start = opening.offset - opening.width / 2
  const end = opening.offset + opening.width / 2
  const length = arcLength(wall)
  const own: Segment = { wall, from: 0, to: length, reversed: false }
  // Only a rectangle carries on past its own wall (SPEC v44 rule 3b): anything else stands on its wall alone.
  const { segments, stops } = crosses(opening) ? runFrom(doc.walls, own, start, end) : { segments: [own], stops: [start < -EPS ? 'free' : null, end > length + EPS ? 'free' : null] as [Stop | null, Stop | null] }
  const runStart = segments[0].from
  const runEnd = segments.at(-1)!.to
  const inside: [number, number] = [start - runStart, runEnd - end]
  const past: [Stop | null, Stop | null] = [inside[0] < -SAME ? (stops[0] ?? 'free') : null, inside[1] < -SAME ? (stops[1] ?? 'free') : null]

  const carriers: Carrier[] = []
  const runs: Segment[][] = [segments]
  const ownBottom = worldBottom(doc, wall)
  const add = (list: readonly Segment[], storey: number) => {
    for (const seg of list) {
      const lo = Math.max(seg.from, start)
      const hi = Math.min(seg.to, end)
      if (hi - lo <= EPS) continue
      const [p, q] = [localAt(seg, lo), localAt(seg, hi)]
      const sill = ownBottom + opening.sill - worldBottom(doc, seg.wall)
      carriers.push({ wall: seg.wall, storey, from: Math.min(p, q), to: Math.max(p, q), reversed: seg.reversed, hole: holeOn(opening, seg, opening.offset, sill) })
    }
  }
  add(segments, 0)

  // The top on a storey: the lowest any of its walls under the span allows, from the opening's own wall's bottom.
  const topOver = (list: readonly Carrier[]) =>
    Math.min(...list.map((c) => worldBottom(doc, c.wall) + openingTopOver(doc, c.wall, c.from, c.to) - ownBottom))
  let topLimit = carriers.length ? topOver(carriers) : 0
  let inFloor = false
  const sillWorld = ownBottom + opening.sill
  const headWorld = sillWorld + opening.height
  // Up through floors (SPEC v44 rule 3d): a window or bare hole whose head is above its storey's walls.
  let storey = 0
  let below = segments
  while (crosses(opening) && !isDoor(opening) && !past[0] && !past[1]) {
    const onStorey = carriers.filter((c) => c.storey === storey)
    const lowerTop = Math.max(...onStorey.map((c) => worldTop(doc, c.wall)))
    if (headWorld <= lowerTop + EPS) break
    if (!onStorey.every((c) => passesUp(doc, c.wall))) break
    const levelIndex = doc.levels.findIndex((level) => level.id === below[0].wall.levelId)
    const next = doc.levels[levelIndex + 1]
    if (!next) break
    const above = runAbove(doc, below, start, end, next.id)
    if (!above) break
    // Neither end may stop inside the floor between the two.
    const band = (h: number) => h > lowerTop + EPS && h < lowerTop + SLAB_THICKNESS + SAME
    if (band(headWorld) || band(sillWorld)) inFloor = true
    storey += 1
    runs.push(above.segments)
    add(above.segments, storey)
    topLimit = topOver(carriers.filter((c) => c.storey === storey))
    below = above.segments
  }
  if (sillWorld >= Math.max(...carriers.filter((c) => c.storey === 0).map((c) => worldTop(doc, c.wall)), -Infinity) - EPS && storey > 0) inFloor = true
  return { carriers, runs, past, inside, topLimit: Math.round(topLimit * 1e6) / 1e6, inFloor }
}

/** The direction a run's end faces out of it, and its wall end: for corner ends at either end of a span. */
export function runEnds(segments: readonly Segment[]): [WallEnd, WallEnd] {
  const [first, last] = [segments[0], segments.at(-1)!]
  return [
    { wall: first.wall, end: first.reversed ? 1 : 0 },
    { wall: last.wall, end: last.reversed ? 0 : 1 },
  ]
}

const carriersCache = new WeakMap<Record<Id, Opening>, WeakMap<Record<Id, Wall>, WeakMap<object, Map<Id, Carrier[]>>>>()

/**
 * Every wall's carriers (SPEC v44 F2): the part of every opening it carries, in its own frame. An opening standing on
 * one wall alone is that wall's hole as it is, so walls cut as before.
 */
export function carriersOn(doc: HouseDoc): Map<Id, Carrier[]> {
  const byWalls = carriersCache.get(doc.openings) ?? new WeakMap<Record<Id, Wall>, WeakMap<object, Map<Id, Carrier[]>>>()
  carriersCache.set(doc.openings, byWalls)
  const byLevels = byWalls.get(doc.walls) ?? new WeakMap<object, Map<Id, Carrier[]>>()
  byWalls.set(doc.walls, byLevels)
  const cached = byLevels.get(doc.levels)
  if (cached) return cached
  const found = new Map<Id, Carrier[]>()
  for (const opening of Object.values(doc.openings)) {
    for (const carrier of standingOf(doc, opening).carriers) found.set(carrier.wall.id, [...(found.get(carrier.wall.id) ?? []), carrier])
  }
  byLevels.set(doc.levels, found)
  return found
}

const holesCache = new WeakMap<Map<Id, Carrier[]>, Map<Id, Opening[]>>()
const ownCache = new WeakMap<Map<Id, Carrier[]>, Map<Id, Opening[]>>()

/** Every wall's holes: the openings it cuts, each in its own frame (SPEC v44 F2). */
export function holesOn(doc: HouseDoc): Map<Id, Opening[]> {
  const carriers = carriersOn(doc)
  const cached = holesCache.get(carriers)
  if (cached) return cached
  const holes = new Map([...carriers].map(([id, list]) => [id, list.map((c) => c.hole)]))
  holesCache.set(carriers, holes)
  return holes
}

/** Every wall's holes of openings of its own storey: what can be a doorway there (SPEC v44 rule 7, the walker). */
export function ownStoreyHolesOn(doc: HouseDoc): Map<Id, Opening[]> {
  const carriers = carriersOn(doc)
  const cached = ownCache.get(carriers)
  if (cached) return cached
  const holes = new Map([...carriers].map(([id, list]) => [id, list.filter((c) => c.storey === 0).map((c) => c.hole)]))
  ownCache.set(carriers, holes)
  return holes
}

/** A wall's holes, never undefined. */
export const holesOf = (doc: HouseDoc, wallId: Id): readonly Opening[] => holesOn(doc).get(wallId) ?? NO_HOLES
const NO_HOLES: readonly Opening[] = Object.freeze([])

/** The left normal of the run at a point, in the run's own sense. */
export function runLeftNormal(segments: readonly Segment[], s: number): Vec2 | null {
  const at = runPoint(segments, s)
  if (!at) return null
  return { x: at.tangent.z, z: -at.tangent.x }
}

