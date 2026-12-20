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

  it('a part with Smooth blend off offers its edges as before', () => {
    const doc = docWith({})
    doc.floors.f = floor({ smoothBlend: undefined })
    const edges = snapTargets(doc, 'ground').filter((t) => t.owner === 'f' && t.kind === 'line')
    expect(edges.length).toBe(4)
    expect(edges.some((t) => t.kind === 'line' && t.chain)).toBe(false)
  })
})
