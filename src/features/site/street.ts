// v23 (SPEC v23 X2), v45 (SPEC v45 phase A), v53 (SPEC v53): the street around the lot, derived from the site's context
// and the lot alone. Nothing of it is stored: the same lot and context always give the same roads, lots, houses and
// lights, so the scene can rebuild it at will. Lots stand only along the streets, each facing its road; ground with no
// road frontage stays grass.
import { mixSeed, seededRandom } from '../../core/random'
import { atOnce, type Steps } from '../../core/steps'
import { styleOf } from '../../core/streetStyle'
import type { Lot, StreetContext, StreetSide, StreetStyle } from '../../core/types'
import { dutch, rowWidths } from '../street/neighbours/dutch'
import { japanese, tightWidths } from '../street/neighbours/japanese'
import type { Beside, HouseBuilder, NeighbourHouse, Rect, Worn } from '../street/neighbours/neighbour'
import { lawnWidths, suburb } from '../street/neighbours/suburb'
import { laneWidths, village } from '../street/neighbours/village'
import { wireLamps, wireLines, type WireLine } from './wirePoles'

export { seededRandom }

/** A road along one lot side: its centre line's ends, metres in plan. Its near edge is on the lot edge, outside the lot. */
export interface Road {
  side: StreetSide
  x0: number
  z0: number
  x1: number
  z1: number
  /** the whole reserve: the carriageway, and a kerb and a sidewalk each side */
  width: 10
  carriage: 6
}

