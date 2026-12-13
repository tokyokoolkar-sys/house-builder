// v23 (SPEC v23 D1): the site diagram's marks in plan.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc } from '../../core/types'
import { siteDiagram, RAY_LENGTH, WIND_LENGTH } from './diagram'

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)

describe('siteDiagram', () => {
  it('has the north arrow pointing up the plan at north 0, and six sun rays (rise and set for three days)', () => {
    const doc = emptyDoc()
    const diagram = siteDiagram(doc)
    expect(diagram.north.tip.z).toBeLessThan(diagram.north.tail.z)
    expect(diagram.north.label).toBe('N')
    expect(diagram.sun.map((a) => a.label)).toEqual(['Jun rise', 'Jun set', 'Mar/Sep rise', 'Mar/Sep set', 'Dec rise', 'Dec set'])
    expect(diagram.wind).toBeUndefined()
  })

  it('starts each sun ray at the lot edge and runs it outward RAY_LENGTH metres', () => {
    const doc: HouseDoc = { ...emptyDoc(), lot: { w: 20, d: 20 } }
    for (const ray of siteDiagram(doc).sun) {
      expect(dist(ray.tail, ray.tip)).toBeCloseTo(RAY_LENGTH, 9)
      // the tail sits on the lot's edge (a 10 m square: the nearer side is 10 m from the middle)
      const edge = Math.max(Math.abs(ray.tail.x), Math.abs(ray.tail.z))
      expect(edge).toBeCloseTo(10, 6)
      // outward: the tip is further from the middle than the tail
      expect(dist({ x: 0, z: 0 }, ray.tip)).toBeGreaterThan(dist({ x: 0, z: 0 }, ray.tail))
    }
  })

  it('draws the wind from its side toward the lot, WIND_LENGTH long, with the wind bearing', () => {
    const doc: HouseDoc = { ...emptyDoc(), site: { latitude: 35, north: 0, context: { streets: ['top'], seed: 1, wind: 0 } } }
    const { wind } = siteDiagram(doc)
    expect(wind).toBeDefined()
    // wind from the north: the arrow starts at -z and ends nearer the lot, moving +z
    expect(wind!.tail.z).toBeLessThan(wind!.tip.z)
    expect(wind!.tip.z).toBeLessThan(0)
    expect(dist(wind!.tail, wind!.tip)).toBeCloseTo(WIND_LENGTH, 9)
    expect(wind!.label).toBe('Wind')
  })

  it('turns the wind with the site north', () => {
    const doc: HouseDoc = { ...emptyDoc(), site: { latitude: 35, north: 90, context: { streets: ['top'], seed: 1, wind: 0 } } }
    const { wind } = siteDiagram(doc)
    // north turned to +x: the wind from north now comes from +x
    expect(wind!.tail.x).toBeGreaterThan(0)
    expect(Math.abs(wind!.tail.z)).toBeLessThan(1e-9)
  })
})
