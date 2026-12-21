// v49 phase 4 (round 2 Q5, round 3 Q3), swept: a low roof's edge on x = 0 stands along a taller wall, a wall of the
// level above, from z = 0 to z = L. Its corners vary (sharp, square, obtuse, all but straight, turning out), and so
// does the wall: the corner of a tall block (joined), a wall standing alone (free), or one running on past both ends.
// Measured as areas on the plan, not samples: no slope inside the taller walls or behind them, none past the face
// outside the drawn outline, and none of the roof over the low room lost.
import { describe, expect, it } from 'vitest'
import { levelTop } from '../../core/levels'
import type { RoofShape, RoofStyle } from '../../core/types'
import { beamsOf } from './beams'
import { newDormer } from './dormerEdit'
import { dormerFootprints } from './dormers'
import { CASES, CORNERS, FACE, house, sweep, withoutUpstairs } from './lowerRoofSweep.cases'
import { raisedRuns } from './raised'
import { roofFacesOf } from './roofEdges'
import { roofGeometry } from './roofGeometry'

describe('a low roof stops at a taller wall, at any corner and however the wall ends (the phase 4 sweep, on the axes)', () => {
  sweep(CASES.filter(([, c]) => c.angle === 0))

  it.each([['shed', { highEdge: 1 }], ['gable', { ridgeAlongFirstEdge: false }]] as [RoofStyle, Partial<RoofShape>][])(
    'leaves a %s drawn flat (off four points) as it was: no stop, no end walls, no beams moved',
    (style, patch) => {
      const doc = house(CORNERS[4], 'joined', style, { ...patch, beams: { spacing: 0.6, size: 0.15 } } as Partial<RoofShape>, 0.3)
      const bare = withoutUpstairs(doc)
      expect(roofFacesOf(doc, doc.roofs.r)).toBeUndefined()
      expect(raisedRuns(doc, doc.roofs.r)).toEqual(raisedRuns(bare, bare.roofs.r))
      expect(beamsOf(doc, doc.roofs.r)).toEqual(beamsOf(bare, bare.roofs.r))
    },
  )

  // A dormer on the slope cut back at the face, and one on the slope across, stand as with the level above gone.
  it.each([['hip', {}], ['gable', { ridgeAlongFirstEdge: false }]] as [RoofStyle, Partial<RoofShape>][])('keeps the dormers of a %s cut at the face', (style, patch) => {
    const wide = { ...CORNERS[1], name: 'a wide square corner', nodes: [{ x: -8, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 8 }, { x: -8, z: 8 }], length: 8 }
    for (const x of [-0.8, -7]) {
      const doc = house(wide, 'joined', style, { pitchDeg: 40, pitchDegB: 40, ...patch }, 0.3)
      doc.roofs.r = { ...doc.roofs.r, dormers: [newDormer(doc, doc.roofs.r, { x, z: 4 }, 'd')] }
      const bare = withoutUpstairs(doc)
      const faces = roofFacesOf(doc, doc.roofs.r)
      const footprints = dormerFootprints(doc.roofs.r, faces)
      expect(footprints).toHaveLength(1)
      expect(footprints).toEqual(dormerFootprints(bare.roofs.r, roofFacesOf(bare, bare.roofs.r)))
      const position = roofGeometry(doc.roofs.r, levelTop(doc, 'ground'), false, undefined, raisedRuns(doc, doc.roofs.r), footprints, faces).getAttribute('position').array
      expect([...position].every(Number.isFinite)).toBe(true)
      expect(Math.max(...position.filter((_, k) => k % 3 === 0))).toBeLessThanOrEqual(FACE + 1e-9)
    }
  })
})
