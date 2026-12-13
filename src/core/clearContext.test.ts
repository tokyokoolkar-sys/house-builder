// v23 (SPEC v23 23c): clearing the lot keeps the street around it.
import { beforeEach, expect, it } from 'vitest'
import { emptyDoc } from './doc'
import { useHouse } from './store'

beforeEach(() => useHouse.getState().load(emptyDoc()))

it('keeps the street context when the lot is cleared, and nothing else of the site', () => {
  const context = { streets: ['left' as const], seed: 5, wind: 90 }
  const doc = emptyDoc()
  doc.site = { latitude: 50, north: 20, context }
  doc.lot = { w: 12, d: 12 }
  doc.walls.w = {
    id: 'w',
    levelId: doc.levels[0].id,
    a: { x: 0, z: 0 },
    b: { x: 3, z: 0 },
    bulge: 0,
    finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
  }
  useHouse.getState().load(doc)
  expect(useHouse.getState().clearLot()).toBe(true)
  const after = useHouse.getState().doc
  expect(after.site).toEqual({ latitude: 35, north: 0, context })
  expect(after.lot).toEqual({ w: 24, d: 24 })
  expect(Object.keys(after.walls)).toEqual([])
})
