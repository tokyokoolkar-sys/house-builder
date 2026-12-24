// v53: what holds for every one of the country streets round the lot (SPEC v53 rules 7, 8 and 13).
import { describe, expect, it } from 'vitest'
import { gardenPlants } from '../street/gardenPlants'
import { flickers } from '../street/neighbours/testFaces'
import { boxesNear, roadBox, streetContext, type Box } from './street'
import { inPlan, lotBox, LOTS, runsOf, streetsOf } from './testStreet'

describe.each(['dutch', 'japanese', 'suburb', 'village'] as const)('a %s street', (style) => {
  const streets = streetsOf(style)

  it('has a house on every lot, the lots side by side, and no two alike beside each other', () => {
    for (const { street, name } of streets) {
      expect(street.lots.length, name).toBeGreaterThan(6)
      for (const run of runsOf(street)) {
        for (let i = 1; i < run.length; i += 1) {
          const [a, b] = [lotBox(run[i - 1]), lotBox(run[i])]
          expect(Math.min(Math.abs(a.maxX - b.minX), Math.abs(a.maxZ - b.minZ)), name).toBeLessThan(1e-9)
          expect(run[i].neighbour!.house.worn.front, name).not.toBe(run[i - 1].neighbour!.house.worn.front)
          expect(run[i].neighbour!.house.worn.wall, name).not.toBe(run[i - 1].neighbour!.house.worn.wall)
        }
      }
    }
  })

  it('has no two alike on the two sides of our lot, or of a road that crosses', () => {
    for (const { street, name } of streets) {
      const runs = runsOf(street)
      for (let i = 1; i < runs.length; i += 1) {
        const [a, b] = [runs[i - 1][runs[i - 1].length - 1], runs[i][0]]
        if (a.side !== b.side || a.far !== b.far) continue
        expect(b.neighbour!.house.worn.front, name).not.toBe(a.neighbour!.house.worn.front)
        expect(b.neighbour!.house.worn.wall, name).not.toBe(a.neighbour!.house.worn.wall)
      }
    }
  })

  it('keeps off our lot, off the roads and off every other lot', () => {
    for (const { lot, street, name } of streets) {
      const ours: Box = { minX: -lot.w / 2, maxX: lot.w / 2, minZ: -lot.d / 2, maxZ: lot.d / 2 }
      street.lots.forEach((a, i) => {
        expect(boxesNear(lotBox(a), ours, -1e-6), name).toBe(false)
        for (const road of street.roads) expect(boxesNear(lotBox(a), roadBox(road), -1e-6), name).toBe(false)
        for (const b of street.lots.slice(i + 1)) expect(boxesNear(lotBox(a), lotBox(b), -1e-6), name).toBe(false)
      })
    }
  })

  it('has no two faces of neighbouring houses in one plane to flicker between', () => {
    for (const { street, name } of [streets[1], streets[7]]) {
      for (const run of runsOf(street)) for (let i = 1; i < run.length; i += 1) expect(flickers(inPlan([run[i - 1], run[i]])).slice(0, 2), `${name} ${i}`).toEqual([])
    }
  }, 60000)

  it('is paved before its houses, and nowhere twice', () => {
    for (const { street, name } of streets) {
      expect(street.paved.length).toBeGreaterThanOrEqual(street.lots.length)
      const all = [...street.paved, ...street.lots.flatMap(({ drive }) => drive ?? [])]
      all.forEach((a, i) => all.slice(i + 1).forEach((b) => expect(boxesNear(a, b, -1e-6), name).toBe(false)))
      // in the village only a farm has one
      const driven = street.lots.filter(({ drive }) => drive).map(({ neighbour }) => neighbour!.house.worn.front)
      if (style === 'village') expect(driven.every((front) => front === 'farm'), name).toBe(true)
      else if (style !== 'suburb') expect(driven).toEqual([])
    }
  })

  it('has a lamp in no mouth of a drive or of a path, and is lit all along', () => {
    for (const { street, name } of streets) {
      const ways = [...street.paved, ...street.lots.flatMap(({ drive }) => drive ?? [])]
      if (style === 'suburb' || style === 'village') for (const { x, z } of street.lights) expect(ways.some((w) => boxesNear(w, { minX: x, maxX: x, minZ: z, maxZ: z }, 0.45)), name).toBe(false)
      const far = street.roads.reduce((sum, r) => sum + Math.hypot(r.x1 - r.x0, r.z1 - r.z0), 0)
      if (style !== 'japanese') expect(far / street.lights.length, name).toBeLessThan(35)
    }
  })

  it('has no two plants in one place, which would be one plant to what draws them', () => {
    for (const { street, name } of streets) {
      const places = gardenPlants(street).map(({ x, z }) => `${x} ${z}`)
      expect(places.length, name).toBeGreaterThan(5)
      expect(new Set(places).size, name).toBe(places.length)
    }
  })

  it('is the same street for the same seed, and another for another', () => {
    const make = (seed: number) => streetContext(LOTS[0], { streets: ['top'], seed, wind: 0, style }).lots.map((lot) => lot.neighbour!.house.worn)
    expect(make(3)).toEqual(make(3))
    expect(make(3)).not.toEqual(make(4))
  })
})
