import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { FloorShape } from '../../core/types'
import { editFloorHeight } from './floorEdit'

const floor: FloorShape = {
  id: 'f1',
  levelId: 'ground',
  nodes: [
    { x: 0, z: 0 },
    { x: 2, z: 0 },
    { x: 2, z: 2 },
  ],
  finish: { kind: 'oak', color: '#be9060' },
  height: 0.2,
  sideFinish: { kind: 'plaster', color: 'chalk' },
}

beforeEach(() => {
  const doc = emptyDoc()
  doc.floors.f1 = structuredClone(floor)
  useHouse.getState().load(doc)
})

const labels = () => useHouse.getState().past.map((entry) => entry.label)
const saved = () => useHouse.getState().doc.floors.f1

describe('editFloorHeight', () => {
  it('sets the height as one commit', () => {
    editFloorHeight('f1', 0.45)

    expect(labels()).toEqual(['Floor height'])
    expect(saved().height).toBe(0.45)
  })

  it('commits nothing when the height does not change', () => {
    editFloorHeight('f1', 0.2)

    expect(labels()).toEqual([])
  })

  it('does nothing for a floor that is not there', () => {
    editFloorHeight('gone', 0.45)

    expect(labels()).toEqual([])
  })
})
