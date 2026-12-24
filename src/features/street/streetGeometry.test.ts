import { describe, expect, it } from 'vitest'
import { type BufferGeometry, Color, Vector3 } from 'three'
import type { StreetSide } from '../../core/types'
import { boxesNear, KERB_WIDTH, roadBox, streetContext } from '../site/street'
import {
  bandGeometry,
  blocksOf,
  CONCRETE_COLOUR,
  DRIVE_LIFT,
  groundAround,
  KERB_HEIGHT,
  KERB_RADIUS,
  streetSurfaces,
  VERGE,
} from './streetGeometry'

/** the area of a geometry's triangles facing up (|normal.y| > 0.99, normal up), and the heights they lie at */
function upArea(geometry: BufferGeometry): { area: number; ys: Set<number> } {
  const p = geometry.getAttribute('position')
  const n = geometry.getAttribute('normal')
  let area = 0
  const ys = new Set<number>()
  for (let i = 0; i < p.count; i += 3) {
    if (n.getY(i) < 0.99) continue
    const a = new Vector3().fromBufferAttribute(p, i)
    const b = new Vector3().fromBufferAttribute(p, i + 1)
    const c = new Vector3().fromBufferAttribute(p, i + 2)
    area += new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a)).length() / 2
    ys.add(Math.round(a.y * 1e4) / 1e4)
  }
  return { area, ys }
}

const CHOICES: StreetSide[][] = [['top'], ['right'], ['top', 'right'], ['bottom', 'left'], ['top', 'bottom'], ['left', 'right']]

describe('the blocks of land (SPEC v45 C2)', () => {
  it('one street gives two blocks, a corner four, a through lot three; a block edge inside the extent is a kerb', () => {
    const count = (streets: StreetSide[]) => blocksOf(streetContext({ w: 24, d: 24 }, { streets, seed: 1, wind: 0 })).length
    expect(count(['top'])).toBe(2)
    expect(count(['top', 'right'])).toBe(4)
    expect(count(['top', 'bottom'])).toBe(3)
    const street = streetContext({ w: 24, d: 24 }, { streets: ['top'], seed: 1, wind: 0 })
    const [across, ours] = blocksOf(street)
    expect(across.kerbs).toEqual({ minX: false, maxX: false, minZ: false, maxZ: true })
    expect(ours.kerbs).toEqual({ minX: false, maxX: false, minZ: true, maxZ: false })
    // the carriageway lies between them: the reserve (z -22..-12) less 2 m each side
    expect(across.maxZ).toBeCloseTo(-20, 9)
    expect(ours.minZ).toBeCloseTo(-14, 9)
  })
})

