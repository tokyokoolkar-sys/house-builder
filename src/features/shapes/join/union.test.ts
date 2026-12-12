import { BoxGeometry, BufferGeometry, Float32BufferAttribute } from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { cutGeometry, loadManifold, solidInfo, unionGeometry } from '../../../core/csg'
import { displayGeometry } from './solidDraw'

beforeAll(async () => {
  await loadManifold()
})

const box = (x: number, y: number, z: number, at: [number, number, number]) => new BoxGeometry(x, y, z).translate(...at)

describe('unionGeometry (SPEC v16 rule 17)', () => {
  it('unions two overlapping boxes to their true volume', () => {
    // Two 2 m cubes whose centres are 1 m apart share a 1 m × 2 m × 2 m slab: 8 + 8 − 4 = 12 m³.
    const union = unionGeometry([box(2, 2, 2, [0, 0, 0]), box(2, 2, 2, [1, 0, 0])])
    if (union instanceof Error) throw union
    const info = solidInfo(union)
    if (info instanceof Error) throw info
    expect(Math.abs(info.volume - 12) / 12).toBeLessThan(0.001)
    expect(info.genus).toBe(0)
    union.dispose()
  })

  it('lets a cut box carve the union it is cut through', () => {
    const union = unionGeometry([box(2, 2, 2, [0, 0, 0]), box(2, 2, 2, [1, 0, 0])])
    if (union instanceof Error) throw union
    // A 0.5 m slab through the middle of both cubes takes out its 0.5 m × 2 m × 2 m share of the union.
    const carved = cutGeometry(union, [box(0.5, 4, 4, [0, 0, 0])])
    if (carved instanceof Error) throw carved
    const info = solidInfo(carved)
    if (info instanceof Error) throw info
    expect(Math.abs(info.volume - 10) / 10).toBeLessThan(0.001)
    expect(displayGeometry(carved).getAttribute('uv')).toBeDefined()
  })

  it('says so, rather than throwing, when a part is no closed solid', () => {
    const open = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3))
    const result = unionGeometry([box(1, 1, 1, [0, 0, 0]), open])
    expect(result).toBeInstanceOf(Error)
  })

  it('refuses nothing to join', () => {
    expect(unionGeometry([])).toBeInstanceOf(Error)
  })
})
