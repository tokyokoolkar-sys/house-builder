// The phase 4 sweep turned off the axes (lowerRoofSweep.cases.ts): the same checks, within the grid's rounding there.
import { describe, expect, it } from 'vitest'
import type { RoofStyle } from '../../core/types'
import { CASES, CORNERS, house, slopes, sweep, withoutUpstairs, type Upper } from './lowerRoofSweep.cases'

describe('a low roof stops at a taller wall, turned off the axes (the phase 4 sweep)', () => {
  sweep(CASES.filter(([, c]) => c.angle !== 0))

  // The clipper once lost its way on crossings a hair off the plan's origin, and the roof was drawn uncut.
  it('cuts the roof at every angle, at the plan origin', () => {
    const uncut: string[] = []
    for (const corner of CORNERS)
      for (const upper of ['joined', 'free', 'runs on'] as Upper[]) {
        if (corner.turnsOut && upper === 'runs on') continue
        for (const style of ['hip', 'mansard'] as RoofStyle[])
          for (let degrees = 1; degrees < 90; degrees += 4) {
            const doc = house(corner, upper, style, {}, 0.3, 0, (degrees * Math.PI) / 180)
            const bare = withoutUpstairs(doc)
            const [cut, plain] = [slopes(doc), slopes(bare)]
            if (JSON.stringify(cut) === JSON.stringify(plain)) uncut.push(`${style} at ${corner.name}, the wall ${upper}, ${degrees}°`)
          }
      }
    expect(uncut).toEqual([])
  })

})
