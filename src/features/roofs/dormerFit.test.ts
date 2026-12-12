// A dormer shrinks to fit where it is placed, and a shed lowers its pitch to meet its face (v17 fix pass).
import { beforeEach, describe, expect, it } from 'vitest'
import { DORMER_FRONT_DEFAULT, DORMER_FRONT_MIN, DORMER_WIDTH_DEFAULT } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { RoofShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { armDormer, fitDormer, newDormer, placeDormerAt, restyleDormer, useDormerPlacing } from './dormerEdit'
import { fittedDormers } from './dormers'
import { roofFaceAt } from './surface'

const at = (x: number, z: number): Vec2 => ({ x, z })
const roofOf = (style: RoofShape['style'], nodes: Vec2[], patch: Partial<RoofShape> = {}): RoofShape => ({
  id: 'r',
  levelId: 'ground',
  nodes,
  bulges: nodes.map(() => 0),
  style,
  pitchDeg: 35,
  pitchDegB: 35,
  ridgeAlongFirstEdge: true,
  overhangs: nodes.map(() => 0.3),
  baseOffset: 0,
  slabThickness: 0.2,
  slopes: { kind: 'shingle', color: 'sage' },
  ends: { kind: 'plaster', color: 'chalk' },
  ...patch,
})
const rect = (x: number, z: number) => [at(0, 0), at(x, 0), at(x, z), at(0, z)]
/** The browser's mansard: 10 × 7 m, 70° / 20°, break 1.8, overhang 0.1. */
const mansard = roofOf('mansard', rect(10, 7), { pitchDeg: 70, pitchDegB: 70, pitchDegUpper: 20, breakHeight: 1.8, overhangs: [0.1, 0.1, 0.1, 0.1] })

function load(roof: RoofShape) {
  const doc = emptyDoc()
  doc.roofs.r = structuredClone(roof)
  useHouse.getState().load(doc)
  useUI.setState({ toasts: [] })
  armDormer('r')
}
const dormers = () => useHouse.getState().doc.roofs.r.dormers ?? []
const toasts = () => useUI.getState().toasts.map((t) => t.message)

beforeEach(() => armDormer(null))

describe('placing a dormer where the default does not fit', () => {
  it('places a smaller one on a mansard’s steep lower face', () => {
    load(mansard)
    const doc = useHouse.getState().doc
    // The lower face is only about 0.75 m deep on the plan.
    expect(Math.hypot(roofFaceAt(doc, doc.roofs.r, at(5, 0.2))!.g.x, roofFaceAt(doc, doc.roofs.r, at(5, 0.2))!.g.z)).toBeCloseTo(Math.tan((70 * Math.PI) / 180), 6)
    expect(placeDormerAt('r', at(5, 0.2))).toBe(true)
    const [placed] = dormers()
    expect(placed.frontHeight).toBe(DORMER_FRONT_MIN)
    expect(placed.width).toBeLessThan(DORMER_WIDTH_DEFAULT)
    expect(fittedDormers(useHouse.getState().doc.roofs.r)).toHaveLength(1)
    expect(useDormerPlacing.getState().roofId).toBeNull()
    expect(useHouse.getState().past).toHaveLength(1)
  })

  it('places a smaller one on a mansard’s shallow upper face', () => {
    load(mansard)
    expect(placeDormerAt('r', at(5, 1))).toBe(true)
    const [placed] = dormers()
    expect(placed.style).toBe('gable')
    expect(placed.frontHeight).toBe(DORMER_FRONT_MIN)
    expect(fittedDormers(useHouse.getState().doc.roofs.r)).toHaveLength(1)
  })

  it('keeps the largest that fits: on a 6 m deep gable at 35°, mid-slope, it stops short of the ridge', () => {
    load(roofOf('gable', rect(8, 6)))
    const roof = useHouse.getState().doc.roofs.r
    expect(fitDormer(roof, newDormer(useHouse.getState().doc, roof, at(4, 1.5)))).not.toBeNull()
    expect(placeDormerAt('r', at(4, 1.5))).toBe(true)
    const [placed] = dormers()
    // The default (1.3 m front) runs past the ridge; one step less in front or width would not have been kept.
    expect(placed.frontHeight).toBeLessThan(DORMER_FRONT_DEFAULT)
    const bigger = { ...placed, ...(placed.frontHeight > DORMER_FRONT_MIN ? { frontHeight: placed.frontHeight + 0.1 } : { width: placed.width + 0.1 }) }
    expect(fittedDormers({ ...roof, dormers: [bigger] })).toHaveLength(0)
  })

  it('keeps the default when it fits', () => {
    load(roofOf('gable', rect(8, 8), { pitchDeg: 45, pitchDegB: 45 }))
    expect(placeDormerAt('r', at(3, 0.8))).toBe(true)
    expect([dormers()[0].frontHeight, dormers()[0].width]).toEqual([DORMER_FRONT_DEFAULT, DORMER_WIDTH_DEFAULT])
  })

  it('says so, and stays armed, where not even the smallest fits', () => {
    load(roofOf('gable', rect(8, 6)))
    expect(placeDormerAt('r', at(4, 2.9))).toBe(false)
    expect(dormers()).toHaveLength(0)
    expect(toasts()).toContain("A dormer doesn't fit there")
    expect(useDormerPlacing.getState().roofId).toBe('r')
  })
})

describe('switching a dormer to a shed', () => {
  it('lowers its pitch below its face’s so it meets it', () => {
    load(roofOf('gable', rect(8, 8)))
    expect(placeDormerAt('r', at(3, 0.8))).toBe(true)
    const roof = useHouse.getState().doc.roofs.r
    expect(dormers()[0].pitchDeg).toBe(35)
    expect(restyleDormer(roof, roof.dormers![0], 'shed')).toBe(true)
    const [shed] = dormers()
    expect(shed.style).toBe('shed')
    expect(shed.pitchDeg).toBeLessThanOrEqual(25)
    expect(fittedDormers(useHouse.getState().doc.roofs.r)).toHaveLength(1)
  })

  it('says so when no shed meets the face, and keeps the gable', () => {
    load(mansard)
    expect(placeDormerAt('r', at(5, 1))).toBe(true)
    const roof = useHouse.getState().doc.roofs.r
    // A 20° face leaves a shed at most 10°, below the 15° a save keeps.
    expect(restyleDormer(roof, roof.dormers![0], 'shed')).toBe(false)
    expect(dormers()[0].style).toBe('gable')
    expect(toasts()).toContain("A dormer doesn't fit there")
  })
})
