// v24 (SPEC 24c H1, H3, H11): a wall whose bottom hangs high: when it hangs, how high "Stands at" takes it, and the level
// edits and pastes that would leave it above its level's bound.
import { beforeEach, describe, expect, it } from 'vitest'
import { docWith } from '../features/walls/testDocs'
import { extractGroup, insertClip, IDENTITY } from './group'
import { hangsOver, levelHeightProblem, setLevelHeight } from './levels'
import { clampBase, setBase } from './standing'
import { useHouse } from './store'
import type { Column, HouseDoc } from './types'
import { useUI } from './ui'

/** A 3.3 m ground and a 3.3 m level 'l1' (floor at 3.5), wall `w` on the ground, column `c` beside it. */
function house(): HouseDoc {
  const doc = docWith({ w: [0, 0, 4, 0] })
  doc.levels = [
    { id: 'ground', height: 3.3 },
    { id: 'l1', height: 3.3 },
  ]
  const column: Column = {
    id: 'c',
    levelId: 'ground',
    at: { x: 6, z: 0 },
    section: 'square',
    width: 0.2,
    height: 2.5,
    finish: { kind: 'metal', color: 'charcoal' },
  }
  doc.columns.c = column
  return doc
}

const doc = () => useHouse.getState().doc
const toasts = () => useUI.getState().toasts.map((t) => t.message)

beforeEach(() => {
  useHouse.getState().load(house())
  useUI.setState({ toasts: [], selection: null, selected: [], tool: 'select', activeLevelId: 'ground' })
})

describe('hangsOver (SPEC H3)', () => {
  it('is false at a 1.2 m bottom and true from 1.8 m up', () => {
    const d = house()
    d.walls.w.base = 1.2
    expect(hangsOver(d, d.walls.w, 'ground')).toBe(false)
    d.walls.w.base = 1.75
    expect(hangsOver(d, d.walls.w, 'ground')).toBe(false)
    d.walls.w.base = 1.8
    expect(hangsOver(d, d.walls.w, 'ground')).toBe(true)
    d.walls.w.base = 2.3
    expect(hangsOver(d, d.walls.w, 'ground')).toBe(true)
  })

  it('never holds for a wall on the floor, nor for the screen on the levels it rises into', () => {
    const d = house()
    expect(hangsOver(d, d.walls.w, 'ground')).toBe(false)
    d.walls.w.base = 2.3
    d.walls.w.heightTo = 'l1'
    // Its bottom is 1.2 m under level 1's floor.
    expect(hangsOver(d, d.walls.w, 'l1')).toBe(false)
  })
})

describe('"Stands at" for walls and columns (SPEC H1)', () => {
  it('clamps to 1.2 m by default, and to the max given', () => {
    expect(clampBase(2.3)).toBe(1.2)
    expect(clampBase(2.3, 3)).toBe(2.3)
    expect(clampBase(3.4, 3)).toBe(3)
    expect(clampBase(2.32, 3)).toBe(2.3)
    expect(clampBase(-1, 3)).toBe(0)
  })

  it("lifts a wall to 2.3 m, and no higher than its level's height less 0.3", () => {
    expect(setBase('wall', 'w', 2.3)).toBe(true)
    expect(doc().walls.w.base).toBe(2.3)
    expect(setBase('wall', 'w', 3.2)).toBe(true)
    expect(doc().walls.w.base).toBe(3)
  })

  it('keeps a column at 1.2 m', () => {
    expect(setBase('column', 'c', 2.3)).toBe(true)
    expect(doc().columns.c.base).toBe(1.2)
  })

  it('still refuses a wall whose bottom would reach its top', () => {
    const d = house()
    d.walls.w.low = 1
    useHouse.getState().load(d)
    expect(setBase('wall', 'w', 1.5)).toBe(false)
    expect(toasts()).toEqual(['A wall needs height'])
  })
})

describe('level edits and paste (SPEC H11)', () => {
  it('refuses a level height that would leave a wall above its bound', () => {
    const d = house()
    d.walls.w.base = 2.8
    useHouse.getState().load(d)
    expect(levelHeightProblem(doc(), 'ground', 3)).toBe('A wall on Ground hangs at 2.8 m; lower it first')
    expect(setLevelHeight('ground', 3)).toBe(false)
    expect(doc().levels[0].height).toBe(3.3)
    expect(toasts()).toEqual(['A wall on Ground hangs at 2.8 m; lower it first'])
    // Down to where the wall still fits under its bound: allowed.
    expect(setLevelHeight('ground', 3.1)).toBe(true)
  })

  it('lets any level height through for a house with no raised wall', () => {
    expect(levelHeightProblem(doc(), 'ground', 2.4)).toBeNull()
  })

  it("pulls a pasted wall's base in to the bound of the level it lands on", () => {
    const d = house()
    d.levels[1].height = 2.4
    d.walls.w.base = 2.8
    const { clip } = extractGroup(d, [{ kind: 'wall', id: 'w' }], { copy: true })
    const result = insertClip(d, clip, { ...IDENTITY, offset: { x: 0, z: 3 } }, { freshIds: true, levels: { ground: 'l1' } })
    if ('error' in result) throw new Error(result.error)
    const pasted = Object.values(result.doc.walls).filter((wall) => wall.levelId === 'l1')
    expect(pasted).toHaveLength(1)
    expect(pasted[0].base).toBe(2.1)
    // Onto its own level it keeps its base.
    const same = insertClip(d, clip, { ...IDENTITY, offset: { x: 0, z: 3 } }, { freshIds: true })
    if ('error' in same) throw new Error(same.error)
    expect(Object.values(same.doc.walls).map((wall) => wall.base)).toEqual([2.8, 2.8])
  })
})