export interface Box {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/** a quarter turn of a lot: its front (local +z) towards 0 = +z, 90 = +x, 180 = -z, 270 = -x */
export type Facing = 0 | 90 | 180 | 270

/** One neighbour lot (rules A2, A3). `w` is its frontage, `d` its depth back from its front. */
export interface StreetLot {
  /** the row: its street, far (across the road) or near (our side) */
  side: StreetSide
  far: boolean
  /** its place in its run, from the run's start */
  index: number
  cx: number
  cz: number
  w: number
  d: number
  facing: Facing
  seed: number
  /** the driveway in plan, from the lot's front to the house */
  drive: Box | null
  /** its house, whose frame stands on the middle of the lot's front edge */
  neighbour: { house: NeighbourHouse; x: number; z: number }
}

/** A light pole at the back of a sidewalk; `facing` points its arm across the sidewalk towards the road. */
export interface StreetLight {
  x: number
  z: number
  facing: Facing
}

export interface Street {
  roads: Road[]
  lots: StreetLot[]
  lights: StreetLight[]
  /** the paved ground before the houses, and the trees on the sidewalks */
  paved: Box[]
  trees: { x: number; z: number }[]
  /** the lines of wire poles the lamps hang on; none where the lamps have poles of their own */
  wires: WireLine[]
  extent: Box
}

export const ROAD_WIDTH = 10
export const CARRIAGE_WIDTH = 6
export const KERB_WIDTH = 0.15
export const SIDEWALK_WIDTH = 1.85
/** how far the context reaches past the lot on every side, and the most it may span each way */
export const CONTEXT_MARGIN = 34
export const CONTEXT_MAX = 120
/** the shortest run, and the shallowest row, that lots are laid on */
export const LOT_LEAST = 8
/** a far row's depth, from our lot's side across it */
export const FAR_DEPTH_MIN = 20
export const FAR_DEPTH_MAX = 30
export const LIGHT_SPACING = 25
/** how many metres a pole may move along to keep out of a driveway's mouth: past one for two cars */
export const LIGHT_SHIFT = 5
/** two poles are never nearer to each other than this, at a corner */
const LIGHT_APART = 3
/** a pole stands this far inside the reserve's edge */
export const LIGHT_INSET = 0.25
/** The context's wind as a plan bearing (as core/sun `sunDirection` turns the sun): clockwise from -z, by the site's north. */
export const windPlanBearing = (context: StreetContext, north: number): number => (((north + context.wind) % 360) + 360) % 360

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const round = (value: number) => Math.round(value * 1e6) / 1e6

/** The context's reach: the lot grown by CONTEXT_MARGIN each side, held to CONTEXT_MAX each way, centred on the lot. */
export function contextExtent(lot: Lot): Box {
  const x = Math.min(lot.w / 2 + CONTEXT_MARGIN, CONTEXT_MAX / 2)
  const z = Math.min(lot.d / 2 + CONTEXT_MARGIN, CONTEXT_MAX / 2)
  return { minX: -x, maxX: x, minZ: -z, maxZ: z }
}

/** A road's own rectangle, its kerbs and sidewalks included. */
export function roadBox(road: Road): Box {
  const half = road.width / 2
  return road.z0 === road.z1
    ? { minX: Math.min(road.x0, road.x1), maxX: Math.max(road.x0, road.x1), minZ: road.z0 - half, maxZ: road.z0 + half }
    : { minX: road.x0 - half, maxX: road.x0 + half, minZ: Math.min(road.z0, road.z1), maxZ: Math.max(road.z0, road.z1) }
}

/** Whether two boxes come closer than `gap` (touching at exactly `gap` is apart). */
export const boxesNear = (a: Box, b: Box, gap: number): boolean =>
  a.minX < b.maxX + gap - 1e-9 && b.minX < a.maxX + gap - 1e-9 && a.minZ < b.maxZ + gap - 1e-9 && b.minZ < a.maxZ + gap - 1e-9

function road(side: StreetSide, lot: Lot, extent: Box): Road {
  const hx = lot.w / 2
  const hz = lot.d / 2
  const out = ROAD_WIDTH / 2
  const base = { side, width: ROAD_WIDTH, carriage: CARRIAGE_WIDTH } as const
  if (side === 'top') return { ...base, x0: extent.minX, z0: -hz - out, x1: extent.maxX, z1: -hz - out }
  if (side === 'bottom') return { ...base, x0: extent.minX, z0: hz + out, x1: extent.maxX, z1: hz + out }
  if (side === 'right') return { ...base, x0: hx + out, z0: extent.minZ, x1: hx + out, z1: extent.maxZ }
  return { ...base, x0: -hx - out, z0: extent.minZ, x1: -hx - out, z1: extent.maxZ }
}

/** v57: the ground a street along this side takes, its sidewalks with it, whether there is one or not. */
export const roadAt = (lot: Lot, side: StreetSide): Box => roadBox(road(side, lot, contextExtent(lot)))

/** Removes the closed intervals `cuts` from [from, to]: what is left, in order. */
function spans(from: number, to: number, cuts: readonly [number, number][]): [number, number][] {
  let left: [number, number][] = from < to ? [[from, to]] : []
  for (const [a, b] of cuts) {
    left = left.flatMap(([s, e]): [number, number][] => {
      if (b <= s || a >= e) return [[s, e]]
      return (
        [
          [s, Math.min(a, e)],
          [Math.max(b, s), e],
        ] as [number, number][]
      ).filter(([p, q]) => q - p > 1e-9)
    })
  }
  return left
}

const SIDES: readonly StreetSide[] = ['top', 'right', 'bottom', 'left']
const OPPOSITE: Record<StreetSide, StreetSide> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }
const across = (side: StreetSide) => side === 'top' || side === 'bottom'

/**
 * One row (rule A2): its street, far or near, the band it fills (`along` is its run axis's range, `depth` across it),
 * the facing of its lots and which end of the depth band is its front.
 */
interface Row {
  side: StreetSide
  far: boolean
  /** the runs, already cut, along the run axis (x for top and bottom, z for left and right) */
  runs: [number, number][]
  depth: [number, number]
  facing: Facing
}

/** A row's run as a plan rectangle. */
function runBox(row: Row, run: readonly [number, number]): Box {
  return across(row.side) ? { minX: run[0], maxX: run[1], minZ: row.depth[0], maxZ: row.depth[1] } : { minX: row.depth[0], maxX: row.depth[1], minZ: run[0], maxZ: run[1] }
}

