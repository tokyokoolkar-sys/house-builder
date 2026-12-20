// v25 (SPEC V10-V15): room at a stair's foot and top, a warning only. In front of the first step and past the head of
// the last flight lies a zone as wide as the flight; how deep it is clear of walls, columns, other stairs, railings,
// raised platforms (v26) and drops is measured in 0.01 m steps, and a zone shallower than STAIR_END_CLEAR is named on the card. Nothing is refused.
import { STAIR_END_CLEAR, STEP_UP, WALKER_HEIGHT } from '../../core/constants'
import { pointInPolygon } from '../../core/geometry'
import { bottomOf, hangsOver, levelAbove, levelBase, levelIndex, stairRise, wallsOnLevel, wallTop } from '../../core/levels'
import { onLot } from '../../core/lot'
import { glassFixed, openingShape, springing } from '../../core/openingShape'
import { stairFootprint, stairPlan, stairPoint, type StairLocal } from '../../core/stairs'
import type { HouseDoc, Id, Opening, Stair, Vec2, Wall } from '../../core/types'
import { ownStoreyHolesOn } from '../openings/runs'
import { wallSides } from '../../core/wallFaces'
import { clipToRect } from '../furniture/clashes'
import { floorOutline } from '../floors/floorOutline'
import { slabTest, stairHoles } from '../floors/slab'
import { railingWalls } from '../railings/railingGeometry'
import { arcLength, leftNormalAt, pointAt, sampleCount } from '../walls/arc'
import { reachesAbove } from './landing'

/** a wall the stair runs along may stand this far into a zone's sides, so one that only touches it does not count */
const TOUCH_SLACK = 0.01
/** the clear depth is read in these steps, rounded down */
const DEPTH_STEP = 0.01
/** how far apart the points across a zone are where the floor is looked for */
const ACROSS_STEP = 0.05
const EPSILON = 1e-9

/** A zone on the plan: from the stair's edge at `origin`, `out` away from the stair, `half` either side along `across`. */
interface Zone {
  origin: Vec2
  out: Vec2
  across: Vec2
  half: number
  levelId: Id
  /** world metres: the floor one steps onto there */
  floor: number
}

const unit = (v: Vec2): Vec2 => {
  const length = Math.hypot(v.x, v.z) || 1
  return { x: v.x / length, z: v.z / length }
}

/** A direction in the stair's frame, turned into the house. */
function worldDirection(stair: Stair, d: StairLocal): Vec2 {
  const p = stairPoint(stair, d)
  return unit({ x: p.x - stair.at.x, z: p.z - stair.at.z })
}

/** The foot and top zones' edges (V10), in the house, without their levels. */
function zoneEdges(stair: Stair, rise: number): { foot: Omit<Zone, 'levelId' | 'floor'>; top: Omit<Zone, 'levelId' | 'floor'> } | null {
  const plan = stairPlan(stair, rise)
  if (plan.spiral) {
    const { post, radius } = plan.spiral
    const sign = stair.turn === 'right' ? 1 : -1
    // The first tread spans 15° either side of +f; the climb turns towards sign, so it is entered across the edge at -sign·15°.
    const lead = -sign * (Math.PI / 12)
    const ray = { f: Math.cos(lead), s: Math.sin(lead) }
    // Away from the tread, against the way the climb turns.
    const back = { f: sign * Math.sin(lead), s: -sign * Math.cos(lead) }
    const middle = (post + radius) / 2
    const foot = {
      origin: stairPoint(stair, { f: ray.f * middle, s: ray.s * middle }),
      out: worldDirection(stair, back),
      across: worldDirection(stair, ray),
      half: (radius - post) / 2 - TOUCH_SLACK,
    }
    // The top lies outward from the chord of the arrival edges, chord wide.
    const [first, last] = [plan.arrival[0][0], plan.arrival.at(-1)![1]]
    const mid = { f: (first.f + last.f) / 2, s: (first.s + last.s) / 2 }
    const chord = Math.hypot(last.f - first.f, last.s - first.s)
    const top = {
      origin: stairPoint(stair, mid),
      out: worldDirection(stair, mid),
      across: worldDirection(stair, { f: last.f - first.f, s: last.s - first.s }),
      half: chord / 2 - TOUCH_SLACK,
    }
    return { foot, top }
  }
  const first = plan.flights[0]
  const last = plan.flights.at(-1)
  if (!first || !last) return null
  const half = plan.width / 2 - TOUCH_SLACK
  const side = (along: StairLocal): StairLocal => ({ f: -along.s, s: along.f })
  const head = (last.risers - 1) * last.going
  return {
    foot: {
      origin: stairPoint(stair, first.at),
      out: worldDirection(stair, { f: -first.along.f, s: -first.along.s }),
      across: worldDirection(stair, side(first.along)),
      half,
    },
    top: {
      origin: stairPoint(stair, { f: last.at.f + last.along.f * head, s: last.at.s + last.along.s * head }),
      out: worldDirection(stair, last.along),
      across: worldDirection(stair, side(last.along)),
      half,
    },
  }
}

