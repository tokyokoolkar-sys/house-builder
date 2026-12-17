// A railing is laid out along its whole line, not one straight piece at a time (the user's report, 2026-12-18: on a
// curved balcony the bars turned thick and crowded). A curve is stored as pieces of at most 10 cm, so laying out each
// piece on its own put a 5 cm post at both ends of every piece and no bars between.
import { describe, expect, it } from 'vitest'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import type { FloorShape, RailingKind, Vec2 } from '../../core/types'
import { polyline } from '../walls/arc'
import {
  BAR_SIZE,
  barCount,
  boardCount,
  FENCE_POST_GAP,
  FENCE_POST_SIZE,
  PICKET_GAP,
  PICKET_THICKNESS,
  PICKET_WIDTH,
  POST_MAX_GAP,
  POST_SIZE,
  postStations,
  RAILING_CORNER_TURN,
  railingBoxes,
  type RailingBox,
} from './railingGeometry'
import { freeEdgeRailings } from './railingPlace'

const TOP = 1
/** A straight 1.5 m, then a quarter circle of radius 2 bending on from it without a kink, sampled as walls are. */
const SAGITTA = 2 * (1 - Math.cos(Math.PI / 4))
const BALCONY: Vec2[] = [{ x: 0, z: 0 }, ...polyline({ a: { x: 1.5, z: 0 }, b: { x: 3.5, z: 2 }, bulge: SAGITTA })]
const LENGTH = 1.5 + Math.PI

const railing = (nodes: Vec2[], kind: RailingKind = 'bars', height = TOP) => ({ nodes, kind, height })
const isPost = (b: RailingBox, size = POST_SIZE) => b.part === 'steel' && Math.abs(b.thickness - size) < 1e-9 && Math.abs(b.height - TOP) < 1e-9
const isBar = (b: RailingBox) => Math.abs(b.thickness - BAR_SIZE) < 1e-9

/** Where on the line a point lies, as metres along it from its first node. */
function along(line: readonly Vec2[], p: { x: number; z: number }): number {
  let best = Infinity
  let at = 0
  let start = 0
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]
    const b = line[i]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    const t = Math.min(1, Math.max(0, ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / (length * length)))
    const d = Math.hypot(a.x + (b.x - a.x) * t - p.x, a.z + (b.z - a.z) * t - p.z)
    if (d < best) [best, at] = [d, start + t * length]
    start += length
  }
  return at
}

/** Posts are drawn as one box, or as two halves where a corner or an end clips them: one place per post. */
function postPlaces(line: readonly Vec2[], boxes: readonly RailingBox[], size = POST_SIZE): number[] {
  const places = boxes.filter((b) => isPost(b, size)).map((b) => along(line, b)).sort((a, b) => a - b)
  return places.filter((s, i) => i === 0 || s - places[i - 1] > size)
}

describe('a railing along a curve (laid out along the whole line)', () => {
  it('the sampled curve is many short pieces, so the old per-piece layout had a post at each', () => {
    expect(BALCONY.length).toBeGreaterThan(30)
  })

  it('puts posts at both ends and at most POST_MAX_GAP apart along the line, not one per piece', () => {
    const places = postPlaces(BALCONY, railingBoxes(railing(BALCONY)))
    const want = postStations(LENGTH)
    expect(places).toHaveLength(want.length)
    places.forEach((s, i) => expect(s).toBeCloseTo(want[i], 1))
  })

  it('spaces the bars evenly along the line in every bay, curve or straight, each bar its own thin size', () => {
    const boxes = railingBoxes(railing(BALCONY))
    const bays = postStations(LENGTH).length - 1
    const bars = boxes.filter(isBar)
    expect(bars).toHaveLength(bays * barCount(LENGTH / bays))
    expect(bars.every((b) => Math.abs(b.length - BAR_SIZE) < 1e-9)).toBe(true)
    // Neighbouring bars with no post between them stand the same distance apart all along.
    const posts = postPlaces(BALCONY, boxes)
    const places = bars.map((b) => along(BALCONY, b)).sort((a, b) => a - b)
    const gaps = places.slice(1).map((s, i) => [places[i], s]).filter(([a, b]) => !posts.some((p) => p > a && p < b)).map(([a, b]) => b - a)
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(0.002)
  })

  it('cuts glass into flat panels where the line turns, between posts along the line', () => {
    const boxes = railingBoxes(railing(BALCONY, 'glass'))
    const glass = boxes.filter((b) => b.part === 'glass')
    const longest = Math.max(...BALCONY.slice(1).map((b, i) => Math.hypot(b.x - BALCONY[i].x, b.z - BALCONY[i].z)))
    expect(glass.every((b) => b.length <= longest + 1e-9)).toBe(true)
    const bays = postStations(LENGTH).length - 1
    // Every bay loses half a post at each end; the rest is glass.
    expect(glass.reduce((sum, b) => sum + b.length, 0)).toBeCloseTo(LENGTH - bays * POST_SIZE, 2)
    expect(postPlaces(BALCONY, boxes)).toHaveLength(bays + 1)
  })

  it('a picket fence on a curve: posts every FENCE_POST_GAP along the line, boards spread along it', () => {
    const boxes = railingBoxes(railing(BALCONY, 'picket'))
    const bays = postStations(LENGTH, FENCE_POST_GAP).length - 1
    expect(postPlaces(BALCONY, boxes, FENCE_POST_SIZE)).toHaveLength(bays + 1)
    const span = LENGTH / bays - FENCE_POST_SIZE
    const boards = boxes.filter((b) => Math.abs(b.thickness - PICKET_THICKNESS) < 1e-9 && !b.shape)
    expect(boards).toHaveLength(bays * boardCount(span, PICKET_WIDTH, PICKET_GAP))
    expect(boards.every((b) => Math.abs(b.length - PICKET_WIDTH) < 1e-9)).toBe(true)
  })
})

