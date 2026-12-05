import { describe, expect, it } from 'vitest'
import { isSimplePolygon } from '../../core/geometry'
import type { Vec2 } from '../../core/types'
import { offsetPolygon } from './geometry'

const at = (x: number, z: number): Vec2 => ({ x, z })

describe('offsetPolygon at concave corners', () => {
  it('keeps an outline with a reflex corner simple after offsetting', () => {
    const notched = [at(0, 0), at(4, 0), at(4, 4), at(2, 0.5), at(0, 4)]
    expect(isSimplePolygon(notched)).toBe(true)
    expect(isSimplePolygon(offsetPolygon(notched, 0.3))).toBe(true)
  })
})
