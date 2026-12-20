// v46 phase B (SPEC v46 rules 9, 10, 12, 14, 16): switching points Smooth or Sharp, the card's row, the bend steps
// and the curve the tools preview.
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { OFF_LOT } from '../../core/pullEdge'
import { useHouse } from '../../core/store'
import type { FloorShape, HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { edgePointAt } from '../../scene/placing/addPoint'
import { edgeBulgeUnder, shapeBendStep } from '../roofs/handles'
import { smoothPath } from '../roofs/smoothPoints'
import { FLOOR_CROSSES, floorOutline } from './floorOutline'
import { FLAT_ROOFS_ONLY, setAllSmooth, switchSmoothPoint, switchedAt } from './smoothEdit'
import { PITCHED_NOTE, SmoothPointsRow } from './SmoothPointsRow'

const P = (x: number, z: number): Vec2 => ({ x, z })
const SQUARE = [P(0, 0), P(4, 0), P(4, 4), P(0, 4)]

const floor = (nodes: Vec2[] = SQUARE, smooth?: boolean[]): FloorShape => ({
  id: 'f',
  levelId: 'ground',
  nodes: nodes.map((p) => ({ ...p })),
  ...(smooth ? { smooth } : {}),
  finish: DEFAULT_FINISH.floor('paving'),
  height: 0,
  sideFinish: DEFAULT_FINISH.wall(),
})

const roof = (style: RoofShape['style'] = 'flat'): RoofShape => ({
  id: 'r',
  levelId: 'ground',
  nodes: SQUARE.map((p) => ({ ...p })),
  bulges: [0, 0, 0, 0],
  style,
  pitchDeg: 30,
  pitchDegB: 30,
  ridgeAlongFirstEdge: true,
  overhangs: [0.1, 0.1, 0.1, 0.1],
  baseOffset: 0,
  slabThickness: 0.2,
  slopes: { kind: 'membrane', color: 'slate' },
  ends: { kind: 'plaster', color: 'chalk' },
})

function load(parts: { floor?: FloorShape; roof?: RoofShape }): void {
  const doc: HouseDoc = emptyDoc()
  if (parts.floor) doc.floors.f = parts.floor
  if (parts.roof) doc.roofs.r = parts.roof
  useHouse.getState().load(doc)
}

/** A server render sees each store's first state: the store's state as it is now is lent to it for the render. */
function markup(element: ReactElement): string {
  const first = useHouse.getInitialState() as object
  const saved = { ...first }
  Object.assign(first, useHouse.getState())
  try {
    return renderToStaticMarkup(element)
  } finally {
    Object.assign(first, saved)
  }
}

const doc = () => useHouse.getState().doc
const lastStep = () => useHouse.getState().past.at(-1)?.label
const lastToast = () => useUI.getState().toasts.at(-1)?.message

beforeEach(() => useUI.setState({ toasts: [] }))

describe('a point switched Smooth or Sharp (rule 10)', () => {
  it('switches one point, one undo step each way, and stores nothing once no point is Smooth', () => {
    load({ floor: floor() })
    expect(switchSmoothPoint('floor', 'f', 1)).toBe(true)
    expect(doc().floors.f.smooth).toEqual([false, true, false, false])
    expect(lastStep()).toBe('Smooth point')
    expect(switchSmoothPoint('floor', 'f', 1)).toBe(true)
    expect(doc().floors.f.smooth).toBeUndefined()
    expect(lastStep()).toBe('Sharp point')
    useHouse.getState().undo()
    expect(doc().floors.f.smooth).toEqual([false, true, false, false])
  })

  it('switches a flat roof\'s point, and refuses a pitched roof\'s with "Flat roofs only"', () => {
    load({ roof: roof() })
    expect(switchSmoothPoint('roof', 'r', 2)).toBe(true)
    expect(doc().roofs.r.smooth).toEqual([false, false, true, false])
    load({ roof: roof('hip') })
    const before = doc()
    expect(switchSmoothPoint('roof', 'r', 2)).toBe(false)
    expect(doc()).toBe(before)
    expect(lastToast()).toBe(FLAT_ROOFS_ONLY)
  })

  it('is refused where the curves it gives would cross, or leave the lot (rule 9)', () => {
    const notch = [P(0, 0), P(6, 0), P(6, 4), P(3.2, 4), P(3.2, 0.5), P(2.8, 0.5), P(2.8, 4), P(0, 4)]
    load({ floor: floor(notch) })
    const before = doc()
    expect(setAllSmooth('floor', 'f', true)).toBe(false)
    expect(doc()).toBe(before)
    expect(lastToast()).toBe(FLOOR_CROSSES)
    // A floor filling the lot: a Smooth corner bows its two edges out past it.
    const half = doc().lot.w / 2
    load({ floor: floor([P(-half, -half), P(half, -half), P(half, half), P(-half, half)]) })
    expect(switchSmoothPoint('floor', 'f', 1)).toBe(false)
    expect(lastToast()).toBe(OFF_LOT)
  })

  it('switchedAt flips only the one point, reading a missing list as all Sharp', () => {
    expect(switchedAt(undefined, 3, 0)).toEqual([true, false, false])
    expect(switchedAt([true, true, false], 3, 1)).toEqual([true, false, false])
  })
})

describe('all points at once (rule 12)', () => {
  it('makes every point Smooth, then Sharp, as one step each', () => {
    load({ floor: floor(SQUARE, [true, false, false, false]) })
    expect(setAllSmooth('floor', 'f', true)).toBe(true)
    expect(doc().floors.f.smooth).toEqual([true, true, true, true])
    expect(lastStep()).toBe('All points smooth')
    expect(setAllSmooth('floor', 'f', true)).toBe(false)
    expect(setAllSmooth('floor', 'f', false)).toBe(true)
    expect(doc().floors.f.smooth).toBeUndefined()
    expect(lastStep()).toBe('All points sharp')
  })

  it('the card offers both on a floor and a flat roof, and a pitched roof\'s says why it has neither', () => {
    load({ floor: floor(), roof: roof() })
    const row = (kind: 'floor' | 'roof') => markup(<SmoothPointsRow kind={kind} id={kind === 'floor' ? 'f' : 'r'} />)
    for (const kind of ['floor', 'roof'] as const) {
      expect(row(kind)).toContain('All points smooth')
      expect(row(kind)).toContain('All points sharp')
    }
    load({ roof: roof('gable') })
    expect(row('roof')).toContain(PITCHED_NOTE)
    expect(row('roof')).not.toContain('All points smooth')
  })
})

describe('bend steps (rule 14)', () => {
  const [a, b] = [P(0, 0), P(4, 0)]
  it('moves a floor\'s or roof\'s bend in 5 cm steps, 1 cm with Shift; walls and voids keep 25 cm', () => {
    // The left of a→b (+x) is −z.
    expect(edgeBulgeUnder(a, b, P(2, -0.37), [], shapeBendStep({ shiftKey: false }))).toBe(0.35)
    expect(edgeBulgeUnder(a, b, P(2, -0.37), [], shapeBendStep({ shiftKey: true }))).toBe(0.37)
    expect(edgeBulgeUnder(a, b, P(2, -0.37), [])).toBe(0.25)
    // Within half a step of the chord it is straight; the half circle is still the limit.
    expect(edgeBulgeUnder(a, b, P(2, -0.02), [], 0.05)).toBe(0)
    expect(edgeBulgeUnder(a, b, P(2, -9), [], 0.01)).toBe(2)
  })
})

describe('the + and the drawing tools (rules 15, 16)', () => {
  it('finds the spot on a drawn curve, not on the stored chord, and none on a point', () => {
    load({ floor: floor(SQUARE, [false, true, false, false]) })
    // Edge 0 bows out to −z (to about 0.65 m at x = 3): a pointer 0.55 m outside the chord is by its curve.
    const spot = edgePointAt(doc(), 'floor', 'f', P(3, -0.55))!
    expect(spot.edge).toBe(0)
    const ring = floorOutline(doc().floors.f)
    expect(Math.min(...ring.map((q) => Math.hypot(q.x - spot.at.x, q.z - spot.at.z)))).toBeLessThan(0.05)
    expect(edgePointAt(doc(), 'floor', 'f', P(4.02, 0))).toBeNull()
  })

  it('previews the curve the shape will close into, its closing edge left out', () => {
    const points = [P(0, 0), P(4, 0), P(4, 4), P(0, 4)]
    const open = smoothPath(points, false)
    expect(open[0]).toEqual(points[0])
    expect(open.at(-1)).toEqual(points[3])
    const closed = floorOutline(floor(points, [true, true, true, true]))
    for (const p of open) expect(closed.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 1e-9)).toBe(true)
    expect(open.length).toBeLessThan(closed.length)
    expect(smoothPath([P(0, 0), P(1, 0)], false)).toEqual([P(0, 0), P(1, 0)])
  })
})
