// v53: the village lane's houses (SPEC v53 rules 35 to 42).
import { describe, expect, it } from 'vitest'
import { seededRandom } from '../../../core/random'
import type { Vec } from './faces'
import { FRUIT_TREE, HEDGE, LAWN_TREE, TALL_TREE, type Beside, type HouseSite, type Rect } from './neighbour'
import { PAINTS, type Paint } from './paints'
import { insideOf, looker, trianglesOf } from './testFaces'
import { apartFromEachOther, boxesOf, clearWays, describeHouse, everything, neverOfTheTwoBefore, panesOf, waysOf } from './testHouse'
import { laneWidths, village } from './village'
import { PORCH, WALL } from './villageParts'

const ENDS: readonly (readonly [Beside, Beside])[] = [['house', 'house'], ['road', 'house'], ['house', 'road'], ['ours', 'house'], ['house', 'ours'], ['open', 'house']]
const WIDTHS = [12, 14.3, 17, 10, 15.5, 19, 8, 13.1, 11, 18]
const sites: HouseSite[] = Array.from({ length: 120 }, (_, i) => ({ w: WIDTHS[i % 10], d: [24, 20, 30, 24, 22, 14, 10][i % 7], seed: 300 + i * 7919, left: ENDS[i % 6][0], right: ENDS[i % 6][1], before: null }))
// a chimney of these three would have its side in one plane with the edge of a course of the roof
sites.push(...[[17, 1283178], [12, 4434940], [10, 7151157]].map(([w, seed]): HouseSite => ({ w, d: 24, seed, left: 'house', right: 'house', before: null })))

const houses = describeHouse({
  name: 'village lane',
  build: village,
  sites,
  walled: false,
  most: 5000,
  fronts: ['cottage', 'gable', 'wing', 'pair', 'farm'],
  // in the front garden, between two houses, in the yard and the orchard, and up at the valleys
  eyes: ({ w, d }, house) => {
    const covered = insideOf(everything(house))
    const inside = insideOf(trianglesOf(house.hull))
    const all = [-w / 2 + 0.2, w / 2 - 0.2].flatMap((x): Vec[] => [[x, 1.7, -d * 0.45], [x * 1.6, 7.5, -d * 0.3], [x * 0.9, 1.5, -1], [x * 0.5, 1.4, -0.9]])
    return [...all, [0.4, 1.6, -0.7], [0.3, 1.5, -d + 0.4], [-1.2, 1.9, -1.1]].map((v) => v as Vec).filter((at) => !covered(at) && !inside(at) && !inside([at[0], at[1], at[2] - 0.35]))
  },
})
type House = (typeof houses)[number]
const label = (i: number) => `${houses[i].worn.front}, seed ${sites[i].seed}, ${sites[i].w} by ${sites[i].d}`
const painted = (house: House, paint: Paint) => boxesOf(house).filter((_, k) => PAINTS[house.solid.paints[k]] === paint)
const kinds = (kind: string) => houses.flatMap((house, i) => (house.worn.front === kind ? [{ house, i, site: sites[i] }] : []))
/** many more, for what only one house in a hundred has */
const many = Array.from({ length: 900 }, (_, i): HouseSite => ({ ...sites[i % sites.length], w: 8 + (i % 23) * 0.5, d: i % 5 ? 18 + (i % 13) : 10 + (i % 7), seed: 11 + i * 104729 }))
const manyHouses = many.map(village)
const each = (check: (house: House, site: HouseSite, name: string) => void) =>
  manyHouses.forEach((house, i) => check(house, many[i], `${house.worn.front}, seed ${many[i].seed}, ${many[i].w} by ${many[i].d}`))
/** the stretches of the lane's edge a hedge grows along */
const hedgesOf = ({ plants }: House): [number, number][] => plants.flatMap(({ kind, x }): [number, number][] => (kind === 'hedge' || kind === 'short-hedge' ? [[x - (kind === 'hedge' ? HEDGE.long : HEDGE.short) / 2, x + (kind === 'hedge' ? HEDGE.long : HEDGE.short) / 2]] : []))
/** and those a wall stands on: its plain core, all of one length and paint */
const wallsOf = (house: House): [number, number][] => painted(house, 'accent1').flatMap(([x, y, z]): [number, number][] => (Math.abs(z[1] - (WALL.front - 0.06)) < 1e-9 && z[1] - z[0] < 1e-9 && y[0] < 1e-9 && Math.abs(y[1] - 0.85) < 1e-6 ? [[x[0] - 0.02, x[1] + 0.02]] : []))

