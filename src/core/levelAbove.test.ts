// v14 rule 18: "Add level above" puts a level between a level and the one above it.
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from './doc'
import { addLevelAbove, addLevelAboveProblem, levelBase } from './levels'
import { useHouse } from './store'
import type { HouseDoc } from './types'
import { useUI } from './ui'

const house = () => useHouse.getState()
const doc = () => house().doc
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)

/** The user's house shape: ground 3 m, level 1 stacked on it, so it starts at 3.2. */
function userHouse(): HouseDoc {
  const built = emptyDoc()
  built.levels.push({ id: 'l1', height: 2.7 })
  return built
}

beforeEach(() => {
  house().load(emptyDoc())
  useUI.setState({ activeLevelId: 'ground', toasts: [], selection: null })
})

describe('addLevelAbove between two levels', () => {
  it('adds a level halfway between the ground and level 1, as tall as fits under level 1, and makes it active', () => {
    house().load(userHouse())
    expect(addLevelAbove('ground')).toBe(true)
    const added = doc().levels[1]
    expect(doc().levels.map((level) => level.id)).toHaveLength(3)
    expect(doc().levels[0].id).toBe('ground')
    expect(doc().levels[2].id).toBe('l1')
    expect(added.base).toBe(1.6)
    // Level 1 keeps its base; the new level reaches into it (4.0 m against its 3.2 m floor), which v13 rule 6 allows.
    expect(added.height).toBeCloseTo(2.4, 9)
    expect(levelBase(doc(), 'l1')).toBe(3.2)
    expect(useUI.getState().activeLevelId).toBe(added.id)
  })

  it('rounds an odd room down to the height step (0.1 m)', () => {
    // Ground 3 m; level 1 starts at 6.15 m, so the room under it is 2.85 m: the new level is 2.8 m tall, not 2.85.
    const built = emptyDoc()
    built.levels.push({ id: 'l1', height: 2.7, base: 6.15 })
    house().load(built)
    expect(addLevelAbove('ground')).toBe(true)
    const added = doc().levels[1]
    expect(added.base).toBe(3.1)
    expect(added.height).toBeCloseTo(2.8, 9)
  })

  it('is one undo step', () => {
    house().load(userHouse())
    addLevelAbove('ground')
    expect(house().past.map((entry) => entry.label)).toEqual(['Add level'])
    house().undo()
    expect(doc().levels.map((level) => level.id)).toEqual(['ground', 'l1'])
  })

  it('refuses, with a toast, when a side has less than 0.5 m', () => {
    const built = emptyDoc()
    built.levels.push({ id: 'l1', height: 2.7, base: 0.8 })
    house().load(built)
    expect(addLevelAboveProblem(doc(), 'ground')).toContain('0.5 m')
    expect(addLevelAbove('ground')).toBe(false)
    expect(toasts()).toEqual([expect.stringContaining('0.5 m')])
    expect(doc().levels).toHaveLength(2)
  })

  it('refuses when a level two above would be overlapped, with the reason from the stack check', () => {
    // Level 2 starts at 4.1 m, above level 1's floor but under where a new level's top (4.0 m) plus its slab ends.
    const built = emptyDoc()
    built.levels.push({ id: 'l1', height: 2.7 }, { id: 'l2', height: 2.7, base: 4.1 })
    house().load(built)
    expect(addLevelAboveProblem(doc(), 'ground')).toContain('would be too close to the storey under it')
    expect(addLevelAbove('ground')).toBe(false)
    expect(toasts()).toEqual([expect.stringContaining('would be too close to the storey under it')])
    expect(doc().levels).toHaveLength(3)
  })

  it('refuses at the cap of levels, as addLevel does', () => {
    const built = emptyDoc()
    built.levels.push({ id: 'l1', height: 2.7 }, { id: 'l2', height: 2.7 }, { id: 'l3', height: 2.7 })
    house().load(built)
    expect(addLevelAbove('ground')).toBe(false)
    expect(toasts()).toEqual(['A house has at most 4 storeys'])
  })
})

describe('addLevelAbove on the top level', () => {
  it('stacks a level on top, as "+" does', () => {
    house().load(userHouse())
    expect(addLevelAboveProblem(doc(), 'l1')).toBeNull()
    expect(addLevelAbove('l1')).toBe(true)
    expect(doc().levels.map((level) => level.id)).toHaveLength(3)
    expect(doc().levels[2].base).toBeUndefined()
    expect(levelBase(doc(), doc().levels[2].id)).toBe(6.1)
    expect(useUI.getState().activeLevelId).toBe(doc().levels[2].id)
  })
})
