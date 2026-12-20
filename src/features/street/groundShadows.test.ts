// v45 (SPEC v45 phase E): the neighbours' flat ground shadows, from the street model, our lot and the sun.
import { describe, expect, it } from 'vitest'
import type { MultiPolygon } from 'polygon-clipping'
import { Vector3 } from 'three'
import type { Lot, StreetSide } from '../../core/types'
import { sunToward } from '../../core/sun'
import { sunFade } from '../../scene/sky/sunLight'
import { type Street, type StreetLot, streetContext } from '../site/street'
import { flatShadowGeometry, flatShadows, heldSun, hull, SHADOW_DARKNESS, SHADOW_LIFT, SHADOW_LOWEST, shadowOpacity } from './groundShadows'
import { carriageOutline, KERB_HEIGHT } from './streetGeometry'

const RAD = Math.PI / 180
/** a unit vector toward a sun `elevation` degrees up, from the plan direction (x, z) */
const sunFrom = (x: number, z: number, elevation: number): [number, number, number] => {
  const level = Math.hypot(x, z)
  const c = Math.cos(elevation * RAD)
  return [(x / level) * c, Math.sin(elevation * RAD), (z / level) * c]
}

/** whether a plan point lies in a multipolygon (even-odd over each polygon's rings) */
function inside(point: [number, number], shape: MultiPolygon): boolean {
  return shape.some((polygon) => {
    let hits = 0
    for (const ring of polygon) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [[xi, zi], [xj, zj]] = [ring[i], ring[j]]
        if (zi > point[1] !== zj > point[1] && point[0] < ((xj - xi) * (point[1] - zi)) / (zj - zi) + xi) hits++
      }
    }
    return hits % 2 === 1
  })
}
const bounds = (shape: MultiPolygon) => {
  const points = shape.flat(2)
  return { minX: Math.min(...points.map((p) => p[0])), maxX: Math.max(...points.map((p) => p[0])), minZ: Math.min(...points.map((p) => p[1])), maxZ: Math.max(...points.map((p) => p[1])) }
}

/** A street with the top road only and one lot across it: a 2 x 2 m tower 10 m high, from x -1..1, z -25..-23. */
function towerStreet(lot: Lot): Street {
  const real = streetContext(lot, { streets: ['top'], seed: 1, wind: 0 })
  const tower = {
    facing: 0,
    roomX: 0,
    roomZ: 0,
    house: { parts: [{ type: 'box', min: [-1, 0, -25], max: [1, 10, -23], paint: 'white', kind: 'massing' }] },
  } as unknown as StreetLot
  return { ...real, lots: [tower] }
}

describe('hull and the held sun', () => {
  it('hull keeps the outer points, counter-clockwise in (x, z), no point repeated', () => {
    const ring = hull([
      [0, 0],
      [2, 0],
      [1, 1],
      [2, 2],
      [0, 2],
      [1, 0],
    ])
    expect(ring).toHaveLength(4)
    expect(new Set(ring.map((p) => p.join()))).toEqual(new Set(['0,0', '2,0', '2,2', '0,2']))
    let twice = 0
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length]
      twice += p[0] * q[1] - q[0] * p[1]
    })
    expect(twice).toBeGreaterThan(0)
  })

  it('holds the sun at 3 degrees up at the lowest, keeping its bearing, and leaves a higher sun as it is', () => {
    const low = heldSun(sunFrom(1, 1, 0.5))
    expect(Math.asin(low[1]) / RAD).toBeCloseTo(SHADOW_LOWEST, 9)
    expect(low[0]).toBeCloseTo(low[2], 12)
    expect(Math.hypot(...low)).toBeCloseTo(1, 12)
    const high = sunFrom(-1, 2, 40)
    expect(heldSun(high)).toEqual(high)
  })
})

