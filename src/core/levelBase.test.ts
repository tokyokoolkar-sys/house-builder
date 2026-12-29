// v13 rules 6–9: levels that start at a height of their own ("Starts at"), and the list kept in base order.
import { beforeEach, describe, expect, it } from 'vitest'
import { referenceHouses } from '../dev/referenceHouses'
import { roomsFor } from '../features/walls/useRooms'
import { emptyDoc } from './doc'
import {
  addLevel,
  deleteLevel,
  hasLevelAbove,
  levelBase,
  levelBaseRange,
  levelRelation,
  setLevelBase,
  setLevelHeight,
  wallsOnLevel,
} from './levels'
import { useHouse } from './store'
import type { HouseDoc } from './types'
import { useUI } from './ui'

const house = () => useHouse.getState()
const doc = () => house().doc
const labels = () => house().past.map((entry) => entry.label)
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)
const bases = () => doc().levels.map((level) => levelBase(doc(), level.id))

/** Ground 3 m, l1 2.7 m, l2 3.5 m, all stacked: bases 0, 3.2, 6.1. */
function stack(): HouseDoc {
  const built = emptyDoc()
  built.levels.push({ id: 'l1', height: 2.7 }, { id: 'l2', height: 3.5 })
  return built
}

const splitHouse = () => referenceHouses()['split-house']
const wingOf = (built: HouseDoc) => built.levels[1].id

beforeEach(() => {
  house().load(emptyDoc())
  useUI.setState({ activeLevelId: 'ground', toasts: [], selection: null })
})

describe('levelBaseRange', () => {
  it('has none for the ground', () => {
    expect(levelBaseRange(stack(), 'ground')).toBeNull()
  })

  it('runs from 0.5 m over the level below to 6 m over where it would stack when nothing is above', () => {
    const built = splitHouse()
    expect(levelBaseRange(built, wingOf(built))).toEqual([0.5, 9.2])
  })

  it('lets a stacked level above move with it, so only that level bounds it', () => {
    // l2 stacks on l1 and keeps its rule wherever l1 goes.
    expect(levelBaseRange(stack(), 'l1')).toEqual([0.5, 9.2])
  })

  it('stops 0.5 m under a level above with a base of its own', () => {
    const built = stack()
    built.levels[2].base = 7
    expect(levelBaseRange(built, 'l1')).toEqual([0.5, 6.5])
  })

  it('keeps a level over the top of the level two below it', () => {
    // l2: 0.5 over l1 (3.7), and over the ground's top plus the slab (3.2).
    expect(levelBaseRange(stack(), 'l2')?.[0]).toBe(3.7)
    const built = stack()
    built.levels[0].height = 4
    built.levels[1].base = 0.5
    // over the ground's 4 m walls and their slab, though l1 starts low
    expect(levelBaseRange(built, 'l2')?.[0]).toBe(4.2)
  })
})

describe('setLevelBase', () => {
  it('moves a level in one commit "Level height", and one undo puts it back', () => {
    house().load(stack())
    expect(setLevelBase('l1', 1.5)).toBe(true)
    expect(doc().levels[1].base).toBe(1.5)
    expect(labels()).toEqual(['Level height'])
    house().undo()
    expect(Object.hasOwn(doc().levels[1], 'base')).toBe(false)
    expect(bases()).toEqual([0, 3.2, 6.1])
  })

  it('carries a stacked level above with it, and leaves one with a base where it is', () => {
    house().load(stack())
    setLevelBase('l1', 4)
    expect(bases()).toEqual([0, 4, 6.9])
    const built = stack()
    built.levels[2].base = 7
    house().load(built)
    setLevelBase('l1', 4)
    expect(bases()).toEqual([0, 4, 7])
  })

  it('clamps into its range in 0.05 steps, with no toast', () => {
    house().load(stack())
    setLevelBase('l1', 100)
    expect(doc().levels[1].base).toBe(9.2)
    setLevelBase('l1', 0.12)
    expect(doc().levels[1].base).toBe(0.5)
    setLevelBase('l1', 1.53)
    expect(doc().levels[1].base).toBe(1.55)
    expect(toasts()).toEqual([])
  })

  it('leaves the base out at the height the level would stack at, so it saves as before', () => {
    house().load(stack())
    setLevelBase('l1', 1.5)
    expect(setLevelBase('l1', 3.2)).toBe(true)
    expect(Object.hasOwn(doc().levels[1], 'base')).toBe(false)
    expect(JSON.stringify(doc().levels)).toBe(JSON.stringify(stack().levels))
    // and nothing changes for a level already there
    expect(setLevelBase('l1', 3.2)).toBe(false)
    expect(labels()).toHaveLength(2)
  })

  it('is refused with a toast when no base is allowed', () => {
    const built = emptyDoc()
    built.levels[0].height = 4
    built.levels.push({ id: 'l1', height: 2.4, base: 0.5 }, { id: 'l2', height: 2.4, base: 3 }, { id: 'l3', height: 3, base: 4.5 })
    house().load(built)
    // l2 must clear the ground's top (4.2), but then l3 would be less than 0.5 m over it
    expect(setLevelBase('l2', 4.2)).toBe(false)
    expect(toasts()[0]).toMatch(/Storey 3 has no room to move/)
    expect(house().canUndo).toBe(false)
  })

  it('never puts two levels at one base, and keeps the list in base order', () => {
    house().load(stack())
    setLevelBase('l2', 0)
    expect(bases()).toEqual([0, 3.2, 3.7])
    setLevelBase('l1', 1)
    const now = bases()
    expect([...now].sort((p, q) => p - q)).toEqual(now)
    expect(new Set(now).size).toBe(now.length)
  })

  it('is refused for the ground', () => {
    house().load(stack())
    expect(setLevelBase('ground', 1)).toBe(false)
  })
})

