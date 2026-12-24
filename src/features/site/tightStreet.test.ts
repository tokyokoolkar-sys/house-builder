// v53: the tight Japanese street round the lot (SPEC v53 rules 22 to 27): what is its own; countryStreets.test.ts has the rest.
import { describe, expect, it } from 'vitest'
import { seededRandom } from '../../core/random'
import { PAINTS, type Paint } from '../street/neighbours/paints'
import { flickers, seenInto, trianglesOf, type Triangle } from '../street/neighbours/testFaces'
import { placed } from '../street/neighbours/neighbourGeometry'
import { wirePoles, wires } from '../street/wires'
import { boxesNear, CARRIAGE_WIDTH, roadBox, type Box } from './street'
import { runsOf, streetsOf } from './testStreet'

const streets = streetsOf('japanese')
const point = (x: number, z: number): Box => ({ minX: x, maxX: x, minZ: z, maxZ: z })

describe('the houses of a tight street', () => {
  it('differ from the two before them', () => {
    for (const { street, name } of streets) {
      for (const run of runsOf(street)) {
        const fronts = run.map(({ neighbour }) => neighbour!.house.worn.front)
        fronts.forEach((front, i) => expect(fronts.slice(Math.max(0, i - 2), i), `${name} ${fronts}`).not.toContain(front))
      }
    }
  })
})

describe('the wire poles of a tight street', () => {
  it('stand in one line on the far side of every road, 9 to 32 m apart, from one end of the map to the other', () => {
    for (const { lot, street, name } of streets) {
      expect(street.wires.map(({ side }) => side).sort(), name).toEqual(street.roads.map(({ side }) => side).sort())
      for (const { side, poles } of street.wires) {
        const level = side === 'top' || side === 'bottom'
        const at = poles.map(({ x, z }) => (level ? x : z))
        const over = new Set(poles.map(({ x, z }) => (level ? z : x)))
        expect(over.size, name).toBe(1)
        expect(Math.abs([...over][0]), name).toBeCloseTo((level ? lot.d : lot.w) / 2 + 9.6, 6)
        for (let i = 1; i < at.length; i += 1) {
          expect(at[i] - at[i - 1], `${name} ${side}`).toBeGreaterThanOrEqual(9 - 1e-6)
          expect(at[i] - at[i - 1], `${name} ${side}`).toBeLessThanOrEqual(32)
        }
        const [low, high] = level ? [street.extent.minX, street.extent.maxX] : [street.extent.minZ, street.extent.maxZ]
        expect(at[0] - low, `${name} ${side}`).toBeLessThan(11)
        expect(high - at[at.length - 1], `${name} ${side}`).toBeLessThan(11)
      }
    }
  })

  it('keep off every carriageway, and share the one where two lines cross', () => {
    for (const { street, name } of streets) {
      for (const { x, z } of street.wires.flatMap(({ poles }) => poles)) {
        for (const road of street.roads) {
          const box = roadBox(road)
          const kerb = (road.width - CARRIAGE_WIDTH) / 2
          const level = road.z0 === road.z1
          const carriage = level ? { ...box, minZ: box.minZ + kerb, maxZ: box.maxZ - kerb } : { ...box, minX: box.minX + kerb, maxX: box.maxX - kerb }
          expect(boxesNear(point(x, z), carriage, 0.2), `${name} ${x} ${z}`).toBe(false)
        }
      }
      if (new Set(street.roads.map(({ side }) => side === 'top' || side === 'bottom')).size === 2) {
        const [a, b] = street.wires.map(({ poles }) => new Set(poles.map(({ x, z }) => `${x.toFixed(3)} ${z.toFixed(3)}`)))
        expect([...a].filter((place) => b.has(place)).length, name).toBe(1)
      }
    }
  })

  it('carry the only lamps, one each, all hanging out towards the road', () => {
    for (const { street, name } of streets) {
      const places = new Set(street.wires.flatMap(({ poles }) => poles.map(({ x, z }) => `${x} ${z}`)))
      expect(street.lights.length, name).toBe(places.size)
      for (const { x, z, facing } of street.lights) {
        const [dx, dz] = { 0: [0, 1], 90: [1, 0], 180: [0, -1], 270: [-1, 0] }[facing]
        expect(places.has(`${x} ${z}`), name).toBe(true)
        expect(street.roads.some((road) => boxesNear(point(x + dx * 1.15, z + dz * 1.15), roadBox(road), 0)), name).toBe(true)
      }
      expect(street.trees, name).toEqual([])
    }
  })

  it('stand between two lots, but at a corner or the end of the map', () => {
    for (const { street, name } of streets) {
      for (const { side, poles } of street.wires) {
        const level = side === 'top' || side === 'bottom'
        const joints = street.lots.filter((lot) => lot.far && lot.side === side).flatMap(({ cx, cz, w }) => [-w / 2, w / 2].map((half) => (level ? cx : cz) + half))
        const shared = new Set(street.wires.filter((line) => line.side !== side).flatMap((line) => line.poles.map(({ x, z }) => `${x} ${z}`)))
        poles.slice(1, -1).filter(({ x, z }) => !shared.has(`${x} ${z}`)).forEach(({ x, z }) => {
          expect(Math.min(...joints.map((at) => Math.abs(at - (level ? x : z)))), `${name} ${side}`).toBeLessThan(1e-6)
        })
      }
    }
  })
})

