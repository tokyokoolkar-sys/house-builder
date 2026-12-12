import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import { setLotSize, stepLotSide } from './lotEdit'

const house = () => useHouse.getState()

beforeEach(() => house().load(emptyDoc()))

describe('the Lot card (SPEC v19 rules 4 and 9)', () => {
  it('sets the lot in one undo step, "Lot size"', () => {
    setLotSize({ w: 40 })
    expect(house().doc.lot).toEqual({ w: 40, d: 24 })
    expect(house().past.at(-1)?.label).toBe('Lot size')
    house().undo()
    expect(house().doc.lot).toEqual({ w: 24, d: 24 })
  })

  it('holds each side in 10..60', () => {
    setLotSize({ w: 100, d: 2 })
    expect(house().doc.lot).toEqual({ w: 60, d: 10 })
  })

  it('never makes the lot smaller than what the tools hold to it', () => {
    const doc = emptyDoc()
    const finish = DEFAULT_FINISH.wall()
    doc.walls.w = { id: 'w', levelId: 'ground', a: { x: -2, z: 0 }, b: { x: 9, z: 0 }, bulge: 0, finish: { left: finish, right: finish } }
    house().load(doc)
    setLotSize({ w: 10, d: 10 })
    expect(house().doc.lot).toEqual({ w: 18, d: 10 })
  })

  it('commits nothing when the lot would not change', () => {
    const steps = house().past.length
    setLotSize({ w: 24 })
    setLotSize({ w: 24, d: 24 })
    expect(house().past.length).toBe(steps)
    setLotSize({ w: 4 })
    setLotSize({ w: 2 })
    expect(house().doc.lot.w).toBe(10)
    expect(house().past.length).toBe(steps + 1)
  })

  it('steps a side by 0.5 m, onto the half metres', () => {
    expect(stepLotSide(24, 1)).toBe(24.5)
    expect(stepLotSide(24, -1)).toBe(23.5)
    expect(stepLotSide(20.3, 1)).toBe(20.5)
    expect(stepLotSide(20.3, -1)).toBe(20)
  })

  it('rounds a typed side to the 0.5 m step, and ignores no number', () => {
    setLotSize({ w: 31.3 })
    expect(house().doc.lot).toEqual({ w: 31.5, d: 24 })
    setLotSize({ w: Number.NaN, d: undefined })
    expect(house().doc.lot).toEqual({ w: 31.5, d: 24 })
  })

  it('takes a doc without a lot as 24 × 24', () => {
    const doc: Record<string, unknown> = { ...emptyDoc() }
    delete doc.lot
    house().load(doc as never)
    setLotSize({ w: 30 })
    expect(house().doc.lot).toEqual({ w: 30, d: 24 })
  })
})
