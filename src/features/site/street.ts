// v23 (SPEC v23 X2), v45 (SPEC v45 phase A): the street around the lot, derived from the site's context and the lot
// alone. Nothing of it is stored: the same lot and context always give the same roads, lots, houses and lights, so the
// scene can rebuild it at will. Lots stand only along the streets, each facing its road; ground with no road frontage
// stays grass.
import { mixSeed, seededRandom } from '../../core/random'
import type { Lot, StreetContext, StreetSide } from '../../core/types'
import { generateHouse, type House, type HouseSpec, type Room } from '../street/houses/house'
import { randomTools, type Random } from '../street/houses/parts'
import { HOUSE_STYLES, type HouseStyle, type RoofFamily } from '../street/houses/styles'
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

export type BoundaryKind = 'wall' | 'fence' | 'hedge'

export interface Segment {
  x0: number
  z0: number
  x1: number
  z1: number
}

export interface GardenTree {
  kind: 'tree' | 'small-tree'
  x: number
  z: number
}

/** One neighbour lot (rules A2..A8). `w` is its frontage, `d` its depth back from its front. */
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
  setback: number
  room: Room
  /** the room's centre in plan: where the house's frame stands */
  roomX: number
  roomZ: number
  spec: HouseSpec | null
  house: House | null
  /** the driveway in plan, from the lot's front to the house */
  drive: Box | null
  trees: GardenTree[]
  /** v53: the house of one of the four country streets; the middle of the lot's front edge is where its frame stands */
  neighbour?: { house: NeighbourHouse; x: number; z: number }
  boundary: { kind: BoundaryKind; segments: Segment[] } | null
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
  /** v53: the paved ground before the houses, and the trees on the sidewalks */
  paved: Box[]
  trees: { x: number; z: number }[]
  /** v53: the lines of wire poles the lamps hang on; none where the lamps have poles of their own */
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
/** a lot's width along its row, and the smallest last piece kept */
export const LOT_WIDTH_MIN = 10
export const LOT_WIDTH_MAX = 18
export const LOT_LEAST = 8
/** a far row's depth, from our lot's side across it */
export const FAR_DEPTH_MIN = 20
export const FAR_DEPTH_MAX = 30
export const SETBACK_MIN = 3
export const SETBACK_MAX = 6
export const SIDE_MARGIN = 1
export const BACK_MARGIN = 1.5
export const LIGHT_SPACING = 25
/** how many metres a pole may move along to keep out of a driveway's mouth: past one for two cars */
export const LIGHT_SHIFT = 5
/** two poles are never nearer to each other than this, at a corner */
const LIGHT_APART = 3
/** a pole stands this far inside the reserve's edge */
export const LIGHT_INSET = 0.25
/** the clearance kept between a garden tree and the house, the driveway and the other trees */
export const TREE_CLEARANCE = 0.3
/** the room a house needs at least either way */
const ROOM_LEAST = 5
/** what each style puts round its garden, and how thick and high */
export const BOUNDARIES: Record<BoundaryKind, { thickness: number; height: number }> = {
  wall: { thickness: 0.2, height: 0.9 },
  fence: { thickness: 0.05, height: 1.1 },
  hedge: { thickness: 0.5, height: 1.0 },
}
const BOUNDARY_OF: Record<HouseStyle, BoundaryKind> = { modern: 'wall', tropical: 'wall', midCentury: 'fence', nordic: 'fence', japanese: 'hedge' }
export const TREE_SIZES = { tree: 4, 'small-tree': 1.5 } as const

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

