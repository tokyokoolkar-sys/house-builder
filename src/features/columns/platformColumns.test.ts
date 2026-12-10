// Columns on platforms (SPEC v13 rule 10): placed on the platform under their centre, never above their level top.
import { describe, expect, it } from 'vitest'
import { COLUMN_HEIGHT_MAX } from '../../core/constants'
import { referenceHouses } from '../../dev/referenceHouses'
import { docWith } from '../walls/testDocs'
import { columnHeightMax, placedColumn } from './columnRules'

const split = () => referenceHouses()['split-house']

describe('a column placed by the tool', () => {
  it('in split-house, stands on the 0.45 platform and reaches the 3 m ceiling at most', () => {
    expect(placedColumn(split(), 'ground', { x: -3, z: 2 }, 3)).toEqual({ base: 0.45, height: 2.55 })
    expect(placedColumn(split(), 'ground', { x: -3, z: 2 }, 2)).toEqual({ base: 0.45, height: 2 })
  })

  it('off a platform, stands on the floor at the height asked for', () => {
    expect(placedColumn(split(), 'ground', { x: -1, z: -3 }, 3)).toEqual({ base: 0, height: 3 })
    expect(placedColumn(docWith({}), 'ground', { x: 0, z: 0 }, 5)).toEqual({ base: 0, height: 5 })
  })
})

describe('columnHeightMax', () => {
  it('holds a column on a platform under its level top, and leaves one on the floor as before', () => {
    const doc = docWith({})
    expect(columnHeightMax(doc, { levelId: 'ground', base: 0.45 })).toBe(2.55)
    expect(columnHeightMax(doc, { levelId: 'ground' })).toBe(COLUMN_HEIGHT_MAX)
  })
})
