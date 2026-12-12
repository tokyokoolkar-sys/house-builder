// A raised wall reads as one surface (SPEC v15 rule 19): nothing is drawn across its face at its own old top.
import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { wallTop } from '../../core/levels'
import type { HouseDoc } from '../../core/types'
import { raisedRuns } from '../roofs/raised'
import { GABLE_ENDS, roofGeometry } from '../roofs/roofGeometry'
import { prismTriangles, wallPrisms } from './footprint'
import { wallBands } from './joins'
import { at, docWith } from './testDocs'
import { raisedTop } from './toRoof'

/** A 6 × 4 room under a shed whose high side is the east wall, which goes up to the roof. */
function house(outerCorners: boolean): HouseDoc {
  const doc = docWith({ s: [0, 0, 6, 0], e: [6, 0, 6, 4], n: [6, 4, 0, 4], w: [0, 4, 0, 0] })
  // Traced on the walls' line, or on their outer corners (the walls are 0.15 thick).
  const o = outerCorners ? 0.075 : 0
  doc.roofs.r = {
    id: 'r',
    levelId: 'ground',
    nodes: [at(-o, -o), at(6 + o, -o), at(6 + o, 4 + o), at(-o, 4 + o)],
    bulges: [0, 0, 0, 0],
    style: 'shed',
    highEdge: 1,
    pitchDeg: 20,
    pitchDegB: 20,
    ridgeAlongFirstEdge: true,
    overhangs: [0.3, 0.3, 0.3, 0.3],
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: { kind: 'shingle', color: 'sage' },
    ends: { kind: 'plaster', color: 'chalk' },
  }
  doc.walls.e.toRoof = true
  return doc
}

/** The end pieces' corners, as roofGeometry draws them with the raised walls taken out. */
function endCorners(doc: HouseDoc): Vector3[] {
  const geometry = roofGeometry(doc.roofs.r, 3, false, undefined, raisedRuns(doc, doc.roofs.r))
  const pos = geometry.getAttribute('position')
  const index = geometry.index
  return geometry.groups
    .filter((group) => group.materialIndex === GABLE_ENDS)
    .flatMap((group) =>
      Array.from({ length: group.count }, (_, k) => new Vector3().fromBufferAttribute(pos, index ? index.getX(group.start + k) : group.start + k)),
    )
}

describe('a raised wall seen from outside', () => {
  it.each([false, true])('has no top-facing face of its body inside its raised height (outer corners: %s)', (outer) => {
    const doc = house(outer)
    const wall = doc.walls.e
    const own = wallTop(doc, wall)
    const raised = raisedTop(doc, wall)!
    const high = Math.max(...raised.map((p) => p.top))
    expect(high).toBeGreaterThan(own + 1)
    const bands = wallBands(doc, 'ground').get('e')!
    for (const [i, band] of bands.entries()) {
      const [chalk] = prismTriangles(wallPrisms(wall, [], band.top, band.ends, band.bottom, i === bands.length - 1 ? raised : null))
      for (let k = 0; k < chalk.length; k += 9) {
        const [a, b, c] = [0, 3, 6].map((j) => new Vector3(chalk[k + j], chalk[k + j + 1], chalk[k + j + 2]))
        const normal = b.clone().sub(a).cross(c.clone().sub(a))
        if (normal.length() < 1e-12 || normal.normalize().y < 0.99) continue
        // A flat top strictly between the wall's own top and its raised top would be a seam across its face.
        expect(Math.min(a.y, b.y, c.y) > own + 1e-6 && Math.max(a.y, b.y, c.y) < high - 1e-6).toBe(false)
        expect(Math.abs(a.y - own) < 1e-6 && Math.abs(b.y - own) < 1e-6 && Math.abs(c.y - own) < 1e-6).toBe(false)
      }
    }
  })

  it.each([false, true])('leaves the shed\'s high-side end to the wall (outer corners: %s)', (outer) => {
    const doc = house(outer)
    // Only the two side ends are left: nothing of the roof's ends stands along the east wall.
    const ends = endCorners(doc)
    expect(ends.length).toBeGreaterThan(0)
    for (const p of ends) expect(p.x < 5.9 || Math.abs(p.z) < 0.2 || Math.abs(p.z - 4) < 0.2).toBe(true)
    const plain = house(outer)
    delete plain.walls.e.toRoof
    expect(ends.length).toBeLessThan(endCorners(plain).length)
  })

  it('still draws the end where the wall stands well off the edge', () => {
    const doc = house(false)
    doc.walls.e = { ...doc.walls.e, a: at(5.5, 0), b: at(5.5, 4) }
    const plain = structuredClone(doc)
    delete plain.walls.e.toRoof
    expect(endCorners(doc)).toHaveLength(endCorners(plain).length)
  })
})
