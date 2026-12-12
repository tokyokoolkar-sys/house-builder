import { describe, expect, it } from 'vitest'
import type { Facade } from '../../core/types'
import { addOpening, docWith } from '../../features/walls/testDocs'
import { meetings } from './meets'

const louvreV: Facade = { kind: 'louvreV', gap: 0.05, depth: 0.1, size: 0.05, spacing: 0.15, finish: { kind: 'painted', color: '#f6f1e7' } }

/**
 * The blockers standing out from the left face (the wall a→b runs along +x, so its left is -z): the wall's own body
 * stops at z = -0.075, so anything reaching past -0.1 is the layer.
 */
const layerBlockers = (doc: ReturnType<typeof docWith>) => meetings(doc).blockers.filter((solid) => solid.minZ < -0.1)

describe('the facade layer as the walker meets it (SPEC v16 rule 15)', () => {
  it('a louvred face with a door: no layer box crosses the door', () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    addOpening(doc, 'd', 'w', 2, 'door')
    doc.walls.w.facade = { left: louvreV }
    const boxes = layerBlockers(doc)
    expect(boxes.length).toBe(2)
    for (const box of boxes) {
      // Neither box reaches into the door's span, 1.5 to 2.5 m, which the walker walks through.
      expect(box.maxX <= 1.5 + 1e-9 || box.minX >= 2.5 - 1e-9).toBe(true)
    }
  })

  it('with "over openings" on, the layer is one run and stops the walker across the door too', () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    addOpening(doc, 'd', 'w', 2, 'door')
    doc.walls.w.facade = { left: { ...louvreV, overOpenings: true } }
    expect(layerBlockers(doc)).toHaveLength(1)
  })

  it("a screen's box is gap + size deep, its panel's real thickness", () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    doc.walls.w.facade = { left: { ...louvreV, kind: 'screen' } }
    const [box] = layerBlockers(doc)
    // size is 0.05 here, so 0.05 + 0.05 = 0.1 beyond the 0.075 face.
    expect(box.minZ).toBeCloseTo(-(0.075 + 0.1), 6)
  })

  it('the layer box stands gap + depth out from the face, from the wall bottom to its top', () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    doc.walls.w.facade = { left: louvreV }
    const [box] = layerBlockers(doc)
    expect(box.minZ).toBeCloseTo(-(0.075 + 0.15), 6)
    expect(box.maxZ).toBeCloseTo(-0.075, 6)
    expect(box.bottom).toBe(0)
    expect(box.top).toBeCloseTo(3, 6)
  })
})
