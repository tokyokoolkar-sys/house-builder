import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../../core/doc'
import { useHouse } from '../../../core/store'
import type { FreeShape, HouseDoc } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { pushShape } from '../push'
import { newShape } from '../shapeRules'

const prism = (id: string, join?: string): FreeShape => ({
  ...newShape(id, 'ground', 'prism', 'solid', { x: 0, z: 0 }),
  outline: [{ x: -0.5, z: 0 }, { x: 0.5, z: 0 }, { x: 0, z: 1 }],
  ...(join === undefined ? {} : { join }),
})

function house(shapes: FreeShape[]): HouseDoc {
  const doc = emptyDoc()
  for (const shape of shapes) doc.shapes[shape.id] = shape
  return doc
}

const doc = () => useHouse.getState().doc
const labels = () => useHouse.getState().past.map((entry) => entry.label)

beforeEach(() => {
  useUI.setState({ tool: 'select', activeLevelId: 'ground', selection: null, selected: [], toasts: [], viewing: null })
})

describe('deleting members settles their join (SPEC v16 rule 18)', () => {
  it('drops the last member\'s join in the same commit, and undo restores all three', () => {
    useHouse.getState().load(house(['a', 'b', 'c'].map((id) => ({ ...newShape(id, 'ground', 'box', 'solid', { x: 0, z: 0 }), join: 'j' }))))
    useUI.getState().setSelected([{ kind: 'shape', id: 'b' }, { kind: 'shape', id: 'c' }])
    useHouse.getState().deleteSelection()
    expect(doc().shapes.a).toBeDefined()
    expect(doc().shapes.b).toBeUndefined()
    expect(doc().shapes.a.join).toBeUndefined()
    expect(labels()).toEqual(['Delete 2 objects'])
    useHouse.getState().undo()
    expect(doc().shapes.a.join).toBe('j')
    expect(doc().shapes.b.join).toBe('j')
    expect(doc().shapes.c.join).toBe('j')
  })

  it('keeps a join of two or more members', () => {
    useHouse.getState().load(house(['a', 'b', 'c'].map((id) => ({ ...newShape(id, 'ground', 'box', 'solid', { x: 0, z: 0 }), join: 'j' }))))
    useUI.getState().setSelected([{ kind: 'shape', id: 'c' }])
    useUI.getState().setSelection({ kind: 'shape', id: 'c' })
    useHouse.getState().deleteSelection()
    expect(doc().shapes.a.join).toBe('j')
    expect(doc().shapes.b.join).toBe('j')
  })
})

describe('pushing a member to a cut settles its join (SPEC v16 rule 17)', () => {
  it('takes it out, and drops the partner left alone, in one Push commit', () => {
    useHouse.getState().load(house([prism('a', 'j'), prism('b', 'j')]))
    expect(pushShape('a', -0.2)).toBe(true)
    expect(doc().shapes.a.mode).toBe('cut')
    expect(doc().shapes.a.join).toBeUndefined()
    expect(doc().shapes.b.join).toBeUndefined()
    expect(labels()).toEqual(['Push'])
  })

  it('leaves two solid partners joined when a third member goes to cut', () => {
    useHouse.getState().load(house([prism('a', 'j'), prism('b', 'j'), prism('c', 'j')]))
    pushShape('c', -0.2)
    expect(doc().shapes.c.join).toBeUndefined()
    expect(doc().shapes.a.join).toBe('j')
    expect(doc().shapes.b.join).toBe('j')
  })
})