describe('flatShadows (SPEC v45 E2..E4)', () => {
  const lot = { w: 24, d: 24 }

  it('casts a part along the sun: the tower 10 m high throws its top 10 / tan(e) away', () => {
    // the sun from -z at 59 degrees: the top's edge at z -23 lands at -23 + 10 / tan(e) on the ground
    const e = Math.atan(10 / 6) / RAD
    const { lot: atLot, carriage } = flatShadows(towerStreet(lot), lot, sunFrom(0, -1, e))
    const [road] = carriageOutline(towerStreet(lot))
    const carriageMinZ = Math.min(...road.map((p) => p[1]))
    // at the lot's level: the tower's foot to the carriageway's edge (the rest of it falls on the carriageway)
    expect(bounds(atLot)).toEqual({ minX: -1, maxX: 1, minZ: -25, maxZ: carriageMinZ })
    // on the carriageway, 0.15 m lower: the tip lies 0.15 / tan(e) further from the sun
    const tip = -23 + 10 / Math.tan(e * RAD) + KERB_HEIGHT / Math.tan(e * RAD)
    const b = bounds(carriage)
    expect(b.minZ).toBeCloseTo(carriageMinZ, 9)
    expect(b.maxZ).toBeCloseTo(tip, 9)
    expect([b.minX, b.maxX]).toEqual([-1, 1])
  })

  it('casts nothing on our lot or past the extent, and something on the street, for every street choice and sun', () => {
    const choices: StreetSide[][] = [['top'], ['right', 'bottom'], ['left', 'top'], ['top', 'bottom']]
    for (const size of [{ w: 10, d: 10 }, { w: 24, d: 16 }, { w: 60, d: 60 }]) {
      for (const streets of choices) {
        const street = streetContext(size, { streets, seed: 3, wind: 0 })
        for (const [x, z, e] of [
          [1, 0, 20],
          [-1, 1, 45],
          [0, -1, 2],
          [1, 1, 80],
        ]) {
          const shadows = flatShadows(street, size, sunFrom(x, z, e))
          expect(shadows.lot.length).toBeGreaterThan(0)
          for (const shape of [shadows.lot, shadows.carriage]) {
            if (shape.length === 0) continue
            const b = bounds(shape)
            expect(b.minX).toBeGreaterThanOrEqual(street.extent.minX - 1e-9)
            expect(b.maxX).toBeLessThanOrEqual(street.extent.maxX + 1e-9)
            expect(b.minZ).toBeGreaterThanOrEqual(street.extent.minZ - 1e-9)
            expect(b.maxZ).toBeLessThanOrEqual(street.extent.maxZ + 1e-9)
            for (let i = 0; i <= 10; i++) {
              for (let j = 0; j <= 10; j++) {
                const p: [number, number] = [(-0.5 + i / 10) * (size.w - 0.02), (-0.5 + j / 10) * (size.d - 0.02)]
                expect(inside(p, shape), `${size.w}x${size.d} ${streets} sun ${x},${z},${e} at ${p}`).toBe(false)
              }
            }
          }
        }
      }
    }
  })

  it('puts the carriageway\'s part on the carriageways and the rest off them', () => {
    const street = streetContext(lot, { streets: ['top', 'right'], seed: 5, wind: 0 })
    const shadows = flatShadows(street, lot, sunFrom(-1, -0.4, 18))
    const road: MultiPolygon = carriageOutline(street).map((ring) => [ring])
    const geometry = flatShadowGeometry(shadows)!
    const p = geometry.getAttribute('position')
    let low = 0
    for (let i = 0; i < p.count; i += 3) {
      const y = p.getY(i)
      const c: [number, number] = [(p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3]
      if (Math.abs(y - (-KERB_HEIGHT + SHADOW_LIFT)) < 1e-6) {
        low++
        expect(inside(c, road)).toBe(true)
      } else {
        expect(y).toBeCloseTo(SHADOW_LIFT, 6)
        expect(inside(c, road)).toBe(false)
      }
    }
    expect(low).toBeGreaterThan(0)
  })

  it('darkens once: the mesh covers each place at most once, as much as its shapes, every triangle facing up', () => {
    const street = streetContext({ w: 24, d: 24 }, { streets: ['top', 'right'], seed: 7, wind: 0 })
    const shadows = flatShadows(street, lot, sunFrom(1, 0.3, 9))
    const geometry = flatShadowGeometry(shadows)!
    const p = geometry.getAttribute('position')
    const triangles: [Vector3, Vector3, Vector3][] = []
    let area = 0
    for (let i = 0; i < p.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, i + k))
      const n = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a))
      expect(n.y).toBeGreaterThan(0)
      area += n.length() / 2
      triangles.push([a, b, c])
    }
    const shoelace = (ring: [number, number][]) => ring.reduce((sum, q, i) => (i === 0 ? sum : sum + ring[i - 1][0] * q[1] - q[0] * ring[i - 1][1]), 0) / 2
    const shapeArea = [...shadows.lot, ...shadows.carriage].reduce((sum, polygon) => sum + Math.abs(shoelace(polygon[0])) - polygon.slice(1).reduce((h, ring) => h + Math.abs(shoelace(ring)), 0), 0)
    // float32 positions: equal to a square centimetre on some thousands of square metres
    expect(area).toBeCloseTo(shapeArea, 3)
    // sample points: none under two triangles of one level
    const covers = (t: [Vector3, Vector3, Vector3], x: number, z: number) => {
      const s = (a: Vector3, b: Vector3) => (b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x)
      const [d1, d2, d3] = [s(t[0], t[1]), s(t[1], t[2]), s(t[2], t[0])]
      return (d1 > 1e-9 && d2 > 1e-9 && d3 > 1e-9) || (d1 < -1e-9 && d2 < -1e-9 && d3 < -1e-9)
    }
    for (let x = -46; x <= 46; x += 1.37) {
      for (let z = -46; z <= 46; z += 1.37) {
        for (const y of [SHADOW_LIFT, -KERB_HEIGHT + SHADOW_LIFT]) {
          expect(triangles.filter((t) => Math.abs(t[0].y - y) < 1e-6 && covers(t, x, z)).length).toBeLessThanOrEqual(1)
        }
      }
    }
  })

  it('casts for suns lined up with the walls, a rounding error off or exact, every triangle facing up (the review\'s throw)', () => {
    // polygon-clipping threw on one of these in eight before the plan points were snapped to a grid; the last-resort
    // catch gives no shapes, so a shadow on every one says it was never reached
    const choices: StreetSide[][] = [['top'], ['top', 'right'], ['top', 'bottom']]
    for (const size of [{ w: 24, d: 24 }, { w: 13.37, d: 41.1 }]) {
      for (const streets of choices) {
        const street = streetContext(size, { streets, seed: 3, wind: 0 })
        for (const bearing of [0, 90, 180, 270]) {
          for (const e of [3, 30]) {
            for (const tiny of [0, 1e-16, -1e-12, 1e-9]) {
              const a = bearing * RAD + tiny
              const shadows = flatShadows(street, size, sunFrom(Math.sin(a), Math.cos(a), e))
              expect(shadows.lot.length, `${size.w}x${size.d} ${streets} bearing ${bearing}+${tiny} at ${e}`).toBeGreaterThan(0)
              const p = flatShadowGeometry(shadows)!.getAttribute('position')
              for (let i = 0; i < p.count; i += 3) {
                const [a0, b0, c0] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, i + k))
                expect(new Vector3().subVectors(b0, a0).cross(new Vector3().subVectors(c0, a0)).y).toBeGreaterThan(0)
              }
            }
          }
        }
      }
    }
  })

  it('casts on a winter morning whose union fails on the finest grid (found by a sweep of 67,200 real suns)', () => {
    const size = { w: 24, d: 24 }
    const street = streetContext(size, { streets: ['top'], seed: 3, wind: 0, style: 'japanese' })
    const { toSun } = sunToward(355, 9, 35, 270)
    expect(flatShadows(street, size, toSun).lot.length).toBeGreaterThan(0)
  })

  it('gives no mesh for no shapes, and nothing for a street with no houses', () => {
    expect(flatShadowGeometry({ lot: [], carriage: [] })).toBeNull()
    const street = { ...streetContext(lot, { streets: ['top'], seed: 1, wind: 0 }), lots: [] }
    expect(flatShadows(street, lot, sunFrom(1, 0, 30))).toEqual({ lot: [], carriage: [] })
  })
})

describe('shadowOpacity (SPEC v45 E5)', () => {
  it('is none with the sun down, rises to its full at 30 degrees, then holds; fades out with the sun', () => {
    expect(shadowOpacity(-10)).toBe(0)
    expect(shadowOpacity(0)).toBe(0)
    expect(shadowOpacity(15)).toBeCloseTo(SHADOW_DARKNESS / 2, 12)
    expect(shadowOpacity(30)).toBeCloseTo(SHADOW_DARKNESS, 12)
    expect(shadowOpacity(70)).toBeCloseTo(SHADOW_DARKNESS, 12)
    expect(shadowOpacity(1)).toBeCloseTo((SHADOW_DARKNESS / 30) * sunFade(1), 12)
  })
})
