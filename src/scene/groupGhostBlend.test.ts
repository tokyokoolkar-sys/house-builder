// v46 (SPEC v46 rule 26): a floor with Smooth blend moved, turned or pasted shows, as its ghost, the shape it takes
// where it lands: rounded, and fused with the floors it meets there.
import { describe, expect, it } from 'vitest'
import { signedArea } from '../core/geometry'
import { DEFAULT_FINISH } from '../core/finishes'
import type { FloorShape, Vec2 } from '../core/types'
import { docWith } from '../features/walls/testDocs'
import { landedOutlines } from './groupLanding'

const rect = (x0: number, z0: number, x1: number, z1: number): Vec2[] => [
  { x: x0, z: z0 },
  { x: x1, z: z0 },
  { x: x1, z: z1 },
  { x: x0, z: z1 },
]
const floor = (id: string, nodes: Vec2[], extra: Partial<FloorShape> = {}): FloorShape => ({
  id,
  levelId: 'ground',
  nodes,
  finish: DEFAULT_FINISH.floor('paving'),
  height: 0.6,
  sideFinish: DEFAULT_FINISH.wall(),
  smoothBlend: true,
  roundness: 1,
  ...extra,
})
const area = (ring: readonly Vec2[]) => Math.abs(signedArea(ring))
/** what an arc of radius 1 takes off a square corner */
const K = 1 - Math.PI / 4
const by = (x: number, z: number) => ({ centre: { x: 0, z: 0 }, offset: { x, z } })

describe("a blended floor's ghost (SPEC v46 rule 26)", () => {
  it('moved to touch another blended floor, traces its share of the fused shape where it lands', () => {
    const doc = docWith({})
    doc.floors.a = floor('a', rect(0, 0, 4, 4))
    doc.floors.b = floor('b', rect(10, 0, 14, 4))
    const ring = landedOutlines(doc, [doc.floors.b], by(-6, 0), undefined, true).get('b')!
    // Its two far corners round; the two against a are the fused shape's straight run.
    expect(area(ring)).toBeCloseTo(16 - 2 * K, 2)
    expect(Math.min(...ring.map((p) => p.x))).toBeCloseTo(4, 6)
  })

  it('moved into the open, traces itself rounded at its new place', () => {
    const doc = docWith({})
    doc.floors.b = floor('b', rect(10, 0, 14, 4))
    const ring = landedOutlines(doc, [doc.floors.b], by(0, 6), undefined, true).get('b')!
    expect(area(ring)).toBeCloseTo(16 - 4 * K, 2)
    expect(Math.min(...ring.map((p) => p.z))).toBeCloseTo(6, 6)
  })

  it('pasted beside itself, fuses with the floor it was copied from', () => {
    const doc = docWith({})
    doc.floors.b = floor('b', rect(10, 0, 14, 4))
    const ring = landedOutlines(doc, [doc.floors.b], by(4, 0), undefined, false).get('b')!
    expect(area(ring)).toBeCloseTo(16 - 2 * K, 2)
  })

  it('traces nothing of its own for floors with Smooth blend off', () => {
    const doc = docWith({})
    doc.floors.b = floor('b', rect(10, 0, 14, 4), { smoothBlend: undefined })
    expect(landedOutlines(doc, [doc.floors.b], by(-6, 0), undefined, true).size).toBe(0)
  })
})
