import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { RoofShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { commitRoof } from './edit'

const start: RoofShape = {
  id: 'r', levelId: 'ground',
  nodes: [
    { x: -2, z: 0 },
    { x: 2, z: 0 },
  ],
  bulges: [2, 2],
  style: 'cone',
  pitchDeg: 35,
  ridgeAlongFirstEdge: true,
  overhang: 0.3,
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
    house().commit('Other', (draft) => void (draft.roofs.r.overhang = 0.5))
    commitRoof('Change roof pitch', before, { ...before, pitchDeg: 50 })
    expect(house().doc.roofs.r.pitchDeg).toBe(35)
    house().commit('Delete roof', (draft) => void delete draft.roofs.r)
    commitRoof('Change roof pitch', before, { ...before, pitchDeg: 50 })
    expect(house().doc.roofs).toEqual({})
  })
})
