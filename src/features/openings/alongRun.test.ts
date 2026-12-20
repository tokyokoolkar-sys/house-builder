// v44 (SPEC v44 E2): a side pulled along a turning run with the pointer off the walls holds at the point of the run
// nearest it on screen that the camera sees.
import { describe, expect, it } from 'vitest'
import { Ray, Vector3 } from 'three'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, Vec2, Wall } from '../../core/types'
import { alongRunNearRay } from './alongRun'
import { wholeRun } from './runs'

const FINISH: Wall['finish'] = { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } }
function wall(doc: HouseDoc, id: string, a: Vec2, b: Vec2, patch: Partial<Wall> = {}): Wall {
  doc.walls[id] = { id, levelId: 'ground', a, b, bulge: 0, finish: FINISH, ...patch }
  return doc.walls[id]
}

/** Every wall drawn 3 m tall from the ground. */
const drawn = () => [0, 3] as const
const HEIGHT = 1.5

/** A ray from `from` through `to`. */
const aim = (from: readonly number[], to: readonly number[]) => {
  const origin = new Vector3(...from)
  return new Ray(origin, new Vector3(...to).sub(origin).normalize())
}

/** A 6 m wall running on into a quarter circle one grid square across, as a Curve drag lays it. */
function intoCurve(patch: Partial<Wall> = {}) {
  const doc = emptyDoc()
  const w = wall(doc, 'w', { x: 0, z: 0 }, { x: 6, z: 0 }, patch)
  wall(doc, 'c', { x: 6, z: 0 }, { x: 7, z: 1 }, { bulge: 1 - Math.SQRT1_2, ...patch })
  return wholeRun(doc, w)
}

describe('alongRunNearRay', () => {
  it('takes a point of a wall seen at a slant as seen, though its own near face lies off it along the wall', () => {
    const run = intoCurve()
    expect(run).toHaveLength(2)
    // Seen about 14° off along the wall: before, every point there was taken for hidden by its own face.
    for (const x of [2, 3, 4, 5]) expect(alongRunNearRay(run, aim([-2, 1.8, -1.5], [x, HEIGHT, 0]), HEIGHT, false, drawn)).toBeCloseTo(x, 1)
  })

  it('does the same on a thick wall', () => {
    const run = intoCurve({ thickness: 0.6 })
    for (const x of [4, 5]) expect(alongRunNearRay(run, aim([1, 1.8, -4], [x, HEIGHT, 0]), HEIGHT, false, drawn)).toBeCloseTo(x, 1)
  })

  it('takes a point seen over the top of a nearer wall of the run as seen', () => {
    // A U: the near wall, a half circle, the far wall; the camera high in front of the near one.
    const doc = emptyDoc()
    const near = wall(doc, 'n', { x: 0, z: 0 }, { x: 6, z: 0 })
    wall(doc, 'c', { x: 6, z: 0 }, { x: 6, z: 3 }, { bulge: 1.5 })
    wall(doc, 'f', { x: 6, z: 3 }, { x: 0, z: 3 })
    const run = wholeRun(doc, near)
    expect(run).toHaveLength(3)
    // The far wall's middle, 3 m along it past the half circle; its sight line crosses the near wall 0.8 m above it.
    const s = 6 + Math.PI * 1.5 + 3
    expect(alongRunNearRay(run, aim([3, 7, -4], [3, HEIGHT, 3]), HEIGHT, false, drawn)).toBeCloseTo(s, 1)
  })

  it('takes the end of the curve when aimed at it from high above', () => {
    const run = intoCurve()
    expect(alongRunNearRay(run, aim([6, 12, -2], [7, HEIGHT, 1]), HEIGHT, false, drawn)).toBeCloseTo(6 + Math.PI / 2, 1)
  })

  it('passes over a point hidden behind the curve for the nearest one in sight', () => {
    // From in front of the straight wall, the curve's far end lies behind its own near part.
    const run = intoCurve()
    const s = alongRunNearRay(run, aim([4, 1.8, -7], [7, HEIGHT, 1]), HEIGHT, false, drawn)!
    expect(s).toBeLessThan(6 + Math.PI / 2 - 0.1)
    expect(s).toBeGreaterThan(6)
  })

  it('finds nothing with the run wholly behind the camera', () => {
    const run = intoCurve()
    expect(alongRunNearRay(run, aim([3, 1.8, -2], [3, 1.8, -5]), HEIGHT, false, drawn)).toBeNull()
  })
})
