// Standing on platforms (SPEC v13 rules 10–12): what a platform holds up, and what goes with it when it moves.
import { beforeEach, describe, expect, it } from 'vitest'
import { referenceHouses } from '../dev/referenceHouses'
import { editFloorHeight } from '../features/floors/floorEdit'
import { addOpening, docWith } from '../features/walls/testDocs'
import { moveGroup } from './groupActions'
import { bottomOf, wallBaseMax, wallTop } from './levels'
import { carryStanding, setBase, standingBase, WALL_NEEDS_HEIGHT, withRiders } from './standing'
import { useHouse } from './store'
import type { Column, FloorShape, HouseDoc, Id, Stair } from './types'
import { useUI } from './ui'

const square = (x1: number, z1: number, x2: number, z2: number) => [
  { x: x1, z: z1 },
  { x: x2, z: z1 },
  { x: x2, z: z2 },
  { x: x1, z: z2 },
]

const platform = (id: Id, height: number, nodes = square(0, 0, 4, 4), levelId = 'ground'): FloorShape => ({
  id,
  levelId,
  nodes,
  finish: { kind: 'oak', color: '#be9060' },
  height,
  sideFinish: { kind: 'plaster', color: 'chalk' },
})

const column = (id: Id, x: number, z: number, patch: Partial<Column> = {}): Column => ({
  id,
  levelId: 'ground',
  at: { x, z },
  section: 'square',
  width: 0.2,
  height: 2.5,
  finish: { kind: 'metal', color: 'charcoal' },
  ...patch,
})

const stair = (id: Id, x: number, z: number, patch: Partial<Stair> = {}): Stair => ({
  id,
  levelId: 'ground',
  at: { x, z },
  dir: 0,
  width: 0.9,
  finish: { kind: 'wood', color: '#b98a5e' },
  ...patch,
})

/** A 0.45 platform from (0, 0) to (4, 4): wall `on` across it, `off` beside it; column `c` and stair `s` on it. */
function platformHouse(): HouseDoc {
  const doc = docWith({ on: [1, 2, 3, 2], off: [6, 0, 8, 0] })
  doc.walls.on.base = 0.45
  doc.floors.p = platform('p', 0.45)
  doc.columns.c = column('c', 1, 1, { base: 0.45, height: 2.55 })
  doc.columns.far = column('far', 7, 3)
  doc.stairs.s = stair('s', 3, 3, { base: 0.45 })
  return doc
}

const house = () => useHouse.getState()
const doc = () => house().doc
const toasts = () => useUI.getState().toasts.map((t) => t.message)

beforeEach(() => {
  house().load(platformHouse())
  useUI.setState({ toasts: [], selection: null, selected: [], tool: 'select', activeLevelId: 'ground' })
})

describe('standingBase', () => {
  it('is the platform under the point, or 0 off it and on a flat floor', () => {
    const d = platformHouse()
    d.floors.flat = platform('flat', 0, square(10, 10, 12, 12))
    expect(standingBase(d, 'ground', { x: 2, z: 2 })).toBe(0.45)
    // Its rim counts as on it.
    expect(standingBase(d, 'ground', { x: 4, z: 2 })).toBe(0.45)
    expect(standingBase(d, 'ground', { x: 5, z: 2 })).toBe(0)
    expect(standingBase(d, 'ground', { x: 11, z: 11 })).toBe(0)
  })

  it('takes the highest of two stacked platforms, and only those of the level asked for', () => {
    const d = platformHouse()
    d.floors.high = platform('high', 0.9, square(1, 1, 2, 2))
    d.floors.sunk = platform('sunk', -0.4, square(0, 0, 4, 4))
    d.floors.upstairs = platform('upstairs', 1.2, square(0, 0, 4, 4), 'other')
    expect(standingBase(d, 'ground', { x: 1.5, z: 1.5 })).toBe(0.9)
    expect(standingBase(d, 'ground', { x: 3, z: 3 })).toBe(0.45)
  })
})

