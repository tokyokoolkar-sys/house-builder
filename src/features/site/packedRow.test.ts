// v53: the packed Dutch row round the lot (SPEC v53 rules 8, 13 to 19).
import { describe, expect, it } from 'vitest'
import type { StreetSide } from '../../core/types'
import { trianglesOf, flickers, type Triangle } from '../street/neighbours/testFaces'
import { placed } from '../street/neighbours/neighbourGeometry'
import { boxesNear, roadBox, streetContext, type Box, type Street, type StreetLot } from './street'

const LOTS = [{ w: 24, d: 24 }, { w: 14, d: 30 }, { w: 60, d: 60 }, { w: 40, d: 9 }]
const SIDES: StreetSide[][] = [['top'], ['bottom', 'left'], ['top', 'right'], ['left', 'right'], ['top', 'bottom']]
const streets = LOTS.flatMap((lot) => SIDES.map((sides, i) => ({ lot, street: streetContext(lot, { streets: sides, seed: 7 + i, wind: 0, style: 'dutch' }), name: `${lot.w}x${lot.d} ${sides.join('+')}` })))
const boxOf = ({ cx, cz, w, d, facing }: StreetLot): Box => {
  const [x, z] = facing % 180 === 0 ? [w / 2, d / 2] : [d / 2, w / 2]
  return { minX: cx - x, maxX: cx + x, minZ: cz - z, maxZ: cz + z }
}
/** the runs of a street, each its lots in order */
const runsOf = ({ lots }: Street): StreetLot[][] => lots.reduce<StreetLot[][]>((runs, lot) => (lot.index === 0 ? [...runs, [lot]] : [...runs.slice(0, -1), [...runs[runs.length - 1], lot]]), [])

describe('a packed street', () => {
  it('has a house on every lot, shoulder to shoulder with the next', () => {
    for (const { street, name } of streets) {
      expect(street.lots.length, name).toBeGreaterThan(6)
      for (const run of runsOf(street)) {
        for (let i = 1; i < run.length; i += 1) {
          const [a, b] = [boxOf(run[i - 1]), boxOf(run[i])]
          expect(Math.min(Math.abs(a.maxX - b.minX), Math.abs(a.maxZ - b.minZ)), name).toBeLessThan(1e-9)
          expect(run[i].neighbour!.house.worn.front, name).not.toBe(run[i - 1].neighbour!.house.worn.front)
          expect(run[i].neighbour!.house.worn.wall, name).not.toBe(run[i - 1].neighbour!.house.worn.wall)
        }
      }
    }
  })

  it('keeps off our lot, off the roads and off every other lot', () => {
    for (const { lot, street, name } of streets) {
      const ours: Box = { minX: -lot.w / 2, maxX: lot.w / 2, minZ: -lot.d / 2, maxZ: lot.d / 2 }
      street.lots.forEach((a, i) => {
        expect(boxesNear(boxOf(a), ours, -1e-6), name).toBe(false)
        for (const road of street.roads) expect(boxesNear(boxOf(a), roadBox(road), -1e-6), name).toBe(false)
        for (const b of street.lots.slice(i + 1)) expect(boxesNear(boxOf(a), boxOf(b), -1e-6), name).toBe(false)
      })
    }
  })

  it('comes right up to our lot and stops a centimetre short of it', () => {
    const { street, lot } = streets[0]
    const near = trianglesInPlan(street.lots.filter((l) => !l.far)).flat()
    const right = Math.min(...near.filter(([x]) => x > 0).map(([x]) => x))
    const left = Math.max(...near.filter(([x]) => x < 0).map(([x]) => x))
    expect([left, right].map((x) => Math.abs(x) - lot.w / 2)).toEqual([expect.closeTo(0.01, 6), expect.closeTo(0.01, 6)])
  })

  it('has windows on the end walls beside a crossing road, and on none of the others', () => {
    for (const { street, name } of streets) {
      for (const run of runsOf(street)) {
        run.forEach((lot, i) => {
          const sideways = trianglesOf(lot.neighbour!.house.glass).filter(([a, b, c]) => Math.max(a[0], b[0], c[0]) - Math.min(a[0], b[0], c[0]) < 1e-6)
          for (const side of [-1, 1] as const) {
            const [x, z] = placed({ ...lot.neighbour!, facing: lot.facing }, side * (lot.w / 2 + 0.5), -5)
            const road = street.roads.some((r) => boxesNear(roadBox(r), { minX: x, maxX: x, minZ: z, maxZ: z }, 0))
            expect(sideways.some(([a]) => a[0] * side > lot.w / 2 - 0.5), `${name} ${i} ${side}`).toBe(road)
          }
        })
      }
    }
  })

  it('has no two faces of neighbouring houses in one plane to flicker between', () => {
    for (const { street, name } of [streets[1], streets[7]]) {
      for (const run of runsOf(street)) for (let i = 1; i < run.length; i += 1) expect(flickers(trianglesInPlan([run[i - 1], run[i]])).slice(0, 2), `${name} ${i}`).toEqual([])
    }
  })

  it('has trees on its sidewalks, clear of the lamps, the crossing roads and our own front', () => {
    let some = 0
    for (const { lot, street, name } of streets) {
      some += street.trees.length
      for (const { x, z } of street.trees) {
        const spot: Box = { minX: x, maxX: x, minZ: z, maxZ: z }
        expect(street.roads.filter((r) => boxesNear(roadBox(r), spot, 0)).length, name).toBe(1)
        for (const pole of street.lights) expect(Math.hypot(pole.x - x, pole.z - z), name).toBeGreaterThanOrEqual(2.5)
        // before our front: beside the lot, within a sidewalk of it
        expect(boxesNear(spot, { minX: -lot.w / 2, maxX: lot.w / 2, minZ: -lot.d / 2, maxZ: lot.d / 2 }, 1.4), name).toBe(false)
      }
    }
    expect(some).toBeGreaterThan(60)
  })

  it('is paved before its houses and has no driveway', () => {
    for (const { street } of streets) {
      expect(street.paved.length).toBeGreaterThanOrEqual(street.lots.length)
      expect(street.lots.every((lot) => lot.drive === null)).toBe(true)
    }
  })

  it('is the same street for the same seed, and another for another', () => {
    const make = (seed: number) => streetContext(LOTS[0], { streets: ['top'], seed, wind: 0, style: 'dutch' }).lots.map((lot) => lot.neighbour!.house.worn)
    expect(make(3)).toEqual(make(3))
    expect(make(3)).not.toEqual(make(4))
  })
})

function trianglesInPlan(lots: readonly StreetLot[]): Triangle[] {
  return lots.flatMap(({ neighbour, facing }) =>
    [...trianglesOf(neighbour!.house.solid), ...trianglesOf(neighbour!.house.glass)].map((t) => t.map(([u, y, v]) => {
      const [x, z] = placed({ ...neighbour!, facing }, u, v)
      return [x, y, z]
    }) as unknown as Triangle),
  )
}
