import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../core/types'
import { floorKey } from './floorGeometry'

const at = (x: number, z: number): Vec2 => ({ x, z })

describe('floorKey', () => {
  it('is the same for a new array holding the same coordinates', () => {
    const outline = [at(0, 0), at(4, 0), at(4, 3)]
    const copy = outline.map((node) => ({ ...node }))
    expect(floorKey(copy)).toBe(floorKey(outline))
  })

  it('changes when any one coordinate changes', () => {
    const outline = [at(0, 0), at(4, 0), at(4, 3)]
    const key = floorKey(outline)
    expect(floorKey([at(0.5, 0), at(4, 0), at(4, 3)])).not.toBe(key)
    expect(floorKey([at(0, 0), at(4, 0.25), at(4, 3)])).not.toBe(key)
    expect(floorKey([at(0, 0), at(4, 0), at(4, 3.001)])).not.toBe(key)
  })

  it('changes when a node is added', () => {
    expect(floorKey([at(0, 0), at(4, 0), at(4, 3), at(0, 3)])).not.toBe(floorKey([at(0, 0), at(4, 0), at(4, 3)]))
  })
})
