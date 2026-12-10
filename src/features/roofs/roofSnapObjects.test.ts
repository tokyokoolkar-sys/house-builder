import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { roofEdgeSmoothBends } from '../walls'
import { snapInHouse, snapRoofBend } from './draft'
import { newRoof } from './room'
import { toolChoices } from './toolChoices'

const at = (x: number, z: number): Vec2 => ({ x, z })

/** A roof whose corners sit at 3.2 m, 6 m, not on the grid, so a corner catch is visible. */
function roofDoc(): { doc: HouseDoc; roof: RoofShape } {
  const doc = emptyDoc()
  const roof: RoofShape = {
    ...newRoof('r', { nodes: [at(3.2, 3.2), at(6, 3.2), at(6, 6), at(3.2, 6)], bulges: [0, 0, 0, 0] }, toolChoices()),
    levelId: 'ground',
  }
  doc.roofs.r = roof
  return { doc, roof }
}

describe('roof points snap to objects (SPEC v11 rule 1)', () => {
  it("catch another roof's corner in reach", () => {
    const { doc } = roofDoc()
    expect(snapInHouse(at(3.05, 3.1), doc, 'ground', { radius: 0.3, y: 0 })).toEqual(at(3.2, 3.2))
  })

  it("do not catch the dragged roof's own corners", () => {
    const { doc } = roofDoc()
    expect(snapInHouse(at(3.05, 3.1), doc, 'ground', { radius: 0.3, y: 0, exclude: new Set(['r']) })).toEqual(at(3, 3))
  })

  it('go to the grid with Ctrl, whatever is in reach', () => {
    const { doc } = roofDoc()
    expect(snapInHouse(at(3.05, 3.1), doc, 'ground', { radius: 0.3, y: 0, ctrlKey: true })).toEqual(at(3, 3))
  })

  it('stay on the grid when nothing is in reach', () => {
    const { doc } = roofDoc()
    expect(snapInHouse(at(9.1, -2.2), doc, 'ground', { radius: 0.3, y: 0 })).toEqual(at(9, -2))
  })
})

describe('a roof edge bend snaps to a smooth bend (SPEC v11 rule 7)', () => {
  it('takes the smooth bend within reach and keeps the raw bend out of it', () => {
    const { roof } = roofDoc()
    const smooth = roofEdgeSmoothBends(roof, 0)
    expect(smooth.length).toBeGreaterThan(0)
    const near = smooth[0]
    expect(snapRoofBend(near + 0.01, roof, 0, 0.05)).toBeCloseTo(near, 9)
    expect(snapRoofBend(near + 1, roof, 0, 0.05)).toBeNull()
  })
})
