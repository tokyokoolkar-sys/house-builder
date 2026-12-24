// v53: what holds for a house of any of the country streets (SPEC v53 rules 7 to 13), looked at in many of them.
import { describe, expect, it } from 'vitest'
import { seededRandom } from '../../../core/random'
import type { Vec } from './faces'
import type { HouseBuilder, HousePlant, HouseSite, NeighbourHouse } from './neighbour'
import { flickers, seenInto, trianglesOf, type Triangle } from './testFaces'

export interface Kinds {
  name: string
  build: HouseBuilder
  sites: readonly HouseSite[]
  /** every front the kind of street has */
  fronts: readonly string[]
  /** its gardens are walled all round; not so where lawns run into each other */
  walled?: boolean
  /** places to look at a house from, beside those round about it: between houses, under a balcony */
  eyes?: (site: HouseSite, house: NeighbourHouse) => Vec[]
}

export const everything = ({ solid, glass }: NeighbourHouse): Triangle[] => [...trianglesOf(solid), ...trianglesOf(glass)]

/** The boxes round every triangle of a house. */
export const boxesOf = ({ solid }: NeighbourHouse): [number, number][][] =>
  trianglesOf(solid).map((t) => [0, 1, 2].map((k): [number, number] => [Math.min(t[0][k], t[1][k], t[2][k]), Math.max(t[0][k], t[1][k], t[2][k])]))

/** how far each plant that stands on the ground reaches from its middle, and how high it is: of a tree, its trunk */
const REACH: Record<Exclude<HousePlant['kind'], 'pot' | 'tub-shrub'>, readonly [number, number]> = {
  shrub: [0.69, 1.3], 'front-shrub': [0.59, 2.4], 'bed-shrub': [0.49, 0.94], 'garden-tree': [0.15, 1.5], 'lawn-tree': [0.2, 1.7], 'tall-tree': [0.25, 1.9],
}

export function describeHouse({ name, build, sites, fronts, walled = true, eyes = () => [] }: Kinds): NeighbourHouse[] {
  const houses = sites.map(build)
  const each = (check: (site: HouseSite, house: NeighbourHouse, label: string, i: number) => void) =>
    sites.forEach((site, i) => check(site, houses[i], `${houses[i].worn.front}, seed ${site.seed}, ${site.w} by ${site.d}`, i))

  describe(`a house of the ${name}`, () => {
    it('comes with every front', () => expect(new Set(houses.map(({ worn }) => worn.front))).toEqual(new Set(fronts)))

    it('is the same house for the same site', () => {
      for (const i of [0, 7]) expect(build(sites[i])).toEqual(houses[i])
    })

    it('never has the front or the wall colour of the house before it', () => {
      each((site, { worn }) => {
        const next = build({ ...site, before: worn })
        expect(next.worn.front).not.toBe(worn.front)
        expect(next.worn.wall).not.toBe(worn.wall)
      })
    })

    it('stays on its lot, its garden, its paving and its steps with it', () => {
      each((site, { solid, glass, hull, plants, paved: ground, drive }, label) => {
        const paved = drive ? [...ground, drive] : ground
        for (const { min, max } of [solid.bounds()!, glass.bounds()!, hull.bounds()!]) {
          expect(min[0], label).toBeGreaterThanOrEqual(-site.w / 2 - 1e-9)
          expect(max[0], label).toBeLessThanOrEqual(site.w / 2 + 1e-9)
          expect(min[2], label).toBeGreaterThanOrEqual(-site.d - 1e-9)
          expect(max[2], label).toBeLessThanOrEqual(1e-9)
          expect(min[1], label).toBeGreaterThanOrEqual(0)
        }
        for (const { x, z } of plants) {
          expect(Math.abs(x), label).toBeLessThan(site.w / 2)
          expect(z, label).toBeLessThan(0)
          expect(z, label).toBeGreaterThan(-site.d)
        }
        paved.forEach((a, i) => {
          expect(a.x0 >= -site.w / 2 - 1e-9 && a.x1 <= site.w / 2 + 1e-9 && a.z0 >= -site.d && a.z1 <= 0, label).toBe(true)
          expect(a.x1 > a.x0 && a.z1 > a.z0, `${label}: paving ${i} is turned inside out`).toBe(true)
          // two lying over each other would flicker
          for (const b of paved.slice(i + 1)) expect(Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1e-9 && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > 1e-9, label).toBe(false)
        })
      })
    })

    it(`has ${walled ? 'walls round its garden however shallow, and ' : ''}no plant in its steps or walls`, () => {
      const shallow = sites.map((site, i) => ({ ...site, d: 9 + (i % 12) * 0.7 }))
      for (const site of [...sites, ...shallow]) {
        const house = build(site)
        const boxes = boxesOf(house)
        const label = `${house.worn.front}, seed ${site.seed}, ${site.w} by ${site.d}`
        for (const { kind, x, z } of house.plants) {
          if (!(kind in REACH)) continue
          const [far, high] = REACH[kind as keyof typeof REACH]
          const at = [[x - far, x + far], [0.05, high], [z - far, z + far]]
          expect(boxes.filter((box) => box.every(([low, top], k) => top > at[k][0] && low < at[k][1])).length, `${label}: ${kind}`).toBe(0)
        }
        if (!walled) continue
        const [min, max] = [0, 2].map((k) => boxes.filter((box) => box[1][1] > 1 && box[2][0] < -site.d + 0.05).reduce((edge, box) => (k ? Math.max(edge, box[0][1]) : Math.min(edge, box[0][0])), 0))
        expect([min, max].map(Math.abs).every((edge) => edge > site.w / 2 - 0.02), label).toBe(true)
      }
    })

    it('is nowhere seen into, from the street, the garden, above or between the houses', () => {
      each((site, house, label, i) => {
        const { d } = site
        const about: Vec[] = [[2.53, 1.6, 11], [-3.04, 1.7, 5], [-14, 19, 16], [10, 24, -d - 12], [-6, 9, -d - 6], [0.63, 3.2, -d - 1], [13, 12, 3], [0.41, 0.3, 4]]
        const into = seenInto(everything(house), [...about, ...eyes(site, house)], 9, seededRandom(i))
        expect(into.slice(0, 3), `${label}, ${into.length} spots`).toEqual([])
      })
    }, 90000)

    it('has no two faces in one plane to flicker between', () => {
      each((_, house, label) => expect(flickers(everything(house)).slice(0, 3), label).toEqual([]))
    }, 60000)

    it('keeps to its triangles, with a hull of a few plain faces round it', () => {
      const drawn = houses.map(({ solid, glass }) => solid.count + glass.count)
      console.info(`the largest house of the ${name} has ${Math.max(...drawn)} triangles, the average ${Math.round(drawn.reduce((a, b) => a + b, 0) / drawn.length)}`)
      each((_, { hull, solid, glass }, label) => {
        expect(solid.count + glass.count, label).toBeLessThanOrEqual(4000)
        expect(hull.count, label).toBeLessThanOrEqual(60)
        expect(hull.count, label).toBeGreaterThanOrEqual(10)
        expect(hull.bounds()!.max[1], label).toBeLessThanOrEqual(solid.bounds()!.max[1])
      })
    })
  })
  return houses
}