describe('setLevelHeight with a level at a base of its own above', () => {
  it('refuses a height that would put a level inside the one two below it', () => {
    const built = stack()
    built.levels[1].base = 0.5
    built.levels[2].base = 3.2
    house().load(built)
    // the ground at 3.1 m would reach the slab of l2 (3.2 - 0.2)
    expect(setLevelHeight('ground', 3.1)).toBe(false)
    expect(toasts()[0]).toMatch(/Storey 3 would be too close/)
    expect(setLevelHeight('ground', 2.9)).toBe(true)
  })
})

describe('levelRelation by base', () => {
  it('puts the ground below the wing and the wing above the ground', () => {
    const built = splitHouse()
    const wing = wingOf(built)
    expect(levelRelation(built, built.levels[0].id, wing)).toBe('below')
    expect(levelRelation(built, wing, wing)).toBe('active')
    expect(levelRelation(built, wing, built.levels[0].id)).toBe('above')
  })
})

describe('split-house', () => {
  it('closes the block on the ground and the wing on its level, with the shared tall wall in both', () => {
    const built = splitHouse()
    const [ground, wing] = built.levels.map((level) => level.id)
    expect(roomsFor(built, ground)).toHaveLength(1)
    expect(roomsFor(built, wing)).toHaveLength(1)
    const xs = (levelId: string) => roomsFor(built, levelId)[0].polygon.map((p) => p.x)
    expect(Math.min(...xs(ground))).toBeLessThan(-5)
    expect(Math.max(...xs(ground))).toBeLessThanOrEqual(0)
    expect(Math.min(...xs(wing))).toBeGreaterThanOrEqual(0)
    // the ground's ordinary 3 m walls do not count on the wing
    const ordinary = wallsOnLevel(built, wing).filter((wall) => wall.levelId === ground)
    expect(ordinary.map((wall) => wall.heightTo)).toEqual([wing])
  })

  it('does not put the wing over the ground block: no ceiling, no hung roof under it', () => {
    const built = splitHouse()
    expect(hasLevelAbove(built, built.levels[0].id)).toBe(false)
    expect(hasLevelAbove(stack(), 'ground')).toBe(true)
  })
})

describe('deleteLevel', () => {
  it('keeps the levels in base order: a stacked level over a deleted split level drops onto the one below', () => {
    const built = splitHouse()
    const wing = wingOf(built)
    // The stair's window in the shared wall would stick out of a 3 m wall; v5 refuses that delete.
    house().load(built)
    expect(deleteLevel(wing)).toBe(false)
    expect(toasts()[0]).toMatch(/opening on Ground reaches 3\.6 m/)
    const free = splitHouse()
    for (const opening of Object.values(free.openings)) if (opening.sill === 1.5) delete free.openings[opening.id]
    free.levels.push({ id: 'top', height: 3 })
    house().load(free)
    expect(bases()).toEqual([0, 1.5, 4.3])
    expect(deleteLevel(wing)).toBe(true)
    expect(bases()).toEqual([0, 3.2])
    // The tall wall that reached the wing's top is an ordinary wall again.
    expect(Object.values(doc().walls).filter((wall) => wall.heightTo !== undefined || wall.height !== undefined)).toEqual([])
    house().undo()
    expect(bases()).toEqual([0, 1.5, 4.3])
  })

  it("drops the deleted level's objects from repeats, and a repeat left empty goes", () => {
    const built = stack()
    built.columns.c = { id: 'c', levelId: 'l1', at: { x: 0, z: 0 }, section: 'square', width: 0.2, height: 2.7, finish: { kind: 'steel', color: 'ink' } } as never
    built.columns.d = { ...built.columns.c, id: 'd', levelId: 'ground' }
    built.repeats.mixed = { id: 'mixed', members: [{ kind: 'column', id: 'c' }, { kind: 'column', id: 'd' }], along: { x: 1, y: 0, z: 0 }, count: 2 }
    built.repeats.upstairs = { id: 'upstairs', members: [{ kind: 'column', id: 'c' }], along: { x: 1, y: 0, z: 0 }, count: 3 }
    house().load(built)
    expect(deleteLevel('l1')).toBe(true)
    expect(doc().repeats.mixed.members).toEqual([{ kind: 'column', id: 'd' }])
    expect(Object.hasOwn(doc().repeats, 'upstairs')).toBe(false)
  })
})

describe('addLevel', () => {
  it('stacks the new level on top, over a taller level below the top one when it must', () => {
    const built = emptyDoc()
    built.levels[0].height = 4
    built.levels.push({ id: 'l1', height: 2.4, base: 0.5 })
    house().load(built)
    expect(addLevel()).toBe(true)
    // stacked it would start at 3.1, inside the ground's 4 m walls
    expect(bases()).toEqual([0, 0.5, 4.2])
    house().load(stack())
    addLevel()
    expect(Object.hasOwn(doc().levels[3], 'base')).toBe(false)
  })
})
