// v26 (roofs): the camera frames each roof as it is drawn, sharp-corner covers (R3 corners) included.
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { hasLevelAbove, levelTop } from '../../core/levels'
import type { HouseDoc, RoofShape, Vec2, Wall } from '../../core/types'
import { referenceHouses } from '../../dev/referenceHouses'
import { dormerFootprints } from '../../features/roofs/dormers'
import { raisedRuns } from '../../features/roofs/raised'
import { flatCornersOf, flatSupportsOf, roofFacesOf } from '../../features/roofs/roofEdges'
import { roofGeometry } from '../../features/roofs/roofGeometry'
import { houseBox } from './framing'

const porch = Object.values(referenceHouses().cottage.roofs).find((r) => r.style === 'flat')!
const finish = { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } }

/** A walled wedge with its sharp corner at (3, 0): centred walls 0.15 thick round it, a flat roof on it, overhang 0.3. */
function wedge(): HouseDoc {
  const doc = emptyDoc()
  const levelId = doc.levels[0].id
  const nodes: Vec2[] = [
    { x: 3, z: 0 },
    { x: -2, z: -1.443 },
    { x: -2, z: 1.443 },
  ]
  nodes.forEach((a, i) => {
    const b = nodes[(i + 1) % nodes.length]
    doc.walls[`w${i}`] = { id: `w${i}`, levelId, a, b, bulge: 0, thickness: 0.15, finish } as unknown as Wall
  })
  const roof: RoofShape = { ...porch, id: 'flat', levelId, nodes, bulges: nodes.map(() => 0), overhangs: nodes.map(() => 0.3), dormers: undefined }
  doc.roofs = { flat: roof }
  return doc
}

describe('houseBox frames a flat roof as drawn (v26)', () => {
  it("reaches the tip of a sharp walled corner's cover", () => {
    const doc = wedge()
    const roof = doc.roofs.flat
    const levelId = roof.levelId
    const drawn = roofGeometry(roof, levelTop(doc, levelId), hasLevelAbove(doc, levelId), flatSupportsOf(doc, roof), raisedRuns(doc, roof), [], roofFacesOf(doc, roof), flatCornersOf(doc, roof))
    drawn.computeBoundingBox()
    expect(drawn.boundingBox!.max.x).toBeCloseTo(3.5704, 3)
    expect(Math.abs(houseBox(doc).max.x - 3.5704)).toBeLessThan(1e-3)
  })

  // Measured on e15de4b. No reference house has such a corner.
  const before: Record<string, [number, number, number, number, number]> = {
    'glass-box': [-4.675000190734863, -3.674999952316284, 4.675000190734863, 3.674999952316284, 3.200000047683716],
    'cottage': [-4.474999904632568, -3.4749999046325684, 4.474999904632568, 5.178999900817871, 8.050800323486328],
    'split-level': [-4.375, -4.375, 4.375, 4.375, 6.400000095367432],
    'turned': [-3.87469482421875, -3.167587995529175, 3.87469482421875, 3.167587995529175, 4.550592422485352],
    'split-house': [-6.375, -4.375, 6.375, 4.375, 4.300000190734863],
    'v15': [-0.4749999940395355, -0.4749999940395355, 11.375, 8.475000381469727, 7.0903778076171875],
    'v16': [-8, -4.175000190734863, 8, 9, 3.200000047683716],
    'v17': [-11.175000190734863, -6.375, 9.375, 7.375, 6.096643924713135],
    'v18': [-5.375, -4.375, 5.375, 4.375, 3.200000047683716],
    'v19': [-12, -20, 15, 18.075000762939453, 6],
    'v21': [-12, -4.074999809265137, 10, 4.074999809265137, 3.200000047683716],
    'v21-lights': [-4.074999809265137, -3.075000047683716, 4.074999809265137, 3.075000047683716, 3.200000047683716],
    'v23-street': [-4.074999809265137, -3.075000047683716, 4.074999809265137, 3.075000047683716, 5.250800132751465],
    'optical-glass': [-11.5, -4.525000095367432, 11.5, 4.525000095367432, 11],
  }
  // Two frames move, to the drawn roof's own edge: before v26 a flat roof was framed without its edge supports, so the
  // cottage's porch was framed 0.075 past its drawn eave (5.179) and optical-glass's flat roof 0.025 short of it (4.525).
  // v43 (SPEC v43 J3): the porch is a terrace under the upper level, whose edge now lies on the wall face (5.1), not 4 mm past.
  before.cottage[3] = 5.1
  before['optical-glass'][1] = -4.550000190734863
  before['optical-glass'][3] = 4.550000190734863
  // The v44 house came after this change.
  it.each(Object.keys(referenceHouses()).filter((name) => name !== 'v44'))('%s frames as before', (name) => {
    const box = houseBox(referenceHouses()[name])
    const got = [box.min.x, box.min.z, box.max.x, box.max.z, box.top]
    got.forEach((v, i) => expect(v).toBeCloseTo(before[name][i], 9))
  })

  it.each(Object.keys(referenceHouses()))("%s: every drawn roof lies inside the frame", (name) => {
    const doc = referenceHouses()[name]
    const box = houseBox(doc)
    for (const roof of Object.values(doc.roofs)) {
      const faces = roofFacesOf(doc, roof)
      const drawn = roofGeometry(roof, levelTop(doc, roof.levelId), hasLevelAbove(doc, roof.levelId), flatSupportsOf(doc, roof), raisedRuns(doc, roof), dormerFootprints(roof, faces), faces, flatCornersOf(doc, roof))
      drawn.computeBoundingBox()
      const b = drawn.boundingBox!
      if (b.isEmpty()) continue
      expect(b.min.x).toBeGreaterThanOrEqual(box.min.x - 1e-6)
      expect(b.min.z).toBeGreaterThanOrEqual(box.min.z - 1e-6)
      expect(b.max.x).toBeLessThanOrEqual(box.max.x + 1e-6)
      expect(b.max.z).toBeLessThanOrEqual(box.max.z + 1e-6)
      expect(b.max.y).toBeLessThanOrEqual(box.top + 1e-6)
    }
  })
})
