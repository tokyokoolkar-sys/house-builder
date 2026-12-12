// v18: the zones each kind needs (SPEC v18 rule 9), turned and mirrored as the piece is.
import { describe, expect, it } from 'vitest'
import type { Furniture, FurnitureKind } from '../../core/types'
import { newFurniture } from './furnitureKinds'
import { zonesOf, type Zone, type ZoneSide } from './zones'

const piece = (kind: FurnitureKind, change: Partial<Furniture> = {}): Furniture => ({ ...newFurniture(kind, { x: 0, z: 0 }, 'ground'), ...change })

/** Each zone by its side, as its plan bounds. */
function bounds(zones: Zone[]): Partial<Record<ZoneSide, [x0: number, x1: number, z0: number, z1: number]>> {
  const out: Partial<Record<ZoneSide, [number, number, number, number]>> = {}
  for (const zone of zones) {
    const xs = zone.outline.map((p) => p.x)
    const zs = zone.outline.map((p) => p.z)
    out[zone.side] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)].map((v) => Math.round(v * 1000) / 1000 + 0) as [number, number, number, number]
  }
  return out
}

describe('zonesOf', () => {
  it('gives a double bed both long sides and its foot, 0.6 each', () => {
    expect(bounds(zonesOf(piece('bed-double')))).toEqual({
      front: [-0.6, 0.6, 1, 1.6],
      left: [-1.2, -0.6, -1, 1],
      right: [0.6, 1.2, -1, 1],
    })
  })

  it('gives a single bed one side only, +x, and mirroring moves it to -x', () => {
    expect(bounds(zonesOf(piece('bed-single')))).toEqual({ front: [-0.45, 0.45, 1, 1.6], right: [0.45, 1.05, -1, 1] })
    expect(bounds(zonesOf(piece('bed-single', { mirrored: true })))).toEqual({ front: [-0.45, 0.45, 1, 1.6], left: [-1.05, -0.45, -1, 1] })
  })

  it('turns with the piece: a quarter turn takes the foot from +z to -x', () => {
    const turned = bounds(zonesOf(piece('bed-double', { rotationDeg: 90, at: { x: 5, z: 2 } })))
    // rotationDeg turns +x toward +z, so +z goes to -x
    expect(turned.front).toEqual([5 - 1.6, 5 - 1, 2 - 0.6, 2 + 0.6])
    expect(turned.right).toEqual([4, 6, 2.6, 3.2])
  })

  it('gives a dining table 0.81 on all four sides, the round one as a square band', () => {
    expect(bounds(zonesOf(piece('dining-table-4')))).toEqual({
      front: [-0.6, 0.6, 0.4, 1.21],
      back: [-0.6, 0.6, -1.21, -0.4],
      left: [-1.41, -0.6, -0.4, 0.4],
      right: [0.6, 1.41, -0.4, 0.4],
    })
    const round = bounds(zonesOf(piece('dining-table-round')))
    expect(round.front).toEqual([-1.31, 1.31, 0.5, 1.31])
    expect(round.back).toEqual([-1.31, 1.31, -1.31, -0.5])
    expect(round.left).toEqual([-1.31, -0.5, -0.5, 0.5])
  })

  it('gives a WC 0.61 in front and 0.25 at each side, as long as it is deep', () => {
    expect(bounds(zonesOf(piece('wc')))).toEqual({ front: [-0.2, 0.2, 0.35, 0.96], left: [-0.45, -0.2, -0.35, 0.35], right: [0.2, 0.45, -0.35, 0.35] })
  })

  it('gives the front-only kinds their one zone, as wide as the piece', () => {
    const depths: [FurnitureKind, number][] = [
      ['wardrobe', 0.6], ['desk', 0.75], ['sofa-3', 0.45], ['armchair', 0.45], ['kitchen-run', 0.9], ['island', 0.9], ['fridge', 0.9],
      ['tall-unit', 0.9], ['basin', 0.6], ['bath', 0.7], ['shower', 0.7], ['washing-machine', 0.6], ['bookshelf', 0.6], ['tv-unit', 0.6],
    ]
    for (const [kind, depth] of depths) {
      const zones = zonesOf(piece(kind))
      expect(zones.map((z) => [z.side, z.depth]), kind).toEqual([['front', depth]])
      expect(bounds(zones).front![1] - bounds(zones).front![0], kind).toBeCloseTo(piece(kind).width, 9)
    }
  })

  it('gives tuck kinds, the wall cabinet and unknown kinds none', () => {
    for (const kind of ['bedside-table', 'desk-chair', 'coffee-table', 'dining-chair', 'wall-cabinet'] as FurnitureKind[]) expect(zonesOf(piece(kind)), kind).toEqual([])
    expect(zonesOf(piece('bed-double', { kind: 'hammock' as FurnitureKind }))).toEqual([])
  })
})
