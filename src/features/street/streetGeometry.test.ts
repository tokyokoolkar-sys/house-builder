import { describe, expect, it } from 'vitest'
import { streetContext } from '../site/street'
import { bandGeometry, groundAround, roadGeometry } from './streetGeometry'

describe('roadGeometry', () => {
  it('lays a 6 m carriageway between two 2 m pavements (kerb and sidewalk), a hair over the ground', () => {
    const street = streetContext({ w: 20, d: 16 }, { streets: ['top'], seed: 1, wind: 0 })
    const { carriage, pavement } = roadGeometry(street.roads)
    carriage.computeBoundingBox()
    pavement.computeBoundingBox()
    // top road: its near edge on the lot edge (z = -8), 10 m out
    expect(carriage.boundingBox!.min.z).toBeCloseTo(-16, 9)
    expect(carriage.boundingBox!.max.z).toBeCloseTo(-10, 9)
    expect(pavement.boundingBox!.min.z).toBeCloseTo(-18, 9)
    expect(pavement.boundingBox!.max.z).toBeCloseTo(-8, 9)
    expect(carriage.boundingBox!.min.x).toBeCloseTo(street.extent.minX, 9)
    expect(carriage.boundingBox!.min.y).toBeCloseTo(0.007, 9)
    expect(pavement.boundingBox!.max.y).toBeCloseTo(0.005, 9)
    expect(carriage.getAttribute('position').count).toBe(6)
    expect(pavement.getAttribute('position').count).toBe(12)
    for (const g of [carriage, pavement]) expect(g.getAttribute('normal').getY(0)).toBe(1)
  })
})

describe('the ground round the lot', () => {
  it('covers the extent less the lot in four pieces', () => {
    const lot = { w: 20, d: 16 }
    const extent = { minX: -44, maxX: 44, minZ: -42, maxZ: 42 }
    const pieces = groundAround(lot, extent)
    expect(pieces).toHaveLength(4)
    const area = pieces.reduce((sum, b) => sum + (b.maxX - b.minX) * (b.maxZ - b.minZ), 0)
    expect(area).toBeCloseTo(88 * 84 - 20 * 16, 9)
    // none reaches into the lot
    for (const b of pieces) expect(b.maxX <= -10 || b.minX >= 10 || b.maxZ <= -8 || b.minZ >= 8).toBe(true)
  })

  it('draws a band as one box per piece, its top at the ground', () => {
    const pieces = groundAround({ w: 20, d: 16 }, { minX: -44, maxX: 44, minZ: -42, maxZ: 42 })
    const band = bandGeometry(pieces, 0, -0.22, [1 / 6, 1 / 6], 4)
    expect(band.getAttribute('position').count).toBe(4 * 36)
    band.computeBoundingBox()
    expect(band.boundingBox!.max.y).toBe(0)
    expect(band.boundingBox!.min.y).toBeCloseTo(-0.22, 6)
  })
})
