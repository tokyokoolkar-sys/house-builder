// The selected wall's height: its stops, what each change writes, and what refuses one.
import { beforeEach, describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { parseDoc } from '../../core/save'
import { useHouse } from '../../core/store'
import type { Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { wallsFeature } from '.'
import { docWith, type Ends } from './testDocs'
import { wallTop } from '../../core/levels'
import { arcLength, pointAt } from './arc'
import { heightRange, heightText, setWallHeight, steppedHeight, wallRun } from './wallHeight'

const doc = () => useHouse.getState().doc
const wall = (id = 'w') => doc().walls[id]
const labels = () => useHouse.getState().past.map((entry) => entry.label)
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)
const text = () => heightText(doc(), wall())
const press = (direction: 1 | -1, times = 1) => {
  for (let i = 0; i < times; i++) setWallHeight('w', steppedHeight(doc(), wall(), direction))
}

/** A 3 m ground with wall `w` along z = 0, under l1 (2.7 m) and l2 (3 m). */
function house(upper: Record<string, Ends> = {}) {
  const built = docWith({ w: [0, 0, 4, 0], ...upper })
  built.levels.push({ id: 'l1', height: 2.7 }, { id: 'l2', height: 3 })
  for (const id of Object.keys(upper)) built.walls[id].levelId = 'l1'
  return built
}

/** The wall as this change makes it, in a house loaded anew: a published one is never written to. */
function given(change: Partial<Wall>): void {
  const next = structuredClone(doc())
  Object.assign(next.walls.w, change)
  useHouse.getState().load(next)
}

beforeEach(() => {
  useHouse.getState().load(house())
  useUI.setState({ toasts: [], activeLevelId: 'ground' })
})

describe("the wall card's heights", () => {
  it('is offered for a selected wall', () => {
    expect(wallsFeature.selectionOptions?.wall?.label).toBe('Wall')
  })

  it('runs from LOW_WALL_MIN to the top of the stack', () => {
    // v17: down to LOW_WALL_MIN, as a low wall (SPEC v17 rule 8)
    expect(heightRange(doc(), wall())).toEqual([0.3, 9.1])
    given({ levelId: 'l2' })
    expect(heightRange(doc(), wall())).toEqual([0.3, 3])
  })

  it('names its own height, each level top, and metres in between', () => {
    expect(text()).toBe('Level · 3.0 m')
    // 3.1 and 3.2 would end inside the slab: the first press hops over it
    press(1)
    expect(text()).toBe('3.3 m')
    expect(wall()).toMatchObject({ height: 3.3 })
    expect(wall().heightTo).toBeUndefined()
  })

  it('lands on a level top exactly, and stores the level it reaches', () => {
    given({ height: 5.85 })
    press(1)
    expect(text()).toBe('Level 1 top · 5.9 m')
    expect(wall().heightTo).toBe('l1')
    expect(wall().height).toBeUndefined()
  })

  it('lands on a level top coming down too', () => {
    given({ height: 5.95 })
    press(-1)
    expect(wall().heightTo).toBe('l1')
  })

  it('steps through a stop in tenths and ends on the top of the stack', () => {
    press(1, 27)
    expect(text()).toBe('Level 1 top · 5.9 m')
    // 6.0 and 6.1 are inside the slab under level 2
    press(1)
    expect(text()).toBe('6.2 m')
    press(1, 29)
    expect(text()).toBe('Level 2 top · 9.1 m')
    expect(wall().heightTo).toBe('l2')
  })

  it('hops back over the slab to its own height, and is plain again there', () => {
    press(1)
    press(-1)
    expect(wall().height).toBeUndefined()
    expect(wall().heightTo).toBeUndefined()
    expect(text()).toBe('Level · 3.0 m')
  })

  it('makes one commit per change, none when nothing changes', () => {
    // v17: a press down from the level's height now makes a low wall, so "nothing changes" is the same height typed again
    setWallHeight('w', 3)
    expect(labels()).toEqual([])
    press(1)
    expect(labels()).toEqual(['Wall height'])
    useHouse.getState().undo()
    expect(wall().height).toBeUndefined()
    useHouse.getState().redo()
    expect(wall().height).toBe(3.3)
  })

  it('survives a reload', () => {
    setWallHeight('w', 5.9)
    expect(parseDoc(JSON.stringify(doc()))).toEqual(doc())
  })
})

describe('what refuses a height', () => {
  it('an opening that would end above the new top', () => {
    const built = house()
    built.walls.w.height = 5
    built.openings.x = {
      id: 'x',
      wallId: 'w',
      offset: 2,
      flip: false,
      frame: { kind: 'painted', color: '#f6f1e7' },
      leaf: { kind: 'wood', color: '#b98a5e' },
      ...structuredClone(OPENING_PRESETS.windowSmall),
      sill: 0.5,
      height: 4,
    }
    useHouse.getState().load(built)
    setWallHeight('w', 4.4)
    expect(wall().height).toBe(5)
    expect(labels()).toEqual([])
    expect(toasts()).toEqual(['An opening reaches 4.5 m; lower it first'])
    setWallHeight('w', 4.5)
    expect(wall().height).toBe(4.5)
  })

  it('a wall upstairs on the same line, which the raised wall would cover', () => {
    useHouse.getState().load(house({ u: [1, 0, 3, 0] }))
    setWallHeight('w', 3.5)
    expect(labels()).toEqual([])
    expect(toasts()).toEqual(['A wall upstairs already stands here; delete it first'])
  })

  it('but not a wall upstairs that only crosses its line: both are split where they meet', () => {
    useHouse.getState().load(house({ u: [2, -2, 2, 2] }))
    setWallHeight('w', 5.9)
    expect(wall().heightTo).toBe('l1')
    const ends = Object.values(doc().walls).map((one) => `${one.levelId}:${one.a.x},${one.a.z}-${one.b.x},${one.b.z}`)
    expect(ends.sort()).toEqual(['ground:0,0-2,0', 'ground:2,0-4,0', 'l1:2,-2-2,0', 'l1:2,0-2,2'])
    expect(labels()).toEqual(['Wall height'])
  })

  it('splits itself where an upstairs wall ends on its line, and its pieces carry its openings', () => {
    const built = house({ u: [2, 0, 2, 3] })
    built.openings.x = {
      id: 'x',
      wallId: 'w',
      offset: 3,
      flip: false,
      frame: { kind: 'painted', color: '#f6f1e7' },
      leaf: { kind: 'wood', color: '#b98a5e' },
      ...structuredClone(OPENING_PRESETS.windowSmall),
    }
    useHouse.getState().load(built)
    setWallHeight('w', 5.9)
    const pieces = Object.values(doc().walls).filter((one) => one.levelId === 'ground')
    expect(pieces).toHaveLength(2)
    expect(pieces.every((piece) => piece.heightTo === 'l1')).toBe(true)
    const holder = doc().walls[doc().openings.x.wallId]
    expect([holder.a.x, doc().openings.x.offset]).toEqual([2, 1])
  })

  it('keeps the pieces of a split wall together, press after press, up and down', () => {
    useHouse.getState().load(house({ u: [2, 0, 2, 3] }))
    press(1, 27)
    const tops = () =>
      Object.values(doc().walls)
        .filter((one) => one.levelId === 'ground')
        .map((one) => wallTop(doc(), one))
    expect(tops()).toEqual([5.9, 5.9])
    // v17: past the level's height the pieces go on down together, as low walls (SPEC v17 rule 8)
    press(-1, 30)
    expect(tops()).toEqual([2.7, 2.7])
    setWallHeight('w', 5.9)
    expect(tops()).toEqual([5.9, 5.9])
  })

  it('keeps the pieces of a split curved wall together too', () => {
    const built = house({ u: [2, 0, 2, 3] })
    built.walls.w.bulge = 0.5
    // The upstairs wall ends on the arc's middle and runs away from it.
    const mid = pointAt(built.walls.w, arcLength(built.walls.w) / 2)
    built.walls.u.a = mid
    built.walls.u.b = { x: mid.x, z: mid.z * 6 }
    useHouse.getState().load(built)
    setWallHeight('w', 5.9)
    const tops = () =>
      Object.values(doc().walls)
        .filter((one) => one.levelId === 'ground')
        .map((one) => wallTop(doc(), one))
    expect(tops()).toEqual([5.9, 5.9])
    setWallHeight('w', 3)
    expect(tops()).toEqual([3, 3])
  })

  it('does not take a wall drawn end to end with it, nor one joined where a third wall meets', () => {
    const built = house()
    built.walls.n = {
      ...built.walls.w,
      id: 'n',
      a: { x: 4, z: 0 },
      b: { x: 7, z: 0 },
    }
    useHouse.getState().load(built)
    setWallHeight('w', 5.9)
    expect(wall('n').heightTo).toBeUndefined()
    // Both tall alike and split by an upstairs wall ending there, they are one, unless a third wall meets them.
    built.walls.w.heightTo = built.walls.n.heightTo = 'l1'
    built.walls.u = {
      ...built.walls.w,
      id: 'u',
      levelId: 'l1',
      a: { x: 4, z: 0 },
      b: { x: 4, z: 3 },
    }
    delete built.walls.u.heightTo
    useHouse.getState().load(built)
    expect(
      wallRun(doc(), 'w')
        .map((one) => one.id)
        .sort(),
    ).toEqual(['n', 'w'])
    built.walls.c = {
      ...built.walls.w,
      id: 'c',
      a: { x: 4, z: 0 },
      b: { x: 4, z: -3 },
    }
    delete built.walls.c.heightTo
    useHouse.getState().load(built)
    expect(wallRun(doc(), 'w').map((one) => one.id)).toEqual(['w'])
  })

  it('a split that would fall inside an opening', () => {
    const built = house({ u: [2, 0, 2, 3] })
    built.openings.x = {
      id: 'x',
      wallId: 'w',
      offset: 2,
      flip: false,
      frame: { kind: 'painted', color: '#f6f1e7' },
      leaf: { kind: 'wood', color: '#b98a5e' },
      ...structuredClone(OPENING_PRESETS.windowSmall),
    }
    useHouse.getState().load(built)
    setWallHeight('w', 5.9)
    expect(labels()).toEqual([])
    expect(toasts()).toEqual(["Walls can't cross a door or window"])
  })

  it('an upstairs wall it would meet at less than 30°', () => {
    useHouse.getState().load(house({ u: [4, 0, 0, 1] }))
    setWallHeight('w', 5.9)
    expect(labels()).toEqual([])
    expect(toasts()).toEqual(["Walls can't meet at less than 30°"])
  })
})

describe('stops with a level at a base of its own (v13 rule 9)', () => {
  /** Ground 3 m with wall w; l1 stacked (3.2, 4 m, top 7.2); l2 from 3.7 (2.4 m, top 6.1): l2 ends under l1's top. */
  function split() {
    const built = docWith({ w: [0, 0, 4, 0] })
    built.levels.push({ id: 'l1', height: 4 }, { id: 'l2', height: 2.4, base: 3.7 })
    return built
  }

  beforeEach(() => useHouse.getState().load(split()))

  it('stops at each level top in height order, the lower top first', () => {
    given({ height: 6 })
    press(1)
    expect(text()).toBe('Level 2 top · 6.1 m')
    expect(wall().heightTo).toBe('l2')
    press(1)
    expect(text()).toBe('6.2 m')
    press(1, 10)
    expect(text()).toBe('Level 1 top · 7.2 m')
    expect(wall().heightTo).toBe('l1')
    press(-1, 11)
    expect(text()).toBe('Level 2 top · 6.1 m')
  })

  it("hops over the slab right under a raised level's floor", () => {
    given({ height: 3.4 })
    press(1)
    // up to the underside of l2's slab (3.5), then over the slab (3.5..3.7)
    expect(text()).toBe('3.5 m')
    press(1)
    expect(text()).toBe('3.8 m')
    press(-1)
    expect(text()).toBe('3.5 m')
  })

  it("reaches no higher than the stack's top", () => {
    expect(heightRange(doc(), wall())).toEqual([0.3, 7.2])
  })
})
