import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../../core/doc'
import { liftSelection } from '../../repeat/members'
import { newShape } from '../shapeRules'
import type { FreeShape, HouseDoc, Selection } from '../../../core/types'
import { breakableJoin, expandJoins, joinBlock, joinKey, membersOf, settleJoins, shapesSelected, unionGroups, CUT_NOT_JOINABLE, LEVELS_NOT_JOINABLE, REPEAT_NOT_JOINABLE, WALL_NOT_JOINABLE } from './joins'

const solid = (id: string, join?: string, extra: Partial<FreeShape> = {}): FreeShape => ({
  ...newShape(id, 'ground', 'box', 'solid', { x: 0, z: 0 }),
  ...(join === undefined ? {} : { join }),
  ...extra,
})

function house(shapes: FreeShape[]): HouseDoc {
  const doc = emptyDoc()
  for (const shape of shapes) doc.shapes[shape.id] = shape
  return doc
}

const pick = (...ids: string[]): Selection[] => ids.map((id) => ({ kind: 'shape', id }))

describe('joinBlock (SPEC v16 rule 16)', () => {
  it('lets two or more solid free shapes on one level join', () => {
    const doc = house([solid('a'), solid('b')])
    expect(joinBlock(doc, [doc.shapes.a, doc.shapes.b])).toBeNull()
  })

  it('needs two shapes', () => {
    const doc = house([solid('a')])
    expect(joinBlock(doc, [doc.shapes.a])).not.toBeNull()
  })

  it('refuses a cut, a shape on a wall, a repeat member and shapes on two levels', () => {
    const cut = house([solid('a'), { ...solid('b'), mode: 'cut' }])
    expect(joinBlock(cut, [cut.shapes.a, cut.shapes.b])).toBe(CUT_NOT_JOINABLE)

    const wall = house([solid('a'), { ...solid('b'), attach: { wallId: 'w', offset: 1, side: 'left' } }])
    expect(joinBlock(wall, [wall.shapes.a, wall.shapes.b])).toBe(WALL_NOT_JOINABLE)

    const repeated = house([solid('a'), solid('b')])
    repeated.repeats.r = { id: 'r', members: [{ kind: 'shape', id: 'b' }] } as unknown as HouseDoc['repeats'][string]
    expect(joinBlock(repeated, [repeated.shapes.a, repeated.shapes.b])).toBe(REPEAT_NOT_JOINABLE)

    const levels = house([solid('a'), { ...solid('b'), levelId: 'upper' }])
    expect(joinBlock(levels, [levels.shapes.a, levels.shapes.b])).toBe(LEVELS_NOT_JOINABLE)
  })
})

describe('selecting and expanding joins (SPEC v16 rule 17)', () => {
  it('picks every member when one is picked', () => {
    const doc = house([solid('a', 'j'), solid('b', 'j'), solid('c')])
    expect(liftSelection(doc, pick('a'), []).map((one) => one.id)).toEqual(['a', 'b'])
    expect(expandJoins(doc, pick('c'))).toEqual(pick('c'))
  })

  it('adds the members of a joined shape to a group, once each', () => {
    const doc = house([solid('a', 'j'), solid('b', 'j'), solid('c', 'j')])
    expect(expandJoins(doc, pick('c', 'a')).map((one) => one.id)).toEqual(['c', 'a', 'b'])
  })

  it('finds the members of a join and of a breakable selection', () => {
    const doc = house([solid('a', 'j'), solid('b', 'j'), solid('c')])
    expect(membersOf(doc, joinKey('ground', 'j')).map((shape) => shape.id)).toEqual(['a', 'b'])
    expect(breakableJoin(doc, pick('a', 'b'))).toBe(joinKey('ground', 'j'))
    expect(breakableJoin(doc, pick('a'))).toBeNull()
    expect(breakableJoin(doc, pick('a', 'c'))).toBeNull()
  })

  it('makes unions only of joins with two or more solid free members', () => {
    const doc = house([solid('a', 'j'), solid('b', 'j'), solid('c', 'k'), solid('d', 'l', { mode: 'cut' }), solid('e', 'm', { attach: { wallId: 'w', offset: 0, side: 'left' } }), solid('f', 'm')])
    expect([...unionGroups(doc.shapes).keys()]).toEqual([joinKey('ground', 'j')])
    expect(shapesSelected(doc, [])).toBeNull()
  })
})

describe('settleJoins (SPEC v16 rules 17 and 18)', () => {
  it('drops a cut\'s join and a join left with one solid member', () => {
    const doc = house([solid('a', 'j'), solid('b', 'j', { mode: 'cut' }), solid('c', 'k'), solid('d', 'k'), solid('e', 'k')])
    settleJoins(doc)
    expect(doc.shapes.a.join).toBeUndefined()
    expect(doc.shapes.b.join).toBeUndefined()
    expect(doc.shapes.c.join).toBe('k')
    expect(doc.shapes.e.join).toBe('k')
  })

  it('drops a lone member\'s tag', () => {
    const doc = house([solid('a', 'j'), solid('b')])
    settleJoins(doc)
    expect(doc.shapes.a.join).toBeUndefined()
  })
})
