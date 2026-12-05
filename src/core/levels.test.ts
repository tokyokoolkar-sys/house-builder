import { beforeEach, describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from './constants'
import { emptyDoc } from './doc'
import {
  activeLevel,
  addLevel,
  deleteLevel,
  levelBase,
  levelContents,
  levelName,
  levelRelation,
  levelTop,
  openingTopLimit,
  openingTopLimitOn,
  setLevelHeight,
  stepActiveLevel,
} from './levels'
import { useHouse } from './store'
import type { HouseDoc, Wall } from './types'
import { useUI } from './ui'

const house = () => useHouse.getState()
const ui = () => useUI.getState()
const wall = (id: string, levelId: string): Wall => ({
  id,
  levelId,
  a: { x: 0, z: 0 },
  b: { x: 4, z: 0 },
  bulge: 0,
  paint: { left: 'sage', right: 'chalk' },
})

/** Ground 3 m, l1 2.7 m, l2 3.5 m. */
function stack(): HouseDoc {
  const doc = emptyDoc()
  doc.levels.push({ id: 'l1', height: 2.7 }, { id: 'l2', height: 3.5 })
  return doc
}

beforeEach(() => {
  house().load(emptyDoc())
  useUI.setState({ activeLevelId: 'ground', toasts: [], selection: null })
})

describe('where levels stand', () => {
  it('stacks each level on the heights below it', () => {
    const doc = stack()
    expect(levelBase(doc, 'ground')).toBe(0)
    expect(levelBase(doc, 'l1')).toBe(3)
    expect(levelBase(doc, 'l2')).toBe(5.7)
    expect(levelTop(doc, 'l2')).toBe(9.2)
  })

  it('treats an unknown level as the ground', () => {
    expect(activeLevel(stack(), 'gone')).toEqual({ id: 'ground', index: 0, base: 0, height: 3 })
  })

  it('knows which levels are below, active and above', () => {
    const doc = stack()
    expect(levelRelation(doc, 'ground', 'l1')).toBe('below')
    expect(levelRelation(doc, 'l1', 'l1')).toBe('active')
    expect(levelRelation(doc, 'l2', 'l1')).toBe('above')
  })

  it('names the ground and numbers the rest', () => {
    expect(['ground', 'l1', 'l2'].map((id) => levelName(stack(), id))).toEqual(['Ground', 'Level 1', 'Level 2'])
  })

  it('keeps 10 cm of wall above the highest opening', () => {
    expect(openingTopLimit(3)).toBe(2.9)
    expect(openingTopLimit(2.4)).toBe(2.3)
  })

  it('also keeps an opening clear of the slab of a level above', () => {
    const doc = stack()
    expect(openingTopLimitOn(doc, 'ground')).toBe(2.7)
    expect(openingTopLimitOn(doc, 'l1')).toBe(2.4)
    expect(openingTopLimitOn(doc, 'l2')).toBe(3.4)
    expect(openingTopLimitOn(doc, 'l1', 3)).toBe(2.7)
  })
})

describe('addLevel', () => {
  it('puts an empty 3 m level on top and makes it active, in one undo step', () => {
    house().load(stack())
    expect(addLevel(false)).toBe(true)
    const { levels } = house().doc
    expect(levels).toHaveLength(4)
    expect(levels[3].height).toBe(3)
    expect(ui().activeLevelId).toBe(levels[3].id)
    house().undo()
    expect(house().doc.levels).toHaveLength(3)
    expect(activeLevel(house().doc, ui().activeLevelId).id).toBe('ground')
  })

  it('copies only the walls of the top level, with new ids and the same paint', () => {
    const doc = stack()
    doc.walls.g = wall('g', 'ground')
    doc.walls.t = wall('t', 'l2')
    doc.openings.o = { id: 'o', wallId: 't', offset: 2, flip: false, ...structuredClone(OPENING_PRESETS.door) }
    doc.floors.f = { id: 'f', levelId: 'l2', nodes: [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 }], material: 'oak' }
    house().load(doc)
    addLevel(true)
    const top = house().doc.levels[3].id
    const copies = Object.values(house().doc.walls).filter((w) => w.levelId === top)
    expect(copies).toHaveLength(1)
    expect(copies[0]).toMatchObject({ a: { x: 0, z: 0 }, b: { x: 4, z: 0 }, paint: { left: 'sage' } })
    expect(copies[0].id).not.toBe('t')
    expect(Object.keys(house().doc.openings)).toEqual(['o'])
    expect(levelContents(house().doc, top)).toBe(1)
  })

  it('refuses a fifth level with a toast', () => {
    const doc = stack()
    doc.levels.push({ id: 'l3', height: 3 })
    house().load(doc)
    expect(addLevel(false)).toBe(false)
    expect(house().doc.levels).toHaveLength(4)
    expect(house().canUndo).toBe(false)
    expect(ui().toasts[0].message).toMatch(/4 levels/)
  })

  it('refuses a level whose slab would cut into an opening on the top level, naming it', () => {
    const doc = emptyDoc()
    doc.walls.g = wall('g', 'ground')
    doc.openings.o = { id: 'o', wallId: 'g', offset: 2, flip: false, ...structuredClone(OPENING_PRESETS.door) }
    doc.openings.o.sill = 0.6
    doc.openings.o.height = 2.2 // top 2.8 m: fine on a 3 m top level, not under a slab
    house().load(doc)
    expect(addLevel(false)).toBe(false)
    expect(house().doc.levels).toHaveLength(1)
    expect(house().canUndo).toBe(false)
    expect(ui().toasts[0].message).toMatch(/Ground.*2\.8 m/)
    house().commit('Lower', (draft) => void (draft.openings.o.height = 2.1))
    expect(addLevel(false)).toBe(true)
  })
})

