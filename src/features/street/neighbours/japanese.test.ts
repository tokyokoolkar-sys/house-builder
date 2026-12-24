// v53: the tight Japanese street's houses (SPEC v53 rules 22 to 25).
import { describe, expect, it } from 'vitest'
import { seededRandom } from '../../../core/random'
import { japanese, tightWidths } from './japanese'
import type { Beside, HouseSite } from './neighbour'
import { cross, sub } from './faces'
import { PAINTS, type Paint } from './paints'
import { looker, trianglesOf } from './testFaces'
import { boxesOf, describeHouse, everything } from './testHouse'

const ENDS: readonly (readonly [Beside, Beside])[] = [['house', 'house'], ['road', 'house'], ['house', 'road'], ['ours', 'house'], ['house', 'ours'], ['open', 'house']]
const sites = Array.from({ length: 70 }, (_, i): HouseSite => ({ w: [7, 7.8, 8.6, 9.2, 6.1, 9.6, 12.3][i % 7], d: [20, 24, 30, 10, 8][i % 5], seed: 500 + i * 7919, left: ENDS[i % 6][0], right: ENDS[i % 6][1], before: null }))

const houses = describeHouse({
  name: 'tight street',
  build: japanese,
  sites,
  fronts: ['balcony', 'bay', 'step', 'skirt', 'tall'],
  // between two houses, beside our lot, behind the low wall, in the car's bay and before its door
  eyes: ({ w }) => [[-w / 2 + 0.31, 1.62, -0.4], [w / 2 - 0.29, 1.63, -0.5], [-w / 2 - 0.4, 1.6, -7.1], [w / 2 + 0.6, 2.2, -4.2], [-w / 2 - 3, 6.3, -3.3], [0.12, 1.1, -0.45], [w / 2 - 1.9, 1.5, 0.6], [-w / 2 + 1.9, 1.5, 0.6]],
})
/** how far a house's own walls and all that hangs on them stand from its lot's sides, above the garden walls */
const clear = (i: number): number => {
  const { w } = sites[i]
  return boxesOf(houses[i]).filter(([, y, z]) => y[0] > 1.3 && z[1] > -sites[i].d + 1.4).reduce((least, [x]) => Math.min(least, x[0] + w / 2, w / 2 - x[1]), Infinity)
}

