import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../../core/doc'
import { useHouse } from '../../../core/store'
import type { ColorRef, FreeShape, HouseDoc } from '../../../core/types'
import { useUI } from '../../../core/ui'
import { paintStroke, targetAt, type Brush } from '../../paint/brush'
import { newShape, setShapeMode } from '../shapeRules'
import { breakApart, joinSelected } from './joinActions'

const plaster = (color: ColorRef) => ({ kind: 'plaster', color }) as const

/** Three 1 m boxes side by side, two of them in a join already when `joined` (SPEC v16 rule 16 example). */
function house(joined: readonly string[] = []): HouseDoc {
  const doc = emptyDoc()
  const ids = ['a', 'b', 'c']
  ids.forEach((id, i) => {
    const shape: FreeShape = { ...newShape(id, 'ground', 'box', 'solid', { x: i * 2, z: 0 }), finish: plaster(id === 'a' ? 'chalk' : 'sage') }
    if (joined.includes(id)) shape.join = 'old'
    doc.shapes[id] = shape
  })
  return doc
}

const doc = () => useHouse.getState().doc
const labels = () => useHouse.getState().past.map((entry) => entry.label)
const select = (...ids: string[]) => useUI.getState().setSelected(ids.map((id) => ({ kind: 'shape', id })))

beforeEach(() => {
  useUI.setState({ tool: 'select', activeLevelId: 'ground', selection: null, selected: [], toasts: [], viewing: null })
  useHouse.getState().load(house())
})

describe('Join (SPEC v16 rule 16)', () => {
  it('gives two boxes one fresh join id and the first selected one\'s finish, in one commit', () => {
    select('b', 'a')
    expect(joinSelected()).toBe(true)
    const { a, b } = doc().shapes
    expect(a.join).toBeDefined()
    expect(b.join).toBe(a.join)
    expect(a.join).not.toBe('old')
    expect(b.finish).toEqual(plaster('sage'))
    expect(a.finish).toEqual(plaster('sage'))
    expect(labels()).toEqual(['Join'])
  })

  it('does nothing when a cut is in the selection', () => {
    useHouse.getState().commit('Make cut', (draft) => void (draft.shapes.c.mode = 'cut'))
    select('a', 'c')
    expect(joinSelected()).toBe(false)
    expect(doc().shapes.a.join).toBeUndefined()
  })

  it('joins a joined pair with a third box into one join', () => {
    useHouse.getState().load(house(['a', 'b']))
    select('c', 'a')
    expect(joinSelected()).toBe(true)
    const joins = ['a', 'b', 'c'].map((id) => doc().shapes[id].join)
    expect(new Set(joins).size).toBe(1)
    expect(joins[0]).toBeDefined()
  })
})

describe('members together (SPEC v16 rule 17)', () => {
  it('paints every member of a join in one stroke', () => {
    useHouse.getState().load(house(['a', 'b']))
    const brush: Brush = { family: 'wall', kind: 'plaster', color: 'rose', colourOnly: true }
    const target = targetAt(doc(), { selection: { kind: 'shape', id: 'a' }, part: 'body' }, 'body', { x: 0, z: 0 })
    expect(target).not.toBeNull()
    paintStroke([target!], brush)
    expect(doc().shapes.a.finish.color).toBe('rose')
    expect(doc().shapes.b.finish.color).toBe('rose')
    expect(labels()).toEqual(['Paint 2 parts'])
  })
})

describe('Cut takes a member out (SPEC v16 rule 17)', () => {
  it('leaves the other two joined when one of three goes to cut', () => {
    useHouse.getState().load(house(['a', 'b', 'c']))
    expect(setShapeMode('a', 'cut')).toBe(true)
    expect(doc().shapes.a.join).toBeUndefined()
    expect(doc().shapes.b.join).toBe('old')
    expect(doc().shapes.c.join).toBe('old')
    expect(labels()).toEqual(['Edit shape'])
  })

  it('takes both tags when one of two goes to cut', () => {
    useHouse.getState().load(house(['a', 'b']))
    setShapeMode('a', 'cut')
    expect(doc().shapes.a.join).toBeUndefined()
    expect(doc().shapes.b.join).toBeUndefined()
  })
})

describe('Break apart (SPEC v16 rule 18)', () => {
  it('removes every tag in one commit, and undo puts them back', () => {
    useHouse.getState().load(house(['a', 'b']))
    select('a', 'b')
    expect(breakApart()).toBe(true)
    expect(doc().shapes.a.join).toBeUndefined()
    expect(doc().shapes.b.join).toBeUndefined()
    expect(labels()).toEqual(['Break apart'])
    useHouse.getState().undo()
    expect(doc().shapes.a.join).toBe('old')
    expect(doc().shapes.b.join).toBe('old')
  })
})