describe('a railing made by "Railing on free edges" round a curved platform', () => {
  // A 4 m square platform 1.2 m up whose east edge bows out 1 m: the button's own path, as the user's balcony was made.
  const nodes: Vec2[] = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }]
  const floor = { id: 'f', levelId: GROUND_LEVEL_ID, nodes, bulges: [0, 1, 0, 0], finish: { kind: 'oak', color: 'chalk' }, height: 1.2, sideFinish: { kind: 'plaster', color: 'chalk' } } as FloorShape
  const made = freeEdgeRailings({ ...emptyDoc(), floors: { f: floor } }, { kind: 'floor', id: 'f' }, () => 'new')

  it('is one railing whose line holds the curve as many short pieces', () => {
    expect(made).toHaveLength(1)
    expect(made[0].nodes.length).toBeGreaterThan(20)
  })

  it('gets posts at most POST_MAX_GAP apart along its line and never crowded, curve included', () => {
    const line = made[0].nodes
    const places = postPlaces(line, railingBoxes({ ...made[0], height: TOP }))
    const gaps = places.slice(1).map((s, i) => s - places[i])
    // An end or corner post is drawn as halves clipped to the line, each centred a quarter post off the station.
    expect(Math.max(...gaps)).toBeLessThanOrEqual(POST_MAX_GAP + POST_SIZE / 2 + 1e-6)
    expect(Math.min(...gaps)).toBeGreaterThan(0.45)
  })
})

describe('a long winding fence stays cheap to lay out', () => {
  // 240 m of half circles of 0.5 m radius, bending left and right in turn: one stretch of about 9 000 pieces of 2.6 cm,
  // the most pieces a stretch gets per metre (the review's worst case: 145 ms at 960 m before the pieces were searched).
  const winding: Vec2[] = Array.from({ length: 240 / (Math.PI * 0.5) | 0 }, (_, i) =>
    polyline({ a: { x: i, z: 0 }, b: { x: i + 1, z: 0 }, bulge: i % 2 === 0 ? 0.5 : -0.5 }).slice(i === 0 ? 0 : 1),
  ).flat()

  it.each(['picket', 'bars', 'glass', 'slatted'] as const)('%s in under 50 ms', (kind) => {
    railingBoxes(railing(winding, kind)) // warm up the JIT
    const start = performance.now()
    const count = railingBoxes(railing(winding, kind)).length
    const ms = performance.now() - start
    console.info(`winding ${kind}: ${winding.length} points, ${count} boxes in ${ms.toFixed(2)} ms`)
    expect(ms).toBeLessThan(50)
  })
})

describe('corners keep their posts', () => {
  const corner: Vec2[] = [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 1.5 }]
  const round = (boxes: RailingBox[]) => boxes.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 1e9) / 1e9 : v])))

  it.each(['bars', 'glass', 'picket', 'slatted', 'panel', 'wire', 'solid'] as const)('%s: a square corner draws as its two straight runs did', (kind) => {
    const whole = railingBoxes(railing(corner, kind))
    const pieces = [...railingBoxes(railing(corner.slice(0, 2), kind)), ...railingBoxes(railing(corner.slice(1), kind))]
    expect(round(whole)).toEqual(round(pieces))
  })

  /** Two 1.5 m runs meeting at (1.5, 0), the second turned by `degrees`. */
  const kinked = (degrees: number): Vec2[] => {
    const turn = (degrees * Math.PI) / 180
    return [{ x: 0, z: 0 }, { x: 1.5, z: 0 }, { x: 1.5 + 1.5 * Math.cos(turn), z: 1.5 * Math.sin(turn) }]
  }
  const postAtKink = (degrees: number) => postPlaces(kinked(degrees), railingBoxes(railing(kinked(degrees)))).some((s) => Math.abs(s - 1.5) < 0.03)

  it('a turn wider than RAILING_CORNER_TURN is a corner, with a post; a curve-sized turn is not', () => {
    expect(RAILING_CORNER_TURN).toBeGreaterThan((3 * Math.PI) / 180)
    expect(postAtKink(((RAILING_CORNER_TURN * 180) / Math.PI) * 1.2)).toBe(true)
    expect(postAtKink(3)).toBe(false)
  })
})
