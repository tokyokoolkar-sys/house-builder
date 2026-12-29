import { beforeEach, describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from './constants'
import { DEFAULT_FINISH } from './finishes'
import { emptyDoc } from './doc'
import {
  activeLevel,
  addLevel,
  deleteLevel,
  bottomOf,
  levelAbove,
  levelBase,
  levelBelow,
  levelName,
  levelRelation,
  levelTop,
  setLevelHeight,
  stackTop,
  stairClimb,
  stairRise,
  tallestOpeningTop,
  stepActiveLevel,
  wallRisesInto,
  wallsOnLevel,
  wallTop,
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
  finish: {
    left: { kind: 'plaster', color: 'sage' },
    right: { kind: 'plaster', color: 'chalk' },
  },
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
    // each slab (0.2 m) rests on the wall tops below it
    expect(levelBase(doc, 'l1')).toBe(3.2)
    expect(levelTop(doc, 'ground')).toBe(3)
    expect(levelBase(doc, 'l2')).toBe(6.1)
    expect(levelTop(doc, 'l2')).toBe(9.6)
  })

  it('treats an unknown level as the ground', () => {
    expect(activeLevel(stack(), 'gone')).toEqual({
      id: 'ground',
      index: 0,
      base: 0,
      height: 3,
      climb: 3.2,
    })
  })

  it('knows which levels are below, active and above', () => {
    const doc = stack()
    expect(levelRelation(doc, 'ground', 'l1')).toBe('below')
    expect(levelRelation(doc, 'l1', 'l1')).toBe('active')
    expect(levelRelation(doc, 'l2', 'l1')).toBe('above')
  })

  it('names the ground and numbers the rest', () => {
    expect(['ground', 'l1', 'l2'].map((id) => levelName(stack(), id))).toEqual(['Ground', 'Upstairs', 'Storey 3'])
  })
})

describe('addLevel', () => {
  it('puts an empty 3 m level on top and makes it active, in one undo step', () => {
    house().load(stack())
    expect(addLevel()).toBe(true)
    const { levels } = house().doc
    expect(levels).toHaveLength(4)
    expect(levels[3].height).toBe(3)
    expect(ui().activeLevelId).toBe(levels[3].id)
    house().undo()
    expect(house().doc.levels).toHaveLength(3)
    expect(activeLevel(house().doc, ui().activeLevelId).id).toBe('ground')
  })

  it('refuses a fifth level with a toast', () => {
    const doc = stack()
    doc.levels.push({ id: 'l3', height: 3 })
    house().load(doc)
    expect(addLevel()).toBe(false)
    expect(house().doc.levels).toHaveLength(4)
    expect(house().canUndo).toBe(false)
    expect(ui().toasts[0].message).toMatch(/4 storeys/)
  })

  it('is not refused by a tall opening on the top level (v5: it shows red instead)', () => {
    const doc = emptyDoc()
    doc.walls.g = wall('g', 'ground')
    doc.openings.o = {
      id: 'o',
      wallId: 'g',
      offset: 2,
      flip: false,
      frame: { kind: 'painted', color: '#f6f1e7' },
      leaf: { kind: 'wood', color: '#b98a5e' },
      ...structuredClone(OPENING_PRESETS.door),
    }
    doc.openings.o.sill = 0.4
    doc.openings.o.height = 2.6 // top 3 m: flush under a roof
    house().load(doc)
    expect(addLevel()).toBe(true)
  })
})

