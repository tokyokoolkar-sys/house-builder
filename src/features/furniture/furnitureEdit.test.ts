import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { Furniture } from '../../core/types'
import { setFurnitureRotation, setFurnitureSize } from './furnitureEdit'

const piece = (id: string, kind: Furniture['kind'], more: Partial<Furniture> = {}): Furniture => ({
  id,
  levelId: 'ground',
  kind,
  at: { x: 0, z: 0 },
  rotationDeg: 0,
  width: 0.6,
  depth: 0.45,
  height: 0.85,
  ...more,
})
const doc = () => useHouse.getState().doc
const labels = () => useHouse.getState().past.map((entry) => entry.label)

beforeEach(() => {
  const house = emptyDoc()
  house.furniture.wc = piece('wc', 'wc', { width: 0.4, depth: 0.7, height: 0.8 })
  house.furniture.basin = piece('basin', 'basin')
  house.furniture.run = piece('run', 'kitchen-run', { width: 3, depth: 0.6, height: 0.9, marks: [{ kind: 'hob', at: 2.5 }] })
  useHouse.getState().load(house)
})

describe("the furniture card's edits (SPEC v18 rule 4)", () => {
  it('never resizes a fixed kind', () => {
    setFurnitureSize('wc', 'width', 0.5)
    expect(doc().furniture.wc.width).toBe(0.4)
    expect(labels()).toEqual([])
  })

  it("holds a size to its kind's limits, one commit per change", () => {
    setFurnitureSize('basin', 'width', 2)
    expect(doc().furniture.basin.width).toBe(1.2)
    setFurnitureSize('basin', 'width', 1.2)
    setFurnitureSize('basin', 'depth', 0.6)
    expect(doc().furniture.basin.depth).toBe(0.45)
    expect(labels()).toEqual(['Resize furniture'])
  })

  it("keeps a kitchen run's marks on it when it gets shorter", () => {
    setFurnitureSize('run', 'width', 2)
    expect(doc().furniture.run.marks).toEqual([{ kind: 'hob', at: 2 }])
  })

  it('takes any angle and stores it in [0, 360)', () => {
    setFurnitureRotation('run', -30)
    expect(doc().furniture.run.rotationDeg).toBe(330)
    setFurnitureRotation('run', 690)
    expect(labels()).toEqual(['Turn furniture'])
  })
})
