import { describe, expect, it } from 'vitest'
import type { Facade } from '../../core/types'
import { healJoints, reversedWall } from './place'
import { splitWall } from './graph'
import { at, docWith } from './testDocs'

const louvre: Facade = { kind: 'louvreV', gap: 0.05, depth: 0.1, size: 0.05, spacing: 0.15, finish: { kind: 'painted', color: '#f6f1e7' } }
const boards: Facade = { ...louvre, kind: 'boards' }

describe('facade layers through splits, heals and reversals (SPEC v16 rule 4)', () => {
  it('a split keeps each face’s facade on both pieces', () => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    doc.walls.w.facade = { left: louvre, right: boards }
    const ids = splitWall(doc, doc.walls.w, [at(2, 0)])
    expect(ids).toHaveLength(2)
    for (const id of ids ?? []) expect(doc.walls[id].facade).toEqual({ left: louvre, right: boards })
  })

  it('drawing a wall the other way keeps each layer on its physical face, as the finish does', () => {
    const wall = docWith({ w: [0, 0, 4, 0] }).walls.w
    wall.facade = { left: louvre, right: boards }
    const { wall: reversed } = reversedWall(wall, [])
    expect(reversed.facade).toEqual({ left: boards, right: louvre })
    expect(reversed.finish).toEqual({ left: wall.finish.right, right: wall.finish.left })
  })

  it('a wall with no facade reverses with none', () => {
    const { wall: reversed } = reversedWall(docWith({ w: [0, 0, 4, 0] }).walls.w, [])
    expect(reversed.facade).toBeUndefined()
  })

  it('two walls of the same finish but other facades are not healed into one', () => {
    const doc = docWith({ a: [0, 0, 2, 0], b: [2, 0, 4, 0] })
    doc.walls.a.facade = { left: louvre }
    healJoints(doc, [at(2, 0)])
    expect(Object.keys(doc.walls)).toHaveLength(2)
  })

  it('two walls with the same facades heal into one, which keeps it', () => {
    const doc = docWith({ a: [0, 0, 2, 0], b: [2, 0, 4, 0] })
    doc.walls.a.facade = { left: louvre }
    doc.walls.b.facade = { left: louvre }
    healJoints(doc, [at(2, 0)])
    expect(Object.keys(doc.walls)).toEqual(['a'])
    expect(doc.walls.a.facade).toEqual({ left: louvre })
  })
})
