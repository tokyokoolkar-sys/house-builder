// v38 (SPEC v38 rule 18): the walker meets a wrapped face's stretch, as drawn.
import { describe, expect, it } from 'vitest'
import { WALL_THICKNESS } from '../../../core/constants'
import { defaultPattern } from '../../../core/facadePattern'
import type { Facade, HouseDoc, Side } from '../../../core/types'
import { docWith } from '../../walls/testDocs'
import { facadeWalkerBoxes } from '../facadeGeometry'
import { wrapChain } from './chain'
import { atsAlong, wrapStretches } from './stretch'
import { layerWalkerBoxes } from './wrapWalker'

const GAP = 0.05
const D = WALL_THICKNESS / 2 + GAP
const finish = { kind: 'painted' as const, color: 'chalk' as const }

function wrap(doc: HouseDoc, wallId: string, side: Side): HouseDoc {
  const chain = wrapChain(doc, { wallId, side }, () => true)
  const ats = atsAlong(wrapStretches(doc, chain, GAP), 0)
  chain.faces.forEach((face, k) => {
    const layer: Facade = { kind: 'pattern', gap: GAP, depth: 0.1, size: 0.05, spacing: 0.15, finish, pattern: defaultPattern(), wrap: { id: 'w', at: ats[k], back: face.back } }
    doc.walls[face.wallId].facade = { [face.side]: layer }
  })
  return doc
}
const xs = (boxes: ReturnType<typeof layerWalkerBoxes>) => boxes.flatMap((b) => b.corners.map((c) => c.x))

describe('layerWalkerBoxes (SPEC v38 rule 18)', () => {
  it('a wrapped face’s boxes run to its joints: past the wall’s end outside, short of it inside', () => {
    const outside = wrap(docWith({ w: [0, 0, 4, 0], v: [4, 0, 4, 3] }), 'w', 'left')
    expect(Math.max(...xs(layerWalkerBoxes(outside, outside.walls.w, 'left')))).toBeCloseTo(4 + D, 9)
    // Alone it stops at the wall's end.
    expect(Math.max(...xs(facadeWalkerBoxes(outside, outside.walls.w, 'left')))).toBeCloseTo(4, 9)
    const inside = wrap(docWith({ w: [0, 0, 4, 0], v: [4, 0, 4, 3] }), 'w', 'right')
    expect(Math.max(...xs(layerWalkerBoxes(inside, inside.walls.w, 'right')))).toBeCloseTo(4 - D, 9)
  })

  it('a face in no wrap meets the walker as before', () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    doc.walls.w.facade = { left: { kind: 'pattern', gap: GAP, depth: 0.1, size: 0.05, spacing: 0.15, finish, pattern: defaultPattern() } }
    expect(layerWalkerBoxes(doc, doc.walls.w, 'left')).toEqual(facadeWalkerBoxes(doc, doc.walls.w, 'left'))
  })
})
