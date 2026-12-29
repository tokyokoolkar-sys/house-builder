import { beforeEach, describe, expect, it } from 'vitest'
import { copyText } from '../../core/clipboard'
import { emptyDoc } from '../../core/doc'
import { extractGroup, isEmptyClip } from '../../core/group'
import { canTurn, rotateGroup } from '../../core/groupActions'
import { handleKeyDown } from '../../core/keyboard'
import { useHouse } from '../../core/store'
import type { HouseDoc, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { resizeShapes } from './resize'
import { newShape, setShapeLift, setShapeMode } from './shapeRules'

const plaster = { kind: 'plaster', color: 'chalk' } as const
const wall: Wall = { id: 'w', levelId: 'ground', a: { x: 0, z: 0 }, b: { x: 4, z: 0 }, bulge: 0, finish: { left: plaster, right: plaster } }

function house(): HouseDoc {
  const doc = emptyDoc()
  doc.walls.w = structuredClone(wall)
  doc.shapes.free = newShape('free', 'ground', 'box', 'solid', { x: 5, z: 5 })
  doc.shapes.hole = { ...newShape('hole', 'ground', 'box', 'cut', { x: 1, z: 0 }), attach: { wallId: 'w', offset: 1, side: 'left' } }
  doc.shapes.ball = newShape('ball', 'ground', 'sphere', 'solid', { x: -5, z: 5 })
  return doc
}

const doc = () => useHouse.getState().doc
const labels = () => useHouse.getState().past.map((entry) => entry.label)
const press = (key: string) => handleKeyDown({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, repeat: false, target: null, preventDefault: () => {} })

beforeEach(() => {
  useUI.setState({ tool: 'select', activeLevelId: 'ground', selection: null, selected: [], toasts: [], viewing: null })
  useHouse.getState().load(house())
})

describe('what the bar and the handles change', () => {
  it('switches solid and cut, one commit each, none when nothing changes', () => {
    expect(setShapeMode('free', 'solid')).toBe(false)
    expect(setShapeMode('free', 'cut')).toBe(true)
    expect(doc().shapes.free.mode).toBe('cut')
    expect(labels()).toEqual(['Edit shape'])
  })

  it('sets one size at a time', () => {
    resizeShapes('free', 'side:x+', 2.5)
    resizeShapes('free', 'top', 4)
    expect(doc().shapes.free.size).toEqual({ x: 2.5, y: 4, z: 1 })
    expect(labels()).toEqual(['Resize shape', 'Resize shape'])
  })

  it('gives a sphere one diameter for all three sizes', () => {
    resizeShapes('ball', 'radius', 2)
    expect(doc().shapes.ball.size).toEqual({ x: 2, y: 2, z: 2 })
  })

  it('lifts no higher than the top of the highest level', () => {
    setShapeLift('free', 10)
    expect(doc().shapes.free.lift).toBe(3)
  })
})

describe('deleting', () => {
  it('deletes a selected shape with the Delete key', () => {
    useUI.getState().setSelection({ kind: 'shape', id: 'free' })
    press('Delete')
    expect(doc().shapes).not.toHaveProperty('free')
    expect(labels()).toEqual(['Delete shape'])
    expect(useUI.getState().selection).toBeNull()
  })

  it('takes the shapes attached to a wall with it, in the same commit', () => {
    useHouse.getState().deleteWall('w')
    expect(Object.keys(doc().shapes).sort()).toEqual(['ball', 'free'])
    expect(labels()).toEqual(['Delete wall'])
  })

  it('takes them along when the wall goes in a group', () => {
    useUI.getState().setSelected([
      { kind: 'wall', id: 'w' },
      { kind: 'shape', id: 'ball' },
    ])
    useHouse.getState().deleteSelection()
    expect(Object.keys(doc().shapes)).toEqual(['free'])
    expect(labels()).toEqual(['Delete 2 objects'])
  })

  it('clears every shape with the bulldozer', () => {
    expect(useHouse.getState().clearLot()).toBe(true)
    expect(doc().shapes).toEqual({})
  })

  it('counts a lot holding only a shape as built', () => {
    const only = emptyDoc()
    only.shapes.free = newShape('free', 'ground', 'box', 'solid', { x: 0, z: 0 })
    useHouse.getState().load(only)
    expect(useHouse.getState().clearLot()).toBe(true)
  })
})

describe('groups holding a shape', () => {
  it('carry the shape along with the rest (SPEC v10 Q21)', () => {
    const selected = [
      { kind: 'wall' as const, id: 'w' },
      { kind: 'shape' as const, id: 'free' },
    ]
    useUI.getState().setSelected(selected)
    const { clip } = extractGroup(doc(), selected)
    expect(clip.walls).toHaveLength(1)
    expect(clip.shapes).toEqual([doc().shapes.free])
    expect(copyText(doc(), selected)).not.toBeNull()
    expect(rotateGroup(Math.PI / 2)).toBe(true)
    expect(labels()).toEqual(['Rotate 2 objects'])
  })

  it('turn and copy a shape on its own', () => {
    const selected = [{ kind: 'shape' as const, id: 'free' }]
    expect(isEmptyClip(extractGroup(doc(), selected).clip)).toBe(false)
    expect(canTurn(doc(), selected)).toBe(true)
    expect(copyText(doc(), selected)).not.toBeNull()
  })
})
