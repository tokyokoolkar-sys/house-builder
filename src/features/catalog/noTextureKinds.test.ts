// v40 (SPEC v40 rule 5): a facade layer or a railing that becomes a screen or a pattern draws its kind, and its card has
// no Texture row; so it drops its texture there (undo brings it back), rather than keep one the card cannot show or
// remove while it takes a place under the cap and in "Used in this house".
import { beforeEach, describe, expect, it } from 'vitest'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { facadeSidePart, railingToolPart, setPartTexture } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import type { Railing } from '../../core/types'
import { setFacadeKind } from '../facade/facadeEdit'
import { editRailing } from '../railings/railingEdit'
import { docWith } from '../walls/testDocs'
import { textureIds } from './catalogRules'

const MEAN = [0.2, 0.1, 0.05] as const
const doc = () => useHouse.getState().doc
const railing: Railing = { id: 'r', levelId: GROUND_LEVEL_ID, nodes: [{ x: 0, z: 0 }, { x: 2, z: 0 }], kind: 'bars', height: 1, finish: { kind: 'metal', color: 'ink' } }

beforeEach(() => {
  const d = docWith({ w: [0, 0, 4, 0] })
  d.railings.r = structuredClone(railing)
  useHouse.getState().load(d)
})

describe('a kind that draws no texture drops it', () => {
  it('a facade layer turned into a screen or a pattern', () => {
    for (const kind of ['screen', 'pattern'] as const) {
      setFacadeKind('w', 'left', 'boards')
      expect(setPartTexture(facadeSidePart('w', 'left'), 'red_brick', MEAN)).toBe('picked')
      expect(setFacadeKind('w', 'left', kind)).toBe(true)
      expect(doc().walls.w.facade?.left?.finish.texture).toBeUndefined()
      expect(textureIds(doc())).toEqual([])
      useHouse.getState().undo()
      expect(doc().walls.w.facade?.left?.finish.texture?.id).toBe('red_brick')
      setFacadeKind('w', 'left', null)
    }
  })

  it('a facade layer turned into another kind that draws it keeps it', () => {
    setFacadeKind('w', 'left', 'boards')
    setPartTexture(facadeSidePart('w', 'left'), 'red_brick', MEAN)
    setFacadeKind('w', 'left', 'louvreV')
    expect(doc().walls.w.facade?.left?.finish.texture?.id).toBe('red_brick')
  })

  it('a railing turned into a screen; another railing kind keeps it', () => {
    expect(setPartTexture(railingToolPart('r'), 'red_brick', MEAN)).toBe('picked')
    editRailing('r', { kind: 'picket' })
    expect(doc().railings.r.finish.texture?.id).toBe('red_brick')
    editRailing('r', { kind: 'screen' })
    expect(doc().railings.r.kind).toBe('screen')
    expect(doc().railings.r.finish.texture).toBeUndefined()
    expect(textureIds(doc())).toEqual([])
  })
})
