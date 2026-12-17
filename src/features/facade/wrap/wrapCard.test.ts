// v38 (SPEC v38 rules 12 and 13): a wrap's metres run below 0 and its handles span every face. Advisor's checks.
import { describe, expect, it } from 'vitest'
import { Vector3 } from 'three'
import { docText, parseDoc } from '../../../core/save'
import { useHouse } from '../../../core/store'
import type { HouseDoc } from '../../../core/types'
import { facadeLimits } from '../../../core/openingShape'
import { docWith } from '../../walls/testDocs'
import { pieceAt, piecesToWorld, worldToFace, wrapPieces } from '../card/faceFrame'
import { editPattern, withBand } from '../facadeEdit'
import { wrapFace } from './switch'
import { brick, GAP, patternLayer, wrapped } from './wrapTestKit'
import { wrapLayout, type WrapFaceDraw } from './wrapLayout'

const doc = () => useHouse.getState().doc

describe('wrap metres below 0 (rule 12)', () => {
  it('a band and a point behind the switched face keep their metres through the limits, an edit and the save', () => {
    const house = docWith({ u1: [0, 0, 0, 3], u2: [0, 3, 4, 3], u3: [4, 3, 4, 0] })
    for (const wall of Object.values(house.walls)) wall.facade = { right: patternLayer() }
    useHouse.getState().load(house)
    wrapFace('u2', 'right')
    const host = { kind: 'wall' as const, wallId: 'u2', side: 'right' as const }
    expect(editPattern(host, 'Band', withBand({ x0: -2.5, x1: 1.5, y0: 0.2, y1: 2 }))).toBe(true)
    useHouse.getState().commit('Point', (d) => {
      d.walls.u2.facade!.right!.pattern!.rules = [{ property: 'push', driver: { kind: 'point', x: -1.2, y: 1, radius: 1 }, min: 0, max: 0.05, ease: 'linear' }]
    })
    const layer = doc().walls.u1.facade!.right!
    expect(layer.wrap!.at).toBeLessThan(0)
    expect(layer.pattern!.band).toEqual({ x0: -2.5, x1: 1.5, y0: 0.2, y1: 2 })
    expect(facadeLimits(layer)).toEqual(layer)
    expect(editPattern(host, 'Band', withBand({ x0: -2.5, x1: 1.5, y0: 0.2, y1: 2 }))).toBe(false)
    const read = parseDoc(docText(doc())) as HouseDoc
    expect(read.walls.u1.facade!.right).toEqual(layer)
    expect(read.walls.u2.facade!.right!.pattern!.rules[0].driver).toEqual({ kind: 'point', x: -1.2, y: 1, radius: 1 })
  })
})

describe('the handles over a wrap (rule 13)', () => {
  it('each wrap metre lands on its face, on a back face and a curved one, and reads back the same metre', () => {
    const house = docWith({ a: [0, 0, 4, 0], b: [4, 3, 4, 0] })
    house.walls.b.bulge = 0.4
    wrapped(house, 'a', 'left', brick())
    useHouse.getState().load(house)
    const layout = wrapLayout(doc(), 'w')!
    expect(layout.faces.map((f) => [f.face.wallId, f.face.back])).toEqual([
      ['a', false],
      ['b', true],
    ])
    const pieces = wrapPieces(doc().walls, layout.faces, GAP, 0)
    const cells = (draw: WrapFaceDraw, x: number, z: number) => new Vector3(x, 0, z).applyMatrix4(draw.bend ? draw.frame.clone().multiply(draw.bend.place(x)) : draw.frame.clone())
    for (const draw of layout.faces) {
      const curved = draw.bend !== null
      for (const t of [0.1, 0.5, 0.9]) {
        const x = draw.window.x0 + t * (draw.window.x1 - draw.window.x0)
        const [hx, , hz] = piecesToWorld(pieces, x, 0)
        // A curved face's handles stand on the cells' line, a gap out (as Part B's do on a face alone).
        const cell = cells(draw, x, curved ? GAP : 0)
        const apart = Math.hypot(hx - cell.x, hz - cell.z)
        const label = `${draw.face.wallId} ${t}`
        // Straight: the same point on the face (the drawing adds the gap). Curved: a chord's sag apart at most.
        expect(apart, label).toBeLessThan(curved ? 0.005 : 1e-6)
        expect(worldToFace(pieceAt(pieces, x).frame, [hx, 0, hz]).x, label).toBeCloseTo(x, 6)
      }
    }
  })
})
