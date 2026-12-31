// v44 (SPEC v44 F1, F2): where an opening stands. The walls under it along its anchor's run (walls that carry on
// across a joint) and up through floors onto walls above, the part of it each of those walls cuts, and the top it may
// reach. Pure, and memoized per document: the walls, levels and openings records are never changed in place.
import { CARRY_ON_TURN, OPENING_END_MARGIN, SLAB_THICKNESS } from '../../core/constants'
import { bottomOf, levelBase, levelHeight, wallRisesInto, wallTop } from '../../core/levels'
import { openingShape, swings } from '../../core/openingShape'
import type { HouseDoc, Id, Level, Opening, OpeningDepth, Vec2, Wall } from '../../core/types'
import { isPublished } from '../../core/untouched'
import { wallSides } from '../../core/wallFaces'
import { arcLength, arcOf, pointAt, subBulge, tangentAt } from '../walls/arc'
import { endPoint, endsAt, intoWall, SAME, type EndIndex, type WallEnd } from './cornerEnd'
import { openingTopOver } from './limit'

const EPS = 1e-9

export type { EndIndex, WallEnd }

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

const near = (p: Vec2, q: Vec2) => Math.hypot(p.x - q.x, p.z - q.z) <= SAME + EPS

const sameNumber = (p: number, q: number) => Math.abs(p - q) <= 1e-6

/** Whether two walls meeting end to end have the same body, read facing the same way (thickness and line offset). */
function sameBody(wall: Wall, other: Wall, sameWay: boolean): boolean {
  const [s, t] = [wallSides(wall), wallSides(other)]
  return sameWay ? sameNumber(s.left, t.left) && sameNumber(s.right, t.right) : sameNumber(s.left, t.right) && sameNumber(s.right, t.left)
}

/**
 * What lies past a wall's end (SPEC v44 "carry on"). A wall of another level ending there counts as a third wall when
 * either rises into the other's level (a tall wall), whatever the heights: as a split of a tall wall was refused.
 */