describe('the village lane', () => {
  it('is of none of the kinds of the two houses before it, on the smallest lots too', () => {
    neverOfTheTwoBefore(village, sites)
    neverOfTheTwoBefore(village, [{ ...sites[0], w: 8, d: 10 }])
  })

  it('stands on the lane or a few steps back, with ground behind it and beside it', () => {
    each((house, { w, d }, name) => {
      const { min, max } = house.hull.bounds()!
      const onLane = max[2] > -0.5
      if (onLane) expect([house.worn.front, max[2]], name).toEqual(['gable', -0.15])
      else expect(max[2] <= -1.2 + 1e-9 && max[2] >= -4.6 - 1e-9, `${name}: ${max[2]}`).toBe(true)
      expect(Math.min(min[0] + w / 2, w / 2 - max[0]), name).toBeGreaterThanOrEqual(0.35 - 1e-9)
      // the wall behind each pane that looks to the garden; the barn is no part of the house
      for (const { axis, way, at } of panesOf(house)) if (axis === 2 && way < 0) expect(at, name).toBeGreaterThanOrEqual(-d + 1.2)
      expect(min[2], name).toBeGreaterThanOrEqual(-d + (house.worn.front === 'farm' ? 0.4 : 1.2) - 1e-9)
    })
  })

  it('is some of it on the lane, some with its long side to it, and either way round', () => {
    expect(kinds('gable').filter(({ house }) => house.hull.bounds()!.max[2] > -0.5).length).toBeGreaterThan(3)
    for (const kind of ['gable', 'farm']) {
      const sides = kinds(kind).map(({ house }) => Math.sign(house.drive ? house.drive.x0 + house.drive.x1 : house.paved[0].x0 + house.paved[0].x1 - house.hull.bounds()!.min[0] - house.hull.bounds()!.max[0]))
      expect(new Set(sides), kind).toEqual(new Set([-1, 1]))
    }
  })

  it('has small windows, those below no narrower than those above', () => {
    each((house, _, name) => {
      const panes = panesOf(house)
      for (const { u, y } of panes) expect(u[1] - u[0] <= 1.61 && y[1] - y[0] <= 1.2, name).toBe(true)
      const front = (low: number, high: number) => panes.filter((p) => p.axis === 2 && p.way > 0 && p.y[0] > low && p.y[0] < high && p.u[1] - p.u[0] > 0.65).map((p) => p.u[1] - p.u[0])
      const [below, above] = [front(0.9, 1), front(3.1, 3.25)]
      if (above.length > 0 && below.length > 0) expect(Math.max(...above), name).toBeLessThanOrEqual(Math.max(...below) + 1e-9)
    })
  })

  it('has every window clear of the house, of a hood, a porch, a barn, and of every other window', () => {
    each((house, _, name) => {
      const covered = insideOf(trianglesOf(house.hull))
      const look = looker(everything(house))
      const panes = panesOf(house)
      for (const { axis, way, at, u, y } of panes) {
        for (const p of [u[0] - 0.05, (u[0] + u[1]) / 2, u[1] + 0.05]) for (const v of [y[0] - 0.15, y[1]]) expect(covered(axis === 0 ? [at + way * 0.25, v, p] : [p, v, at + way * 0.25]), `${name}: ${axis} ${way} ${p} ${v}`).toBe(false)
        // from an arm's length before the glass nothing is between, but for its own bars and sill
        for (const p of [u[0] + 0.1, u[1] - 0.1]) for (const v of [y[0] + 0.1, y[1] - 0.12]) expect(look(axis === 0 ? [at + way * 0.9, v, p] : [p, v, at + way * 0.9], axis === 0 ? [-way, 0, 0] : [0, 0, -way]), `${name}: before a window at ${p} ${v}`).toBeGreaterThan(0.75)
      }
      // a pane in a door is in the door's own frame
      apartFromEachOther(panes.filter(({ y }) => y[1] - y[0] > 0.6 || y[0] > 2), name)
    })
  })

  it('has a door for every home, each with a roof or a stone over it, and a way from it to the lane', () => {
    each((house, { w, d }, name) => {
      if (house.worn.front === 'pair') expect(w, name).toBeGreaterThanOrEqual(12.4)
      if (house.worn.front === 'farm') expect(w >= 13 && d >= 18, name).toBe(true)
      const lane = house.paved.filter(({ z1 }) => z1 === 0)
      expect(lane.length, name).toBe(house.worn.front === 'pair' ? 2 : 1)
      expect(house.paved.length, name).toBe(lane.length)
      const look = looker(everything(house))
      for (const { x0, x1, z0 } of lane) {
        expect(x1 - x0, name).toBeCloseTo(1, 9)
        // straight down on the doorstep: something over the head, under the eaves
        const [x, z] = house.worn.front === 'gable' ? [(x0 + x1) / 2 > (house.hull.bounds()!.min[0] + house.hull.bounds()!.max[0]) / 2 ? x0 - 0.2 : x1 + 0.2, z0 + 0.6] : [(x0 + x1) / 2, z0 - 0.2]
        const over = 2.75 - look([x, 2.75, z], [0, -1, 0])
        const step = 1.9 - look([x, 1.9, z], [0, -1, 0])
        expect(step, `${name}: the step`).toBeCloseTo(0.1, 6)
        expect(over, `${name}: over the door`).toBeGreaterThan(2.1)
      }
    })
  })

  it('has nothing standing in its drive or in its ways, and a doorstep at the end of each', () => {
    each((house, _, name) => clearWays(house, name))
  })

  it('has a wall or a hedge all along the lane, open only at a way, a drive and the house itself', () => {
    let [stone, green] = [0, 0]
    each((house, site, name) => {
      const { w } = site
      const { min, max } = house.hull.bounds()!
      const [walls, hedges] = [wallsOf(house), hedgesOf(house)]
      expect(walls.length === 0 || hedges.length === 0, name).toBe(true)
      if (walls.length > 0) stone += 1
      if (hedges.length > 0) green += 1
      const standing = [...walls, ...hedges]
      const gaps = [...waysOf(house).map(({ x0, x1 }): [number, number] => [x0, x1]), ...(max[2] > -0.5 ? [[min[0], max[0]] as [number, number]] : [])]
      // a piece shorter than a hedge plant beside an opening is left out
      for (let x = -w / 2 + 0.03; x < w / 2; x += 0.1) {
        const there = standing.some(([a, b]) => x >= a - 1e-9 && x <= b + 1e-9)
        if (gaps.some(([a, b]) => x > a && x < b)) expect(there, `${name}: closed at ${x}`).toBe(false)
        else if (!gaps.some(([a, b]) => x > a - 0.95 && x < b + 0.95)) expect(there, `${name}: open at ${x}`).toBe(true)
      }
      for (const [a, b] of hedges) {
        expect(a, name).toBeGreaterThanOrEqual(-w / 2 - (site.left === 'house' ? 0.101 : 1e-9))
        expect(b, name).toBeLessThanOrEqual(w / 2 + (site.right === 'house' ? 0.101 : 1e-9))
      }
      // the pieces of a hedge grow into each other
      const row = [...hedges].sort((a, b) => a[0] - b[0])
      row.slice(1).forEach(([a], k) => {
        const apart = a - row[k][1]
        expect(apart <= -0.19 || gaps.some(([p, q]) => p > row[k][1] - 1e-9 && q < a + 1e-9), `${name}: ${apart}`).toBe(true)
      })
    })
    expect(stone).toBeGreaterThan(400)
    expect(green).toBeGreaterThan(250)
  })

  it('has a wall as high as a hip, its stones and its top in the strip along the lane', () => {
    houses.forEach((house, i) => {
      if (wallsOf(house).length === 0) return
      // but for the sills of a house that stands on the lane
      const strip = boxesOf(house).filter(([x, y, z], k) => PAINTS[house.solid.paints[k]] !== 'trim' && z[0] >= WALL.back - 1e-9 && z[1] <= WALL.front + 1e-9 && y[1] < 1.06 && x[1] - x[0] > 0.12)
      const high = Math.max(...strip.map(([, y]) => y[1]))
      expect(high, label(i)).toBeGreaterThan(0.93)
      expect(high, label(i)).toBeLessThanOrEqual(0.95 + 1e-9)
    })
  })

  it('has a rail fence along a road that crosses, back to the end of the lot, and none beside a neighbour but round an orchard', () => {
    houses.forEach((house, i) => {
      const { w, d, left, right } = sites[i]
      const orchard = house.plants.some(({ kind }) => kind === 'fruit-tree')
      for (const [s, beside] of [[-1, left], [1, right]] as const) {
        const posts = painted(house, 'wood').filter(([x, y]) => Math.abs(y[1] - 1.1) < 1e-9 && y[0] < 1e-9 && Math.min(Math.abs(x[0] - s * (w / 2 - 0.08)), Math.abs(x[1] - s * (w / 2 - 0.08))) < 0.051 && x[1] - x[0] < 0.11)
        if (beside === 'road') {
          expect(Math.max(...posts.map(([, , z]) => z[1])), label(i)).toBeGreaterThan(-0.75)
          expect(Math.min(...posts.map(([, , z]) => z[0])), label(i)).toBeLessThan(-d + 0.2)
        } else if (!orchard) expect(posts.length, label(i)).toBe(0)
      }
    })
  })

  it('has a farm with a barn, its drive straight from the lane to the barn\'s doors, and no window in the barn', () => {
    let farms = 0
    each((house, site, name) => {
      expect(house.drive !== undefined, name).toBe(house.worn.front === 'farm')
      if (!house.drive) return
      farms += 1
      expect(site.w >= 13 && site.d >= 18, name).toBe(true)
      const { x0, x1, z0, z1 } = house.drive
      expect([z1, x1 - x0], name).toEqual([0, expect.closeTo(3, 9)])
      // the planks of the two leaves, set back in the wall the drive ends at
      const planks = ['door0', 'door1', 'door2'].flatMap((paint) => painted(house, paint as Paint)).filter(([, y, z]) => y[1] - y[0] > 2.7 && Math.abs(z[1] - (z0 - 0.12)) < 1e-6 && z[1] - z[0] < 1e-6)
      const [a, b] = [Math.min(...planks.map(([x]) => x[0])), Math.max(...planks.map(([x]) => x[1]))]
      expect(planks.length, name).toBeGreaterThanOrEqual(12)
      expect(a - x0 > 0.1 && a - x0 < 0.25 && x1 - b > 0.1 && x1 - b < 0.25, `${name}: ${a} ${b} in ${x0} ${x1}`).toBe(true)
      // behind the front its doors are in, as wide as it is, there is no pane
      const inBarn = panesOf(house).filter(({ axis, at, middle }) => Math.abs((axis === 2 ? middle : at) - (x0 + x1) / 2) < 3.11 && (axis === 2 ? at : middle) < z0 + 0.01)
      expect(inBarn.length, name).toBe(0)
    })
    expect(farms).toBeGreaterThan(50)
  })

  it('has an orchard behind some: four to nine fruit trees in rows, fenced, with a gap to go in', () => {
    let seen = 0
    each((house, { w, d }, name) => {
      const trees = house.plants.filter(({ kind }) => kind === 'fruit-tree')
      if (trees.length === 0) return
      seen += 1
      expect(trees.length >= 4 && trees.length <= 9, `${name}: ${trees.length}`).toBe(true)
      const front = Math.max(...trees.map(({ z }) => z))
      const rails = painted(house, 'wood').filter(([x, y, z]) => Math.abs(y[0] - 0.88) < 1e-6 && Math.abs(y[1] - 0.98) < 1e-6 && x[1] - x[0] > 0.3 && z[1] - z[0] < 1e-6)
      const before = rails.filter(([, , z]) => z[0] > front).map(([x]) => x).sort((a, b) => a[0] - b[0])
      // the two stretches of the fence before it, each seen from its two sides
      const opening = Math.max(...before.slice(1).map((x, k) => x[0] - before[k][1]))
      expect(opening, name).toBeGreaterThan(1.1)
      expect(opening, name).toBeLessThan(1.6)
      expect(rails.some(([x, , z]) => z[0] < -d + 0.1 && x[1] - x[0] > w - 0.6), name).toBe(true)
    })
    expect(seen).toBeGreaterThan(100)
  })

  it('keeps its crowns on the lot, clear of the house and hardly into each other, and its trunks clear of the ways', () => {
    const reachOf: Record<string, number> = { 'lawn-tree': LAWN_TREE / 2, 'tall-tree': TALL_TREE / 2, 'garden-tree': 1.4, 'fruit-tree': FRUIT_TREE / 2, 'bed-shrub': 0.5 }
    each((house, { w, d }, name) => {
      const walls = boxesOf(house).filter(([, y]) => y[1] > 2.2)
      const ways: Rect[] = waysOf(house)
      const plants = house.plants.filter(({ kind }) => kind in reachOf)
      const trees = plants.filter(({ kind }) => kind !== 'bed-shrub')
      trees.forEach((a, k) => {
        for (const b of trees.slice(k + 1)) expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z)), `${name}: two crowns`).toBeGreaterThanOrEqual(reachOf[a.kind] + reachOf[b.kind] - 0.4 - 1e-9)
      })
      for (const { kind, x, z } of plants) {
        const reach = reachOf[kind]
        expect(Math.abs(x) + reach, `${name}: ${kind}`).toBeLessThanOrEqual(w / 2)
        expect(z + reach <= 0 && z - reach >= -d, `${name}: ${kind}`).toBe(true)
        const foot = kind === 'bed-shrub' ? 0.5 : 0.3
        expect(ways.some((p) => x > p.x0 - foot && x < p.x1 + foot && z > p.z0 - foot && z < p.z1 + foot), `${name}: ${kind} in the way`).toBe(false)
        if (kind !== 'bed-shrub') expect(walls.some(([a, , b]) => a[1] > x - reach && a[0] < x + reach && b[1] > z - reach && b[0] < z + reach), `${name}: ${kind} in the house`).toBe(false)
      }
    })
  })

  it('has a stone porch before some doors, off the lane and clear of the one next to it, and a gate standing open in some ways', () => {
    let [porches, gates] = [0, 0]
    each((house, _, name) => {
      const floors = painted(house, 'path').filter(([x, y, z]) => y[1] - y[0] < 1e-6 && y[0] > 0.05 && Math.abs(x[1] - x[0] - (2 * PORCH.half - 0.6)) < 1e-6 && Math.abs(z[1] - z[0] - (PORCH.out - 0.02)) < 1e-6)
      const middles = [...new Set(floors.map(([x]) => Math.round(((x[0] + x[1]) / 2) * 1000) / 1000))].sort((a, b) => a - b)
      if (middles.length > 0) porches += 1
      // under its own small roof, which reaches 0.1 m farther than its walls
      middles.slice(1).forEach((x, k) => expect(x - middles[k], `${name}: two porches`).toBeGreaterThan(2 * (PORCH.half + 0.1)))
      for (const [, , z] of floors) expect(z[1], `${name}: a porch on the lane`).toBeLessThan(-1.05)
      if (painted(house, 'wood').some(([x, y, z]) => y[0] > 0.1 && y[1] < 1.2 && x[1] - x[0] < 1e-6 && z[1] < -0.5 && z[1] > -0.53 && z[1] - z[0] > 0.9)) gates += 1
    })
    expect(porches).toBeGreaterThan(30)
    expect(gates).toBeGreaterThan(180)
  })
})

describe('the widths of a village lane', () => {
  it('fill every run exactly, mostly 10 to 19 m', () => {
    for (let i = 0; i <= 1130; i += 1) {
      const run = 8 + i * 0.1
      const widths = laneWidths(run, seededRandom(i))
      expect(widths.reduce((a, b) => a + b, 0)).toBeCloseTo(run, 9)
      expect(Math.max(...widths), `${run}`).toBeLessThanOrEqual(19 + 1e-9)
      if (run >= 20) expect(Math.min(...widths), `${run}`).toBeGreaterThanOrEqual(10 - 1e-9)
      else expect(Math.min(...widths), `${run}`).toBeGreaterThanOrEqual(8 - 1e-9)
    }
  })

  it('are not all alike', () => {
    const all = Array.from({ length: 40 }, (_, i) => laneWidths(68, seededRandom(i))).flat()
    expect(Math.min(...all)).toBeLessThan(11.5)
    expect(Math.max(...all)).toBeGreaterThan(16)
  })
})
