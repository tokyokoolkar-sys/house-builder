// v23 (SPEC v23 X2): the street around the lot, derived from the site's context and the lot alone. Nothing of it is
// stored: the same lot and context always give the same roads and neighbours, so the scene (23b) can rebuild it at will.
import type { Lot, StreetContext, StreetSide } from '../../core/types'

/** A road along one lot side: its centre line's ends, metres in plan. Its near edge is on the lot edge, outside the lot. */
export interface Road {
  side: StreetSide
  x0: number
  z0: number
  x1: number
  z1: number
  /** the whole width: the carriageway and a 1 m pavement each side */
  width: 8
  carriage: 6
}

/**
 * One neighbour house: a plain box. `w` is its frontage (along its row), `d` its depth back from its front; turn 0 puts
 * w along x (the top and bottom rows), turn 90 puts w along z (the left and right rows). A gable's ridge runs along w.
 */
export interface Neighbour {
  cx: number
  cz: number
  w: number
  d: number
  turn: 0 | 90
  storeys: 1 | 2
  roof: 'flat' | 'gable'
  /** metres to the eaves: 3 per storey */
  height: number
}

export interface Box {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export interface Street {
  roads: Road[]
  neighbours: Neighbour[]
  extent: Box
}

export const ROAD_WIDTH = 8
export const CARRIAGE_WIDTH = 6
/** how far the context reaches past the lot on every side, and the most it may span each way */
export const CONTEXT_MARGIN = 34
export const CONTEXT_MAX = 120
/** a neighbour lot's width along its row, its depth (our lot's, held to these), and the smallest kept either way */
export const NEIGHBOUR_WIDTH_MIN = 10
export const NEIGHBOUR_WIDTH_MAX = 18
export const NEIGHBOUR_DEPTH_MIN = 12
export const NEIGHBOUR_DEPTH_MAX = 30
export const NEIGHBOUR_LOT_LEAST = 8
export const SETBACK_MIN = 3
export const SETBACK_MAX = 6
export const FOOTPRINT_MIN = 0.4
export const FOOTPRINT_MAX = 0.7
export const HOUSE_SIDE_MIN = 5
export const STOREY_HEIGHT = 3
/**
 * The gap kept between a neighbour house and its own lot's sides (which may meet a road or another lot), a little over
 * CLEARANCE so rounding never brings it under; and the gap at its back, which only meets the extent or open ground.
 */
const SIDE_MARGIN = 0.6
const BACK_MARGIN = 0.5
/** the clearance every neighbour keeps from our lot, the roads and the other neighbours */
export const CLEARANCE = 0.5

/** The context's wind as a plan bearing (as core/sun `sunDirection` turns the sun): clockwise from -z, by the site's north. */
export const windPlanBearing = (context: StreetContext, north: number): number => (((north + context.wind) % 360) + 360) % 360

/** mulberry32: a small, fast generator of numbers in [0, 1), the same sequence for the same seed. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const round = (value: number) => Math.round(value * 1e6) / 1e6
const between = (random: () => number, min: number, max: number) => min + random() * (max - min)

/** The context's reach: the lot grown by CONTEXT_MARGIN each side, held to CONTEXT_MAX each way, centred on the lot. */
export function contextExtent(lot: Lot): Box {
  const x = Math.min(lot.w / 2 + CONTEXT_MARGIN, CONTEXT_MAX / 2)
  const z = Math.min(lot.d / 2 + CONTEXT_MARGIN, CONTEXT_MAX / 2)
  return { minX: -x, maxX: x, minZ: -z, maxZ: z }
}

/** A road's own rectangle, its pavements included. */
export function roadBox(road: Road): Box {
  const half = road.width / 2
  return road.z0 === road.z1
    ? { minX: Math.min(road.x0, road.x1), maxX: Math.max(road.x0, road.x1), minZ: road.z0 - half, maxZ: road.z0 + half }
    : { minX: road.x0 - half, maxX: road.x0 + half, minZ: Math.min(road.z0, road.z1), maxZ: Math.max(road.z0, road.z1) }
}

/** A neighbour's footprint in plan. */
export function neighbourBox(n: Neighbour): Box {
  const [sx, sz] = n.turn === 0 ? [n.w, n.d] : [n.d, n.w]
  return { minX: n.cx - sx / 2, maxX: n.cx + sx / 2, minZ: n.cz - sz / 2, maxZ: n.cz + sz / 2 }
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
function spans(from: number, to: number, cuts: [number, number][]): [number, number][] {
  let left: [number, number][] = [[from, to]]
  for (const [a, b] of cuts) {
    left = left.flatMap(([s, e]): [number, number][] => {
      if (b <= s || a >= e) return [[s, e]]
      return [
        [s, Math.min(a, e)],
        [Math.max(b, s), e],
      ].filter(([p, q]) => q - p > 1e-9) as [number, number][]
    })
  }
  return left
}

/** Seeded widths cutting a span into lots, 10..18 m each; a last piece under 8 m is left empty. */
function cutRow(span: [number, number], random: () => number): [number, number][] {
  const lots: [number, number][] = []
  let at = span[0]
  while (span[1] - at >= NEIGHBOUR_LOT_LEAST - 1e-9) {
    const width = Math.min(between(random, NEIGHBOUR_WIDTH_MIN, NEIGHBOUR_WIDTH_MAX), span[1] - at)
    lots.push([at, at + width])
    at += width
  }
  return lots
}

/**
 * The house on one neighbour lot, in the lot's own frame: `along` across its frontage, `depth` back from its front.
 * Set back 3..6 m (less only when the lot is too shallow for a 5 m deep house), its footprint aimed at 40..70 percent
 * of the lot, both sides at least 5 m; null when not even a 5 x 5 m house fits.
 */
export function placeHouse(width: number, depth: number, random: () => number): { across: number; back: number; w: number; d: number } | null {
  const setback = Math.min(between(random, SETBACK_MIN, SETBACK_MAX), depth - BACK_MARGIN - HOUSE_SIDE_MIN)
  const fraction = between(random, FOOTPRINT_MIN, FOOTPRINT_MAX)
  const shape = between(random, 0.7, 1.4)
  const across = random()
  const roomW = width - 2 * SIDE_MARGIN
  const roomD = depth - setback - BACK_MARGIN
  if (setback < SETBACK_MIN - 1e-9 || roomW < HOUSE_SIDE_MIN || roomD < HOUSE_SIDE_MIN) return null
  const area = fraction * width * depth
  let w = clamp(Math.sqrt(area * shape), HOUSE_SIDE_MIN, roomW)
  const d = clamp(area / w, HOUSE_SIDE_MIN, roomD)
  w = clamp(area / d, HOUSE_SIDE_MIN, roomW)
  // Slid along its frontage by the seed, never past its lot's margins.
  const offset = SIDE_MARGIN + across * (roomW - w)
  return { across: offset + w / 2, back: setback + d / 2, w, d }
}

/**
 * One side's row of neighbour lots. `front` is how far its front lies out from our lot's edge (a road's width on a
 * street side, else 0); each lot reaches out `depth` from there, cut at the extent. The top and bottom rows run the
 * extent's whole width (they own the corner squares) except where a left or right road crosses them; the left and
 * right rows run our lot's length only.
 */
function row(side: StreetSide, lot: Lot, extent: Box, streets: ReadonlySet<StreetSide>, random: () => number): Neighbour[] {
  const hx = lot.w / 2
  const hz = lot.d / 2
  const across = side === 'top' || side === 'bottom'
  const edge = across ? hz : hx
  const front = edge + (streets.has(side) ? ROAD_WIDTH : 0)
  const reach = across ? extent.maxZ : extent.maxX
  const depth = Math.min(clamp(across ? lot.d : lot.w, NEIGHBOUR_DEPTH_MIN, NEIGHBOUR_DEPTH_MAX), reach - front)
  if (depth < NEIGHBOUR_LOT_LEAST - 1e-9) return []
  const cuts: [number, number][] = []
  if (across) {
    if (streets.has('left')) cuts.push([-hx - ROAD_WIDTH, -hx])
    if (streets.has('right')) cuts.push([hx, hx + ROAD_WIDTH])
  }
  const runs = across ? spans(extent.minX, extent.maxX, cuts) : [[-hz, hz] as [number, number]]
  // Outward from our lot: -z for top, +z for bottom, +x for right, -x for left.
  const sign = side === 'top' || side === 'left' ? -1 : 1
  const out: Neighbour[] = []
  for (const run of runs) {
    for (const [a, b] of cutRow(run, random)) {
      const placed = placeHouse(b - a, depth, random)
      const storeys: 1 | 2 = random() < 0.5 ? 1 : 2
      const roof = random() < 0.5 ? 'flat' : 'gable'
      if (!placed) continue
      const along = round(a + placed.across)
      const outward = round(sign * (front + placed.back))
      out.push({
        cx: across ? along : outward,
        cz: across ? outward : along,
        w: round(placed.w),
        d: round(placed.d),
        turn: across ? 0 : 90,
        storeys,
        roof,
        height: storeys * STOREY_HEIGHT,
      })
    }
  }
  return out
}

const SIDES: readonly StreetSide[] = ['top', 'right', 'bottom', 'left']

/**
 * The street (SPEC v23 X2): a road along each street side, and a row of neighbour lots on every side, one house on
 * each. Roads depend on the lot and the sides only; the seed moves the neighbours. A neighbour that would come within
 * CLEARANCE of our lot, a road or another neighbour, or leave the extent, is left out (the rows are laid out so that
 * none should).
 */
export function streetContext(lot: Lot, context: StreetContext): Street {
  const extent = contextExtent(lot)
  const streets = new Set(context.streets)
  const roads = SIDES.filter((side) => streets.has(side)).map((side) => road(side, lot, extent))
  const random = seededRandom(context.seed)
  const ours: Box = { minX: -lot.w / 2, maxX: lot.w / 2, minZ: -lot.d / 2, maxZ: lot.d / 2 }
  const blocked = [ours, ...roads.map(roadBox)]
  const neighbours: Neighbour[] = []
  const kept: Box[] = []
  for (const side of SIDES) {
    for (const n of row(side, lot, extent, streets, random)) {
      const box = neighbourBox(n)
      const inside = box.minX >= extent.minX - 1e-9 && box.maxX <= extent.maxX + 1e-9 && box.minZ >= extent.minZ - 1e-9 && box.maxZ <= extent.maxZ + 1e-9
      if (!inside || [...blocked, ...kept].some((other) => boxesNear(box, other, CLEARANCE))) continue
      neighbours.push(n)
      kept.push(box)
    }
  }
  return { roads, neighbours, extent }
}
