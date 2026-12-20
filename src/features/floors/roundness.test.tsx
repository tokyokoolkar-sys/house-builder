// v46 (SPEC v46 rules 17-20): Smooth blend and Roundness on one floor or flat roof, read from the house: the walls
// decide which corners round and how far; the card sets them, one undo step each.
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { WALL_THICKNESS } from '../../core/constants'
import { signedArea } from '../../core/geometry'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { FloorShape, HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { flatRoofOutline } from '../roofs/surface'
import { newRoof } from '../roofs/room'
import { docWith, type Ends } from '../walls/testDocs'
import { BLEND_OFF, BLEND_ON, ROUNDNESS_LABEL, setRoundness, setSmoothBlend } from './blendEdit'
import { drawnOutline } from './flush'
import { roundnessOf } from './roundness'
import { SmoothBlendRow } from './SmoothBlendRow'
import { FLAT_ROOFS_ONLY } from './smoothEdit'

const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [
  { x: x0, z: z0 },
  { x: x1, z: z0 },
  { x: x1, z: z1 },
  { x: x0, z: z1 },
]
const area = (ring: readonly Vec2[]) => Math.abs(signedArea(ring))
const floor = (nodes: Vec2[], extra: Partial<FloorShape> = {}): FloorShape => ({
  id: 'f',
  levelId: 'ground',
  nodes,
  finish: DEFAULT_FINISH.floor('paving'),
  height: 0,
  sideFinish: DEFAULT_FINISH.wall(),
  ...extra,
})
const flatRoof = (nodes: Vec2[], extra: Partial<RoofShape> = {}): RoofShape => ({
  ...newRoof('r', { nodes, bulges: nodes.map(() => 0) }, { levelId: 'ground', style: 'flat', pitchDeg: 30, pitchDegB: 30, ridgeAlongFirstEdge: true, overhang: 0.3, baseOffset: 0, slabThickness: 0.2 }),
  ...extra,
})
/** half a wall: where a plain wall's faces stand off its centre line */
const HALF = WALL_THICKNESS / 2
/** A 6 m box of walls on the ground, centre lines on 0 and 6, joined at its corners. */
const BOX: Record<string, Ends> = { n: [0, 0, 6, 0], e: [6, 0, 6, 6], s: [6, 6, 0, 6], w: [0, 6, 0, 0] }
/** where the outline's run along the line z = `z` starts and ends: its points on that line, least and most x */
const run = (ring: readonly Vec2[], z: number) => {
  const xs = ring.filter((p) => Math.abs(p.z - z) < 1e-9).map((p) => p.x)
  return [Math.min(...xs), Math.max(...xs)]
}
const markup = (element: React.ReactElement) => {
  const initial = { ...useHouse.getInitialState() }
  Object.assign(useHouse.getInitialState(), useHouse.getState())
  try {
    return renderToStaticMarkup(element)
  } finally {
    Object.assign(useHouse.getInitialState(), initial)
  }
}

beforeEach(() => {
  useUI.setState({ toasts: [] })
})

describe('Roundness on one floor (SPEC v46 rules 18-20)', () => {
  it('a free floor with Smooth blend on rounds every corner by its Roundness', () => {
    const doc = docWith({})
    const out = drawnOutline(doc, floor(rect(0, 0, 4, 4), { smoothBlend: true, roundness: 1 }))
    expect(area(out)).toBeCloseTo(16 - (4 - Math.PI), 2)
  })

  it('Smooth blend off, or Roundness 0, draws exactly today’s outline (rule 20)', () => {
    const doc = docWith({})
    const plain = drawnOutline(doc, floor(rect(0, 0, 4, 4)))
    expect(drawnOutline(doc, floor(rect(0, 0, 4, 4), { roundness: 2 }))).toEqual(plain)
    expect(drawnOutline(doc, floor(rect(0, 0, 4, 4), { smoothBlend: true, roundness: 0 }))).toEqual(plain)
    // Absent, the Roundness is the default.
    expect(roundnessOf({ smoothBlend: true })).toBe(0.5)
    expect(roundnessOf({ roundness: 2 })).toBe(0)
  })

  it('a corner against a wall on its level stays square; the others round (rule 19)', () => {
    // A wall along z = 0; the floor's top edge lies on its face.
    const doc = docWith({ n: [-1, 0, 7, 0] })
    const out = drawnOutline(doc, floor(rect(1, HALF, 5, 4), { smoothBlend: true, roundness: 1 }))
    expect(out).toContainEqual({ x: 1, z: HALF })
    expect(out).toContainEqual({ x: 5, z: HALF })
    expect(out).not.toContainEqual({ x: 5, z: 4 })
    expect(run(out, 4)).toEqual([expect.closeTo(2, 6), expect.closeTo(4, 6)])
  })

  it('upstairs, a corner over the walls below rounds only as far as they stay covered', () => {
    const doc = docWith(BOX)
    doc.levels.push({ id: 'l1', height: 3 })
    // Out past the walls' outer faces on every side by o, so at most o(2 + √2).
    const out = drawnOutline(doc, floor(rect(-0.5, -0.5, 6.5, 6.5), { levelId: 'l1', smoothBlend: true, roundness: 3 }))
    const limit = (0.5 - HALF) * (2 + Math.SQRT2)
    expect(run(out, -0.5)[0]).toBeCloseTo(-0.5 + limit, 4)
    // On the ground the same floor is free of them: the full radius.
    const ground = drawnOutline(doc, floor(rect(-0.5, -0.5, 6.5, 6.5), { smoothBlend: true, roundness: 3 }))
    expect(ground).not.toEqual(out)
  })
})

describe('Roundness on a flat roof (SPEC v46 rules 18-20)', () => {
  it('rounds its slab only as far as the walls’ joined corners stay covered: o(2 + √2) for overhang o', () => {
    const doc = docWith(BOX)
    const roof = flatRoof(rect(0, 0, 6, 6), { smoothBlend: true, roundness: 3 })
    const slab = flatRoofOutline(doc, roof)
    // The slab's edge stands half a wall and the 0.3 overhang out from the centre lines.
    const edge = HALF + 0.3
    const [start, end] = run(slab, -edge)
    expect(start).toBeCloseTo(-edge + 0.3 * (2 + Math.SQRT2), 4)
    expect(end).toBeCloseTo(6 + edge - 0.3 * (2 + Math.SQRT2), 4)
  })

  it('with no walls under it, every corner takes its whole Roundness', () => {
    const doc = docWith({})
    const slab = flatRoofOutline(doc, flatRoof(rect(0, 0, 6, 6), { smoothBlend: true, roundness: 1 }))
    const plain = flatRoofOutline(doc, flatRoof(rect(0, 0, 6, 6)))
    const [x0] = run(plain, plain[0].z)
    expect(run(slab, plain[0].z)[0]).toBeCloseTo(x0 + 1, 6)
  })

  it('a pitched roof never rounds, whatever it stores (rule 7)', () => {
    const doc = docWith({})
    const plain = flatRoofOutline(doc, flatRoof(rect(0, 0, 6, 6)))
    expect(flatRoofOutline(doc, flatRoof(rect(0, 0, 6, 6), { style: 'hip', smoothBlend: true, roundness: 2 }))).toEqual(plain)
  })
})

describe('the card: Smooth blend and Roundness (SPEC v46 rule 17)', () => {
  const load = (doc: HouseDoc) => useHouse.getState().load(doc)
  const history = () => useHouse.getState().past.map((entry) => entry.label)

  it('switches Smooth blend on and off, keeping the Roundness, one step each', () => {
    const doc = docWith({})
    doc.floors.f = floor(rect(0, 0, 4, 4), { roundness: 1.5 })
    load(doc)
    setSmoothBlend('floor', 'f', true)
    expect(useHouse.getState().doc.floors.f).toMatchObject({ smoothBlend: true, roundness: 1.5 })
    setSmoothBlend('floor', 'f', true)
    setSmoothBlend('floor', 'f', false)
    expect(useHouse.getState().doc.floors.f).not.toHaveProperty('smoothBlend')
    expect(useHouse.getState().doc.floors.f.roundness).toBe(1.5)
    expect(history()).toEqual([BLEND_ON, BLEND_OFF])
    useHouse.getState().undo()
    expect(useHouse.getState().doc.floors.f.smoothBlend).toBe(true)
  })

  it('sets the Roundness in 5 cm steps within 0..3 m', () => {
    const doc = docWith({})
    doc.floors.f = floor(rect(0, 0, 4, 4), { smoothBlend: true })
    load(doc)
    setRoundness('floor', 'f', 0.5) // the default it already reads: no step
    setRoundness('floor', 'f', 1.23)
    expect(useHouse.getState().doc.floors.f.roundness).toBe(1.25)
    setRoundness('floor', 'f', 9)
    expect(useHouse.getState().doc.floors.f.roundness).toBe(3)
    expect(history()).toEqual([ROUNDNESS_LABEL, ROUNDNESS_LABEL])
  })

  it('a flat roof takes both; a pitched one refuses with a toast', () => {
    const doc = docWith({})
    doc.roofs.r = flatRoof(rect(0, 0, 6, 6))
    doc.roofs.p = { ...flatRoof(rect(10, 0, 16, 6)), id: 'p', style: 'hip' }
    load(doc)
    setSmoothBlend('roof', 'r', true)
    setRoundness('roof', 'r', 1)
    expect(useHouse.getState().doc.roofs.r).toMatchObject({ smoothBlend: true, roundness: 1 })
    setSmoothBlend('roof', 'p', true)
    expect(useHouse.getState().doc.roofs.p).not.toHaveProperty('smoothBlend')
    expect(useUI.getState().toasts.map((t) => t.message)).toContain(FLAT_ROOFS_ONLY)
  })

  it('shows Roundness only while Smooth blend is on, and nothing on a pitched roof', () => {
    const doc = docWith({})
    doc.floors.f = floor(rect(0, 0, 4, 4))
    doc.roofs.p = { ...flatRoof(rect(10, 0, 16, 6)), id: 'p', style: 'hip' }
    load(doc)
    const off = markup(<SmoothBlendRow kind="floor" id="f" />)
    expect(off).toContain('Smooth blend')
    expect(off).not.toContain('Roundness')
    setSmoothBlend('floor', 'f', true)
    const on = markup(<SmoothBlendRow kind="floor" id="f" />)
    expect(on).toContain('Roundness')
    expect(on).toContain('0.50 m')
    expect(markup(<SmoothBlendRow kind="roof" id="p" />)).toBe('')
  })
})