/**
 * Whether one walks through this opening from a zone's floor (V13), the test the walk makes in doorwayOf
 * (src/scene/walk/meets.ts), measured from the zone's floor rather than the floor probed beside the wall: not round,
 * not fixed glass, not in a wall hanging over its own floor, its sill at most a step over the floor and its top (an
 * arch's springing) at least the walker's height over it. A door only parts the wall on the wall's own level: up in a
 * level a tall wall rises into, the wall is solid.
 */
function isDoorway(doc: HouseDoc, wall: Wall, opening: Opening, zone: Pick<Zone, 'levelId' | 'floor'>): boolean {
  if (zone.levelId !== wall.levelId) return false
  if (openingShape(opening) === 'round' || glassFixed(opening)) return false
  if (hangsOver(doc, wall, wall.levelId)) return false
  const sill = levelBase(doc, wall.levelId) + bottomOf(wall) + opening.sill - zone.floor
  return sill <= STEP_UP + EPSILON && sill + springing(opening) >= WALKER_HEIGHT - EPSILON
}

/** A wall's body as quads per drawn piece (its own thickness and offset), with the given doorways' widths left out. */
export function wallBodyParted(wall: Wall, doorways: readonly Opening[]): Vec2[][] {
  const length = arcLength(wall)
  const sides = wallSides(wall)
  const gaps = doorways
    .map((o): [number, number] => [o.offset - o.width / 2, o.offset + o.width / 2])
    .sort((p, q) => p[0] - q[0])
  // What is left of 0..length once the doorways are taken out.
  const kept: [number, number][] = []
  let done = 0
  for (const [from, to] of [...gaps, [length, length] as [number, number]]) {
    if (from - done > EPSILON) kept.push([done, Math.min(from, length)])
    done = Math.max(done, to)
  }
  const edge = (along: number): [Vec2, Vec2] => {
    const c = pointAt(wall, along)
    const n = leftNormalAt(wall, along)
    return [
      { x: c.x + n.x * sides.left, z: c.z + n.z * sides.left },
      { x: c.x - n.x * sides.right, z: c.z - n.z * sides.right },
    ]
  }
  const pieces = sampleCount(wall)
  const out: Vec2[][] = []
  for (const [from, to] of kept) {
    // A curve is drawn in pieces; each kept stretch is split where they meet.
    const cuts = [from]
    for (let i = 1; i < pieces; i++) {
      const at = (length * i) / pieces
      if (at > from + EPSILON && at < to - EPSILON) cuts.push(at)
    }
    cuts.push(to)
    for (let i = 0; i + 1 < cuts.length; i++) {
      const [l0, r0] = edge(cuts[i])
      const [l1, r1] = edge(cuts[i + 1])
      out.push([l0, l1, r1, r0])
    }
  }
  return out
}

const area = (points: readonly Vec2[]): number =>
  Math.abs(points.reduce((sum, a, i) => {
    const b = points[(i + 1) % points.length]
    return sum + a.x * b.z - b.x * a.z
  }, 0)) / 2

/** What stands on the zone's level and is in the way there (V13 a-d), as plan outlines. */
function blockers(doc: HouseDoc, stair: Stair, zone: Zone): Vec2[][] {
  const { levelId, floor } = zone
  const tall = (top: number) => top > floor + STEP_UP + EPSILON
  // v44 (SPEC v44 rule 7): a doorway is an opening's part on its own storey, on any wall it crosses.
  const byWall = ownStoreyHolesOn(doc)
  const out: Vec2[][] = []
  // (a) Walls standing on the level or rising into it, hidden ones too; not those it passes under, nor low ones one steps over.
  for (const wall of wallsOnLevel(doc, levelId)) {
    if (hangsOver(doc, wall, levelId)) continue
    if (!tall(levelBase(doc, wall.levelId) + wallTop(doc, wall))) continue
    out.push(...wallBodyParted(wall, (byWall.get(wall.id) ?? []).filter((opening) => isDoorway(doc, wall, opening, zone))))
  }
  // (b) Columns.
  for (const column of Object.values(doc.columns)) {
    if (column.levelId !== levelId) continue
    const bottom = levelBase(doc, column.levelId) + bottomOf(column)
    if (!tall(bottom + column.height)) continue
    const h = column.width / 2
    const { x, z } = column.at
    out.push([{ x: x - h, z: z - h }, { x: x + h, z: z - h }, { x: x + h, z: z + h }, { x: x - h, z: z + h }])
  }
  // (c) Other stairs, (d) placed railings.
  for (const other of Object.values(doc.stairs)) {
    if (other.levelId === levelId && other.id !== stair.id) out.push(stairFootprint(other, stairRise(doc, other)))
  }
  for (const railing of Object.values(doc.railings)) if (railing.levelId === levelId) out.push(...railingWalls(railing.nodes, railing.kind, railing))
  // (f) v26: raised platforms, hidden ones too, as walls: one higher than a step over the zone's floor is in the way;
  // the one the zone stands on, or one a step up, is floor (floorAt).
  for (const platform of Object.values(doc.floors)) {
    if (platform.levelId === levelId && tall(levelBase(doc, levelId) + platform.height)) out.push(floorOutline(platform))
  }
  return out
}

