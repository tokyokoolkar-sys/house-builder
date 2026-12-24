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
// a porch of these three would only just miss the gable beside it, or not
many.push(...[[16, 10], [12.1, 36], [16.4, 229]].map(([w, seed]): HouseSite => ({ w, d: 24, seed, left: 'house', right: 'house', before: null })))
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
      for (const [axis, way] of [[2, 1], [2, -1], [0, 1], [0, -1]] as const) {
        const wide = (low: number, high: number) => panes.filter((p) => p.axis === axis && p.way === way && p.y[0] > low && p.y[0] < high && p.u[1] - p.u[0] > 0.65).map((p) => p.u[1] - p.u[0])
        const [below, above] = [wide(0.9, 1), wide(3.1, 3.25)]
        if (above.length > 0 && below.length > 0) expect(Math.max(...above), `${name}: ${axis} ${way}`).toBeLessThanOrEqual(Math.max(...below) + 1e-9)
      }
    })
  })

  it('has every window clear of the house, of a hood, a porch, a barn, and of every other window', () => {
    each((house, _, name) => {
      const covered = insideOf(trianglesOf(house.hull))
      const look = looker(everything(house))
      const panes = panesOf(house)
      for (const { axis, way, at, u, y } of panes) {
        for (const p of [u[0] - 0.05, (u[0] + u[1]) / 2, u[1] + 0.05]) for (const v of [y[0] - 0.15, y[1]]) expect(covered(axis === 0 ? [at + way * 0.25, v, p] : [p, v, at + way * 0.25]), `${name}: ${axis} ${way} ${p} ${v}`).toBe(false)
        // from an arm's length before the glass nothing is between, but for its own bars and sill, nor before the sill
        for (const p of [u[0] + 0.1, (u[0] + u[1]) / 2, u[1] - 0.1]) for (const v of [y[0] - 0.04, y[0] + 0.1, y[1] - 0.12]) expect(look(axis === 0 ? [at + way * 0.9, v, p] : [p, v, at + way * 0.9], axis === 0 ? [-way, 0, 0] : [0, 0, -way]), `${name}: before a window at ${p} ${v}`).toBeGreaterThan(v < y[0] ? 0.65 : 0.75)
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
        else if (!gaps.some(([a, b]) => x > a - 0.65 && x < b + 0.65)) expect(there, `${name}: open at ${x}`).toBe(true)
      }
      for (const [a, b] of hedges) {
        expect(a, name).toBeGreaterThanOrEqual(-w / 2 - (site.left === 'house' ? 0.101 : 1e-9))
        expect(b, name).toBeLessThanOrEqual(w / 2 + (site.right === 'house' ? 0.101 : 1e-9))
      }
      // the pieces of a hedge grow into each other
      const row = [...hedges].sort((a, b) => a[0] - b[0])
      row.slice(1).forEach(([a], k) => {
        const apart = a - row[k][1]
        expect(apart <= -0.165 || gaps.some(([p, q]) => p > row[k][1] - 1e-9 && q < a + 1e-9), `${name}: ${apart}`).toBe(true)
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

  it('is narrow from front to back, or from side to side where its end is to the lane', () => {
    each((house, { d }, name) => {
      if (d < 18) return
      const { min, max } = house.hull.bounds()!
      const kind = house.worn.front
      const through = kind === 'gable' ? max[0] - min[0] : max[2] - min[2]
      // a wing's gable comes 0.5 to 1.5 m forward; at a farm the barn is in this too
      if (kind !== 'farm') expect(through >= (kind === 'wing' ? 5.9 : 5.4) - 1e-9 && through <= (kind === 'wing' ? 7.7 : 6.2) + 1e-9, `${name}: ${through}`).toBe(true)
    })
  })

  it('has one to four dormers in a low roof, each over a door or a window and a little way up the roof', () => {
    const counts = new Set<number>()
    each((house, _, name) => {
      if (house.worn.front !== 'cottage') return
      const front = house.hull.bounds()!.max[2]
      const panes = panesOf(house).filter(({ axis, way }) => axis === 2 && way > 0)
      const dormers = panes.filter(({ at, y }) => at < front - 0.15 && y[0] > 2.5)
      const bays = [...panes.filter(({ at, y }) => at > front - 0.15 && y[0] < 1.5).map(({ middle }) => middle), ...house.paved.map(({ x0, x1 }) => (x0 + x1) / 2)]
      expect(dormers.length >= 1 && dormers.length <= 4, `${name}: ${dormers.length} dormers`).toBe(true)
      for (const { at, middle } of dormers) {
        expect(Math.min(...bays.map((u) => Math.abs(u - middle))), name).toBeLessThan(0.02)
        // its wall, which its window is set back in
        expect(front - at, name).toBeGreaterThan(0.25)
      }
      counts.add(dormers.length)
    })
    expect(counts).toEqual(new Set([1, 2, 3, 4]))
  })

  it('has a lower part at the end of some cottages and behind some houses that stand with their end to the lane', () => {
    for (const kind of ['cottage', 'gable']) {
      const all = manyHouses.filter((house) => house.worn.front === kind)
      const more = all.filter((house) => house.hull.count > Math.min(...all.map((h) => h.hull.count)))
      expect(more.length / all.length, kind).toBeGreaterThan(0.15)
      expect(more.length / all.length, kind).toBeLessThan(0.75)
    }
  })

  it('has its chimneys on the ridge near its ends, high over the roof, and one more between two homes', () => {
    each((house, _, name) => {
      const kind = house.worn.front
      if (kind === 'farm') return
      const hull = trianglesOf(house.hull).flat()
      const ridge = Math.max(...hull.map((p) => p[1]))
      const along = kind === 'gable' ? 2 : 0
      const line = hull.filter((p) => p[1] > ridge - 1e-6).map((p) => p[along])
      const [a, b] = [Math.min(...line), Math.max(...line)]
      const shafts = painted(house, house.worn.wall as Paint).filter((box) => box[1][1] > ridge + 0.5 && box[1][1] - box[1][0] > 0.6 && box[along][1] - box[along][0] > 0.3)
      const middles = [...new Set(shafts.map((box) => Math.round(((box[along][0] + box[along][1]) / 2) * 100) / 100))]
      expect(middles.length, name).toBeGreaterThanOrEqual(kind === 'pair' ? 3 : 1)
      for (const at of middles) expect(Math.min(Math.abs(at - a - 0.46), Math.abs(at - b + 0.46), kind === 'pair' ? Math.abs(at - (a + b) / 2) : 9), `${name}: a chimney at ${at} of ${a} to ${b}`).toBeLessThan(0.011)
    })
  })

  it('has a window in some of its ends, and none in the end of a farmhouse towards the barn beside it', () => {
    const windowed = manyHouses.filter((house) => ['cottage', 'pair', 'wing'].includes(house.worn.front) && panesOf(house).some(({ axis }) => axis === 0))
    expect(windowed.length).toBeGreaterThan(200)
    let beside = 0
    each((house, { d }, name) => {
      if (!house.drive || Math.abs(house.drive.z0 - (-d + 0.45 + 5.2)) < 1e-6) return
      beside += 1
      const barn = Math.sign(house.drive.x0 + house.drive.x1)
      expect(panesOf(house).filter(({ axis, way }) => axis === 0 && way === barn).length, name).toBe(0)
    })
    expect(beside).toBeGreaterThan(15)
  })

  it('has every stone over a window inside its wall, also up in a gable', () => {
    each((house, _, name) => {
      const inside = insideOf(trianglesOf(house.hull))
      for (const [x, y, z] of painted(house, 'trim')) {
        if (z[1] - z[0] > 1e-9 || Math.abs(y[1] - y[0] - 0.15) > 1e-9 || y[0] < 2.5) continue
        const deep = inside([(x[0] + x[1]) / 2, y[0], z[0] - 0.2]) ? -0.2 : 0.2
        for (const at of [x[0], x[1]]) expect(inside([at, y[1], z[0] + deep]), `${name}: at ${at} ${y[1]} ${z[0]}`).toBe(true)
      }
    })
  })

  it('has a barn of stone with slits, or of boards, and a loft door where its gable is to the lane; a field gate at some', () => {
    const seen = { stone: 0, boards: 0, lofts: 0, gates: 0, farms: 0 }
    each((house, { d }, name) => {
      if (!house.drive) return
      seen.farms += 1
      const { x0, x1, z0 } = house.drive
      const wood = painted(house, 'wood')
      const strips = wood.filter(([x, y, z]) => Math.abs(z[1] - z0 - 0.022) < 1e-6 && z[1] - z[0] < 1e-9 && Math.abs(x[1] - x[0] - 0.05) < 1e-6 && Math.abs(y[0] - 0.42) < 1e-6)
      const slits = painted(house, 'dark').filter(([, y]) => Math.abs(y[1] - y[0] - 0.8) < 1e-6)
      expect(strips.length > 3 !== slits.length > 3, `${name}: ${strips.length} strips, ${slits.length} slits`).toBe(true)
      seen[slits.length > 3 ? 'stone' : 'boards'] += 1
      const lofts = (['door0', 'door1', 'door2'] as const).flatMap((paint) => painted(house, paint)).filter(([x, y, z]) => y[0] > 3.5 && y[1] < 5 && Math.abs(z[1] - z0 + 0.12) < 1e-6 && x[0] > x0 && x[1] < x1)
      expect(lofts.length > 0, `${name}: a loft door`).toBe(Math.abs(z0 - (-d + 0.45 + 5.2)) > 1e-6)
      if (wood.some(([x, , z]) => Math.abs(z[1] - z[0] - 2.995) < 1e-6 && x[1] - x[0] < 0.1)) seen.gates += 1
    })
    expect(Math.min(seen.stone, seen.boards) / seen.farms).toBeGreaterThan(0.3)
    expect(seen.gates / seen.farms).toBeGreaterThan(0.4)
    expect(seen.gates / seen.farms).toBeLessThan(0.8)
  })

  it('hangs a gate where a wall or a hedge ends, never alone', () => {
    each((house, _, name) => {
      const ends = [...wallsOf(house), ...hedgesOf(house)].flat()
      const posts = painted(house, 'wood').filter(([x, y, z]) => Math.abs(z[1] + 0.405) < 1e-6 && z[1] - z[0] < 1e-9 && Math.abs(x[1] - x[0] - 0.11) < 1e-6 && y[0] < 1e-9)
      for (const [x] of posts) expect(Math.min(...ends.map((end) => Math.abs(end - (x[0] + x[1]) / 2))), name).toBeLessThan(0.17)
    })
  })

  it('has a door to the garden for every home, with a step before it', () => {
    each((house, _, name) => {
      const steps = painted(house, 'path').filter(([x, y, z]) => y[1] - y[0] < 1e-9 && y[0] > 0.05 && Math.abs(x[1] - x[0] - 1.36) < 1e-6 && Math.abs(z[1] - z[0] - 0.45) < 1e-6)
      const behind = steps.filter(([, , z]) => !house.paved.some((p) => Math.abs(p.z0 - z[1]) < 1e-6))
      expect(new Set(behind.map(([x]) => x[0])).size, name).toBe(house.worn.front === 'pair' ? 2 : 1)
    })
  })

  it('has rooms that light one by one, and in a pair no room that both homes share', () => {
    each((house, _, name) => {
      const panes = panesOf(house).map(({ axis, way, at, middle }, k) => ({ x: axis === 2 ? middle : at + way, room: house.glass.rooms[2 * k] }))
      expect(new Set(panes.map(({ room }) => room)).size, name).toBeGreaterThanOrEqual(3)
      if (house.worn.front !== 'pair') return
      const { min, max } = house.hull.bounds()!
      const party = (min[0] + max[0]) / 2
      // the middle one of an odd number at the back is in the left home
      const roomsOf = (side: 1 | -1) => new Set(panes.filter(({ x }) => (x - party) * side > 0.1).map(({ room }) => room))
      const shared = [...roomsOf(1)].filter((room) => roomsOf(-1).has(room))
      expect(shared, name).toEqual([])
    })
  })

  it('has trees and shrubs in most gardens, of every kind there is', () => {
    const having = (kind: string) => manyHouses.filter(({ plants }) => plants.some((p) => p.kind === kind)).length / manyHouses.length
    for (const [kind, least] of [['bed-shrub', 0.4], ['garden-tree', 0.2], ['tall-tree', 0.15], ['lawn-tree', 0.2]] as const) expect(having(kind), kind).toBeGreaterThan(least)
  })

  it('has a stone porch before some doors, off the lane and clear of the one next to it and of the gable beside it, and a gate standing open in some ways', () => {
    let [porches, gates] = [0, 0]
    each((house, _, name) => {
      const floors = painted(house, 'path').filter(([x, y, z]) => y[1] - y[0] < 1e-6 && y[0] > 0.05 && Math.abs(x[1] - x[0] - (2 * PORCH.half - 0.6)) < 1e-6 && Math.abs(z[1] - z[0] - (PORCH.out - 0.02)) < 1e-6)
      const middles = [...new Set(floors.map(([x]) => Math.round(((x[0] + x[1]) / 2) * 1000) / 1000))].sort((a, b) => a - b)
      if (middles.length > 0) porches += 1
      // under its own small roof, which reaches 0.1 m farther than its walls
      middles.slice(1).forEach((x, k) => expect(x - middles[k], `${name}: two porches`).toBeGreaterThan(2 * (PORCH.half + 0.1)))
      for (const [, , z] of floors) expect(z[1], `${name}: a porch on the lane`).toBeLessThan(-1.05)
      const inside = insideOf(trianglesOf(house.hull))
      for (const [x, , z] of floors) for (const s of [-1, 1]) expect(inside([(x[0] + x[1]) / 2 + s * (PORCH.half + 0.1), 1, z[0] + 0.3]), `${name}: a porch in a wall`).toBe(false)
      if (painted(house, 'wood').some(([x, y, z]) => y[0] > 0.1 && y[1] < 1.2 && x[1] - x[0] < 1e-6 && z[1] < -0.5 && z[1] > -0.53 && z[1] - z[0] > 0.9)) gates += 1
    })
    expect(porches).toBeGreaterThan(25)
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
