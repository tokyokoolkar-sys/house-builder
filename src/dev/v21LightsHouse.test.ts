// The v21-lights reference house (SPEC v21 L9): two rooms, one of each light fixture.
import { describe, expect, it } from 'vitest'
import { furnitureLift } from '../features/furniture/furniturePose'
import { clashesOf } from '../features/furniture/clashes'
import { referenceHouses } from './referenceHouses'

describe('the v21-lights reference house', () => {
  const doc = referenceHouses()['v21-lights']
  const pieces = Object.values(doc.furniture)
  const one = (kind: string) => {
    const found = pieces.filter((p) => p.kind === kind)
    expect(found).toHaveLength(1)
    return found[0]
  }

  it('comes last, so the older ids stay', () => {
    expect(Object.keys(referenceHouses()).at(-3)).toBe('v21-lights')
  })

  it('has one of each fixture, on its one level', () => {
    for (const kind of ['ceiling-light', 'pendant', 'wall-light', 'floor-lamp', 'table-lamp']) one(kind)
    expect(doc.levels).toHaveLength(1)
  })

  it('hangs the pendant over the dining table and stands the table lamp on the bedside table', () => {
    const [pendant, table] = [one('pendant'), one('dining-table-4')]
    expect(pendant.at).toEqual(table.at)
    expect(furnitureLift(doc, pendant)).toBeGreaterThan(table.height + 1)
    const [lamp, bedside] = [one('table-lamp'), one('bedside-table')]
    expect(lamp.at).toEqual(bedside.at)
    expect(furnitureLift(doc, lamp)).toBeCloseTo(bedside.height, 9)
  })

  it('is clean on Clearances', () => {
    const found = clashesOf(doc, doc.levels[0].id)
    expect([...found.bodies]).toEqual([])
    expect([...found.zones.keys()]).toEqual([])
  })
})