describe('tall walls', () => {
  // Ground 3 m (top 3), l1 2.7 m (top 5.7), l2 3.5 m (top 9.2).
  it("is its level's wall height unless tall", () => {
    expect(wallTop(stack(), wall('w', 'l1'))).toBe(2.7)
  })

  it("reaches a level's top with heightTo, following that level", () => {
    const doc = stack()
    const tall = { ...wall('w', 'ground'), heightTo: 'l1' }
    expect(wallTop(doc, tall)).toBe(5.9)
    doc.levels[1].height = 3.2
    expect(wallTop(doc, tall)).toBe(6.4)
  })

  it('ignores a heightTo that is gone or not above the wall', () => {
    expect(wallTop(stack(), { ...wall('w', 'l1'), heightTo: 'ground' })).toBe(2.7)
    expect(wallTop(stack(), { ...wall('w', 'l1'), heightTo: 'l1' })).toBe(2.7)
    expect(wallTop(stack(), { ...wall('w', 'l1'), heightTo: 'gone' })).toBe(2.7)
  })

  it('takes a height in metres, never under its level nor over the stack', () => {
    const doc = stack()
    expect(wallTop(doc, { ...wall('w', 'ground'), height: 4.5 })).toBe(4.5)
    expect(wallTop(doc, { ...wall('w', 'ground'), height: 2 })).toBe(3)
    expect(wallTop(doc, { ...wall('w', 'ground'), height: 99 })).toBe(9.6)
    expect(wallTop(doc, { ...wall('w', 'l2'), height: 5 })).toBe(3.5)
  })

  it('rises into the levels whose floor is below its top, not its own nor any below', () => {
    const doc = stack()
    const tall = { ...wall('w', 'ground'), height: 4.5 }
    expect(wallRisesInto(doc, tall, 'ground')).toBe(false)
    expect(wallRisesInto(doc, tall, 'l1')).toBe(true)
    expect(wallRisesInto(doc, tall, 'l2')).toBe(false)
    expect(wallRisesInto(doc, { ...wall('w', 'ground'), heightTo: 'l1' }, 'l2')).toBe(false)
    expect(wallRisesInto(doc, { ...wall('w', 'l1'), height: 9 }, 'ground')).toBe(false)
  })

  it('counts on every level it stands on or rises into', () => {
    const doc = stack()
    doc.walls.g = wall('g', 'ground')
    doc.walls.t = { ...wall('t', 'ground'), heightTo: 'l2' }
    doc.walls.m = wall('m', 'l1')
    expect(
      wallsOnLevel(doc, 'ground')
        .map((w) => w.id)
        .sort(),
    ).toEqual(['g', 't'])
    expect(
      wallsOnLevel(doc, 'l1')
        .map((w) => w.id)
        .sort(),
    ).toEqual(['m', 't'])
    expect(wallsOnLevel(doc, 'l2').map((w) => w.id)).toEqual(['t'])
  })

  it('come down with the levels deleted under their top, in the same undo step', () => {
    const doc = stack()
    doc.walls.to2 = { ...wall('to2', 'ground'), heightTo: 'l2' }
    doc.walls.to1 = { ...wall('to1', 'ground'), heightTo: 'l1' }
    doc.walls.metres = { ...wall('metres', 'ground'), height: 8 }
    doc.walls.l1wall = { ...wall('l1wall', 'l1'), heightTo: 'l2' }
    house().load(doc)
    deleteLevel('l2')
    const walls = house().doc.walls
    // reached l2's top: now l1's, the new top
    expect(walls.to2).toMatchObject({ heightTo: 'l1' })
    expect(walls.to1).toMatchObject({ heightTo: 'l1' })
    // 8 m clamped to the new stack top, 5.9 m
    expect(walls.metres.height).toBe(5.9)
    // nothing above l1 any more: a plain wall again
    expect(walls.l1wall).not.toHaveProperty('heightTo')
    expect(walls.l1wall).not.toHaveProperty('height')
    house().undo()
    expect(house().doc).toEqual(doc)
  })

  it('refuse the delete, with a toast, when coming down would leave an opening past their top', () => {
    const doc = stack()
    doc.walls.t = { ...wall('t', 'ground'), heightTo: 'l2' } // 9.2 m
    doc.openings.o = {
      id: 'o',
      wallId: 't',
      offset: 2,
      flip: false,
      frame: { kind: 'painted', color: '#f6f1e7' },
      leaf: { kind: 'wood', color: '#b98a5e' },
      ...structuredClone(OPENING_PRESETS.windowTall),
    }
    doc.openings.o.sill = 1
    doc.openings.o.height = 5 // top 6 m: over l1's top (5.7 m), where deleting l2 would bring the wall
    house().load(doc)
    expect(deleteLevel('l2')).toBe(false)
    expect(house().doc.levels).toHaveLength(3)
    expect(house().canUndo).toBe(false)
    expect(ui().toasts[0].message).toMatch(/Ground.*6\.0 m/)
    doc.openings.o.height = 4.7
    house().load(doc)
    expect(deleteLevel('l2')).toBe(true)
  })

  it('keep their reach when a level above their top is deleted', () => {
    const doc = stack()
    doc.walls.to1 = { ...wall('to1', 'ground'), heightTo: 'l1' }
    house().load(doc)
    deleteLevel('l2')
    expect(house().doc.walls.to1).toEqual(doc.walls.to1)
  })

  it('reach the level below the deleted one, dropping to plain when that is their own', () => {
    const doc = stack()
    doc.walls.to1 = { ...wall('to1', 'ground'), heightTo: 'l1' }
    house().load(doc)
    deleteLevel('l1')
    expect(house().doc.walls.to1).not.toHaveProperty('heightTo')
    expect(house().doc.walls.to1).not.toHaveProperty('height')
  })
})

