// v26 item 4: a ceiling fixture repeated onto another level hangs from that level's ceiling, not the one it was copied from.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { levelBase } from '../../core/levels'
import type { HouseDoc, Repeat } from '../../core/types'
import { virtualId } from '../../core/virtual'
import { newFurniture } from '../furniture/furnitureKinds'
import { furnitureLift } from '../furniture/furniturePose'
import { expandRepeats } from './expand'

/**
 * A ground level 3 m high, and an upper level of `upperHeight` on top of it, with a piece on the ground and a repeat of
 * one copy stepped `along` (the ground's floor to the upper level's floor when it is the step up a level).
 */
function house(upperHeight: number, kind: 'ceiling-light' | 'bed-double', along: (rise: number) => Repeat['along']): HouseDoc {
  const doc = emptyDoc()
  doc.levels = [{ ...doc.levels[0], height: 3 }, { ...doc.levels[0], id: 'upper', height: upperHeight }]
  doc.furniture.L = { ...newFurniture(kind, { x: 0, z: 0 }, 'ground'), id: 'L' }
  doc.repeats.r = { id: 'r', members: [{ kind: 'furniture', id: 'L' }], along: along(levelBase(doc, 'upper')), count: 2 }
  return doc
}

describe('a repeat of a ceiling fixture up a level', () => {
  it('hangs the copy from the ceiling of the upper level it stands on', () => {
    const doc = house(2.6, 'ceiling-light', (rise) => ({ x: 0, y: rise, z: 0 }))
    const view = expandRepeats(doc)
    const copy = view.furniture[virtualId('r', 1, 0, 'L')]
    expect(copy.levelId).toBe('upper')
    expect(copy.base).toBeUndefined()
    expect(furnitureLift(view, copy)).toBeCloseTo(2.6 - 0.08, 9)
    // The upper floor, then the light just under the upper ceiling at 2.6 m above it.
    expect(levelBase(view, copy.levelId) + furnitureLift(view, copy)).toBeCloseTo(levelBase(view, 'upper') + 2.52, 9)
  })

  it('leaves the original where it was', () => {
    const view = expandRepeats(house(2.6, 'ceiling-light', (rise) => ({ x: 0, y: rise, z: 0 })))
    expect(view.furniture.L.levelId).toBe('ground')
    expect(furnitureLift(view, view.furniture.L)).toBeCloseTo(3 - 0.08, 9)
  })

  it('keeps a copy that stands between levels on its own level, as before', () => {
    const view = expandRepeats(house(2.6, 'ceiling-light', () => ({ x: 0, y: 1, z: 0 })))
    const copy = view.furniture[virtualId('r', 1, 0, 'L')]
    expect(copy.levelId).toBe('ground')
    expect(copy.base).toBe(1)
  })

  it('keeps a floor-standing piece on its level with its base, as before', () => {
    const view = expandRepeats(house(2.6, 'bed-double', (rise) => ({ x: 0, y: rise, z: 0 })))
    const copy = view.furniture[virtualId('r', 1, 0, 'L')]
    expect(copy.levelId).toBe('ground')
    expect(copy.base).toBeCloseTo(levelBase(view, 'upper'), 9)
  })
})
