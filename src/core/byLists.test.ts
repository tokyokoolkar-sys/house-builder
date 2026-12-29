import { beforeEach, describe, expect, it } from 'vitest'
import { docWith } from '../features/walls/testDocs'
import { byLists } from './byLists'
import { useHouse } from './store'
import type { HouseDoc } from './types'

const store = () => useHouse.getState()
const read = (more?: string) => byLists(store().doc, ['walls', 'levels'], more)

describe('byLists', () => {
  beforeEach(() => store().load(docWith({ a: [0, 0, 6, 0], b: [6, 0, 6, 5] })))

  it('is one object while the lists say the same, though a change made each anew', () => {
    const [was, { walls }] = [read(), store().doc]
    store().commit('A void', (d) => void (d.voids.v = { id: 'v', levelId: 'ground', nodes: [] } as never))
    expect(store().doc.walls).not.toBe(walls)
    expect(read()).toBe(was)
  })

  it('is another when one of them says anything else, and the first again when that is undone', () => {
    const was = read()
    for (const change of [(d: HouseDoc) => void (d.walls.a.b.x = 7), (d: HouseDoc) => void (d.levels[0].height = 3.1), (d: HouseDoc) => void (d.walls = { b: d.walls.b, a: d.walls.a })]) {
      store().commit('Change', change)
      expect(read()).not.toBe(was)
      store().undo()
      expect(read()).toBe(was)
    }
  })

  it('tells apart which lists are asked for, and what more is told', () => {
    const { doc } = store()
    expect(new Set([read(), read('x'), read('y'), byLists(doc, ['walls']), byLists(doc, ['levels']), byLists(doc, ['levels', 'walls'])]).size).toBe(6)
    expect(read('x')).toBe(read('x'))
  })

  it('lets a working copy stand for itself, in the middle of a change and after it', () => {
    const { doc } = store()
    const was = read()
    const copy = { ...doc, walls: structuredClone(doc.walls) }
    expect(byLists(copy, ['walls', 'levels'])).toBe(copy)
    let halfway: object | undefined
    store().commit('Move', (d) => {
      halfway = byLists(d, ['walls', 'levels'])
      expect(halfway).toBe(d)
      d.walls.a.b.x = 7
    })
    expect(read()).not.toBe(halfway)
    expect(read()).not.toBe(was)
  })

  it('holds no more than some', () => {
    const was = read()
    for (let i = 0; i < 20; i++) read(String(i))
    expect(read()).not.toBe(was)
  })
})
