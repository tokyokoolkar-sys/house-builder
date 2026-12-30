// SPEC v57 rule 9: the next piece takes after the last of its sort that was changed by hand, and the browser keeps it.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { duplicate } from '../../core/clipboard'
import { emptyDoc } from '../../core/doc'
import { cancelPlacing } from '../../core/groupActions'
import { useHouse } from '../../core/store'
import type { Furniture, FurnitureKind } from '../../core/types'
import { useUI } from '../../core/ui'
import { CATALOG_CAP } from '../catalog/catalogRules'
import { regrowPlant, setPlantShape } from './furnitureEdit'
import { cameWithout, FURNITURE_KEY, pieceToPlace, readFurniture, readyFurniture } from './furnitureHand'
import { FURNITURE_KINDS, newFurniture } from './furnitureKinds'
import { typeSize } from './furnitureSizing'
import { pickFurniture, pickPlantShape, useFurnitureTool } from './furnitureToolStore'

const doc = () => useHouse.getState().doc
const O = { x: 0, z: 0 }
const next = (kind: FurnitureKind): Furniture => pieceToPlace(doc(), kind, O, 'ground', 0, 'n')
const plain = (kind: FurnitureKind): Furniture => newFurniture(kind, O, 'ground', 0, 'n')
const used = () => useFurnitureTool.getState().used
const paint = (id: string, finish: Furniture['finish']) => useHouse.getState().commit('Paint', (draft) => void (draft.furniture[id].finish = finish))
const SAGE = { kind: 'painted', color: 'sage' } as const

beforeEach(() => {
  const house = emptyDoc()
  for (const kind of ['wardrobe', 'sofa-3', 'tree', 'hedge'] as const) house.furniture[kind] = newFurniture(kind, O, 'ground', 0, kind)
  useHouse.getState().load(house)
  useUI.setState({ tool: 'select', selected: [], selection: null, toasts: [], activeLevelId: 'ground' })
  useFurnitureTool.setState({ picked: null, piece: 'bed-single', shapes: {}, used: {} })
})

describe('what counts as used', () => {
  it('a size and a finish given by hand, for the next of that piece alone, and only what was changed', () => {
    typeSize(['wardrobe'], 'right', 2.4)
    expect(next('wardrobe')).toEqual({ ...plain('wardrobe'), width: 2.4 })
    paint('wardrobe', SAGE)
    expect(next('wardrobe')).toEqual({ ...plain('wardrobe'), width: 2.4, finish: SAGE })
    expect(next('sofa-3')).toEqual(plain('sofa-3'))
  })

  it('of a plant, for the next of that picture', () => {
    typeSize(['tree'], 'height', 5)
    expect(next('tree')).toEqual({ ...plain('tree'), height: 5 })
    pickPlantShape('tree', 'conifer')
    expect(next('tree').height).toBe(FURNITURE_KINDS.tree.height)
  })

  it('not another shape with the sizes that come with it, nor one grown anew', () => {
    setPlantShape('tree', 'palm')
    regrowPlant('tree')
    expect(used()).toEqual({})
  })

  it('not an undo, another house, or a copy', () => {
    typeSize(['wardrobe'], 'right', 2.4)
    useHouse.getState().undo()
    expect(next('wardrobe').width).toBe(2.4)
    const other = structuredClone(doc())
    Object.assign(other.furniture['sofa-3'], { width: 1.7, finish: SAGE })
    useHouse.getState().load(other)
    useUI.getState().setSelection({ kind: 'furniture', id: 'sofa-3' })
    duplicate()
    cancelPlacing()
    useHouse.getState().commit('Paste', (draft) => void (draft.furniture.copy = { ...structuredClone(draft.furniture['sofa-3']), id: 'copy' }))
    expect(next('sofa-3')).toEqual(plain('sofa-3'))
  })
})

describe('the texture of the last one', () => {
  it('is left out where the house has no room for it', () => {
    paint('wardrobe', { ...SAGE, texture: { id: 'one-too-many', scale: 1, turn: 0 } })
    expect(next('wardrobe').finish?.texture?.id).toBe('one-too-many')
    const full = emptyDoc()
    for (let i = 0; i < CATALOG_CAP; i++) full.furniture[`f${i}`] = { ...newFurniture('sofa-3', O, 'ground', 0, `f${i}`), finish: { ...SAGE, texture: { id: `t${i}`, scale: 1, turn: 0 } } }
    useHouse.getState().load(full)
    expect(next('wardrobe').finish).toEqual(SAGE)
    expect([cameWithout(next('wardrobe')), cameWithout(next('sofa-3'))]).toEqual([true, false])
  })
})

describe('the piece in the hand', () => {
  it('is the last one, and never a plant, which is Garden\'s', () => {
    pickFurniture('desk')
    pickFurniture('tree')
    readyFurniture()
    expect(useFurnitureTool.getState().picked).toBe('desk')
    pickFurniture(null)
    readyFurniture()
    expect(useFurnitureTool.getState().picked).toBe('desk')
  })
})

describe('what the browser keeps', () => {
  it('is the piece and what each was given, written when one of them changes', () => {
    const setItem = vi.fn()
    vi.stubGlobal('localStorage', { setItem, getItem: () => null })
    pickFurniture('desk')
    pickFurniture('tree')
    typeSize(['wardrobe'], 'right', 2.4)
    expect(setItem.mock.calls).toEqual([
      [FURNITURE_KEY, JSON.stringify({ piece: 'desk', used: {} })],
      [FURNITURE_KEY, JSON.stringify({ piece: 'desk', used: { wardrobe: { width: 2.4 } } })],
    ])
    vi.unstubAllGlobals()
  })

  const read = (value: unknown) => readFurniture(JSON.stringify(value))

  it('is read each by itself: a size outside its limits is brought inside them, the rest is as in the catalogue', () => {
    const finish = { kind: 'wood', color: '#123456' }
    expect(read({ piece: 'desk', used: { wardrobe: { width: 99, depth: 0.001, height: 2, finish }, 'tree:palm': { height: 7, finish } } })).toEqual({
      piece: 'desk',
      used: { wardrobe: { width: 3, depth: 0.05, height: 2, finish }, 'tree:palm': { height: 7 } },
    })
    // A size its kind may not change, a finish that is none, a piece and a shape there are not.
    expect(read({ piece: 'tree', used: { wc: { width: 1 }, wardrobe: { width: '2', finish: { kind: 'gold', color: '#123456' } }, throne: { width: 1 }, 'tree:oak': { height: 5 }, tree: { height: 5 } } })).toEqual({ piece: 'bed-single', used: {} })
  })

  it('is as at the very first where nothing of it can be read', () => {
    for (const bad of [null, '', '{', '[]', '"desk"', '7', '{"used":7}', '{"used":[1]}', '{"used":{"wardrobe":3}}']) expect(readFurniture(bad)).toEqual({ piece: 'bed-single', used: {} })
  })
})
