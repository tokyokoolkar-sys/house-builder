import { describe, expect, it } from 'vitest'
import { neighbourBox, streetContext, type Neighbour } from '../site/street'
import { bandGeometry, gableRise, groundAround, GABLE_PITCH, neighbourGeometry, roadGeometry } from './streetGeometry'

const flat: Neighbour = { cx: 20, cz: -30, w: 12, d: 8, turn: 0, storeys: 1, roof: 'flat', height: 3 }
const gable: Neighbour = { cx: -25, cz: 4, w: 10, d: 7, turn: 90, storeys: 2, roof: 'gable', height: 6 }

const boundsOf = (geometry: ReturnType<typeof neighbourGeometry>) => {
  geometry.computeBoundingBox()
  return geometry.boundingBox!
}

describe('neighbourGeometry', () => {
  it('draws a flat box as 12 triangles and a gable as 10 for its box plus 4 for its roof', () => {
    // flat: 6 faces x 2 triangles; gable: the box without its top (10) and two slopes (2 each) and two ends (1 each)
    expect(neighbourGeometry([flat]).getAttribute('position').count).toBe(36)
    expect(neighbourGeometry([gable]).getAttribute('position').count).toBe(48)
    expect(neighbourGeometry([flat, gable]).getAttribute('position').count).toBe(84)
  })

  it("fits each house's footprint and height", () => {
    for (const n of [flat, gable]) {
      const box = boundsOf(neighbourGeometry([n]))
      const plan = neighbourBox(n)
      expect(box.min.x).toBeCloseTo(plan.minX, 5)
      expect(box.max.x).toBeCloseTo(plan.maxX, 5)
      expect(box.min.z).toBeCloseTo(plan.minZ, 5)
      expect(box.max.z).toBeCloseTo(plan.maxZ, 5)
      expect(box.min.y).toBe(0)
      expect(box.max.y).toBeCloseTo(n.height + gableRise(n), 5)
    }
  })

  it('pitches a gable at 35 degrees across its depth, the ridge along its frontage', () => {
    expect(gableRise(gable)).toBeCloseTo(3.5 * Math.tan((GABLE_PITCH * Math.PI) / 180), 9)
    expect(gableRise(flat)).toBe(0)
    // turn 90: w along z, so the ridge runs along z at the house's middle x
    const positions = neighbourGeometry([gable]).getAttribute('position')
    const ridge = gable.height + gableRise(gable)
    const top: number[][] = []
    for (let i = 0; i < positions.count; i++) {
      if (Math.abs(positions.getY(i) - ridge) < 1e-5) top.push([positions.getX(i), positions.getZ(i)])
    }
    expect(top.length).toBeGreaterThan(0)
    for (const [x] of top) expect(x).toBeCloseTo(gable.cx, 5)
    expect(Math.min(...top.map(([, z]) => z))).toBeCloseTo(gable.cz - gable.w / 2, 5)
  })

  it('winds every face outward', () => {
    const geometry = neighbourGeometry([flat, gable])
    const position = geometry.getAttribute('position')
    const normal = geometry.getAttribute('normal')
    for (let i = 0; i < position.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => [position.getX(i + k), position.getY(i + k), position.getZ(i + k)])
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
      const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
      const dot = cross[0] * normal.getX(i) + cross[1] * normal.getY(i) + cross[2] * normal.getZ(i)
      expect(dot).toBeGreaterThan(0)
    }
  })

  it('draws a whole street in one geometry', () => {
    const street = streetContext({ w: 24, d: 24 }, { streets: ['top', 'right'], seed: 42, wind: 0 })
    expect(street.neighbours.length).toBeGreaterThan(3)
    const count = street.neighbours.reduce((sum, n) => sum + (n.roof === 'gable' ? 48 : 36), 0)
    expect(neighbourGeometry(street.neighbours).getAttribute('position').count).toBe(count)
  })
})

describe('roadGeometry', () => {
  it('lays a 6 m carriageway between two 1 m pavements, a hair over the ground', () => {
    const street = streetContext({ w: 20, d: 16 }, { streets: ['top'], seed: 1, wind: 0 })
    const { carriage, pavement } = roadGeometry(street.roads)
    carriage.computeBoundingBox()
    pavement.computeBoundingBox()
    // top road: its near edge on the lot edge (z = -8), 8 m out
    expect(carriage.boundingBox!.min.z).toBeCloseTo(-15, 9)
    expect(carriage.boundingBox!.max.z).toBeCloseTo(-9, 9)
    expect(pavement.boundingBox!.min.z).toBeCloseTo(-16, 9)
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
