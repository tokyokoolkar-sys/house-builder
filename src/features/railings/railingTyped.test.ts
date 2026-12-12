import { describe, expect, it } from 'vitest'
import { pointAlong, shortenToLot } from '../sizes/typedSize'
import { LOT_DEFAULT } from '../../core/constants'

const LOT_HALF = LOT_DEFAULT / 2

const LOT24 = { lot: { w: LOT_DEFAULT, d: LOT_DEFAULT } }

/** The railing tool's typed length: the next point `length` from the last, along the cursor's direction, kept on the lot. */
const typedPoint = (last: { x: number; z: number }, cursor: { x: number; z: number }, length: number) =>
  shortenToLot(LOT24, last, pointAlong(last, cursor, length))

describe('railing tool: a typed length (SPEC v15 rule 14)', () => {
  it('puts the next point the typed length from the last, towards the cursor', () => {
    const at = typedPoint({ x: 0, z: 0 }, { x: 0, z: 5 }, 2)
    expect(at.x).toBeCloseTo(0, 9)
    expect(at.z).toBeCloseTo(2, 9)
  })

  it('a length past the lot is shortened to its edge, along the same line', () => {
    const at = typedPoint({ x: 0, z: 0 }, { x: 1, z: 0 }, 100)
    expect(at.z).toBeCloseTo(0, 9)
    expect(at.x).toBeCloseTo(LOT_HALF, 9)
  })
})