/** a through lot's flank rows split its depth only when each half keeps this */
export const THROUGH_HALF_MIN = 16

/**
 * A near row's depth (rule A2): as a far row's (our side held to 20..30 m); on a corner, the left or right street's
 * row (laid after the top or bottom one) never deeper than our lot, so the two near rows do not meet behind it; on a
 * through lot half our lot when each half keeps THROUGH_HALF_MIN, else all of it (the first street's row takes it;
 * the second street's is cut away).
 */
function nearRowDepth(ours: number, side: StreetSide, streets: ReadonlySet<StreetSide>): number {
  if (streets.has(OPPOSITE[side])) return ours / 2 >= THROUGH_HALF_MIN ? ours / 2 : ours
  const corner = SIDES.some((other) => other !== side && other !== OPPOSITE[side] && streets.has(other))
  const depth = clamp(ours, FAR_DEPTH_MIN, FAR_DEPTH_MAX)
  return corner && !across(side) ? Math.min(depth, ours) : depth
}

/** The rows of every street in laying order (rule A2), each cut by the crossing roads and the rows laid before it. */
function rows(lot: Lot, extent: Box, streets: ReadonlySet<StreetSide>, roads: readonly Road[]): Row[] {
  const hx = lot.w / 2
  const hz = lot.d / 2
  const R = ROAD_WIDTH
  const wanted: { side: StreetSide; far: boolean }[] = [
    ...SIDES.filter((s) => streets.has(s) && across(s)).map((side) => ({ side, far: true })),
    ...SIDES.filter((s) => streets.has(s) && !across(s)).map((side) => ({ side, far: true })),
    ...SIDES.filter((s) => streets.has(s) && across(s)).map((side) => ({ side, far: false })),
    ...SIDES.filter((s) => streets.has(s) && !across(s)).map((side) => ({ side, far: false })),
  ]
  const laid: Row[] = []
  for (const { side, far } of wanted) {
    const ours = across(side) ? lot.d : lot.w
    const farDepth = clamp(ours, FAR_DEPTH_MIN, FAR_DEPTH_MAX)
    const nearDepth = nearRowDepth(ours, side, streets)
    let depth: [number, number]
    let facing: Facing
    if (side === 'top') {
      depth = far ? [Math.max(extent.minZ, -hz - R - farDepth), -hz - R] : [-hz, -hz + nearDepth]
      facing = far ? 0 : 180
    } else if (side === 'bottom') {
      depth = far ? [hz + R, Math.min(extent.maxZ, hz + R + farDepth)] : [hz - nearDepth, hz]
      facing = far ? 180 : 0
    } else if (side === 'right') {
      depth = far ? [hx + R, Math.min(extent.maxX, hx + R + farDepth)] : [hx - nearDepth, hx]
      facing = far ? 270 : 90
    } else {
      depth = far ? [Math.max(extent.minX, -hx - R - farDepth), -hx - R] : [-hx, -hx + nearDepth]
      facing = far ? 90 : 270
    }
    if (depth[1] - depth[0] < LOT_LEAST - 1e-9) continue
    const [from, to] = across(side) ? [extent.minX, extent.maxX] : [extent.minZ, extent.maxZ]
    const cuts: [number, number][] = []
    // a near row runs beyond the ends of our lot only
    if (!far) cuts.push(across(side) ? [-hx, hx] : [-hz, hz])
    // the crossing roads' reserves
    for (const r of roads) {
      if (across(r.side) === across(side)) continue
      const box = roadBox(r)
      cuts.push(across(side) ? [box.minX, box.maxX] : [box.minZ, box.maxZ])
    }
    // the rows laid before it, where their runs overlap this row's band
    const band: Box = runBox({ side, far, runs: [], depth, facing }, [from, to])
    for (const before of laid) {
      for (const run of before.runs) {
        const box = runBox(before, run)
        if (!boxesNear(box, band, 0)) continue
        cuts.push(across(side) ? [box.minX, box.maxX] : [box.minZ, box.maxZ])
      }
    }
    const runs = spans(from, to, cuts).filter(([a, b]) => b - a >= LOT_LEAST - 1e-9)
    if (runs.length > 0) laid.push({ side, far, runs, depth, facing })
  }
  return laid
}