/** (e) Whether there is floor to stand on at a point of the zone, at the zone's floor. */
function floorTest(doc: HouseDoc, stair: Stair, zone: Zone): (p: Vec2) => boolean {
  // The stair's own outline is no drop: a spiral's arrival chord lies inside the hole it climbs through.
  const own = stairFootprint(stair, stairRise(doc, stair))
  const test = floorAt(doc, zone)
  return (p) => pointInPolygon(p, own) || test(p)
}

function floorAt(doc: HouseDoc, zone: Zone): (p: Vec2) => boolean {
  const base = levelBase(doc, zone.levelId)
  const raised = zone.floor - base > STEP_UP + EPSILON
  const floors = Object.values(doc.floors).filter((floor) => floor.levelId === zone.levelId).map((floor) => ({ floor, outline: floorOutline(floor) }))
  const ground = levelIndex(doc, zone.levelId) < 1
  const holes = ground ? [] : stairHoles(doc, zone.levelId)
  const drawn = (p: Vec2, near: (top: number) => boolean) =>
    floors.some(({ floor, outline }) => near(base + floor.height) && pointInPolygon(p, outline)) && !holes.some((hole) => pointInPolygon(p, hole))
  // A zone up on a platform steps onto a platform about as high (a stair climbing onto one, or standing on one).
  if (raised) return (p) => drawn(p, (top) => Math.abs(top - zone.floor) <= STEP_UP + EPSILON)
  if (ground) return (p) => onLot(doc, p)
  const slab = slabTest(doc, zone.levelId)
  return (p) => slab(p) || drawn(p, (top) => top >= base - EPSILON)
}

/** How deep the zone is clear, rounded down to DEPTH_STEP, up to STAIR_END_CLEAR, and whether a drop is what ends it. */
export function clearDepth(doc: HouseDoc, stair: Stair, zone: Zone): { depth: number; drop: boolean } {
  const { origin, out, across, half } = zone
  const toZone = (p: Vec2): Vec2 => {
    const d = { x: p.x - origin.x, z: p.z - origin.z }
    return { x: d.x * across.x + d.z * across.z, z: d.x * out.x + d.z * out.z }
  }
  const box = { x0: -half, x1: half, z0: 0, z1: STAIR_END_CLEAR }
  let limit = STAIR_END_CLEAR
  for (const outline of blockers(doc, stair, zone)) {
    const inside = clipToRect(outline.map(toZone), box)
    if (inside.length >= 3 && area(inside) > 1e-9) limit = Math.min(limit, ...inside.map((p) => p.z))
  }
  // The floor, row by row out from the stair, across the zone's width.
  const floor = floorTest(doc, stair, zone)
  const count = Math.max(1, Math.ceil((2 * half) / ACROSS_STEP))
  const at = (u: number, v: number): Vec2 => ({ x: origin.x + across.x * u + out.x * v, z: origin.z + across.z * u + out.z * v })
  let dropAt = Infinity
  for (let k = 0; k * DEPTH_STEP < limit - EPSILON; k++) {
    const v = (k + 0.5) * DEPTH_STEP
    let ok = true
    for (let i = 0; i <= count && ok; i++) ok = floor(at(-half + (2 * half * i) / count, v))
    if (!ok) {
      dropAt = k * DEPTH_STEP
      break
    }
  }
  const clear = Math.min(limit, dropAt)
  return { depth: Math.floor(clear / DEPTH_STEP + 1e-6) / Math.round(1 / DEPTH_STEP), drop: dropAt <= limit }
}

/** The foot and top zones of a stair, each on the floor it opens onto (V12); null for a stair with no flight. */
export function stairEndZones(doc: HouseDoc, stair: Stair): { foot: Zone; top: Zone } | null {
  const rise = stairRise(doc, stair)
  const edges = zoneEdges(stair, rise)
  if (!edges) return null
  const own = levelBase(doc, stair.levelId) + bottomOf(stair)
  const above = levelAbove(doc, stair.levelId)
  const top: Zone =
    above && reachesAbove(doc, stair)
      ? { ...edges.top, levelId: above.id, floor: levelBase(doc, above.id) }
      : { ...edges.top, levelId: stair.levelId, floor: own + rise }
  return { foot: { ...edges.foot, levelId: stair.levelId, floor: own }, top }
}

/** v25 (V14): the card's warnings for room at the foot and the top, foot first; none when both are clear. */
export function stairEndWarnings(doc: HouseDoc, stair: Stair): string[] {
  const zones = stairEndZones(doc, stair)
  if (!zones) return []
  const warnings: string[] = []
  for (const [end, zone] of [['foot', zones.foot], ['top', zones.top]] as const) {
    const { depth, drop } = clearDepth(doc, stair, zone)
    if (depth >= STAIR_END_CLEAR - EPSILON) continue
    if (depth === 0 && drop) warnings.push(`No floor to step onto at the ${end}`)
    else warnings.push(`Tight at the ${end}: ${depth} m clear (${STAIR_END_CLEAR} m is comfortable)`)
  }
  return warnings
}
