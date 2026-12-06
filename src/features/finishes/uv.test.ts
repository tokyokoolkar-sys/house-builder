import { BoxGeometry, BufferGeometry, Float32BufferAttribute } from 'three'
import { describe, expect, it } from 'vitest'
import { metricUVs, roundUVs, uprightFaceUVs } from './uv'

describe('uprightFaceUVs', () => {
  // Two triangles of a wall standing along x at z = 1, from y = 0 to 2 (facing +z), and one flat floor triangle.
  const geometry = () => {
    const built = new BufferGeometry()
    built.setAttribute(
      'position',
      new Float32BufferAttribute([3, 0, 1, 5, 0, 1, 5, 2, 1, 3, 0, 1, 5, 2, 1, 3, 2, 1, 0, 0, 0, 0, 0, 1, 1, 0, 0], 3),
    )
    built.setAttribute('uv', new Float32BufferAttribute(new Array(18).fill(0.5), 2))
    return built
  }

  it('lays a wall face in metres, along it and up', () => {
    const built = uprightFaceUVs(geometry())
    const uv = built.getAttribute('uv')
    const along = [0, 1, 2].map((i) => uv.getX(i))
    // Two metres along x, in either direction; up is y.
    expect(Math.abs(along[1] - along[0])).toBeCloseTo(2)
    expect([0, 1, 2].map((i) => uv.getY(i))).toEqual([0, 0, 2])
  })

  it('leaves a top or underside alone', () => {
    const uv = uprightFaceUVs(geometry()).getAttribute('uv')
    expect([uv.getX(6), uv.getY(6)]).toEqual([0.5, 0.5])
  })

  it('continues the pattern from one face to the next along a straight run', () => {
    const uv = uprightFaceUVs(geometry()).getAttribute('uv')
    // The shared corner (3, 0, 1) has one coordinate in both triangles.
    expect(uv.getX(0)).toBe(uv.getX(3))
    expect(uv.getX(2)).toBe(uv.getX(4))
  })

  it('adds coordinates to a geometry that had none, and can be run again', () => {
    const bare = geometry()
    bare.deleteAttribute('uv')
    const once = uprightFaceUVs(bare).getAttribute('uv').array.slice()
    expect(Array.from(uprightFaceUVs(bare).getAttribute('uv').array)).toEqual(Array.from(once))
  })

  it('works on one material group only', () => {
    const built = geometry()
    built.addGroup(0, 3, 0)
    built.addGroup(3, 6, 1)
    uprightFaceUVs(built, 1)
    const uv = built.getAttribute('uv')
    expect(uv.getX(0)).toBe(0.5)
    expect(uv.getY(5)).toBe(2)
  })
})

describe('metricUVs', () => {
  it('maps each face of a box in metres, the longer side along u', () => {
    const uv = metricUVs(new BoxGeometry(0.9, 2.1, 0.04)).getAttribute('uv')
    let widest = 0
    for (let i = 0; i < uv.count; i++) widest = Math.max(widest, uv.getX(i) - -uv.getX(i))
    // The long faces span 2.1 m in u (and 0.9 m in v), not the 0..1 of a plain box.
    expect(widest).toBeGreaterThan(2)
  })
})

describe('roundUVs', () => {
  it('stretches 0..1 to girth and height', () => {
    const uv = roundUVs(new BoxGeometry(1, 1, 1), 0.4, 2).getAttribute('uv')
    expect(Math.max(...Array.from({ length: uv.count }, (_, i) => uv.getX(i)))).toBeCloseTo(Math.PI * 0.4)
    expect(Math.max(...Array.from({ length: uv.count }, (_, i) => uv.getY(i)))).toBeCloseTo(2)
  })
})
