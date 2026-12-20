// v46 (SPEC v46 rule 25): object snap takes a rounding part's drawn (rounded) outline and its stored points.
import { describe, expect, it } from 'vitest'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { FloorShape, Vec2 } from '../../core/types'
import { docWith } from '../walls/testDocs'
import { drawnOutline } from '../floors/flush'
import { pickSnap, snapTargets } from './objectSnap'

const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [
  { x: x0, z: z0 },
  { x: x1, z: z0 },
  { x: x1, z: z1 },
  { x: x0, z: z1 },
]
const floor = (extra: Partial<FloorShape> = {}): FloorShape => ({
  id: 'f',
  levelId: 'ground',
  nodes: rect(0, 0, 4, 4),
  finish: DEFAULT_FINISH.floor('paving'),
  height: 0,
  sideFinish: DEFAULT_FINISH.wall(),
  smoothBlend: true,
  roundness: 1,
  ...extra,
})

describe('object snap on a rounded outline (SPEC v46 rule 25)', () => {
  it('offers the rounded outline as one chain of edges, and the stored points', () => {
    const doc = docWith({})
    doc.floors.f = floor()
    const targets = snapTargets(doc, 'ground').filter((t) => t.owner === 'f')
    const edges = targets.filter((t) => t.kind === 'line')
    expect(edges.length).toBe(drawnOutline(doc, doc.floors.f).length)
    expect(edges.every((t) => t.kind === 'line' && t.chain)).toBe(true)
    expect(targets.filter((t) => t.kind === 'point').map((t) => t.kind === 'point' && t.at)).toEqual(rect(0, 0, 4, 4))
  })

  it('catches on the arc, never at the meeting of two of its pieces', () => {
    const doc = docWith({})
    doc.floors.f = floor()
    const targets = snapTargets(doc, 'ground')
    // Just outside the corner arc's middle (centre (1, 1), radius 1).
    const p = { x: 1 - Math.SQRT1_2 * 1.05, z: 1 - Math.SQRT1_2 * 1.05 }
    const hit = pickSnap(p, targets, 0.2)!
    expect(hit.cross).toBeUndefined()
    expect(Math.hypot(hit.at.x - 1, hit.at.z - 1)).toBeCloseTo(1, 2)
  })

  it('a wall line beside a rounded corner meets its pieces only where they are, not along their lines (review)', () => {
    // The wall line x = -0.1 never meets the outline (0..4, rounded 1 m): no crossing may catch near it.
    const doc = docWith({ w: [-0.1, -3, -0.1, 6] })
    doc.floors.f = floor({ height: 1.2 })
    const targets = snapTargets(doc, 'ground')
    let crossings = 0
    for (let i = 0; i <= 40; i++)
      for (let j = 0; j <= 40; j++) {
        const hit = pickSnap({ x: -0.4 + i * 0.015, z: -0.2 + j * 0.03 }, targets, 0.3)
        if (hit?.cross || hit?.crossCurve) crossings++
      }
    expect(crossings).toBe(0)
  })

  it('a wall line through a rounded floor catches where it crosses the outline (review)', () => {
    const doc = docWith({ w: [2, -3, 2, 6] })
    doc.floors.f = floor({ height: 1.2 })
    const hit = pickSnap({ x: 2.05, z: 0.05 }, snapTargets(doc, 'ground'), 0.3)!
    expect(hit.cross).toBeDefined()
    expect(hit.at.x).toBeCloseTo(2, 6)
    expect(hit.at.z).toBeCloseTo(0, 6)
  })

  it('a part with Smooth blend off offers its edges as before', () => {
    const doc = docWith({})
    doc.floors.f = floor({ smoothBlend: undefined })
    const edges = snapTargets(doc, 'ground').filter((t) => t.owner === 'f' && t.kind === 'line')
    expect(edges.length).toBe(4)
    expect(edges.some((t) => t.kind === 'line' && t.chain)).toBe(false)
  })
})