/** A lot's local frame (u across its frontage, v from back to front) turned by its facing and moved to its centre. */
function toPlan(lot: { cx: number; cz: number; facing: Facing }, u: number, v: number): [number, number] {
  const angle = (lot.facing * Math.PI) / 180
  const [cos, sin] = [Math.round(Math.cos(angle)), Math.round(Math.sin(angle))]
  return [lot.cx + u * cos + v * sin, lot.cz - u * sin + v * cos]
}

/** A local rectangle (u0..u1 across, v0..v1 deep) in plan. */
function planBox(lot: { cx: number; cz: number; facing: Facing }, u0: number, u1: number, v0: number, v1: number): Box {
  const [ax, az] = toPlan(lot, u0, v0)
  const [bx, bz] = toPlan(lot, u1, v1)
  return { minX: Math.min(ax, bx), maxX: Math.max(ax, bx), minZ: Math.min(az, bz), maxZ: Math.max(az, bz) }
}

/** A country's kind of street: how its rows are cut into lots, what stands on them, and what stands on its sidewalks */
interface Country {
  widths: (run: number, random: () => number) => number[]
  build: HouseBuilder
  /** metres between the trees on a sidewalk */
  trees?: number
  /** its lamps hang on wire poles */
  wired?: boolean
  /** its ways go in through gates, which are kept free of lamps on every lot, with a drive or without */
  gated?: boolean
}
const COUNTRIES: Record<StreetStyle, Country> = {
  suburb: { widths: lawnWidths, build: suburb },
  dutch: { widths: rowWidths, build: dutch, trees: 17 },
  japanese: { widths: tightWidths, build: japanese, wired: true },
  village: { widths: laneWidths, build: village, gated: true },
}

/**
 * The street (SPEC v45 phase A): a road along each street side, rows of lots along each street facing it, a house of the
 * street's kind on each, and lamps along the roads.
 */
export const streetContext = (lot: Lot, context: StreetContext): Street => atOnce(streetSteps(lot, context))

/** The same a house at a time, for a street that is made while the one before it is still drawn. */
export function* streetSteps(lot: Lot, context: StreetContext): Steps<Street> {
  const extent = contextExtent(lot)
  const streets = new Set(context.streets)
  const roads = SIDES.filter((side) => streets.has(side)).map((side) => road(side, lot, extent))
  const lots: StreetLot[] = []
  const country = COUNTRIES[styleOf(context)]
  for (const row of rows(lot, extent, streets, roads)) {
    const rowKey = SIDES.indexOf(row.side) * 2 + (row.far ? 1 : 0)
    // the last house laid along the row: those on both sides of our lot, or of a road, differ too
    let worn: Worn | null = null
    for (const run of row.runs) {
      const cutRandom = seededRandom(mixSeed(context.seed, rowKey, Math.round(run[0] * 10)))
      lots.push(...(yield* runLots(country, lot, roads, context.seed, row, rowKey, run, cutRandom, worn)))
      worn = lots[lots.length - 1].neighbour.house.worn
    }
  }
  const wires = country.wired ? wireLines(roads.map((r) => ({ side: r.side, box: roadBox(r), joints: jointsAlong(lots, r.side) })), extent) : []
  const poles = wires.length > 0 ? wireLamps(wires) : lights(roads, lots, extent, country.gated)
  const paved = lots.flatMap(pavedOn)
  return { roads, lots, lights: poles, paved, trees: country.trees ? sidewalkTrees(country.trees, lot, roads, poles, extent) : [], wires, extent }
}

/** A rectangle of a house's own frame, whose z is 0 on its lot's front edge, in plan. */
const housePlan = (lot: { cx: number; cz: number; facing: Facing; d: number }, { x0, x1, z0, z1 }: Rect): Box => planBox(lot, x0, x1, z0 + lot.d / 2, z1 + lot.d / 2)

