import { describe, expect, it } from 'vitest'
import type { Vec2 } from '../../core/types'
import { onFirstNode, sameSpot } from './draft'

const at = (x: number, z: number): Vec2 => ({ x, z })

describe('onFirstNode', () => {
  it('is true for a click on the first node even with only two nodes, so it is ignored', () => {
    expect(onFirstNode([at(0, 0), at(4, 0)], at(0.1, 0))).toBe(true)
  })

  it('is false for an empty outline', () => {
    expect(onFirstNode([], at(0, 0))).toBe(false)
  })
})

describe('sameSpot', () => {
  it('matches equal points and nothing else', () => {
    expect(sameSpot(at(1, 2), at(1, 2))).toBe(true)
    expect(sameSpot(at(1, 2), at(1.5, 2))).toBe(false)
  })
})