/** Seeded widths cutting a run into lots, 10..18 m each; a last piece under 8 m is left empty. */
function cutRun(run: readonly [number, number], random: () => number): [number, number][] {
  const lots: [number, number][] = []
  let at = run[0]
  while (run[1] - at >= LOT_LEAST - 1e-9) {
    const width = Math.min(LOT_WIDTH_MIN + random() * (LOT_WIDTH_MAX - LOT_WIDTH_MIN), run[1] - at)
    lots.push([at, round(at + width)])
    at = round(at + width)
  }
  return lots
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

/** The styles having a roof family other than `not` (none when `not` is null: all have one). */
const familiesBut = (style: HouseStyle, not: RoofFamily | null) => HOUSE_STYLES[style].roofs.filter((roof) => roof !== not)

/** v53: a country's kind of street: how its rows are cut into lots, what stands on them, and what stands on its sidewalks */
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
const COUNTRIES: Partial<Record<NonNullable<StreetContext['style']>, Country>> = {
  dutch: { widths: rowWidths, build: dutch, trees: 17 },
  japanese: { widths: tightWidths, build: japanese, wired: true },
  suburb: { widths: lawnWidths, build: suburb },
  village: { widths: laneWidths, build: village, gated: true },
}

/** The spec for one lot (rule A5), given the lot before it in the run. */
function specFor(r: Random, street: StreetContext['style'], room: Room, before: HouseSpec | null, seed: number): HouseSpec {
  const prevRoof = before?.roof ?? null
  let style: HouseStyle
  if (!street || street === 'mixed' || street === 'dutch' || street === 'suburb' || street === 'village') {
    const styles = Object.keys(HOUSE_STYLES) as HouseStyle[]
    const withRoof = styles.filter((s) => familiesBut(s, prevRoof).length > 0)
    const fitting = withRoof.filter((s) => room.w >= HOUSE_STYLES[s].least.w - 1e-9 && room.d >= HOUSE_STYLES[s].least.d - 1e-9)
    style = r.pick(fitting.length > 0 ? fitting : withRoof)
  } else {
    style = street
  }
  const def = HOUSE_STYLES[style]
  const roofs = familiesBut(style, prevRoof)
  const roof = r.pick(roofs.length > 0 ? roofs : def.roofs)
  const variants = before && before.style === style && before.roof === roof ? def.variants.filter((v) => v !== before.variant) : def.variants
  const variant = r.pick(variants.length > 0 ? variants : def.variants)
  return { style, roof, variant, seed }
}

/** Whether a plan segment lies along one of our lot's edges and overlaps it. */
/** a boundary piece shorter than this, left over beside our lot's corner, is not drawn */
const BOUNDARY_LEAST = 0.5

/**
 * The pieces of a boundary's centre line left once the stretch its edge shares with our lot's edge is taken out (rule
 * A8): the whole line when its edge does not lie along our lot, none when all of it does, else the part past our corner.
 */
function offOurEdge(lot: Lot, edge: Segment, line: Segment): Segment[] {
  const hx = lot.w / 2
  const hz = lot.d / 2
  const eq = (a: number, b: number) => Math.abs(a - b) < 1e-5
  const alongX = eq(edge.z0, edge.z1)
  let ours: [number, number] | null = null
  if (!alongX && eq(edge.x0, edge.x1) && (eq(edge.x0, hx) || eq(edge.x0, -hx))) ours = [-hz, hz]
  if (alongX && (eq(edge.z0, hz) || eq(edge.z0, -hz))) ours = [-hx, hx]
  if (!ours) return [line]
  const [a0, a1] = alongX ? [line.x0, line.x1] : [line.z0, line.z1]
  const [lo, hi] = [Math.min(a0, a1), Math.max(a0, a1)]
  const pieces: [number, number][] = []
  if (Math.min(hi, ours[0]) - lo >= BOUNDARY_LEAST) pieces.push([lo, Math.min(hi, ours[0])])
  if (hi - Math.max(lo, ours[1]) >= BOUNDARY_LEAST) pieces.push([Math.max(lo, ours[1]), hi])
  return pieces.map(([p, q]) => (alongX ? { x0: p, z0: line.z0, x1: q, z1: line.z1 } : { x0: line.x0, z0: p, x1: line.x1, z1: q }))
}

/**
 * The street (SPEC v45 phase A): a road along each street side, rows of lots along each street facing it, a house on
 * each lot big enough, with its driveway, garden trees and boundary, and light poles along the roads.
 */
export function streetContext(lot: Lot, context: StreetContext): Street {
  const extent = contextExtent(lot)
  const streets = new Set(context.streets)
  const roads = SIDES.filter((side) => streets.has(side)).map((side) => road(side, lot, extent))
  const lots: StreetLot[] = []
  const country = context.style && COUNTRIES[context.style]
  for (const row of rows(lot, extent, streets, roads)) {
    const rowKey = SIDES.indexOf(row.side) * 2 + (row.far ? 1 : 0)
    // the last house laid along the row: those on both sides of our lot, or of a road, differ too
    let worn: Worn | null = null
    for (const run of row.runs) {
      const cutRandom = seededRandom(mixSeed(context.seed, rowKey, Math.round(run[0] * 10)))
      if (country) {
        lots.push(...countryLots(country, lot, roads, context.seed, row, rowKey, run, cutRandom, worn))
        worn = lots[lots.length - 1].neighbour?.house.worn ?? null
        continue
      }
      const pieces = cutRun(run, cutRandom)
      let before: HouseSpec | null = null
      pieces.forEach(([a, b], index) => {
        const last = index === pieces.length - 1
        const placed = lotOf(lot, context, row, rowKey, run, [a, b], index, last, before)
        lots.push(placed)
        before = placed.spec
      })
    }
  }
  const wires = country?.wired ? wireLines(roads.map((r) => ({ side: r.side, box: roadBox(r), joints: jointsAlong(lots, r.side) })), extent) : []
  const poles = wires.length > 0 ? wireLamps(wires) : lights(roads, lots, extent, country?.gated)
  const paved = lots.flatMap(pavedOn)
  return { roads, lots, lights: poles, paved, trees: country?.trees ? sidewalkTrees(country.trees, lot, roads, poles, extent) : [], wires, extent }
}

/** A rectangle of a house's own frame, whose z is 0 on its lot's front edge, in plan. */
const housePlan = (lot: { cx: number; cz: number; facing: Facing; d: number }, { x0, x1, z0, z1 }: Rect): Box => planBox(lot, x0, x1, z0 + lot.d / 2, z1 + lot.d / 2)

const pavedOn = (lot: StreetLot): Box[] => lot.neighbour?.house.paved.map((r) => housePlan(lot, r)) ?? []

/** Where the lots on the far side of a road meet, and where their runs end, along the road. */
const jointsAlong = (lots: readonly StreetLot[], side: StreetSide): number[] =>
  lots.filter((lot) => lot.far && lot.side === side).flatMap(({ cx, cz, w }) => [-w / 2, w / 2].map((half) => (across(side) ? cx : cz) + half))

/** v53: a run's lots in one of the four country streets, each with its house; `worn` is what the house before the run wears. */
function countryLots(country: Country, ours: Lot, roads: readonly Road[], seed: number, row: Row, rowKey: number, run: readonly [number, number], random: () => number, worn: Worn | null): StreetLot[] {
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
  return widths.map((w, index) => {
    const to = index === widths.length - 1 ? run[1] : from + w
    const [cx, cz] = at((from + to) / 2, deep)
    const lotSeed = mixSeed(seed, rowKey, Math.round(run[0] * 10), index)
    const [start, end] = [index === 0 ? ends[0] : 'house', index === widths.length - 1 ? ends[1] : 'house'] as const
    const house = country.build({ w: to - from, d, seed: lotSeed, left: forward ? start : end, right: forward ? end : start, before })
    const frame = { cx, cz, facing: row.facing, d }
    const [x, z] = toPlan(frame, 0, d / 2)
    const lot: StreetLot = { side: row.side, far: row.far, index, ...frame, w: to - from, seed: lotSeed, setback: 0, room: { w: 0, d: 0 }, roomX: cx, roomZ: cz, spec: null, house: null, drive: house.drive ? housePlan(frame, house.drive) : null, trees: [], boundary: null, neighbour: { house, x, z } }
    from = to
    before = house.worn
    return lot
  })
}

/** how far a sidewalk's tree stands from the sidewalk's back edge, and from a lamp or another road beside it */
const TREE_IN = 0.7
const TREE_FROM_LAMP = 2.5
const TREE_FROM_ROAD = 2

/** v53: trees along both sidewalks of every road, none before our own lot. */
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

/** One lot of a row (rules A3..A8). */
function lotOf(
  ours: Lot,
  context: StreetContext,
  row: Row,
  rowKey: number,
  run: readonly [number, number],
  [a, b]: readonly [number, number],
  index: number,
  last: boolean,
  before: HouseSpec | null,
): StreetLot {
  const seed = mixSeed(context.seed, rowKey, Math.round(run[0] * 10), index)
  const r = randomTools(seededRandom(seed))
  // not rounded: a lot's ends stay exactly where the cut put them, so lots side by side meet exactly
  const w = b - a
  const d = row.depth[1] - row.depth[0]
  const mid = (a + b) / 2
  const deep = (row.depth[0] + row.depth[1]) / 2
  const [cx, cz] = across(row.side) ? [mid, deep] : [deep, mid]
  const frame = { cx, cz, facing: row.facing }
  const setback = Math.max(SETBACK_MIN, Math.min(r.range(SETBACK_MIN, SETBACK_MAX), d - BACK_MARGIN - ROOM_LEAST))
  const room: Room = { w: w - 2 * SIDE_MARGIN, d: d - setback - BACK_MARGIN }
  const roomV = (BACK_MARGIN - setback) / 2
  const [roomX, roomZ] = toPlan(frame, 0, roomV)
  const base: StreetLot = { side: row.side, far: row.far, index, cx, cz, w, d, facing: row.facing, seed, setback, room, roomX, roomZ, spec: null, house: null, drive: null, trees: [], boundary: null }
  if (room.w < ROOM_LEAST - 1e-9 || room.d < ROOM_LEAST - 1e-9) return base
  const spec = specFor(r, context.style, room, before, Math.floor(r.range(0, 2 ** 31)))
  const house = generateHouse(spec, room)
  if (!house) return base
  // In the lot's frame: the room's centre is at v = roomV, so a room point (x, z) is the lot point (x, z + roomV).
  const front = d / 2
  const driveFront = house.drive.front + roomV
  const drive = driveFront < front - 1e-6 ? planBox(frame, house.drive.x0, house.drive.x1, driveFront, front) : null
  const houseBox = { u0: house.bounds.minX, u1: house.bounds.maxX, v0: house.bounds.minZ + roomV, v1: house.bounds.maxZ + roomV }
  const driveBox = { u0: house.drive.x0, u1: house.drive.x1, v0: driveFront, v1: front }
  const trees = gardenTrees(r, w, d, houseBox, drive ? driveBox : null).map((t) => {
    const [x, z] = toPlan(frame, t.u, t.v)
    return { kind: t.kind, x, z }
  })
  // the lot's side towards its run's start (shared with the lot before it): u = -w/2 when u runs along the run, else +w/2
  const angle = (row.facing * Math.PI) / 180
  const uAlong = across(row.side) ? Math.round(Math.cos(angle)) : -Math.round(Math.sin(angle))
  const startSide = uAlong > 0 ? -w / 2 : w / 2
  return { ...base, spec, house, drive, trees, boundary: boundaryOf(ours, frame, spec.style, w, d, front - setback, startSide, last) }
}

type Local = { u0: number; u1: number; v0: number; v1: number }

/** Up to two garden trees (rule A7) in the lot's frame: in front of the house or behind it, clear of it and the drive. */
function gardenTrees(r: Random, w: number, d: number, house: Local, drive: Local | null): { kind: GardenTree['kind']; u: number; v: number }[] {
  const count = r.pick([0, 1, 1, 2, 2])
  const kept: Local[] = []
  const out: { kind: GardenTree['kind']; u: number; v: number }[] = []
  const clear = (a: Local, b: Local, gap: number) => a.u1 + gap <= b.u0 + 1e-9 || b.u1 + gap <= a.u0 + 1e-9 || a.v1 + gap <= b.v0 + 1e-9 || b.v1 + gap <= a.v0 + 1e-9
  for (let i = 0; i < count; i++) {
    const kind = r.chance(0.55) ? 'tree' : 'small-tree'
    const half = TREE_SIZES[kind] / 2
    const behind = r.chance(0.5)
    // the garden's depth range: before the house's front, or behind its back
    const [v0, v1] = behind ? [-d / 2 + half, house.v0 - TREE_CLEARANCE - half] : [house.v1 + TREE_CLEARANCE + half, d / 2 - half]
    for (let attempt = 0; attempt < 8; attempt++) {
      if (v1 < v0) break
      const u = r.range(-w / 2 + half, w / 2 - half)
      const v = r.range(v0, v1)
      const canopy = { u0: u - half, u1: u + half, v0: v - half, v1: v + half }
      if (!clear(canopy, house, TREE_CLEARANCE)) continue
      if (drive && !clear(canopy, drive, TREE_CLEARANCE)) continue
      if (kept.some((other) => !clear(canopy, other, TREE_CLEARANCE))) continue
      kept.push(canopy)
      out.push({ kind, u: round(u), v: round(v) })
      break
    }
  }
  return out
}

/**
 * A lot's boundary (rule A8): the side towards its run's start (`startSide`, u = -w/2 or +w/2) and its back, and its
 * other side when last in its run, each wholly inside the lot; the sides from the house's front line `frontLine` to the
 * back. A side on our lot's edge is not drawn.
 */
function boundaryOf(
  ours: Lot,
  frame: { cx: number; cz: number; facing: Facing },
  style: HouseStyle,
  w: number,
  d: number,
  frontLine: number,
  startSide: number,
  last: boolean,
): StreetLot['boundary'] {
  const kind = BOUNDARY_OF[style]
  const t = BOUNDARIES[kind].thickness / 2
  // a side as its line on the lot's edge (to test against our lot) and its centre line, inset by half its thickness
  const side = (u: number) => {
    const inset = u < 0 ? u + t : u - t
    return { edge: [u, frontLine, u, -d / 2] as [number, number, number, number], line: [inset, frontLine, inset, -d / 2 + t] as [number, number, number, number] }
  }
  const sides = [side(startSide), { edge: [-w / 2, -d / 2, w / 2, -d / 2] as [number, number, number, number], line: [-w / 2 + t, -d / 2 + t, w / 2 - t, -d / 2 + t] as [number, number, number, number] }]
  if (last) sides.push(side(-startSide))
  const plan = ([u0, v0, u1, v1]: [number, number, number, number]): Segment => {
    const [x0, z0] = toPlan(frame, u0, v0)
    const [x1, z1] = toPlan(frame, u1, v1)
    return { x0, z0, x1, z1 }
  }
  const segments = sides.flatMap((s) => offOurEdge(ours, plan(s.edge), plan(s.line)))
  return segments.length > 0 ? { kind, segments } : null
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