describe('the street surfaces (SPEC v45 C1..C3)', () => {
  it('cover the extent less our lot exactly once: carriageway, kerb tops, sidewalks and grass', () => {
    for (const lot of [{ w: 10, d: 10 }, { w: 24, d: 24 }, { w: 60, d: 30 }]) {
      for (const streets of CHOICES) {
        const street = streetContext(lot, { streets, seed: 4, wind: 0 })
        const s = streetSurfaces(lot, street)
        const grass = s.grass.reduce((sum, g) => sum + (g.maxX - g.minX) * (g.maxZ - g.minZ), 0)
        const total = upArea(s.carriage).area + upArea(s.sidewalk).area + upArea(s.kerb).area + grass + lot.w * lot.d
        const { extent } = street
        expect(total).toBeCloseTo((extent.maxX - extent.minX) * (extent.maxZ - extent.minZ), 4)
      }
    }
  })

  it('lay the carriageway 0.15 m down, the sidewalks and kerb tops at the ground, the driveways 5 mm over it', () => {
    const lot = { w: 24, d: 24 }
    const s = streetSurfaces(lot, streetContext(lot, { streets: ['top', 'right'], seed: 4, wind: 0 }))
    expect([...upArea(s.carriage).ys]).toEqual([-KERB_HEIGHT])
    expect([...upArea(s.sidewalk).ys]).toEqual([0])
    expect([...upArea(s.kerb).ys]).toEqual([0])
    expect([...upArea(s.driveways).ys]).toEqual([DRIVE_LIFT])
    // the kerb's faces stand from the carriageway to the ground, level
    const p = s.kerb.getAttribute('position')
    const n = s.kerb.getAttribute('normal')
    let faces = 0
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(n.getY(i)) > 1e-6) continue
      faces++
      expect([-KERB_HEIGHT, 0].some((y) => Math.abs(p.getY(i) - y) < 1e-6)).toBe(true)
    }
    expect(faces).toBeGreaterThan(0)
  })

  it('closes the paving against the sidewalk, so no grass shows under its edge', () => {
    const lot = { w: 24, d: 24 }
    for (const style of ['dutch', 'japanese'] as const) {
      const street = streetContext(lot, { streets: ['top', 'right'], seed: 4, wind: 0, style })
      const { driveways } = streetSurfaces(lot, street)
      const [p, n] = [driveways.getAttribute('position'), driveways.getAttribute('normal')]
      let long = 0
      for (let i = 0; i < p.count; i += 6) {
        if (Math.abs(n.getY(i)) > 1e-6) continue
        const at = [0, 1, 2, 3, 4, 5].map((k) => new Vector3().fromBufferAttribute(p, i + k))
        const [x, z] = [at.map((v) => v.x), at.map((v) => v.z)].map((v) => Math.max(...v) - Math.min(...v))
        long += Math.max(x, z)
        // it faces the road it lies on
        const front = at.reduce((sum, v) => sum.add(v), new Vector3()).divideScalar(6).add(new Vector3(n.getX(i), 0, n.getZ(i)).multiplyScalar(0.1))
        expect(street.roads.some((r) => boxesNear(roadBox(r), { minX: front.x, maxX: front.x, minZ: front.z, maxZ: front.z }, 0))).toBe(true)
      }
      const paved = street.lots.reduce((sum, { w }) => sum + w, 0)
      expect(long).toBeGreaterThanOrEqual(paved - 1e-3)
    }
  })

  it('leaves the kerb and the driveways plain concrete, one colour throughout, junction arcs included', () => {
    const concrete = new Color(CONCRETE_COLOUR)
    for (const streets of [['top'], ['top', 'right']] as StreetSide[][]) {
      const lot = { w: 24, d: 24 }
      const s = streetSurfaces(lot, streetContext(lot, { streets, seed: 4, wind: 0 }))
      for (const geometry of [s.kerb, s.driveways]) {
        const c = geometry.getAttribute('color')
        expect(c.count).toBe(geometry.getAttribute('position').count)
        for (let i = 0; i < c.count; i++) {
          expect(c.getX(i)).toBeCloseTo(concrete.r, 6)
          expect(c.getY(i)).toBeCloseTo(concrete.g, 6)
          expect(c.getZ(i)).toBeCloseTo(concrete.b, 6)
        }
      }
    }
  })

  it('runs the kerb map\'s u on unbroken round every junction arc: shared kerb corners share their u', () => {
    for (const lot of [{ w: 24, d: 24 }, { w: 13.7, d: 31.9 }, { w: 60, d: 10 }]) {
      for (const streets of [['top', 'right'], ['right', 'bottom'], ['bottom', 'left'], ['left', 'top']] as StreetSide[][]) {
        const s = streetSurfaces(lot, streetContext(lot, { streets, seed: 1, wind: 0 }))
        const p = s.kerb.getAttribute('position')
        const uv = s.kerb.getAttribute('uv')
        // the top's outer (road) edge: y 0, on the kerb's face line; every vertex there keyed by place, with its u
        const seen = new Map<string, number>()
        let joints = 0
        for (let i = 0; i < p.count; i++) {
          const key = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`
          const u = uv.getX(i)
          const before = seen.get(key)
          if (before === undefined) seen.set(key, u)
          else {
            joints++
            expect(Math.abs(before - u), `${lot.w}x${lot.d} ${streets} at ${key}`).toBeLessThan(1e-4)
          }
        }
        expect(joints).toBeGreaterThan(0)
      }
    }
  })

  it('rounds a junction corner on the kerb radius, leaving at least 1 m of sidewalk at our lot corner', () => {
    // the kerb's back at R - 0.15 from the arc's centre; our lot's corner (R - 2) * sqrt 2 from it
    expect(KERB_RADIUS - KERB_WIDTH - (KERB_RADIUS - VERGE) * Math.SQRT2).toBeGreaterThanOrEqual(1)
    const lot = { w: 24, d: 24 }
    const s = streetSurfaces(lot, streetContext(lot, { streets: ['top', 'right'], seed: 4, wind: 0 }))
    // every sidewalk corner lies on or outside our lot
    const p = s.sidewalk.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const inside = Math.abs(p.getX(i)) < 12 - 1e-6 && Math.abs(p.getZ(i)) < 12 - 1e-6
      expect(inside).toBe(false)
    }
    // the kerb reaches no closer to our lot's corner (12, -12) than the arc allows
    const k = s.kerb.getAttribute('position')
    let nearest = Infinity
    for (let i = 0; i < k.count; i++) nearest = Math.min(nearest, Math.hypot(k.getX(i) - 12, k.getZ(i) + 12))
    expect(nearest).toBeGreaterThan(1 - 1e-6)
  })

  it('faces the carriageway, sidewalks and driveways up, uvs in metres', () => {
    const lot = { w: 24, d: 24 }
    const s = streetSurfaces(lot, streetContext(lot, { streets: ['top', 'right'], seed: 4, wind: 0 }))
    for (const g of [s.carriage, s.sidewalk, s.driveways]) {
      const n = g.getAttribute('normal')
      // but a driveway's edge along the sidewalk, which is level
      for (let i = 0; i < n.count; i++) if (g !== s.driveways || n.getY(i) !== 0) expect(n.getY(i)).toBeCloseTo(1, 9)
      expect(g.getAttribute('uv').count).toBe(g.getAttribute('position').count)
    }
    // the carriageway's uv is its plan position
    const p = s.carriage.getAttribute('position')
    const uv = s.carriage.getAttribute('uv')
    expect(uv.getX(0)).toBeCloseTo(p.getX(0), 5)
    expect(uv.getY(0)).toBeCloseTo(p.getZ(0), 5)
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

  it('over a street, the top band starts its boxes lower with no lids; the grass and the skirts close it', () => {
    const pieces = groundAround({ w: 20, d: 16 }, { minX: -44, maxX: 44, minZ: -42, maxZ: 42 })
    const grass = [{ minX: -44, maxX: 44, minZ: -42, maxZ: -20 }]
    const skirts = [{ x0: -44, z0: -42, x1: 44, z1: -42, out: [0, -1] as [number, number] }]
    const band = bandGeometry(pieces, 0, -0.22, [1 / 6, 1 / 6], 4, { boxTop: -0.15, grass, skirts })
    const { area, ys } = upArea(band)
    expect([...ys]).toEqual([0])
    expect(area).toBeCloseTo(88 * 22, 6)
    // 4 boxes of 5 faces, the grass (2 triangles), the skirt (2 triangles)
    expect(band.getAttribute('position').count).toBe(4 * 30 + 6 + 6)
    band.computeBoundingBox()
    expect(band.boundingBox!.max.y).toBe(0)
    // the skirt faces out (-z)
    const n = band.getAttribute('normal')
    const p = band.getAttribute('position')
    const last = p.count - 1
    expect(n.getZ(last)).toBeCloseTo(-1, 9)
    expect(p.getZ(last)).toBeCloseTo(-42, 9)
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
