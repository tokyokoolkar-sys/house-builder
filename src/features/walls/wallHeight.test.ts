// The selected wall's height: its stops, what each change writes, and what refuses one.
import { beforeEach, describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { parseDoc } from '../../core/save'
import { useHouse } from '../../core/store'
import type { Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { addOpening, docWith, type Ends } from './testDocs'
import { wallTop } from '../../core/levels'
import { arcLength, pointAt } from './arc'
import { heightRange, setWallHeight, stopText, wallHeightProblem, wallRun } from './wallHeight'

const doc = () => useHouse.getState().doc
const wall = (id = 'w') => doc().walls[id]
const labels = () => useHouse.getState().past.map((entry) => entry.label)
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)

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
  it('runs from LOW_WALL_MIN to the top of the stack', () => {
    // v17: down to LOW_WALL_MIN, as a low wall (SPEC v17 rule 8)
    expect(heightRange(doc(), wall())).toEqual([0.3, 9.1])
    given({ levelId: 'l2' })
    expect(heightRange(doc(), wall())).toEqual([0.3, 3])
  })

  it('keeps metres in between as they are, and is plain at its own height', () => {
    setWallHeight('w', 3.3)
    expect(wall()).toMatchObject({ height: 3.3 })
    expect(wall().heightTo).toBeUndefined()
    setWallHeight('w', 3)
    expect(wall().height).toBeUndefined()
    expect(wall().heightTo).toBeUndefined()
  })

  it.each([5.85, 9.05])('lands on a level top exactly from %s m, and stores the level it reaches', (from) => {
    given({ height: from })
    setWallHeight('w', 5.9)
    expect(wall().heightTo).toBe('l1')
    expect(wall().height).toBeUndefined()
    setWallHeight('w', 9.1)
    expect(wall().heightTo).toBe('l2')
  })

  it('says which level top a height is, and nothing in between', () => {
    expect([5.9, 9.1, 3, 6.2].map((height) => stopText(doc(), wall(), height))).toEqual(['Upstairs top, 5.9 m', 'Storey 3 top, 9.1 m', null, null])
  })

  it('makes one commit per change, none when nothing changes', () => {
    setWallHeight('w', 3)
    expect(labels()).toEqual([])
    setWallHeight('w', 3.3)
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

  it('keeps the pieces of a split wall together, time after time, up and down', () => {
    useHouse.getState().load(house({ u: [2, 0, 2, 3] }))
    setWallHeight('w', 5.9)
    const tops = () =>
      Object.values(doc().walls)
        .filter((one) => one.levelId === 'ground')
        .map((one) => wallTop(doc(), one))
    expect(tops()).toEqual([5.9, 5.9])
    // v17: past the level's height the pieces go on down together, as low walls (SPEC v17 rule 8)
    setWallHeight('w', 2.7)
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

  it('stops at each level top, the lower one too', () => {
    setWallHeight('w', 6.1)
    expect(wall().heightTo).toBe('l2')
    setWallHeight('w', 7.2)
    expect(wall().heightTo).toBe('l1')
    expect([6.1, 7.2].map((height) => stopText(doc(), wall(), height))).toEqual(['Storey 3 top, 6.1 m', 'Upstairs top, 7.2 m'])
  })

  it("reaches no higher than the stack's top", () => {
    expect(heightRange(doc(), wall())).toEqual([0.3, 7.2])
  })
})

// v57 (SPEC v57 rule 26): many walls are raised with the house looked over once; it comes out as when each is raised by itself.
describe('several walls at once', () => {
  /** Three side by side, with a door each, under a storey whose walls cross two of them, one close to a door. */
  function crossed() {
    const built = docWith({ a: [0, 0, 6, 0], b: [0, 4, 6, 4], c: [0, 8, 6, 8], p: [3, -2, 3, 6], q: [5, 2, 5, 10] })
    for (const id of ['p', 'q']) built.walls[id].levelId = 'l1'
    built.levels.push({ id: 'l1', height: 2.7 })
    for (const [id, on, along] of [['da', 'a', 1.5], ['db', 'b', 4], ['dc', 'c', 2]] as const) addOpening(built, id, on, along)
    return built
  }
  /** Where the walls and doors are, whatever the pieces are called. */
  const picture = () => {
    const walls = Object.values(doc().walls).map((one) => JSON.stringify([one.levelId, one.a, one.b, one.height, one.heightTo, one.low]))
    const doors = Object.values(doc().openings).map((one) => {
      const { x, z } = pointAt(doc().walls[one.wallId], one.offset)
      return JSON.stringify([one.id, x.toFixed(6), z.toFixed(6), one.sill, one.height])
    })
    return { walls: walls.sort(), doors: doors.sort() }
  }
  const madeBy = (change: () => void) => {
    useHouse.getState().load(crossed())
    useUI.setState({ toasts: [] })
    change()
    return picture()
  }

  it.each([5.7, 4.2, 2.5, 1])('at %s m come out as one by one, split where a wall upstairs crosses them', (height) => {
    const ids = ['a', 'b', 'c']
    const byOne = madeBy(() => ids.forEach((id) => setWallHeight(id, height)))
    expect(madeBy(() => setWallHeight(ids, height))).toEqual(byOne)
    expect(labels()).toHaveLength(height === 1 ? 0 : 1)
    // Upstairs the one wall crosses a and b, the other b and c.
    expect(byOne.walls).toHaveLength(height > 3 ? 13 : 5)
    if (height === 1) expect(toasts()).toEqual(['3 of 3 stay as they were: A door reaches 2.1 m; lower it first'])
  })

  it('a drag is told the last one’s reason where it is refused, else the first’s', () => {
    const built = crossed()
    built.openings.db.height = 2.4
    useHouse.getState().load(built)
    const [a, b, c] = ['a', 'b', 'c'].map((id) => wallHeightProblem(doc(), id, 1))
    expect(a).not.toBe(b)
    expect([a, b, c].every(Boolean)).toBe(true)
    expect(wallHeightProblem(doc(), ['a', 'c', 'b'], 1)).toBe(b)
    expect(wallHeightProblem(doc(), ['a', 'b'], (own) => (own.id === 'b' ? 3 : 1))).toBe(a)
    expect(wallHeightProblem(doc(), ['a', 'b', 'c'], 2.8)).toBeNull()
  })
})