describe('deleteLevel', () => {
  function filled(): HouseDoc {
    const doc = stack()
    doc.walls.g = wall('g', 'ground')
    doc.walls.m = wall('m', 'l1')
    doc.openings.o = {
      id: 'o',
      wallId: 'm',
      offset: 2,
      flip: false,
      frame: { kind: 'painted', color: '#f6f1e7' },
      leaf: { kind: 'wood', color: '#b98a5e' },
      ...structuredClone(OPENING_PRESETS.door),
    }
    doc.columns.c = {
      id: 'c',
      levelId: 'l1',
      at: { x: 1, z: 1 },
      section: 'square',
      width: 0.2,
      height: 2.7,
      finish: { kind: 'metal', color: '#6e757d' },
    }
    doc.stairs.s = {
      id: 's',
      levelId: 'l1',
      at: { x: 1, z: 1 },
      dir: 0,
      width: 1,
      finish: { kind: 'wood', color: '#be9060' },
    }
    doc.walls.t = wall('t', 'l2')
    return doc
  }

  it("removes the level, all on it and its walls' openings in one undo step; the levels above drop", () => {
    house().load(filled())
    useUI.setState({ activeLevelId: 'l1' })
    expect(deleteLevel('l1')).toBe(true)
    const doc = house().doc
    expect(doc.levels.map((l) => l.id)).toEqual(['ground', 'l2'])
    expect(Object.keys(doc.walls).sort()).toEqual(['g', 't'])
    expect(doc.openings).toEqual({})
    expect(doc.columns).toEqual({})
    expect(doc.stairs).toEqual({})
    expect(levelBase(doc, 'l2')).toBe(3.2)
    expect(ui().activeLevelId).toBe('ground')
    house().undo()
    expect(house().doc).toEqual(filled())
  })

  it('offers Undo in a toast when the level had something on it', () => {
    house().load(filled())
    deleteLevel('l1')
    const [toast] = ui().toasts
    expect(toast.message).toBe('Upstairs deleted')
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

  it('refuses when a lowered tall wall would rise into a wall on the same line', () => {
    const doc = stack()
    doc.walls.w = { ...wall('w', 'ground'), height: 4.5 } // into l1 only
    doc.walls.v = wall('v', 'l2')
    house().load(doc)
    expect(deleteLevel('l1')).toBe(false)
    expect(ui().toasts[0].message).toMatch(/delete one first/)
    expect(house().canUndo).toBe(false)
    // A wall that only crosses its line is no reason.
    doc.walls.v = { ...wall('v', 'l2'), a: { x: 2, z: -2 }, b: { x: 2, z: 2 } }
    house().load(doc)
    expect(deleteLevel('l1')).toBe(true)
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
    expect(levelBase(house().doc, 'l2')).toBe(7.1)
    setLevelHeight('ground', 1)
    expect(house().doc.levels[0].height).toBe(2.4)
  })

  it('does not commit a height that does not change', () => {
    house().load(stack())
    expect(setLevelHeight('l1', 2.7)).toBe(false)
    expect(house().canUndo).toBe(false)
  })

  it('refuses only a height that would put an opening past the top of its wall, naming the level', () => {
    const doc = stack()
    doc.walls.m = wall('m', 'l1')
    doc.openings.o = {
      id: 'o',
      wallId: 'm',
      offset: 2,
      flip: false,
      frame: { kind: 'painted', color: '#f6f1e7' },
      leaf: { kind: 'wood', color: '#b98a5e' },
      ...structuredClone(OPENING_PRESETS.door),
    }
    doc.openings.o.sill = 0.1
    doc.openings.o.height = 2.4 // top 2.5 m
    house().load(doc)
    expect(setLevelHeight('l1', 2.4)).toBe(false)
    expect(house().doc.levels[1].height).toBe(2.7)
    expect(ui().toasts[0].message).toMatch(/Upstairs.*2\.5 m/)
    // v5: flush with the wall top is allowed; a slab above that now covers it only shows red
    expect(setLevelHeight('l1', 2.5)).toBe(true)
  })

  it('refuses a height that would sink a tall wall that follows the level under its opening', () => {
    const doc = stack()
    doc.walls.t = { ...wall('t', 'ground'), heightTo: 'l1' } // top 5.9 m
    doc.openings.o = {
      id: 'o',
      wallId: 't',
      offset: 2,
      flip: false,
      frame: { kind: 'painted', color: '#f6f1e7' },
      leaf: { kind: 'wood', color: '#b98a5e' },
      ...structuredClone(OPENING_PRESETS.windowTall),
    }
    doc.openings.o.sill = 0.2
    doc.openings.o.height = 5.6 // top 5.8 m
    house().load(doc)
    expect(setLevelHeight('l1', 2.5)).toBe(false)
    expect(ui().toasts[0].message).toMatch(/Ground.*5\.8 m/)
    expect(setLevelHeight('l1', 2.6)).toBe(true)
  })

  it('refuses a height that would raise a wall into a wall on the same line above', () => {
    const doc = stack()
    doc.levels[0].height = 3.5
    doc.walls.w = { ...wall('w', 'ground'), height: 3.3 } // under its level's height: plain
    doc.walls.u = wall('u', 'l1')
    house().load(doc)
    expect(setLevelHeight('ground', 3)).toBe(false)
    expect(ui().toasts[0].message).toMatch(/Upstairs; delete one first/)
    expect(setLevelHeight('ground', 3.2)).toBe(true)
  })

  it('ignores openings on other levels', () => {
    const doc = stack()
    doc.walls.g = wall('g', 'ground')
    doc.openings.o = {
      id: 'o',
      wallId: 'g',
      offset: 2,
      flip: false,
      frame: { kind: 'painted', color: '#f6f1e7' },
      leaf: { kind: 'wood', color: '#b98a5e' },
      ...structuredClone(OPENING_PRESETS.door),
    }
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
    addLevel()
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
    house().commit(
      'Unrelated',
      (draft) =>
        void (draft.walls.x = {
          id: 'x',
          levelId: 'l1',
          a: { x: 0, z: 0 },
          b: { x: 1, z: 0 },
          bulge: 0,
          finish: {
            left: { kind: 'plaster', color: 'chalk' },
            right: { kind: 'plaster', color: 'chalk' },
          },
        }),
    )
    expect(columnHeight()).toBe(1.2)
    stepActiveLevel(1)
    expect(columnHeight()).toBe(3.5)
  })
})

describe('levels at heights of their own (v13)', () => {
  const split = (): HouseDoc => {
    const doc = emptyDoc()
    doc.levels = [
      { id: 'ground', height: 3 },
      { id: 'half', height: 2.6, base: 1.5 },
      { id: 'top', height: 2.6 },
    ]
    return doc
  }

  it('starts a level at its own base, and stacks the next one on it', () => {
    const doc = split()
    expect(levelBase(doc, 'half')).toBe(1.5)
    expect(levelBase(doc, 'top')).toBe(4.3)
    expect(levelTop(doc, 'top')).toBe(6.9)
  })

  it('gives the same numbers as before for a stacked house', () => {
    const doc = emptyDoc()
    doc.levels = [{ id: 'ground', height: 3 }, { id: 'a', height: 2.7 }, { id: 'b', height: 2.4 }]
    expect([levelBase(doc, 'a'), levelBase(doc, 'b'), stairClimb(doc, 'ground'), stackTop(doc)]).toEqual([3.2, 6.1, 3.2, 8.5])
  })

  it('climbs a stair to the next level by base, and from its own bottom', () => {
    const doc = split()
    expect(stairClimb(doc, 'ground')).toBe(1.5)
    const stair = { id: 's', levelId: 'ground', at: { x: 0, z: 0 }, dir: 0, width: 1, finish: { kind: 'wood', color: '#be9060' } } as const
    expect(stairRise(doc, { ...stair, base: 0.45 })).toBe(1.05)
    expect(stairRise(doc, { ...stair, climb: 0.45 })).toBe(0.45)
  })

  it('finds the levels right below and above, and the highest top', () => {
    const doc = split()
    expect(levelBelow(doc, 'half')?.id).toBe('ground')
    expect(levelAbove(doc, 'half')?.id).toBe('top')
    expect(levelAbove(doc, 'top')).toBeNull()
    doc.levels[0].height = 4
    doc.levels.pop()
    expect(stackTop(doc)).toBe(4.1)
    expect(bottomOf({})).toBe(0)
  })
})

describe('openings on a raised wall (v13)', () => {
  it('counts the wall bottom in the tallest opening top', () => {
    const doc = emptyDoc()
    doc.walls.w = { ...wall('w', 'ground'), base: 0.45 }
    doc.openings.o = { id: 'o', wallId: 'w', offset: 1, flip: false, ...structuredClone(OPENING_PRESETS.windowSmall), frame: DEFAULT_FINISH.frame('modern'), leaf: DEFAULT_FINISH.leaf() }
    const { sill, height } = doc.openings.o
    expect(tallestOpeningTop(doc, 'ground')).toBeCloseTo(0.45 + sill + height)
  })
})