const pavedOn = (lot: StreetLot): Box[] => lot.neighbour.house.paved.map((r) => housePlan(lot, r))

/** Where the lots on the far side of a road meet, and where their runs end, along the road. */
const jointsAlong = (lots: readonly StreetLot[], side: StreetSide): number[] =>
  lots.filter((lot) => lot.far && lot.side === side).flatMap(({ cx, cz, w }) => [-w / 2, w / 2].map((half) => (across(side) ? cx : cz) + half))

/** A run's lots, each with its house; `worn` is what the house before the run wears. */
function* runLots(country: Country, ours: Lot, roads: readonly Road[], seed: number, row: Row, rowKey: number, run: readonly [number, number], random: () => number, worn: Worn | null): Steps<StreetLot[]> {
  const widths = country.widths(run[1] - run[0], random)
  const d = row.depth[1] - row.depth[0]
  const deep = (row.depth[0] + row.depth[1]) / 2
  const at = (along: number, over: number): [number, number] => (across(row.side) ? [along, over] : [over, along])
  /** what stands past an end of the run */
  const past = (end: number, way: 1 | -1): Beside => {
    const half = (across(row.side) ? ours.w : ours.d) / 2
    if (!row.far && Math.abs(Math.abs(end) - half) < 1e-6) return 'ours'
    const [x, z] = at(end + way * 0.5, deep)
    return roads.some((r) => boxesNear(roadBox(r), { minX: x, maxX: x, minZ: z, maxZ: z }, 0)) ? 'road' : 'open'
  }
  const ends = [past(run[0], -1), past(run[1], 1)] as const
  // whether the run goes left to right for one who looks at its fronts from the street
  const forward = row.facing === 0 || row.facing === 270
  let from = run[0]
  let before = worn
  const lots: StreetLot[] = []
  for (const [index, w] of widths.entries()) {
    const to = index === widths.length - 1 ? run[1] : from + w
    const [cx, cz] = at((from + to) / 2, deep)
    const lotSeed = mixSeed(seed, rowKey, Math.round(run[0] * 10), index)
    const [start, end] = [index === 0 ? ends[0] : 'house', index === widths.length - 1 ? ends[1] : 'house'] as const
    const house = country.build({ w: to - from, d, seed: lotSeed, left: forward ? start : end, right: forward ? end : start, before })
    const frame = { cx, cz, facing: row.facing, d }
    const [x, z] = toPlan(frame, 0, d / 2)
    lots.push({ side: row.side, far: row.far, index, ...frame, w: to - from, seed: lotSeed, drive: house.drive ? housePlan(frame, house.drive) : null, neighbour: { house, x, z } })
    from = to
    before = house.worn
    yield
  }
  return lots
}

/** how far a sidewalk's tree stands from the sidewalk's back edge, and from a lamp or another road beside it */
const TREE_IN = 0.7
const TREE_FROM_LAMP = 2.5
const TREE_FROM_ROAD = 2

/** Trees along both sidewalks of every road, none before our own lot. */
function sidewalkTrees(spacing: number, ours: Lot, roads: readonly Road[], poles: readonly StreetLight[], extent: Box): Street['trees'] {
  return roads.flatMap((r) => {
    const box = roadBox(r)
    const level = across(r.side)
    const [from, to] = level ? [extent.minX, extent.maxX] : [extent.minZ, extent.maxZ]
    const half = (level ? ours.w : ours.d) / 2
    return [0, 1].flatMap((side) => {
      const over = level ? (side ? box.maxZ - TREE_IN : box.minZ + TREE_IN) : side ? box.maxX - TREE_IN : box.minX + TREE_IN
      const near = (side === 0) === (r.side === 'bottom' || r.side === 'right')
      const at = (along: number) => (level ? { x: along, z: over } : { x: over, z: along })
      const free = (along: number) => {
        const { x, z } = at(along)
        if (near && Math.abs(along) < half + 1.5) return false
        if (roads.some((o) => o !== r && boxesNear(roadBox(o), { minX: x, maxX: x, minZ: z, maxZ: z }, TREE_FROM_ROAD))) return false
        return poles.every((pole) => Math.hypot(pole.x - x, pole.z - z) >= TREE_FROM_LAMP)
      }
      const found: Street['trees'] = []
      // the two sides stand half a space apart
      for (let along = from + spacing * (side ? 0.5 : 1); along < to - 2; along += spacing) {
        const spot = [0, 1.5, -1.5, 3, -3].map((shift) => along + shift).find(free)
        if (spot !== undefined) found.push(at(spot))
      }
      return found
    })
  })
}

