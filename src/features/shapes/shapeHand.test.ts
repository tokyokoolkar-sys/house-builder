// SPEC v57 rule 9: the next shape takes after the last of its picture that was changed by hand, and the browser keeps it.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SHAPE_PICTURES } from '../bar/partPictures'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { FreeShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { docWith } from '../walls/testDocs'
import type { WallHit } from '../walls/wallMath'
import { pickShape, readShape, rememberPreset, SHAPE_KEY, shapeCameWithout, shapeLookOf, shapeToPlace, usedOf } from './shapeHand'
import { addShape, newShape } from './shapeRules'
import { SHAPE_TOOL_KINDS, useShapeTool } from './shapeToolStore'
import { NICHE, wallPresetShape, wallSnapBox } from './wallSnap'

const doc = () => useHouse.getState().doc
const O = { x: 0, z: 0 }
const HIT = { wallId: 'w', along: 3, y: 1.5, side: 'left', point: O } as WallHit
const OAK = { kind: 'wood', color: '#b98a5a' } as unknown as FreeShape['finish']
const change = (id: string, by: Partial<FreeShape>) => useHouse.getState().commit('Change', (draft) => void Object.assign(draft.shapes[id], by))
const next = (kind: 'box' | 'cone') => shapeToPlace(doc(), 'n', 'ground', kind, 'solid', O)

beforeEach(() => {
  useHouse.getState().load(docWith({ w: [-3, 0, 3, 0] }))
  useUI.setState({ tool: 'select', selected: [], selection: null, toasts: [], activeLevelId: 'ground' })
  useShapeTool.setState({ kind: 'box', mode: 'solid', preset: null, draw: 'points', used: {} })
})

describe('what counts as used', () => {
  it('a size and a finish given by hand, for the next of that kind alone, and only what was changed', () => {
    addShape(newShape('b', 'ground', 'box', 'solid', O))
    change('b', { size: { x: 2, y: 1, z: 1 } })
    expect(next('box')).toEqual({ ...newShape('n', 'ground', 'box', 'solid', O), size: { x: 2, y: 1, z: 1 } })
    change('b', { size: { x: 2, y: 3, z: 1 }, finish: OAK })
    expect(next('box')).toMatchObject({ size: { x: 2, y: 3, z: 1 }, finish: OAK })
    expect(next('cone')).toEqual(newShape('n', 'ground', 'cone', 'solid', O))
  })

  it('whether it adds or cuts, which the head then shows', () => {
    addShape(newShape('b', 'ground', 'box', 'solid', O))
    change('b', { mode: 'cut' })
    expect(useShapeTool.getState().mode).toBe('cut')
  })

  it('a box in a wall gives its width and height, and the wall says how deep the next is', () => {
    addShape(wallSnapBox(doc(), HIT, 'c', 0.5)!)
    const { size } = doc().shapes.c
    change('c', { size: { ...size, x: 0.5, z: 0.9 } })
    expect(wallSnapBox(doc(), HIT, 'n', 0.5, usedOf(doc(), 'box'))!.size).toEqual({ x: 0.5, y: 1, z: size.z })
  })

  it('a shelf and a niche of this page, but nothing the knife made', () => {
    for (const preset of ['shelf', 'niche'] as const) {
      addShape(wallPresetShape(doc(), HIT, preset, preset)!)
      rememberPreset(preset, preset)
    }
    change('shelf', { size: { x: 1.4, y: 0.05, z: 0.4 }, finish: OAK })
    change('niche', { size: { ...doc().shapes.niche.size, z: 0.6 }, mode: 'solid' })
    const shelf = wallPresetShape(doc(), HIT, 'n', 'shelf', usedOf(doc(), 'shelf'))!
    expect(shelf).toMatchObject({ size: { x: 1.4, y: 0.05, z: 0.4 }, finish: OAK })
    expect(Math.max(...shelf.outline!.map(({ x }) => x))).toBe(0.7)
    // Never through the wall, and what it does is its picture's to say.
    expect(wallPresetShape(doc(), HIT, 'n', 'niche', usedOf(doc(), 'niche'))).toMatchObject({ mode: 'cut', size: { x: NICHE.width, z: 0.15 - NICHE.clearance } })
    expect(useShapeTool.getState().mode).toBe('solid')
    const { used } = useShapeTool.getState()
    addShape({ ...shelf, id: 'knifed' })
    change('knifed', { size: { x: 3, y: 0.05, z: 0.4 } })
    expect(useShapeTool.getState().used).toBe(used)
  })

  it('not an undo or another house', () => {
    addShape(newShape('b', 'ground', 'box', 'solid', O))
    change('b', { size: { x: 2, y: 1, z: 1 } })
    useHouse.getState().undo()
    const other = emptyDoc()
    other.shapes.b = { ...newShape('b', 'ground', 'box', 'solid', O), size: { x: 5, y: 5, z: 5 } }
    useHouse.getState().load(other)
    expect(next('box').size).toEqual({ x: 2, y: 1, z: 1 })
  })

  it('a texture is left out where the house has no room for it', () => {
    useShapeTool.setState({ used: { box: { finish: { ...newShape('b', 'ground', 'box', 'solid', O).finish, texture: { id: 'one-too-many', scale: 1, turn: 0 } } } } })
    expect(shapeCameWithout(next('box'), 'box')).toBe(false)
    const full = emptyDoc()
    for (let i = 0; i < 16; i++) full.shapes[`s${i}`] = { ...newShape(`s${i}`, 'ground', 'cone', 'solid', O), finish: { ...newShape('b', 'ground', 'box', 'solid', O).finish, texture: { id: `t${i}`, scale: 1, turn: 0 } } }
    useHouse.getState().load(full)
    expect(next('box').finish.texture).toBeUndefined()
    expect([shapeCameWithout(next('box'), 'box'), shapeCameWithout(next('cone'), 'cone')]).toEqual([true, false])
  })
})