export function jointAt(doc: HouseDoc, wall: Wall, end: EndIndex): Joint {
  const point = endPoint(wall, end)
  const others = endsAt(doc.walls, wall.levelId, point).filter((one) => one.wall.id !== wall.id)
  for (const level of doc.levels) {
    if (level.id === wall.levelId) continue
    for (const one of endsAt(doc.walls, level.id, point)) if (wallRisesInto(doc, wall, level.id) || wallRisesInto(doc, one.wall, wall.levelId)) others.push(one)
  }
  if (others.length === 0) return { kind: 'free', others }
  if (others.length > 1 || others[0].wall.levelId !== wall.levelId) return { kind: 'third', others }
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
function runFrom(doc: HouseDoc, first: Segment, from: number, to: number): { segments: Segment[]; stops: [Stop | null, Stop | null] } {
  const segments = [first]
  const seen = new Set([first.wall.id])
  const stops: [Stop | null, Stop | null] = [null, null]
  let last = first
  while (last.to < to - EPS) {
    const joint = jointAt(doc, last.wall, last.reversed ? 0 : 1)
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
    const joint = jointAt(doc, head.wall, head.reversed ? 1 : 0)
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

const wholeRuns = new WeakMap<HouseDoc, Map<Id, readonly Segment[]>>()

/**
 * v44 (SPEC v44 E2): the whole run through a wall, in that wall's frame (0 to its length; the walls before it below
 * 0): every joint its walls carry on across, to the run's two ends. A drag or a resize reads the pointer along it.
 */
export function wholeRun(doc: HouseDoc, wall: Wall): readonly Segment[] {
  let runs = wholeRuns.get(doc)
  if (!runs) wholeRuns.set(doc, (runs = new Map()))
  const known = runs.get(wall.id)
  if (known && known.some((seg) => seg.wall === wall)) return known
  const { segments } = runFrom(doc, { wall, from: 0, to: arcLength(wall), reversed: false }, -Infinity, Infinity)
  runs.set(wall.id, segments)
  return segments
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

/** Whether a window may pass up out of this wall's top: its top is its level's height, where the slab rests, and not raised to a roof. */
const passesUp = (doc: HouseDoc, wall: Wall) => !wall.toRoof && sameNumber(wallTop(doc, wall), levelHeight(doc, wall.levelId))

/** Whether an opening may cross a joint or a floor line at all (SPEC v44 rule 3b: rectangles only). */
export const crosses = (opening: Pick<Opening, 'shape'>): boolean => openingShape(opening as Opening) === 'rect'
/** v57 (SPEC v57 rule 55): a glass door that swings too, which goes up through a floor no more than any door does. */
const isDoor = (opening: Opening) => opening.fill === 'door' || opening.fill === 'doubleDoor' || swings(opening)

/**
 * The run of the storey above lying on `below` over `from`..`to`: walls of the next level on the same line, the same
 * body facing the same way, on their floor exactly a slab above the walls below. Null where it does not cover it all.
 */
function runAbove(doc: HouseDoc, below: readonly Segment[], from: number, to: number, levelId: Id, lowerTop: number): { segments: Segment[] } | null {
  const centre = (from + to) / 2
  const at = runPoint(below, centre)
  if (!at) return null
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
    const { segments, stops } = runFrom(doc, first, from, to)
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

/**
 * One reading of a document: what stood where while every wall, opening, level and roof was the same object. A
 * document is read as a value, as the scene's other caches read it; a reading is used again only while each entry is
 * still the one it was read from, so a working copy changed between two reads is read afresh.
 */
interface Reading {
  walls: readonly Wall[]
  openings: readonly Opening[]
  levels: readonly Level[]
  roofs: readonly unknown[]
  standing: WeakMap<Opening, Standing>
  carriers?: Map<Id, Carrier[]>
  holes?: Map<Id, Opening[]>
  own?: Map<Id, Opening[]>
  through?: Map<Id, Wall[]>
}
const readings = new WeakMap<Record<Id, Opening>, WeakMap<Record<Id, Wall>, Reading>>()
const sameList = (list: readonly unknown[], values: readonly unknown[]) => list.length === values.length && list.every((value, i) => value === values[i])

/** v56: the reading of a house as published: such a one does not change, so it is looked through once, not at every question. */
const settled = new WeakMap<HouseDoc, Reading>()

/** v57: the house that many questions are being asked of at once (askingAll), and its reading. */
let asking: { doc: HouseDoc; reading: Reading } | null = null

/**
 * v57: `ask`, which puts a question of `doc` for each of its openings and writes to nothing. A house still being changed is looked
 * through before every answer (currentReading): at each step of a wall's end that was the whole house once for every opening in it.
 * Here it is looked through once for all of them.
 */
export function askingAll<Answer>(doc: HouseDoc, ask: () => Answer): Answer {
  const before = asking
  asking = { doc, reading: readingOf(doc) }
  try {
    return ask()
  } finally {
    asking = before
  }
}

/** The document's reading, kept while it holds (see Reading). */
export function readingOf(doc: HouseDoc): Reading {
  if (asking?.doc === doc) return asking.reading
  const known = settled.get(doc)
  if (known) return known
  const reading = currentReading(doc)
  if (isPublished(doc)) settled.set(doc, reading)
  return reading
}

function currentReading(doc: HouseDoc): Reading {
  const byWalls = readings.get(doc.openings) ?? new WeakMap<Record<Id, Wall>, Reading>()
  readings.set(doc.openings, byWalls)
  const [walls, openings, roofs] = [Object.values(doc.walls), Object.values(doc.openings), Object.values(doc.roofs ?? {})]
  const found = byWalls.get(doc.walls)
  if (found && sameList(found.walls, walls) && sameList(found.openings, openings) && sameList(found.levels, doc.levels) && sameList(found.roofs, roofs)) return found
  const fresh: Reading = { walls, openings, levels: [...doc.levels], roofs, standing: new WeakMap() }
  byWalls.set(doc.walls, fresh)
  return fresh
}

/**
 * Where `opening` stands (SPEC v44 F1). `doc` gives the walls and levels (and roofs, for raised tops); the opening
 * need not be one of its openings (a ghost, a resize preview).
 */
export function standingOf(doc: HouseDoc, opening: Opening): Standing {
  const { standing } = readingOf(doc)
  const cached = standing.get(opening)
  if (cached) return cached
  const found = computeStanding(doc, opening)
  standing.set(opening, found)
  return found
}

function computeStanding(doc: HouseDoc, opening: Opening): Standing {
  const wall = doc.walls[opening.wallId]
  const none: Standing = { carriers: [], runs: [], past: ['free', 'free'], inside: [-Infinity, -Infinity], topLimit: 0, inFloor: false }
  if (!wall) return none
  const start = opening.offset - opening.width / 2
  const end = opening.offset + opening.width / 2
  const length = arcLength(wall)
  const own: Segment = { wall, from: 0, to: length, reversed: false }
  // Only a rectangle carries on past its own wall (SPEC v44 rule 3b): anything else stands on its wall alone. The run
  // is followed past the span by the end margin too, so a span ending on a joint it could cross is not near an end.
  const { segments, stops } = crosses(opening) ? runFrom(doc, own, start - OPENING_END_MARGIN, end + OPENING_END_MARGIN) : { segments: [own], stops: [start < -EPS ? 'free' : null, end > length + EPS ? 'free' : null] as [Stop | null, Stop | null] }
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
  // A span wholly off its wall (only an old save could leave one) is read against its wall, as before v44.
  let topLimit = carriers.length ? topOver(carriers) : openingTopOver(doc, wall, start, end) + 0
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
    const above = runAbove(doc, below, start, end, next.id, lowerTop)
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
  // It belongs to the storey its sill stands on: a sill at or above that storey's top has nothing of it there.
  const ownTop = Math.min(...carriers.filter((c) => c.storey === 0).map((c) => worldTop(doc, c.wall)))
  if (storey > 0 && sillWorld >= ownTop - EPS) inFloor = true
  return { carriers, runs, past, inside, topLimit: Math.round(topLimit * 1e6) / 1e6, inFloor }
}

/**
 * The opening anchored again (SPEC v44 rule 5): on the wall of its run under its centre, its offset, flip and depth
 * side read on that wall; on a joint, the earlier wall. One whose centre is on its own wall keeps it, as it is (an old
 * save never moves); so does one with no run under its centre.
 */
export function anchored(doc: HouseDoc, opening: Opening): Opening {
  const wall = doc.walls[opening.wallId]
  if (!wall || (opening.offset >= -SAME && opening.offset <= arcLength(wall) + SAME)) return opening
  const [run] = standingOf(doc, opening).runs
  const under = run.find((seg) => opening.offset >= seg.from - EPS && opening.offset <= seg.to + EPS)
  if (!under) return opening
  return holeOn(opening, under, opening.offset, opening.sill)
}

/** The direction a run's end faces out of it, and its wall end: for corner ends at either end of a span. */
export function runEnds(segments: readonly Segment[]): [WallEnd, WallEnd] {
  const [first, last] = [segments[0], segments.at(-1)!]
  return [
    { wall: first.wall, end: first.reversed ? 1 : 0 },
    { wall: last.wall, end: last.reversed ? 0 : 1 },
  ]
}

/**
 * Every wall's carriers (SPEC v44 F2): the part of every opening it carries, in its own frame. An opening standing on
 * one wall alone is that wall's hole as it is, so walls cut as before.
 */
export function carriersOn(doc: HouseDoc): Map<Id, Carrier[]> {
  const reading = readingOf(doc)
  if (reading.carriers) return reading.carriers
  const found = new Map<Id, Carrier[]>()
  askingAll(doc, () => {
    for (const opening of reading.openings) {
      for (const carrier of standingOf(doc, opening).carriers) found.set(carrier.wall.id, [...(found.get(carrier.wall.id) ?? []), carrier])
    }
  })
  reading.carriers = found
  return found
}

/**
 * v44 (SPEC v44 D4): the pieces of wall windows run up out of into this level, by the level: under each window, the
 * stretch of each wall of the storey below that carries it, as a wall of its own (that wall's body and level). The
 * level's slabs stop inside them as inside a wall rising through it, and the walls standing over them leave out their
 * rest there: the floor's edge stands behind the glass.
 */
export function throughPieces(doc: HouseDoc, levelId: Id): readonly Wall[] {
  const reading = readingOf(doc)
  if (!reading.through) {
    const found = new Map<Id, Wall[]>()
    for (const opening of reading.openings) {
      const { carriers } = standingOf(doc, opening)
      for (const upper of new Set(carriers.filter((c) => c.storey > 0).map((c) => c.storey))) {
        const into = carriers.find((c) => c.storey === upper)!.wall.levelId
        const pieces = carriers
          .filter((c) => c.storey === upper - 1)
          .map(({ wall, from, to }) => ({ ...wall, id: `${wall.id}:${opening.id}`, a: pointAt(wall, from), b: pointAt(wall, to), bulge: subBulge(wall, from, to) }))
        found.set(into, [...(found.get(into) ?? []), ...pieces])
      }
    }
    reading.through = found
  }
  return reading.through.get(levelId) ?? NO_WALLS
}
const NO_WALLS: readonly Wall[] = Object.freeze([])

/** Every wall's holes: the openings it cuts, each in its own frame (SPEC v44 F2). */
export function holesOn(doc: HouseDoc): Map<Id, Opening[]> {
  const reading = readingOf(doc)
  reading.holes ??= new Map([...carriersOn(doc)].map(([id, list]) => [id, list.map((c) => c.hole)]))
  return reading.holes
}

/** Every wall's holes of openings of its own storey: what can be a doorway there (SPEC v44 rule 7, the walker). */
export function ownStoreyHolesOn(doc: HouseDoc): Map<Id, Opening[]> {
  const reading = readingOf(doc)
  reading.own ??= new Map([...carriersOn(doc)].map(([id, list]) => [id, list.filter((c) => c.storey === 0).map((c) => c.hole)]))
  return reading.own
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

