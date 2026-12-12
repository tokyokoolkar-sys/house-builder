import { beforeEach, describe, expect, it } from 'vitest'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import type { FreeShape, HouseDoc } from '../../core/types'
import { docWith } from '../walls/testDocs'
import { breakApart } from './actions'

const box = (id: string, x: number, join?: string): FreeShape => ({
  id,
  levelId: 'ground',
  kind: 'box',
  mode: 'solid',
  at: { x, z: 0 },
  lift: 0,
  size: { x: 1, y: 1, z: 1 },
  rotation: { yaw: 0, pitch: 0, roll: 0 },
  finish: { kind: 'plaster', color: 'chalk' },
  ...(join === undefined ? {} : { join }),
})

beforeEach(() => {
  useHouse.getState().load(docWith({}))
  useUI.setState({ tool: 'select', editing: false, activeLevelId: 'ground', toasts: [], selection: null, selected: [] })
})

/** A house with two joined shapes and a third alone, repeated along z by `count`. */
function repeated(count: number): HouseDoc {
  const doc: HouseDoc = docWith({})
  doc.shapes.s1 = box('s1', 0, 'j')
  doc.shapes.s2 = box('s2', 2, 'j')
  doc.shapes.s3 = box('s3', -4)
  doc.repeats.r = {
    id: 'r',
    members: [
      { kind: 'shape', id: 's1' },
      { kind: 'shape', id: 's2' },
      { kind: 'shape', id: 's3' },
    ],
    along: { x: 0, y: 0, z: 5 },
    count,
  }
  return doc
}

describe('breaking apart a repeat of joined shapes (SPEC v16 rule 4)', () => {
  it('gives the copies of a join in one copy one new join, and none to a shape whose partner is not repeated', () => {
    useHouse.getState().load(repeated(2))
    expect(breakApart('r')).toBe(true)
    const shapes = Object.values(useHouse.getState().doc.shapes)
    // The members stay as they were; the copy one step along is new.
    expect(shapes.find((s) => s.id === 's1')?.join).toBe('j')
    expect(shapes.find((s) => s.id === 's2')?.join).toBe('j')
    const copies = shapes.filter((s) => !['s1', 's2', 's3'].includes(s.id))
    expect(copies).toHaveLength(3)
    const joined = copies.filter((s) => s.join !== undefined)
    expect(joined).toHaveLength(2)
    expect(joined[0].join).toBe(joined[1].join)
    expect(joined[0].join).not.toBe('j')
    expect(copies.find((s) => s.at.x === -4)).not.toHaveProperty('join')
  })

  it('gives each step along its own join', () => {
    useHouse.getState().load(repeated(3))
    expect(breakApart('r')).toBe(true)
    const copies = Object.values(useHouse.getState().doc.shapes).filter((s) => !['s1', 's2', 's3'].includes(s.id))
    const joins = new Set(copies.map((s) => s.join).filter((j) => j !== undefined))
    expect(copies.filter((s) => s.join !== undefined)).toHaveLength(4)
    expect(joins.size).toBe(2)
  })
})
