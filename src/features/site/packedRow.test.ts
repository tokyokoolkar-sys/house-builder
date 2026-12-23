// v53: the packed Dutch row round the lot (SPEC v53 rules 8, 13 to 19).
import { describe, expect, it } from 'vitest'
import { trianglesOf } from '../street/neighbours/testFaces'
import { placed } from '../street/neighbours/neighbourGeometry'
import { boxesNear, roadBox, type Box } from './street'
import { inPlan, runsOf, streetsOf } from './testStreet'

const streets = streetsOf('dutch')

describe('a packed street', () => {
  it('comes right up to our lot and stops a centimetre short of it', () => {
    const { street, lot } = streets[0]
    const near = inPlan(street.lots.filter((l) => !l.far)).flat()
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
})