describe('deleteLevel', () => {
  function filled(): HouseDoc {
    const doc = stack()
    doc.walls.g = wall('g', 'ground')
    doc.walls.m = wall('m', 'l1')
    doc.openings.o = { id: 'o', wallId: 'm', offset: 2, flip: false, ...structuredClone(OPENING_PRESETS.door) }
    doc.columns.c = { id: 'c', levelId: 'l1', at: { x: 1, z: 1 }, section: 'square', width: 0.2, height: 2.7 }
    doc.stairs.s = { id: 's', levelId: 'l1', at: { x: 1, z: 1 }, dir: 0, width: 1 }
    doc.walls.t = wall('t', 'l2')
    return doc
  }

  it('removes the level, all on it and its walls\' openings in one undo step; the levels above drop', () => {
    house().load(filled())
    useUI.setState({ activeLevelId: 'l1' })
    expect(deleteLevel('l1')).toBe(true)
    const doc = house().doc
    expect(doc.levels.map((l) => l.id)).toEqual(['ground', 'l2'])
    expect(Object.keys(doc.walls).sort()).toEqual(['g', 't'])
    expect(doc.openings).toEqual({})
    expect(doc.columns).toEqual({})
    expect(doc.stairs).toEqual({})
    expect(levelBase(doc, 'l2')).toBe(3)
    expect(ui().activeLevelId).toBe('ground')
    house().undo()
    expect(house().doc).toEqual(filled())
  })

  it('offers Undo in a toast when the level had something on it', () => {
    house().load(filled())
    deleteLevel('l1')
    const [toast] = ui().toasts
    expect(toast.message).toBe('Level 1 deleted')
    toast.action?.run()
    expect(house().doc).toEqual(filled())
  })

  it('does not undo later work from an old toast', () => {
    house().load(filled())
    deleteLevel('l1')
    house().commit('Something else', (draft) => void delete draft.walls.g)
    ui().toasts[0].action?.run()
    expect(house().doc.walls.g).toBeUndefined()
    expect(house().doc.levels).toHaveLength(2)
  })

  it('deletes an empty level quietly', () => {
    house().load(stack())
    deleteLevel('l2')
    expect(ui().toasts).toEqual([])
    expect(house().doc.levels).toHaveLength(2)
  })

  it('never deletes the ground, nor a level that does not exist', () => {
    house().load(stack())
    expect(deleteLevel('ground')).toBe(false)
    expect(deleteLevel('nope')).toBe(false)
    expect(house().canUndo).toBe(false)
  })
})

