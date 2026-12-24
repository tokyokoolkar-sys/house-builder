// v53: the American suburb's houses (SPEC v53 rules 28 to 34).
import { describe, expect, it } from 'vitest'
import { seededRandom } from '../../../core/random'
import { LAWN_TREE, TALL_TREE, type Beside, type HouseSite } from './neighbour'
import { PAINTS, type Paint } from './paints'
import { lawnWidths, suburb } from './suburb'
import type { Vec } from './faces'
import { insideOf, looker, trianglesOf } from './testFaces'
import { boxesOf, describeHouse, everything } from './testHouse'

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

/** Every upright pane of a house: which way it looks, where its plane is, and its extent along the wall and up. */
const panesOf = ({ glass }: (typeof houses)[number]) => {
  const panes: { axis: 0 | 2; way: 1 | -1; at: number; u: [number, number]; y: [number, number]; middle: number }[] = []
  const triangles = trianglesOf(glass)
  for (let k = 0; k < triangles.length; k += 2) {
    const corners = [...triangles[k], ...triangles[k + 1]]
    const over = (n: 0 | 1 | 2): [number, number] => [Math.min(...corners.map((c) => c[n])), Math.max(...corners.map((c) => c[n]))]
    const axis = over(0)[1] - over(0)[0] < 1e-6 ? 0 : 2
    const [a, b, c] = triangles[k]
    const [p, q] = [[b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]]
    const out = axis === 0 ? p[1] * q[2] - p[2] * q[1] : p[0] * q[1] - p[1] * q[0]
    const u = over(axis === 0 ? 2 : 0)
    panes.push({ axis, way: out > 0 ? 1 : -1, at: over(axis)[0], u, y: over(1), middle: (u[0] + u[1]) / 2 })
  }
  return panes
}
/** The chimney that goes up an end wall: which end, its outer face, its middle along z and how high it is; none on a ranch. */
const chimneyOf = (i: number) => {
  const { min, max } = houses[i].hull.bounds()!
  const stack = painted(i, 'accent1').filter(([, y]) => y[1] > max[1] + 0.3)
  const [x0, x1] = [Math.min(...stack.map(([x]) => x[0])), Math.max(...stack.map(([x]) => x[1]))]
  const side = x1 > max[0] ? 1 : -1
  expect(side > 0 || x0 < min[0], label(i)).toBe(true)
  return { side, face: side > 0 ? x1 : x0, z: (Math.min(...stack.map(([, , z]) => z[0])) + Math.max(...stack.map(([, , z]) => z[1]))) / 2, high: max[1] }
}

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
      // the garage that comes forward too
      expect(max[2], label(i)).toBeLessThanOrEqual(-2.5 + 1e-9)
      if (sites[i].d >= 20) expect(max[2], label(i)).toBeLessThanOrEqual(-3.7)
      expect(min[2], label(i)).toBeGreaterThanOrEqual(-sites[i].d + 0.8 - 1e-9)
      // the glass door at the back stands a little inside the house's own back wall
      const out = panesOf(houses[i]).filter(({ axis, way, y }) => axis === 2 && way < 0 && y[1] - y[0] > 2)
      expect(out.length, label(i)).toBe(1)
      expect(out[0].at, label(i)).toBeGreaterThanOrEqual(-sites[i].d + 1.5)
    })
  })

  it('has nothing nearer to the street than 2.5 m on the shallowest lots, and a drive all the same', () => {
    for (let i = 0; i < 120; i += 1) {
      const site = { ...sites[i % sites.length], w: 14 + (i % 13), d: 10 + (i % 5) * 0.6, seed: 77 + i * 7919 }
      const { hull, drive, worn } = suburb(site)
      expect(hull.bounds()!.max[2], `${worn.front} ${site.w} by ${site.d}, seed ${site.seed}`).toBeLessThanOrEqual(-2.5 + 1e-9)
      expect(drive!.z1 - drive!.z0, `${worn.front} ${site.w} by ${site.d}, seed ${site.seed}`).toBeGreaterThanOrEqual(2.5 - 1e-9)
    }
  })

  it('is of none of the kinds of the two houses before it', () => {
    const row: string[] = []
    let before: HouseSite['before'] = null
    for (let i = 0; i < 80; i += 1) {
      before = suburb({ ...sites[i % sites.length], seed: i * 104729, before }).worn
      expect(row.slice(-2), `house ${i}`).not.toContain(before.front)
      row.push(before.front)
    }
  })

  it('has nothing standing in its drive or in the way to its door, and a mailbox beside them', () => {
    houses.forEach((house, i) => {
      const boxes = boxesOf(house)
      for (const way of [...house.paved, ...(house.drive ? [house.drive] : [])]) {
        // but for the boards round the door they end at
        const inside = boxes.filter(([x, y, z]) => y[0] < 1.9 && y[1] > 0.05 && x[1] > way.x0 + 0.01 && x[0] < way.x1 - 0.01 && z[1] > way.z0 + 0.1 && z[0] < way.z1 - 0.01)
        expect(inside.length, label(i)).toBe(0)
      }
      expect(painted(i, 'wood').some(([, y, z]) => y[0] < 1e-6 && Math.abs(y[1] - 1) < 1e-6 && z[0] > -0.5), label(i)).toBe(true)
    })
  })

  it('has its chimney out past the edge of its roof, and no window behind it', () => {
    houses.forEach((house, i) => {
      if (house.worn.front === 'ranch') return
      const { side, face, z, high } = chimneyOf(i)
      const look = looker(everything(house))
      for (let y = 0.3; y < high; y += 0.13) {
        for (const off of [-0.5, 0, 0.5]) {
          // the brick itself, or the band round its top a little before it: nothing crosses it
          const met = look([side * 20, y, z + off], [-side, 0, 0]) - (20 - Math.abs(face))
          expect(met > -1e-6 && met < 0.07, `${label(i)} at ${y}: ${met}`).toBe(true)
        }
      }
      for (const { axis, way, at, u, y } of panesOf(house)) {
        if (axis !== 0 || way !== side || u[1] - u[0] < 0.7) continue
        for (const p of [u[0] + 0.06, u[1] - 0.06]) expect(look([at + side * 3, y[0] + 0.1, p], [-side, 0, 0]), `${label(i)}: a window at ${p}`).toBeGreaterThan(2.8)
      }
    })
  })

  it('has every window clear of the garage and its roof, and of every other window', () => {
    // many: one house in sixty has an attic window right over the garage
    Array.from({ length: 600 }, (_, i) => ({ ...sites[i % sites.length], w: 16 + (i % 21) * 0.5, d: 20 + (i % 10), seed: 5 + i * 7919 })).forEach((site) => {
      const house = suburb(site)
      const name = `${house.worn.front}, seed ${site.seed}, ${site.w} by ${site.d}`
      const covered = insideOf(trianglesOf(house.hull))
      // not the row of little ones in a garage's door
      const panes = panesOf(house).filter(({ y }) => y[1] - y[0] > 0.4)
      for (const { axis, way, at, u, y } of panes) {
        // a hand's breadth before the wall, down to under the sill by the thickness of a roof
        for (const p of [u[0] - 0.07, (u[0] + u[1]) / 2, u[1] + 0.07]) {
          for (const v of [y[0] - 0.22, y[1]]) expect(covered(axis === 0 ? [at + way * 0.25, v, p] : [p, v, at + way * 0.25]), `${name}: ${axis} ${way} ${p} ${v}`).toBe(false)
        }
      }
      panes.forEach((a, k) => {
        for (const b of panes.slice(k + 1)) {
          if (a.axis !== b.axis || a.way !== b.way || Math.abs(a.at - b.at) > 0.05) continue
          expect(Math.max(a.u[0] - b.u[1], b.u[0] - a.u[1], a.y[0] - b.y[1], b.y[0] - a.y[1]), name).toBeGreaterThan(0.25)
        }
      })
    })
  })

  it('has a fence that ends at the house', () => {
    let fenced = 0
    houses.forEach((house, i) => {
      const covered = insideOf(trianglesOf(house.hull))
      const boards = painted(i, 'wood').filter(([, y]) => y[1] > 1.5)
      if (boards.length > 0) fenced += 1
      for (const [x, y, z] of boards) {
        if (x[1] - x[0] > 0.04) for (const p of [x[0] + 0.02, x[1] - 0.02]) expect(covered([p, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2]), `${label(i)} at ${p}`).toBe(false)
      }
    })
    expect(fenced).toBeGreaterThan(houses.length / 5)
  })

  it('has eaves that run straight on over the door of a cape or a colonial', () => {
    let seen = 0
    houses.forEach((house, i) => {
      if (house.worn.front !== 'cape' && house.worn.front !== 'colonial') return
      const { x0, x1 } = house.paved[0]
      const door = (x0 + x1) / 2
      const look = looker(everything(house))
      const wall = Math.max(...panesOf(house).filter(({ axis, way, middle }) => axis === 2 && way > 0 && Math.abs(middle - door) < 3.5).map(({ at }) => at)) + 0.1
      for (let y = 2.4; y < 7; y += 0.02) {
        const [left, over, right] = [-1.55, 0, 1.55].map((off) => look([door + off, y, 5], [0, 0, -1]))
        // both beside the door look at the same thing well out before the wall: the eaves
        if (Math.abs(left - right) > 1e-6 || left > 5 - wall - 0.3) continue
        seen += 1
        expect(over, `${label(i)} at ${y}`).toBeCloseTo(left, 6)
      }
    })
    expect(seen).toBeGreaterThan(200)
  })

  it('keeps a yard on both sides of the house', () => {
    houses.forEach((house, i) => {
      const { w, d } = sites[i]
      for (const [x, , z] of boxesOf(house).filter(([, y]) => y[1] > 1.8)) {
        if (z[1] > -d + 0.2) expect(Math.min(x[0] + w / 2, w / 2 - x[1]), label(i)).toBeGreaterThan(0.05)
      }
      const { min, max } = house.hull.bounds()!
      expect(Math.min(min[0] + w / 2, w / 2 - max[0]), label(i)).toBeGreaterThanOrEqual((w < 14 ? 0.95 : 1.25) - 1e-9)
    })
  })

  it('has windows on all four sides, and a way out to the garden', () => {
    houses.forEach(({ glass, worn }, i) => {
      const panes = trianglesOf(glass)
      const flat = (k: 0 | 2, way: 1 | -1) => panes.some((t) => Math.abs(t[0][k] - t[1][k]) + Math.abs(t[0][k] - t[2][k]) < 1e-6 && Math.sign((t[1][1] - t[0][1]) * (t[2][2 - k] - t[0][2 - k]) - (t[1][2 - k] - t[0][2 - k]) * (t[2][1] - t[0][1])) === way)
      expect([flat(0, 1), flat(0, -1), flat(2, 1), flat(2, -1)], `${worn.front} ${label(i)}`).toEqual([true, true, true, true])
    })
  })

  it('keeps its crowns on the lot, clear of the house and hardly into each other, its trunks clear of the ways', () => {
    houses.forEach((house, i) => {
      const { w, d } = sites[i]
      const walls = boxesOf(house).filter(([, y]) => y[1] > 2.2)
      const ways = [...house.paved, ...(house.drive ? [house.drive] : [])]
      const reachOf = (kind: string) => ({ 'lawn-tree': LAWN_TREE / 2, 'tall-tree': TALL_TREE / 2, 'garden-tree': 1.4, 'bed-shrub': 0.5 })[kind]!
      const trees = house.plants.filter(({ kind }) => kind !== 'bed-shrub')
      trees.forEach((a, k) => {
        for (const b of trees.slice(k + 1)) expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z)), `${label(i)}: two crowns`).toBeGreaterThanOrEqual(reachOf(a.kind) + reachOf(b.kind) - 0.4 - 1e-9)
      })
      for (const { kind, x, z } of house.plants) {
        const reach = reachOf(kind)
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