describe('carryStanding', () => {
  const carried = (height: number) => {
    const d = structuredClone(platformHouse())
    const from = d.floors.p.height
    d.floors.p.height = height
    carryStanding(d, 'p', from)
    return d
  }

  it('takes the wall, the column and the stair on the platform to its new height, and leaves the rest', () => {
    const d = carried(0.6)
    expect(d.walls.on.base).toBe(0.6)
    expect(d.columns.c.base).toBe(0.6)
    expect(d.stairs.s.base).toBe(0.6)
    expect(d.walls.off.base).toBeUndefined()
    expect(d.columns.far.base).toBeUndefined()
  })

  it('leaves what does not stand at the old height, even over the platform', () => {
    const d = platformHouse()
    d.walls.on.base = 0.2
    const from = d.floors.p.height
    d.floors.p.height = 0.6
    carryStanding(d, 'p', from)
    expect(d.walls.on.base).toBe(0.2)
  })

  it('deletes the field when the platform comes down to 0', () => {
    const d = carried(0)
    expect('base' in d.walls.on).toBe(false)
    expect('base' in d.columns.c).toBe(false)
    expect('base' in d.stairs.s).toBe(false)
  })

  it('shortens a column that would pass its level top, and never lowers anything below 0 for a sunken floor', () => {
    const d = carried(1.2)
    expect(d.columns.c.base).toBe(1.2)
    expect(d.columns.c.height).toBe(1.8)
    expect('base' in carried(-0.4).walls.on).toBe(false)
  })

  // Review of the v13 merge: a floor at 0 is not a platform, so raising it lifts nothing (as in v12).
  it('lifts nothing when a flat or sunken floor rises', () => {
    for (const from of [0, -0.4]) {
      const d = platformHouse()
      delete d.walls.on.base
      d.floors.p.height = 0.5
      carryStanding(d, 'p', from)
      expect('base' in d.walls.on).toBe(false)
    }
  })

  it('leaves a wall whose window would stick out of its top', () => {
    const d = platformHouse()
    d.openings.o = { id: 'o', wallId: 'on', offset: 1, width: 0.8, height: 2.2, sill: 0, kind: 'door' } as unknown as HouseDoc['openings'][string]
    d.floors.p.height = 1.2
    carryStanding(d, 'p', 0.45)
    expect(d.walls.on.base).toBe(0.45)
  })

  it('keeps the top of a stair with a climb of its own, and leaves one whose top would pass the floor above', () => {
    const d = platformHouse()
    d.stairs.s.climb = 1
    d.floors.p.height = 0.6
    carryStanding(d, 'p', 0.45)
    expect(d.stairs.s.base).toBe(0.6)
    expect(d.stairs.s.climb).toBeCloseTo(0.85)
    const e = platformHouse()
    e.stairs.s.climb = 0.1 + 0.05
    e.floors.p.height = 1.2
    carryStanding(e, 'p', 0.45)
    expect(e.stairs.s.base).toBe(0.45)
  })
})

describe('the platform card carries what stands on it, in the same commit', () => {
  it('raises the wall, column and stair with the floor height, and one undo brings all back', () => {
    editFloorHeight('p', 0.6)
    expect(house().past.map((p) => p.label)).toEqual(['Floor height'])
    expect([doc().walls.on.base, doc().columns.c.base, doc().stairs.s.base]).toEqual([0.6, 0.6, 0.6])
    house().undo()
    expect([doc().walls.on.base, doc().columns.c.base, doc().stairs.s.base]).toEqual([0.45, 0.45, 0.45])
  })

  it('in split-house: the wall on the 0.45 platform goes to 0.6, and so does a column put there', () => {
    const split = referenceHouses()['split-house']
    const floor = Object.values(split.floors).find((f) => f.height === 0.45)!
    const wall = Object.values(split.walls).find((w) => w.base === 0.45)!
    split.columns.mine = { ...column('mine', -3, 2), base: 0.45 }
    house().load(split)
    editFloorHeight(floor.id, 0.6)
    expect(doc().walls[wall.id].base).toBe(0.6)
    expect(wallTop(doc(), doc().walls[wall.id])).toBe(3)
    expect(doc().columns.mine.base).toBe(0.6)
    expect(house().past).toHaveLength(1)
  })
})

