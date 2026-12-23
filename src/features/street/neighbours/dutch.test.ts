// v53: the packed Dutch row's houses (SPEC v53 rules 7 to 18).
import { describe, expect, it } from 'vitest'
import { seededRandom } from '../../../core/random'
import { dutch, rowWidths, STRIP } from './dutch'
import type { Vec } from './faces'
import type { Beside, HouseSite, NeighbourHouse } from './neighbour'
import { firstMet, trianglesOf } from './testFaces'
import { describeHouse } from './testHouse'

const ENDS: readonly (readonly [Beside, Beside])[] = [['house', 'house'], ['road', 'house'], ['house', 'road'], ['ours', 'house'], ['house', 'ours'], ['open', 'house']]
const siteOf = (i: number): HouseSite => ({ w: [4.4, 5, 5.7, 6.6, 4][i % 5], d: [20, 24, 30, 9][i % 4], seed: 1000 + i * 7919, left: ENDS[i % 6][0], right: ENDS[i % 6][1], before: null })
const sites = Array.from({ length: 60 }, (_, i) => siteOf(i))
const built = describeHouse({ name: 'packed row', build: dutch, sites, fronts: ['step', 'neck', 'bell', 'spout', 'cornice'] })
const houses = sites.map((site, i) => ({ site, house: built[i] }))
const each = (check: (site: HouseSite, house: NeighbourHouse, i: number) => void) => houses.forEach(({ site, house }, i) => check(site, house, i))

describe('the packed row', () => {
  it('has two and three storeys, and a paved strip before every house', () => {
    each((site, { paved }) => expect(paved[0]).toEqual({ x0: -site.w / 2, x1: site.w / 2, z0: -STRIP, z1: 0 }))
    const highest = houses.map(({ house }) => house.solid.bounds()!.max[1])
    expect(Math.min(...highest)).toBeLessThan(13)
    expect(Math.max(...highest)).toBeGreaterThan(14)
  })

  it('has windows on an end wall beside a road and on no other', () => {
    each((site, { glass }, i) => {
      const sideways = trianglesOf(glass).filter(([a, b, c]) => Math.max(a[0], b[0], c[0]) - Math.min(a[0], b[0], c[0]) < 1e-6)
      const at = (side: 1 | -1) => sideways.filter(([a]) => a[0] * side > site.w / 2 - 0.5).length > 0
      expect([at(-1), at(1)], `house ${i}`).toEqual([site.left === 'road', site.right === 'road'])
    })
  })

  it('stands a hair inside its lot beside ours, and right up to the next house', () => {
    each((site, { solid }) => {
      const { min, max } = solid.bounds()!
      if (site.left === 'ours') expect(min[0]).toBeCloseTo(-site.w / 2 + 0.01, 6)
      if (site.right === 'ours') expect(max[0]).toBeCloseTo(site.w / 2 - 0.01, 6)
      if (site.left === 'house') expect(min[0]).toBeCloseTo(-site.w / 2, 6)
    })
  })

  it('is closed: nothing is seen through its front, its back or its sides', () => {
    each((site, { solid, glass }, i) => {
      if (i % 3 !== 0) return
      const triangles = [...trianglesOf(solid), ...trianglesOf(glass)]
      const wall = solid.bounds()!
      const [x0, x1] = [-site.w / 2 + 0.13, site.w / 2 - 0.13]
      for (let y = 0.07; y < 7; y += 0.31) {
        for (let k = 0; k <= 12; k += 1) {
          const x = x0 + ((x1 - x0) * k) / 12
          expect(firstMet(triangles, [x, y, 5], [0, 0, -1]), `house ${i} front ${x} ${y}`).toBeLessThan(5 + STRIP + 0.2)
          expect(firstMet(triangles, [x, y, -site.d - 5], [0, 0, 1]), `house ${i} back ${x} ${y}`).toBeLessThan(5 + site.d - STRIP - 4)
          const z = -STRIP - 0.05 - ((Math.min(11, site.d - STRIP - 1.5) - 0.1) * k) / 12
          for (const side of [-1, 1]) expect(firstMet(triangles, [side * 9, y, z], [-side, 0, 0] as Vec), `house ${i} side ${side} ${y} ${z}`).toBeLessThan(9 - site.w / 2 + 0.3)
        }
      }
      expect(wall.max[1]).toBeGreaterThan(7)
    })
  })

  it('hides its roof behind its gable, seen from straight in front', () => {
    each((site, { solid, glass, worn }, i) => {
      if (worn.front === 'cornice' || i > 30) return
      const triangles = [...trianglesOf(solid), ...trianglesOf(glass)]
      for (let k = 1; k < 16; k += 1) {
        const x = (site.w - 0.3) * (k / 16 - 0.5)
        for (let y = 7; y < 15; y += 0.17) {
          const met = firstMet(triangles, [x, y, 5], [0, 0, -1])
          // the wall, the gable, or the chimney far behind it; never the roof's first course just behind the gable
          expect(met > 5 + STRIP + 0.2 && met < 5 + STRIP + 1, `house ${i} ${worn.front} ${x} ${y}`).toBe(false)
        }
      }
    })
  })
})

describe('the widths of a packed row', () => {
  it('fill the run exactly, each a house wide', () => {
    for (let i = 0; i < 400; i += 1) {
      const run = 8 + i * 0.28
      const widths = rowWidths(run, seededRandom(i))
      expect(widths.reduce((a, b) => a + b, 0)).toBeCloseTo(run, 9)
      expect(Math.min(...widths)).toBeGreaterThanOrEqual((run < 8.8 ? 4 : 4.4) - 1e-9)
      expect(Math.max(...widths)).toBeLessThanOrEqual(6.6 + 1e-9)
    }
  })

  it('differ from one house to the next', () => {
    const widths = rowWidths(60, seededRandom(3))
    expect(Math.max(...widths) - Math.min(...widths)).toBeGreaterThan(1)
  })
})
