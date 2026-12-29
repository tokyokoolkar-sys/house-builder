// v56 (SPEC v56 rule 3): the paint of a cut's rims, kept by how many levels over the cut's own each is, when a level comes or goes.
import { beforeEach, expect, it } from 'vitest'
import { emptyDoc } from './doc'
import { addLevelAbove, deleteLevel } from './levels'
import { useHouse } from './store'
import type { FreeShape, WallFinish } from './types'

const paint = (color: WallFinish['color']): WallFinish => ({ kind: 'plaster', color })
const doc = () => useHouse.getState().doc
const rims = () => Object.fromEntries(Object.entries(doc().shapes.c.rims ?? {}).map(([over, { color }]) => [over, color]))

beforeEach(() => {
  const house = emptyDoc()
  house.levels.push({ id: 'l1', height: 2.8 }, { id: 'l2', height: 2.8, base: 9 })
  house.shapes.c = {
    id: 'c',
    levelId: 'ground',
    kind: 'box',
    mode: 'cut',
    at: { x: 0, z: 0 },
    lift: 1,
    size: { x: 1, y: 12, z: 1 },
    rotation: { yaw: 0, pitch: 0, roll: 0 },
    finish: paint('chalk'),
    rims: { '1': paint('sage'), '2': paint('rose') },
  } satisfies FreeShape
  useHouse.getState().load(house)
})

it("a cut's rims stay with their slabs when a level is added between them, and undo puts them back", () => {
  expect(addLevelAbove('l1')).toBe(true)
  expect(rims()).toEqual({ '1': 'sage', '3': 'rose' })
  useHouse.getState().undo()
  expect(rims()).toEqual({ '1': 'sage', '2': 'rose' })
})

it('a rim goes with the slab of a level deleted, and the one above it comes down', () => {
  deleteLevel('l1')
  expect(rims()).toEqual({ '1': 'rose' })
  deleteLevel('l2')
  expect(Object.hasOwn(doc().shapes.c, 'rims')).toBe(false)
})
