import { describe, expect, it } from 'vitest'
import type { HouseDoc } from '../../core/types'
import { docWith, type Ends } from '../walls/testDocs'
import { dimensionChains, lengthText, outerFaces, type DimensionChain, type DimensionSide } from './dimensions'

/** Walls 0.2 m thick. */
function house(walls: Record<string, Ends>): HouseDoc {
  const doc = docWith(walls)
  for (const wall of Object.values(doc.walls)) wall.thickness = 0.2
  return doc
}

const chainsOf = (doc: HouseDoc) => dimensionChains(outerFaces(doc, 'ground'))
/** The lengths of one chain, as written. */
const lengths = (chains: DimensionChain[], side: DimensionSide, row: 0 | 1) =>
  chains.find((chain) => chain.side === side && chain.row === row)!.segments.map((s) => lengthText(s.length))

describe('dimension chains (SPEC v22 N3)', () => {
  it('a rectangle 10 x 8 m over its outer faces: 10.00 and 8.00 overall, and the same corner to corner', () => {
    // Centre lines 9.8 x 7.8, so the outer faces are 10 x 8.
    const chains = chainsOf(house({ n: [0.1, 0.1, 9.9, 0.1], e: [9.9, 0.1, 9.9, 7.9], s: [9.9, 7.9, 0.1, 7.9], w: [0.1, 7.9, 0.1, 0.1] }))
    expect(chains).toHaveLength(8)
    for (const side of ['north', 'south'] as const) {
      expect(lengths(chains, side, 1)).toEqual(['10.00'])
      expect(lengths(chains, side, 0)).toEqual(['10.00'])
    }
    for (const side of ['west', 'east'] as const) {
      expect(lengths(chains, side, 1)).toEqual(['8.00'])
      expect(lengths(chains, side, 0)).toEqual(['8.00'])
    }
  })

  it('runs outside the outline: the corner chain 0.6 m out, the overall one 1.2 m out', () => {
    const chains = chainsOf(house({ n: [0.1, 0.1, 9.9, 0.1], e: [9.9, 0.1, 9.9, 7.9], s: [9.9, 7.9, 0.1, 7.9], w: [0.1, 7.9, 0.1, 0.1] }))
    const north = chains.filter((chain) => chain.side === 'north')
    expect(north[0].segments[0].a.z).toBeCloseTo(-0.6, 9)
    expect(north[1].segments[0].a.z).toBeCloseTo(-1.2, 9)
    const east = chains.filter((chain) => chain.side === 'east')
    expect(east[0].segments[0].a.x).toBeCloseTo(10.6, 9)
    expect(east[1].segments[0].a.x).toBeCloseTo(11.2, 9)
  })

  it('an L-shaped plan has the extra corner on its two stepped sides, and none from an inner wall', () => {
    // Centre lines (0,0) (10,0) (10,4) (6,4) (6,8) (0,8); outer faces 0.1 m out. A partition at x = 3 adds nothing.
    const chains = chainsOf(
      house({ a: [0, 0, 10, 0], b: [10, 0, 10, 4], c: [10, 4, 6, 4], d: [6, 4, 6, 8], e: [6, 8, 0, 8], f: [0, 8, 0, 0], p: [3, 0, 3, 8] }),
    )
    expect(lengths(chains, 'north', 1)).toEqual(['10.20'])
    expect(lengths(chains, 'north', 0)).toEqual(['10.20'])
    expect(lengths(chains, 'west', 0)).toEqual(['8.20'])
    expect(lengths(chains, 'south', 1)).toEqual(['10.20'])
    expect(lengths(chains, 'south', 0)).toEqual(['6.20', '4.00'])
    expect(lengths(chains, 'east', 1)).toEqual(['8.20'])
    expect(lengths(chains, 'east', 0)).toEqual(['4.20', '4.00'])
  })

  it('has none for walls that close no room', () => {
    expect(chainsOf(house({ a: [0, 0, 5, 0], b: [5, 0, 5, 5] }))).toEqual([])
  })

  it('writes a length in metres to two decimals', () => {
    expect(lengthText(4.849)).toBe('4.85')
    expect(lengthText(10)).toBe('10.00')
  })
})