describe('what the browser keeps', () => {
  it('is the picture, adds or cuts and what each was given, written when one of them changes', () => {
    const setItem = vi.fn()
    vi.stubGlobal('localStorage', { setItem, getItem: () => null })
    pickShape('knife:circle')
    useShapeTool.setState({ mode: 'cut' })
    useShapeTool.setState({ mode: 'cut' })
    expect(setItem.mock.calls.map(([key, text]) => [key, JSON.parse(text)])).toEqual([
      [SHAPE_KEY, { look: 'knife:circle', mode: 'solid', used: {} }],
      [SHAPE_KEY, { look: 'knife:circle', mode: 'cut', used: {} }],
    ])
    vi.unstubAllGlobals()
  })

  it('whatever the tool has, one of the pictures says so', () => {
    const looks = new Set<string>(SHAPE_PICTURES.map(({ look }) => look))
    for (const kind of SHAPE_TOOL_KINDS) for (const preset of [null, 'niche', 'shelf'] as const) for (const draw of ['points', 'rectangle', 'circle'] as const) expect(looks).toContain(shapeLookOf({ kind, preset, draw }))
  })

  it('every picture is read back as it was taken', () => {
    for (const look of ['box', 'sphere', 'niche', 'shelf', 'knife:rectangle', 'knife:circle', 'knife:corners'] as const) {
      pickShape(look)
      expect(shapeLookOf(useShapeTool.getState())).toBe(look)
      expect(readShape(JSON.stringify({ look })).look).toBe(look)
    }
  })

  it('is read each by itself: a size outside its limits is brought inside them, the rest is as at the very first', () => {
    const read = (value: unknown) => readShape(JSON.stringify(value))
    const finish = newShape('b', 'ground', 'box', 'solid', O).finish
    expect(read({ look: 'cone', mode: 'cut', used: { cone: { size: { x: 99, y: 0.001, z: 2 }, finish }, shelf: { size: { x: 1 } } } })).toEqual({
      look: 'cone',
      mode: 'cut',
      used: { cone: { size: { x: 24, y: 0.05, z: 2 }, finish }, shelf: { size: { x: 1 } } },
    })
    expect(read({ look: 'prism', mode: 'both', used: { box: { size: { x: '2' }, finish: { kind: 'gold' } }, knife: { size: { x: 2 } }, cone: 3 } })).toEqual({ look: 'box', mode: 'solid', used: {} })
    for (const bad of [null, '', '{', '[]', '7', '{"used":[1]}', '{"used":7}']) expect(readShape(bad)).toEqual({ look: 'box', mode: 'solid', used: {} })
  })
})
