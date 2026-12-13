import { describe, expect, it } from 'vitest'
import { PANE_MIN_WIDTH } from '../../core/constants'
import { referenceHouses } from '../../dev/referenceHouses'
import { dormerWindowSize } from '../roofs/dormers'
import { paneLimits, panesShown } from './panesShown'

describe('panesShown', () => {
  it('cuts a wide grid to what fits a narrow window', () => {
    expect(panesShown({ width: 0.3, height: 1, panes: { across: 12, down: 1 } }).across).toBe(4)
  })

  it('keeps a grid that fits', () => {
    expect(panesShown({ width: 0.3, height: 1, panes: { across: 4, down: 1 } }).across).toBe(4)
    expect(panesShown({ width: 3, height: 2, panes: { across: 12, down: 6 } })).toEqual({ across: 12, down: 6 })
  })

  it('caps the height the same way', () => {
    expect(panesShown({ width: 3, height: 0.3, panes: { across: 1, down: 6 } }).down).toBe(4)
  })

  it('never draws fewer than one pane', () => {
    expect(panesShown({ width: 0.07, height: 0.07, panes: { across: 12, down: 6 } })).toEqual({ across: 1, down: 1 })
    expect(panesShown({ width: 0, height: 0, panes: { across: 12, down: 6 } })).toEqual({ across: 1, down: 1 })
  })

  it('counts a pane of exactly PANE_MIN_WIDTH as fitting, whatever the float division gives', () => {
    expect(panesShown({ width: 3 * PANE_MIN_WIDTH, height: 1, panes: { across: 12, down: 1 } }).across).toBe(3)
  })

  it('leaves every opening and dormer window of every reference house as stored', () => {
    for (const [name, doc] of Object.entries(referenceHouses())) {
      for (const opening of Object.values(doc.openings)) {
        expect(panesShown(opening), name).toEqual(opening.panes)
      }
      for (const roof of Object.values(doc.roofs)) {
        for (const dormer of roof.dormers ?? []) {
          expect(panesShown({ ...dormerWindowSize(dormer), panes: dormer.panes }), name).toEqual(dormer.panes)
        }
      }
    }
  })
})

describe('paneLimits', () => {
  it('offers what fits, and never more than the save allows', () => {
    expect(paneLimits({ width: 0.3, height: 1.6 })).toEqual({ across: 4, down: 6 })
    expect(paneLimits({ width: 3, height: 3 })).toEqual({ across: 12, down: 6 })
  })
})
