// v53: the American suburb's houses (SPEC v53 rules 28 to 34).
import { describe, expect, it } from 'vitest'
import { seededRandom } from '../../../core/random'
import { LAWN_TREE, TALL_TREE, type Beside, type HouseSite } from './neighbour'
import { PAINTS, type Paint } from './paints'
import { lawnWidths, suburb } from './suburb'
import type { Vec } from './faces'
import { trianglesOf } from './testFaces'
import { boxesOf, describeHouse } from './testHouse'

const ENDS: readonly (readonly [Beside, Beside])[] = [['house', 'house'], ['road', 'house'], ['house', 'road'], ['ours', 'house'], ['house', 'ours'], ['open', 'house']]
const WIDTHS = [17, 19.4, 24, 16.2, 21, 13.2, 25.8, 10.4, 8, 15]
const sites = Array.from({ length: 90 }, (_, i): HouseSite => ({ w: WIDTHS[i % 10], d: [24, 20, 30, 24, 22, 15, 10][i % 7], seed: 900 + i * 7919, left: ENDS[i % 6][0], right: ENDS[i % 6][1], before: null }))

const houses = describeHouse({
  name: 'suburb',
  build: suburb,
  sites,
  walled: false,
  fronts: ['colonial', 'ranch', 'cape', 'craftsman', 'farmhouse'],
  // on the lawn, on the porch, before the garage, between two houses, beside the deck and up at the valleys
  eyes: ({ w, d }, { hull }) => {
    const front = hull.bounds()!.max[2]
    const beside = [-w / 2 + 0.2, w / 2 - 0.2].flatMap((x): Vec[] => [[x, 1.7, -d * 0.45], [x * 1.6, 7.5, -d * 0.3], [x * 0.9, 1.5, -1]])
    return [...beside, [0.4, 1.6, -0.7], [0.3, 1.5, -d + 0.4], [-1.2, 1.9, front + 0.9], [2.4, 1.9, front + 0.9]]
  },
})
const label = (i: number) => `${houses[i].worn.front}, seed ${sites[i].seed}, ${sites[i].w} by ${sites[i].d}`
const painted = (i: number, paint: Paint) => boxesOf(houses[i]).filter((_, k) => PAINTS[houses[i].solid.paints[k]] === paint)