describe('setBase ("Stands at")', () => {
  it("is one commit, held to 0..(its level's height less 0.3) in 0.05 steps; 0 leaves no field", () => {
    expect(setBase('wall', 'off', 0.33)).toBe(true)
    expect(doc().walls.off.base).toBe(0.35)
    expect(house().past.map((p) => p.label)).toEqual(['Stands at'])
    // v24 (SPEC H1): a wall may hang, up to its level's height less 0.3 (columns keep 1.2).
    setBase('wall', 'off', 9)
    expect(doc().walls.off.base).toBe(wallBaseMax(doc(), doc().walls.off))
    setBase('wall', 'off', 0)
    expect('base' in doc().walls.off).toBe(false)
    expect(setBase('wall', 'off', 0)).toBe(false)
  })

  it('refuses a wall whose bottom would reach its top, with a toast', () => {
    // v24: a full wall's bottom stops 0.3 under its top (SPEC H1), so a low wall's top is the one a bottom can reach.
    const low = docWith({ w: [0, 0, 2, 0] })
    low.walls.w.low = 1
    house().load(low)
    expect(setBase('wall', 'w', 1)).toBe(false)
    expect(toasts()).toEqual([WALL_NEEDS_HEIGHT])
    expect(house().past).toHaveLength(0)
  })

  // v57 (SPEC v57 rule 26): two walls under one window go only together, and a third that cannot go holds back neither.
  describe('of several walls', () => {
    const threeWalls = () => {
      const made = docWith({ a: [-3, 0, 0, 0], b: [0, 0, 3, 0], c: [-3, 5, 3, 5] })
      addOpening(made, 'across', 'a', 3, 'windowSmall')
      addOpening(made, 'full', 'c', 3, 'windowSmall')
      Object.assign(made.openings.full, { sill: 0.1, height: 2.6 })
      return made
    }
    const bottoms = () => ['a', 'b', 'c'].map((id) => bottomOf(doc().walls[id]))

    it.each([['a', 'b', 'c'], ['a', 'c', 'b'], ['b', 'a', 'c'], ['b', 'c', 'a'], ['c', 'a', 'b'], ['c', 'b', 'a']])('selected as %s, %s, %s', (...ids) => {
      house().load(threeWalls())
      setBase('wall', ids, 0.5)
      expect(bottoms()).toEqual([0.5, 0.5, 0])
      expect(toasts()).toEqual(['1 of 3 stays as it was: A door or window would stick out of the top'])
      expect(house().past).toHaveLength(1)
    })

    it('holds back all that hangs on one that cannot go, and says why of each', () => {
      const made = threeWalls()
      // Now b cannot, so a, under the same window, cannot either; c can.
      addOpening(made, 'high', 'b', 1.8, 'windowSmall')
      Object.assign(made.openings.high, { sill: 0.1, height: 2.6 })
      Object.assign(made.openings.full, { sill: 0.9, height: 1 })
      house().load(made)
      setBase('wall', ['b', 'c', 'a'], 0.5)
      expect(bottoms()).toEqual([0, 0, 0.5])
      expect(toasts()).toEqual(['2 of 3 stay as they were: A window there would not stand: the wall parts stand at different heights'])
      useUI.setState({ toasts: [] })
      setBase('wall', ['c', 'a', 'b'], 0.5)
      expect(toasts()).toEqual(['2 of 3 stay as they were: A door or window would stick out of the top'])
    })
  })

  it('shortens a column on a platform so its top stays under its level top', () => {
    setBase('column', 'far', 0.8)
    expect(doc().columns.far).toMatchObject({ base: 0.8, height: 2.2 })
  })
})

describe('moving a platform (SPEC v13 rule 12)', () => {
  it('takes what stands on it along, as if selected, and keeps the platform alone selected', () => {
    expect(withRiders(doc(), [{ kind: 'floor', id: 'p' }]).map((s) => `${s.kind}:${s.id}`)).toEqual(['floor:p', 'wall:on', 'column:c', 'stair:s'])
    useUI.getState().setSelected([{ kind: 'floor', id: 'p' }])
    const ok = moveGroup({ x: 2, z: 3 })
    expect(toasts()).toEqual([])
    expect(ok).toBe(true)
    expect(doc().columns.c.at).toEqual({ x: 3, z: 4 })
    expect(doc().stairs.s.at).toEqual({ x: 5, z: 6 })
    const moved = Object.values(doc().walls).find((w) => w.base === 0.45)!
    expect([moved.a, moved.b]).toEqual([{ x: 3, z: 5 }, { x: 5, z: 5 }])
    expect(doc().walls.off.a).toEqual({ x: 6, z: 0 })
    expect(useUI.getState().selected).toEqual([{ kind: 'floor', id: 'p' }])
    expect(house().past).toHaveLength(1)
  })

  it('takes nothing along for a flat floor or a group', () => {
    const d = platformHouse()
    d.floors.p.height = 0
    expect(withRiders(d, [{ kind: 'floor', id: 'p' }])).toHaveLength(1)
    const two = [{ kind: 'floor' as const, id: 'p' }, { kind: 'wall' as const, id: 'off' }]
    expect(withRiders(platformHouse(), two)).toBe(two)
  })
})