describe('the tight street', () => {
  it('keeps its houses, their eaves and what hangs on them off the lot\'s sides', () => {
    sites.forEach((site, i) => expect(clear(i), `${houses[i].worn.front}, seed ${site.seed}`).toBeGreaterThan(0.03))
  })

  it('has windows in both side walls, whatever stands beside', () => {
    houses.forEach(({ glass, worn }, i) => {
      const { d } = sites[i]
      const sideways = trianglesOf(glass).filter(([a, b, c]) => Math.max(a[0], b[0], c[0]) - Math.min(a[0], b[0], c[0]) < 1e-6)
      const at = [sideways.some(([a]) => a[0] < 0), sideways.some(([a]) => a[0] > 0)]
      if (d >= 20) expect(at, `${worn.front} ${sites[i].seed}`).toEqual([true, true])
    })
  })

  it('has two storeys or three, and a bay only where a car fits', () => {
    houses.forEach(({ worn, solid }, i) => {
      const high = solid.bounds()!.max[1]
      if (worn.front === 'tall') expect(high).toBeGreaterThan(9)
      else expect(high).toBeLessThan(9)
      if (worn.front === 'bay') expect(sites[i].w).toBeGreaterThanOrEqual(7)
    })
  })

  it('takes the whole of a lot of the widest, a hair more or less', () => {
    for (const site of sites) expect(japanese({ ...site, w: 9.2 + 4e-15 }).paved.length).toBe(japanese({ ...site, w: 9.2 }).paved.length)
  })

  it('hangs its air conditioners on walls', () => {
    let some = 0
    houses.forEach((house, i) => {
      const firstMet = looker(everything(house))
      // each one's fan: a dark plate a centimetre thick, turned to the side
      trianglesOf(house.solid).forEach((t, k) => {
        const [low, high] = [0, 1, 2].map((n) => [Math.min(t[0][n], t[1][n], t[2][n]), Math.max(t[0][n], t[1][n], t[2][n])]).reduce<[number[], number[]]>(([a, b], [x, y]) => [[...a, x], [...b, y]], [[], []])
        if (PAINTS[house.solid.paints[k]] !== 'dark' || high[0] - low[0] > 1e-6 || Math.abs(high[1] - low[1] - 0.38) > 1e-6 || Math.abs(high[2] - low[2] - 0.42) > 1e-6) return
        const way = Math.sign(cross(sub(t[1], t[0]), sub(t[2], t[0]))[0])
        // its other face lies against the air conditioner
        if (way !== Math.sign(low[0])) return
        some += 1
        const back = firstMet([low[0] - way * 0.05, low[1] + 0.21, low[2] + 0.13], [-way, 0, 0])
        expect(back, `${house.worn.front} ${sites[i].seed}`).toBeLessThan(0.3)
      })
    })
    expect(some).toBeGreaterThan(100)
  })

  it('keeps its washing poles out of the windows, its pots out of the steps and its trees out of the shrubs', () => {
    houses.forEach((house, i) => {
      const label = `${house.worn.front}, seed ${sites[i].seed}`
      const boxes = boxesOf(house)
      const painted = (paint: Paint) => boxes.filter((_, k) => PAINTS[house.solid.paints[k]] === paint)
      if (house.worn.front === 'balcony') {
        const arms = painted('dark').filter(([x, y, z]) => y[0] > 4.4 && y[1] < 4.6 && z[1] - z[0] > 0.59 && x[1] - x[0] < 0.05)
        const panes = trianglesOf(house.glass).filter((t) => t.every(([, y]) => y > 2.8) && t.every(([, , z]) => z > -3) && Math.abs(t[0][2] - t[1][2]) + Math.abs(t[0][2] - t[2][2]) < 1e-6)
        expect(arms.length, label).toBeGreaterThan(0)
        for (const [x] of arms) for (const t of panes) expect(x[1] < Math.min(...t.map(([u]) => u)) || x[0] > Math.max(...t.map(([u]) => u)), label).toBe(true)
      }
      for (const { kind, x, z } of house.plants) {
        if (kind === 'pot') expect(painted('path').some(([u, , v]) => u[1] > x - 0.15 && u[0] < x + 0.15 && v[1] > z - 0.15 && v[0] < z + 0.15), label).toBe(false)
        if (kind === 'garden-tree') for (const other of house.plants) if (other.kind === 'shrub') expect(Math.hypot(other.x - x, other.z - z), label).toBeGreaterThan(1)
      }
    })
  })

  it('closes the boards of a one-slope roof at its top', () => {
    houses.forEach((house, i) => {
      if (house.worn.front !== 'step') return
      const firstMet = looker(everything(house))
      const roof = boxesOf(house).filter(([, y]) => y[1] > 6)
      const top = Math.max(...roof.map(([, y]) => y[1]))
      const back = Math.min(...roof.map(([, , z]) => z[0]))
      for (const x of [Math.min(...roof.map(([u]) => u[0])) + 0.02, Math.max(...roof.map(([u]) => u[1])) - 0.02]) {
        expect(firstMet([x, top - 0.015, back - 2], [0, 0, 1]), `seed ${sites[i].seed}`).toBeCloseTo(2, 6)
      }
    })
  })

  it('has a tree or a shrub in every garden with room for one', () => {
    houses.forEach(({ plants, worn }, i) => {
      if (sites[i].d >= 20) expect(plants.some(({ kind }) => kind === 'garden-tree' || kind === 'shrub'), `${worn.front} ${sites[i].seed}`).toBe(true)
    })
  })

  it('paves the street\'s edge, the bay and the parking place, 2.6 m of that free', () => {
    houses.forEach(({ paved, worn }, i) => {
      const { w } = sites[i]
      expect([paved[0].x0, paved[0].x1, paved[0].z1]).toEqual([-w / 2, w / 2, 0])
      const wide = paved.slice(1).filter(({ x0, x1, z0, z1 }) => x1 - x0 > 2.4 && z1 - z0 > 3)
      expect(wide.length, `${worn.front} ${w}`).toBe((worn.front === 'bay' ? 1 : 0) + (w > 9.2 ? 1 : 0))
      if (w > 9.2) expect(Math.max(...wide.map(({ x0, x1 }) => x1 - x0))).toBeGreaterThanOrEqual(2.6 - 1e-9)
    })
  })
})

describe('the widths of a tight street', () => {
  it('fill every run exactly, from 8 m up', () => {
    for (let i = 0; i <= 1130; i += 1) {
      const run = 8 + i * 0.1
      const widths = tightWidths(run, seededRandom(i))
      expect(widths.reduce((a, b) => a + b, 0)).toBeCloseTo(run, 9)
      if (run < 12.4) expect(widths).toEqual([run])
      else {
        expect(Math.min(...widths), `${run}`).toBeGreaterThanOrEqual(6.1)
        expect(Math.max(...widths), `${run}`).toBeLessThanOrEqual(9.2 + 1e-9)
      }
      // where 7 m and more will do, no lot is narrower
      if (Math.ceil(run / 9.2) * 7 <= run) expect(Math.min(...widths), `${run}`).toBeGreaterThanOrEqual(7 - 1e-9)
    }
  })

  it('differ from one house to the next', () => {
    const widths = tightWidths(60, seededRandom(3))
    expect(Math.max(...widths) - Math.min(...widths)).toBeGreaterThan(0.8)
  })
})