describe('the suburb', () => {
  it('has a garage and a drive to it on every lot with room for one', () => {
    houses.forEach(({ drive }, i) => {
      if (sites[i].w >= 13) expect(drive, label(i)).toBeDefined()
      if (!drive) return
      expect(drive.z1, label(i)).toBe(0)
      expect(drive.x1 - drive.x0, label(i)).toBeGreaterThanOrEqual(2.9)
      // it ends at a door: panels as wide as it but for its edges
      const panels = painted(i, 'trim').filter(([x, y, z]) => y[1] < 2.3 && z[1] - z[0] < 1e-6 && Math.abs(z[1] - (drive.z0 - 0.11)) < 1e-6 && x[1] - x[0] > 2.4)
      expect(panels.length, label(i)).toBe(8)
      for (const [x] of panels) expect([x[0] - drive.x0, drive.x1 - x[1]].every((edge) => edge > 0.1 && edge < 0.4), label(i)).toBe(true)
    })
  })

  it('is mirrored on some lots, and its garage stands behind it on some', () => {
    const side = houses.flatMap(({ drive }) => (drive ? [Math.sign(drive.x0 + drive.x1)] : []))
    expect(new Set(side)).toEqual(new Set([-1, 1]))
    expect(houses.filter(({ drive }) => drive && drive.z0 < -15).length).toBeGreaterThan(2)
  })

  it('stands back behind its lawn as far as the lot lets it, with ground behind it', () => {
    houses.forEach(({ hull }, i) => {
      const { min, max } = hull.bounds()!
      expect(max[2], label(i)).toBeLessThanOrEqual(-1.6)
      if (sites[i].d >= 20) expect(max[2], label(i)).toBeLessThanOrEqual(-3.7)
      expect(min[2], label(i)).toBeGreaterThanOrEqual(-sites[i].d + 0.7)
    })
  })

  it('keeps a yard on both sides of the house', () => {
    houses.forEach((house, i) => {
      const { w, d } = sites[i]
      for (const [x, , z] of boxesOf(house).filter(([, y]) => y[1] > 1.8)) {
        if (z[1] > -d + 0.2) expect(Math.min(x[0] + w / 2, w / 2 - x[1]), label(i)).toBeGreaterThan(0.1)
      }
    })
  })

  it('has windows on all four sides, and a way out to the garden', () => {
    houses.forEach(({ glass, worn }, i) => {
      const panes = trianglesOf(glass)
      const flat = (k: 0 | 2, way: 1 | -1) => panes.some((t) => Math.abs(t[0][k] - t[1][k]) + Math.abs(t[0][k] - t[2][k]) < 1e-6 && Math.sign((t[1][1] - t[0][1]) * (t[2][2 - k] - t[0][2 - k]) - (t[1][2 - k] - t[0][2 - k]) * (t[2][1] - t[0][1])) === way)
      expect([flat(0, 1), flat(0, -1), flat(2, 1), flat(2, -1)], `${worn.front} ${label(i)}`).toEqual([true, true, true, true])
    })
  })

  it('keeps its crowns on the lot, clear of the house and of the ways to it', () => {
    houses.forEach((house, i) => {
      const { w, d } = sites[i]
      const walls = boxesOf(house).filter(([, y]) => y[1] > 2.2)
      const ways = [...house.paved, ...(house.drive ? [house.drive] : [])]
      for (const { kind, x, z } of house.plants) {
        const reach = { 'lawn-tree': LAWN_TREE / 2, 'tall-tree': TALL_TREE / 2, 'garden-tree': 1.4, 'bed-shrub': 0.5 }[kind as string]!
        expect(Math.abs(x) + reach, `${label(i)}: ${kind}`).toBeLessThanOrEqual(w / 2)
        expect(z + reach <= 0 && z - reach >= -d, `${label(i)}: ${kind}`).toBe(true)
        const foot = kind === 'bed-shrub' ? 0.5 : 0.3
        expect(ways.some((p) => x > p.x0 - foot && x < p.x1 + foot && z > p.z0 - foot && z < p.z1 + foot), `${label(i)}: ${kind} in the way`).toBe(false)
        if (kind === 'bed-shrub') continue
        expect(walls.some(([a, , b]) => a[1] > x - reach && a[0] < x + reach && b[1] > z - reach && b[0] < z + reach), `${label(i)}: ${kind} in the house`).toBe(false)
      }
    })
  })

  it('has a tree on most lawns, and shrubs before most fronts', () => {
    const deep = houses.filter((_, i) => sites[i].d >= 20 && sites[i].w >= 15)
    expect(deep.filter(({ plants }) => plants.some(({ kind }) => kind === 'lawn-tree')).length).toBeGreaterThan(deep.length * 0.8)
    expect(deep.filter(({ plants }) => plants.filter(({ kind }) => kind === 'bed-shrub').length > 2).length).toBeGreaterThan(deep.length * 0.8)
  })

  it('has steps that end on the way to the door, and that way ends at the street or the drive', () => {
    houses.forEach(({ paved, drive }, i) => {
      const [first, second] = paved
      if (second) {
        expect(second.z1, label(i)).toBe(first.z1)
        expect([second.x0, second.x1].some((x) => x === drive!.x0 || x === drive!.x1), label(i)).toBe(true)
      } else expect(first.z1, label(i)).toBe(0)
      const steps = painted(i, 'path').filter(([x, y, z]) => y[0] < 1e-6 && Math.abs(z[1] - first.z0) < 1e-6 && x[1] > first.x0 && x[0] < first.x1)
      expect(steps.length, label(i)).toBeGreaterThan(0)
    })
  })
})

describe('the widths of a suburb', () => {
  it('fill every run exactly, from 8 m up, none narrower than two houses with a lawn can be', () => {
    for (let i = 0; i <= 1130; i += 1) {
      const run = 8 + i * 0.1
      const widths = lawnWidths(run, seededRandom(i))
      expect(widths.reduce((a, b) => a + b, 0)).toBeCloseTo(run, 9)
      expect(Math.max(...widths), `${run}`).toBeLessThanOrEqual(26 + 1e-9)
      if (widths.length > 1) expect(Math.min(...widths), `${run}`).toBeGreaterThanOrEqual(13)
      if (run > 32) expect(Math.min(...widths), `${run}`).toBeGreaterThanOrEqual(16 - 1e-9)
    }
  })

  it('cut the runs beside our lot in two, and leave a short far one whole', () => {
    for (let i = 0; i < 20; i += 1) {
      expect(lawnWidths(34, seededRandom(i)).length).toBe(2)
      expect(lawnWidths(24, seededRandom(i))).toEqual([24])
    }
  })
})