/**
 * The light poles (rule A9): along each road every LIGHT_SPACING m from its start, on alternate sides, LIGHT_INSET inside
 * the reserve's edge. One inside another road's reserve is left out; one before a driveway's mouth moves along up to
 * LIGHT_SHIFT m, else is left out.
 */
function lights(roads: readonly Road[], lots: readonly StreetLot[], extent: Box, gated = false): StreetLight[] {
  const out: StreetLight[] = []
  // where there is a lawn beside the drive, the way to the door is kept free too
  const drives = lots.flatMap((l) => (l.drive ? [l.drive, ...pavedOn(l)] : gated ? pavedOn(l) : []))
  for (const r of roads) {
    const box = roadBox(r)
    const horizontal = r.z0 === r.z1
    const [from, to] = horizontal ? [extent.minX, extent.maxX] : [extent.minZ, extent.maxZ]
    let sideIndex = 0
    for (let s = from + LIGHT_SPACING / 2; s <= to - 1e-9; s += LIGHT_SPACING, sideIndex++) {
      const low = sideIndex % 2 === 0
      // the across coordinate at the back of this side's sidewalk, and the arm's facing towards the road
      const acrossAt = horizontal ? (low ? box.minZ + LIGHT_INSET : box.maxZ - LIGHT_INSET) : low ? box.minX + LIGHT_INSET : box.maxX - LIGHT_INSET
      const facing: Facing = horizontal ? (low ? 0 : 180) : low ? 90 : 270
      const at = (along: number): [number, number] => (horizontal ? [along, acrossAt] : [acrossAt, along])
      const inOtherRoad = (along: number) => {
        const [x, z] = at(along)
        return roads.some((o) => o !== r && boxesNear(roadBox(o), { minX: x, maxX: x, minZ: z, maxZ: z }, 0.5))
      }
      // a driveway's mouth: its stretch along the road, on this side, against this reserve's edge
      const blocked = (along: number) => {
        const [x, z] = at(along)
        return drives.some((dr) => {
          const reach = horizontal ? Math.min(Math.abs(dr.minZ - z), Math.abs(dr.maxZ - z)) : Math.min(Math.abs(dr.minX - x), Math.abs(dr.maxX - x))
          const [lo, hi] = horizontal ? [dr.minX, dr.maxX] : [dr.minZ, dr.maxZ]
          return reach <= LIGHT_INSET + 0.5 && along > lo - 0.5 && along < hi + 0.5
        })
      }
      // right beside a lamp of the road that crosses here
      const beside = (along: number) => {
        const [x, z] = at(along)
        return out.some((lamp) => Math.hypot(lamp.x - x, lamp.z - z) < LIGHT_APART)
      }
      // left out, never moved out, when its own spot is in another road's reserve
      if (inOtherRoad(s)) continue
      let found: number | null = null
      for (let i = 0; i <= 2 * LIGHT_SHIFT; i++) {
        // the nearest first: 0, 1, -1, 2, -2 and so on
        const along = s + (i % 2 === 1 ? (i + 1) / 2 : -i / 2)
        if (along < from || along > to || inOtherRoad(along) || blocked(along) || beside(along)) continue
        found = along
        break
      }
      if (found === null) continue
      const [x, z] = at(found)
      out.push({ x: round(x), z: round(z), facing })
    }
  }
  return out
}

