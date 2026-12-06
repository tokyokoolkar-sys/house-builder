import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { RoofShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { commitRoof, restyled } from './edit'

const start: RoofShape = {
  id: 'r', levelId: 'ground',
  nodes: [
    { x: -2, z: 0 },
    { x: 2, z: 0 },
  ],
  bulges: [2, 2],
  style: 'cone',
  pitchDeg: 35,
  pitchDegB: 35,
  ridgeAlongFirstEdge: true,
  overhangs: [0.3, 0.3],
  baseOffset: 0,
  slabThickness: 0.2,
  slopes: { kind: 'membrane', color: '#b9ab97' },
  ends: { kind: 'plaster', color: '#a0927f' },
}
const house = () => useHouse.getState()

beforeEach(() => {
  const doc = emptyDoc()
  doc.roofs.r = structuredClone(start)
  house().load(doc)
  useUI.setState({ toasts: [] })
})

describe('commitRoof', () => {
  it('makes one undo step that undo and redo restore exactly', () => {
    commitRoof('Change roof pitch', house().doc.roofs.r, {
      ...start,
      pitchDeg: 50,
    })
    expect(house().past).toHaveLength(1)
    expect(house().doc.roofs.r.pitchDeg).toBe(50)
    house().undo()
    expect(house().doc.roofs.r).toEqual(start)
    house().redo()
    expect(house().doc.roofs.r.pitchDeg).toBe(50)
  })

  it('adds no history when nothing changed', () => {
    commitRoof('Change roof pitch', house().doc.roofs.r, structuredClone(start))
    expect(house().past).toHaveLength(0)
  })

  it('refuses a result that is not a roof, saying why', () => {
    commitRoof('Bend roof edge', house().doc.roofs.r, {
      ...start,
      bulges: [2, 1],
    })
    expect(house().past).toHaveLength(0)
    expect(useUI.getState().toasts.map((t) => t.message)).toContain('Cone roofs need a round outline')
  })

  it('drops an edit made from a roof that has since changed or gone', () => {
    const before = house().doc.roofs.r
    house().commit('Other', (draft) => void (draft.roofs.r.overhangs = [0.5, 0.5]))
    commitRoof('Change roof pitch', before, { ...before, pitchDeg: 50 })
    expect(house().doc.roofs.r.pitchDeg).toBe(35)
    house().commit('Delete roof', (draft) => void delete draft.roofs.r)
    commitRoof('Change roof pitch', before, { ...before, pitchDeg: 50 })
    expect(house().doc.roofs).toEqual({})
  })
})

describe('restyled', () => {
  const flat: RoofShape = { ...structuredClone(start), style: 'flat' }

  it('gives a roof still at its style defaults the new style defaults, both ways', () => {
    const gable = restyled(flat, 'gable')
    expect(gable.slopes).toEqual({ kind: 'shingle', color: '#9c5b3e' })
    expect(gable.ends).toEqual({ kind: 'plaster', color: 'chalk' })
    expect(restyled(gable, 'flat')).toEqual(flat)
  })

  it('keeps chosen finishes', () => {
    const chosen = { ...flat, slopes: { kind: 'metal', color: 'teal' }, ends: { kind: 'brick', color: '#a85d42' } } as RoofShape
    const gable = restyled(chosen, 'gable')
    expect([gable.slopes, gable.ends]).toEqual([chosen.slopes, chosen.ends])
  })

  it('turns a membrane in a chosen colour into shingle in that colour on a pitched roof', () => {
    const custom = { ...flat, slopes: { kind: 'membrane', color: 'sage' } } as RoofShape
    expect(restyled(custom, 'cone').slopes).toEqual({ kind: 'shingle', color: 'sage' })
    expect(restyled(custom, 'flat').slopes).toEqual(custom.slopes)
  })

  it('gives a cone the largest overhang on every edge, and its one pitch to both slopes', () => {
    const uneven = { ...flat, overhangs: [0.8, 0.3], pitchDeg: 40, pitchDegB: 25 }
    const cone = restyled(uneven, 'cone')
    expect(cone.overhangs).toEqual([0.8, 0.8])
    expect(cone.pitchDegB).toBe(40)
  })

  it("keeps each edge's overhang and each slope's pitch for flat and gable", () => {
    const uneven = { ...flat, overhangs: [0.8, 0.3], pitchDeg: 40, pitchDegB: 25 }
    for (const style of ['flat', 'gable'] as const) {
      expect(restyled(uneven, style)).toMatchObject({ overhangs: [0.8, 0.3], pitchDeg: 40, pitchDegB: 25 })
    }
  })
})
