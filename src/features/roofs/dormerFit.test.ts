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
import { computeRooms } from '../walls'
import { WALL_THICKNESS } from '../../core/constants'
import { newRoof, roofOutlineOfRoom } from './room'
import { reachFromOutline } from './roofGeometry'
import { toolChoices } from './toolChoices'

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

  it('on a shallow face, comes down below 10° to meet it (SPEC v19 rule 3)', () => {
    load(mansard)
    expect(placeDormerAt('r', at(5, 1))).toBe(true)
    const roof = useHouse.getState().doc.roofs.r
    // A 20° face leaves a shed at most 10°; lower pitches, down to 5°, are tried before the front shrinks.
    expect(restyleDormer(roof, roof.dormers![0], 'shed')).toBe(true)
    const [shed] = dormers()
    expect(shed).toMatchObject({ style: 'shed', pitchDeg: 7, frontHeight: DORMER_FRONT_MIN, width: roof.dormers![0].width })
    expect(fittedDormers(useHouse.getState().doc.roofs.r)).toHaveLength(1)
  })
})

describe('a shed that does not fit lowers its pitch before its front (SPEC v19 rule 3)', () => {
  // A 45° gable, ridge at z = 4: a shed 1.3 m high from z = 2.33 runs back 1.65 m at 12° (to 3.98) and 1.69 m at 13° (past the ridge).
  const gable = roofOf('gable', rect(8, 8), { pitchDeg: 45, pitchDegB: 45 })
  const shed = { ...newDormer(emptyDoc(), gable, at(4, 2.33), 's'), style: 'shed' as const, pitchDeg: 25 }

  it('keeps its front height and width and takes the highest pitch that fits', () => {
    expect(fitDormer(gable, shed)).toMatchObject({ frontHeight: DORMER_FRONT_DEFAULT, width: DORMER_WIDTH_DEFAULT, pitchDeg: 12 })
  })

  it('shrinks its front only when even 5° does not fit', () => {
    // From z = 2.8 even 5° (1.42 m back) runs past the ridge at 1.3 m high.
    const fitted = fitDormer(gable, { ...shed, at: at(4, 2.8) })!
    expect(fitted.frontHeight).toBeLessThan(DORMER_FRONT_DEFAULT)
    expect(fitted.width).toBe(DORMER_WIDTH_DEFAULT)
  })

})

describe('a dormer with its front out over the overhang (SPEC v19 rule 3)', () => {
  /** A fresh roof the Room tool puts on an 8 × 6 m room of four walls, in a style, with the tool's own settings. */
  function roofedHouse(style: RoofShape['style']) {
    const doc = emptyDoc()
    const corners = rect(8, 6)
    corners.forEach((a, i) => {
      const b = corners[(i + 1) % corners.length]
      doc.walls[`w${i}`] = { id: `w${i}`, levelId: 'ground', a, b, bulge: 0, finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } } }
    })
    const [room] = computeRooms(doc)
    doc.roofs.r = newRoof('r', roofOutlineOfRoom(room.outline), { ...toolChoices(), style, pitchDeg: 35, pitchDegB: 35 })
    useHouse.getState().load(doc)
    useUI.setState({ toasts: [] })
    armDormer('r')
    return doc.roofs.r
  }

  for (const style of ['gable', 'hip', 'mansard'] as const) {
    it(`is placed on a ${style}, between the walls’ outer face and the eave`, () => {
      const roof = roofedHouse(style)
      // The walls' outer face is half a wall out from the room's edge at z = 0; the eave is the overhang further out.
      const face = -WALL_THICKNESS / 2
      const eave = -reachFromOutline(roof.overhangs[0])
      const z = (face + eave) / 2
      expect(z).toBeLessThan(face)
      expect(placeDormerAt('r', at(4, z))).toBe(true)
      expect(dormers()[0].at).toEqual(at(4, z))
      expect(toasts()).not.toContain("A dormer doesn't fit there")
      expect(fittedDormers(useHouse.getState().doc.roofs.r)).toHaveLength(1)
    })
  }
})