describe('setLevelHeight', () => {
  it('clamps to 2.4..4 m and moves the levels above', () => {
    house().load(stack())
    setLevelHeight('ground', 9)
    expect(house().doc.levels[0].height).toBe(4)
    expect(levelBase(house().doc, 'l2')).toBe(6.7)
    setLevelHeight('ground', 1)
    expect(house().doc.levels[0].height).toBe(2.4)
  })

  it('does not commit a height that does not change', () => {
    house().load(stack())
    expect(setLevelHeight('l1', 2.7)).toBe(false)
    expect(house().canUndo).toBe(false)
  })

  it('refuses a height that leaves an opening less than 10 cm of wall above it, naming the level', () => {
    const doc = stack()
    doc.walls.m = wall('m', 'l1')
    // a door's top is at 2.1 m
    doc.openings.o = { id: 'o', wallId: 'm', offset: 2, flip: false, ...structuredClone(OPENING_PRESETS.door) }
    doc.openings.o.height = 2.2
    house().load(doc)
    // l1 sits under l2's slab, so its openings may reach height − 0.3 m
    expect(setLevelHeight('l1', 2.4)).toBe(false)
    expect(house().doc.levels[1].height).toBe(2.7)
    expect(ui().toasts[0].message).toMatch(/Level 1.*2\.2 m/)
    expect(setLevelHeight('l1', 2.5)).toBe(true)
  })

  it('under a level above, also keeps the opening clear of its slab', () => {
    const doc = stack()
    doc.walls.g = wall('g', 'ground')
    doc.openings.o = { id: 'o', wallId: 'g', offset: 2, flip: false, ...structuredClone(OPENING_PRESETS.door) }
    house().load(doc) // a 2.4 m ground under a slab takes opening tops up to 2.1 m
    expect(setLevelHeight('ground', 2.4)).toBe(true)
    house().undo()
    house().commit('Taller', (draft) => void (draft.openings.o.height = 2.2))
    expect(setLevelHeight('ground', 2.4)).toBe(false)
    expect(setLevelHeight('ground', 2.5)).toBe(true)
  })

  it('ignores openings on other levels', () => {
    const doc = stack()
    doc.walls.g = wall('g', 'ground')
    doc.openings.o = { id: 'o', wallId: 'g', offset: 2, flip: false, ...structuredClone(OPENING_PRESETS.door) }
    doc.openings.o.height = 2.8
    house().load(doc)
    expect(setLevelHeight('l1', 2.4)).toBe(true)
  })
})

describe('stepActiveLevel', () => {
  it('moves one level at a time and stops at either end', () => {
    house().load(stack())
    stepActiveLevel(-1)
    expect(ui().activeLevelId).toBe('ground')
    stepActiveLevel(1)
    stepActiveLevel(1)
    stepActiveLevel(1)
    expect(ui().activeLevelId).toBe('l2')
    stepActiveLevel(-1)
    expect(ui().activeLevelId).toBe('l1')
  })

  it('clears the selection, which belongs to the level it was made on', () => {
    house().load(stack())
    useUI.setState({ selection: { kind: 'wall', id: 'x' } })
    stepActiveLevel(1)
    expect(ui().selection).toBeNull()
  })
})

describe('the active level after the doc changes', () => {
  it('falls back to the ground when its level is undone away', () => {
    house().load(stack())
    addLevel(false)
    house().undo()
    expect(ui().activeLevelId).toBe('ground')
  })
})

describe('the column tool height', () => {
  const columnHeight = () => ui().columnSettings.height

  it('follows the active level when switching levels', () => {
    house().load(stack())
    stepActiveLevel(1)
    expect(columnHeight()).toBe(2.7)
    stepActiveLevel(1)
    expect(columnHeight()).toBe(3.5)
    stepActiveLevel(-1)
    stepActiveLevel(-1)
    expect(columnHeight()).toBe(3)
  })

  it("follows a change to the active level's height, not to another level's", () => {
    house().load(stack())
    stepActiveLevel(1)
    setLevelHeight('l1', 3.2)
    expect(columnHeight()).toBe(3.2)
    setLevelHeight('l2', 2.5)
    expect(columnHeight()).toBe(3.2)
  })

  it('keeps a height set in the card until the level or its height changes', () => {
    house().load(stack())
    stepActiveLevel(1)
    ui().setColumnSettings({ height: 1.2 })
    house().commit('Unrelated', (draft) => void (draft.walls.x = { id: 'x', levelId: 'l1', a: { x: 0, z: 0 }, b: { x: 1, z: 0 }, bulge: 0, paint: { left: 'chalk', right: 'chalk' } }))
    expect(columnHeight()).toBe(1.2)
    stepActiveLevel(1)
    expect(columnHeight()).toBe(3.5)
  })
})