describe('the wires', () => {
  it('hang over no lot, and at least half a metre from every house', () => {
    for (const { lot, street, name } of streets) {
      const lines = trianglesOf(wires(street.wires)).flat()
      const ours: Box = { minX: -lot.w / 2, maxX: lot.w / 2, minZ: -lot.d / 2, maxZ: lot.d / 2 }
      expect(lines.filter(([x, , z]) => boxesNear(point(x, z), ours, 0)).length, name).toBe(0)
      expect(Math.min(...lines.map(([, y]) => y)), name).toBeGreaterThan(5.4)
      for (const { side, poles } of street.wires) {
        const level = side === 'top' || side === 'bottom'
        const sign = side === 'top' || side === 'left' ? -1 : 1
        const edge = (level ? lot.d : lot.w) / 2 + 10
        // looked at along the road: how far past its edge, and how high
        const seen = (spots: readonly (readonly number[])[]) => [...new Map(spots.map(([x, y, z]) => [(level ? z : x) * sign - edge, y] as const).map((spot) => [spot.map((v) => v.toFixed(2)).join(' '), spot])).values()]
        // every house beyond the road's edge: those along it, and the end one of the other road's row
        const edges = new Map<string, readonly [readonly [number, number], readonly [number, number]]>()
        for (const { neighbour, facing } of street.lots) {
          for (const triangle of trianglesOf(neighbour!.house.solid)) {
            if (triangle.every(([, y]) => y < 4)) continue
            const flat = triangle.map(([u, y, v]) => {
              const [x, z] = placed({ ...neighbour!, facing }, u, v)
              return [+((level ? z : x) * sign - edge).toFixed(3), +y.toFixed(3)] as const
            })
            if (flat.every(([past]) => past < 0 || past > 2)) continue
            flat.forEach((a, k) => edges.set(`${a} ${flat[(k + 1) % 3]}`, [a, flat[(k + 1) % 3]]))
          }
        }
        const hung = seen(trianglesOf(wires([{ side, facing: street.wires.find((line) => line.side === side)!.facing, poles }])).flat())
        expect(Math.max(...hung.map(([past]) => past)), `${name} ${side}`).toBeLessThan(0)
        let nearest = Infinity
        for (const [a, b] of edges.values()) {
          const [ex, ey] = [b[0] - a[0], b[1] - a[1]]
          for (const [x, y] of hung) {
            const t = Math.min(1, Math.max(0, ((x - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey || 1)))
            nearest = Math.min(nearest, Math.hypot(a[0] + t * ex - x, a[1] + t * ey - y))
          }
        }
        expect(nearest, `${name} ${side}`).toBeGreaterThan(0.5)
      }
    }
  })

  it('and each rests on something at every pole', () => {
    for (const { street, name } of streets) {
      const parts = trianglesOf(wirePoles(street.wires)).map((t) => [0, 1, 2].map((k) => [Math.min(t[0][k], t[1][k], t[2][k]), Math.max(t[0][k], t[1][k], t[2][k])]))
      for (const line of street.wires) {
        const along = line.side === 'top' || line.side === 'bottom' ? 0 : 2
        const spots = trianglesOf(wires([line])).flat()
        for (const { x, z } of line.poles) {
          const near = parts.filter(([u, , v]) => Math.hypot(u[0] - x, v[0] - z) < 2)
          const here = [...new Map(spots.filter((spot) => Math.abs(spot[along] - (along === 0 ? x : z)) < 1e-6).map((spot) => [spot.map((v) => v.toFixed(3)).join(' '), spot])).values()]
          expect(here.length, name).toBe(7 * 3)
          for (const [a, y, b] of here) {
            const under = near.some(([u, h, v]) => u[0] <= a && u[1] >= a && v[0] <= b && v[1] >= b && h[1] - h[0] < 1e-6 && y - h[1] < 0.045 && y - h[1] > -0.01)
            expect(under, `${name} ${line.side}, a wire at ${y.toFixed(2)}`).toBe(true)
          }
        }
      }
    }
  })

  it('and the arms pass clear of the transformers, and the wires of the poles', () => {
    for (const { street, name } of streets) {
      const drawn = wirePoles(street.wires)
      const all = trianglesOf(drawn)
      const boxOf = (t: Triangle) => [0, 1, 2].map((k): [number, number] => [Math.min(t[0][k], t[1][k], t[2][k]), Math.max(t[0][k], t[1][k], t[2][k])])
      const of = (paint: Paint) => all.filter((_, i) => PAINTS[drawn.paints[i]] === paint).map(boxOf)
      const through = (a: [number, number][], b: [number, number][]) => a.every(([low, high], k) => Math.min(high, b[k][1]) - Math.max(low, b[k][0]) > -1e-6)
      const cans = of('wall0')
      const posts = of('roof0')
      expect(cans.length, name).toBeGreaterThan(0)
      const hung = trianglesOf(wires(street.wires)).map(boxOf)
      const others = [...of('dark'), ...hung]
      expect(cans.filter((can) => others.some((other) => through(can, other))).length, `${name}, transformers`).toBe(0)
      // a post is slender enough for its faces' boxes to stand for it
      expect(posts.filter((post) => hung.some((wire) => through(post, wire))).length, `${name}, posts`).toBe(0)
    }
  })

  it('and their poles are whole, and lie in no plane together', () => {
    const { street } = streets[2]
    const [poles, lines] = [trianglesOf(wirePoles(street.wires)), trianglesOf(wires(street.wires))]
    expect(flickers(poles).slice(0, 2)).toEqual([])
    expect(seenInto(poles, [[0, 1.7, -17], [30, 1.7, 5], [-20, 20, -40]], 3, seededRandom(1)).slice(0, 2)).toEqual([])
    console.info(`the wires of two roads have ${lines.length} triangles, their poles ${poles.length}`)
    expect(poles.length + lines.length).toBeLessThan(9000)
  })
})
