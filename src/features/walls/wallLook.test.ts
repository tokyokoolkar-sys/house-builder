// v57 (SPEC v57 rules 9, 10 and 19): "Change this wall": Wall and Low wall change the height to the storey's or to 1 m, all else stays; where
// that cannot be the picture says why.
import { beforeEach, describe, expect, it } from 'vitest'
import { toggleLocked } from '../../core/visibility'
import { wallTop } from '../../core/levels'
import { putBase } from '../../core/standing'
import { useHouse } from '../../core/store'
import type { HouseDoc, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { arcLength, pointAt } from './arc'
import { addOpening, docWith } from './testDocs'
import { setWallHeight } from './wallHeight'
import { lookOfWall, lookProblem, setWallLook } from './wallLook'

const doc = () => useHouse.getState().doc
const wall = (id = 'w') => doc().walls[id]
const top = (id = 'w') => wallTop(doc(), wall(id))
const labels = () => useHouse.getState().past.map((entry) => entry.label)
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)

/** Three walls of a 3 m ground under a storey of 2.7 m. */
function house(change: Partial<Wall> = {}): HouseDoc {
  const made = docWith({ w: [0, 0, 4, 0], v: [0, 3, 4, 3], u: [0, 6, 4, 6] })
  made.levels.push({ id: 'l1', height: 2.7 })
  Object.assign(made.walls.w, change)
  return made
}
const load = (made: HouseDoc) => {
  useHouse.getState().load(made)
  useUI.setState({ toasts: [], activeLevelId: 'ground' })
}
/** Locks it, as L does. */
const lock = (id: string) => {
  useUI.getState().setSelected([{ kind: 'wall', id }])
  toggleLocked()
}
beforeEach(() => load(house()))

describe('one wall', () => {
  it('has the picture its height gives it', () => {
    expect(lookOfWall(doc(), 'w')).toBe('wall')
    setWallLook('w', 'low')
    expect([lookOfWall(doc(), 'w'), top()]).toEqual(['low', 1])
    setWallLook('w', 'wall')
    expect([lookOfWall(doc(), 'w'), top()]).toEqual(['wall', 3])
    expect(labels()).toEqual(['Wall height', 'Wall height'])
  })

  it('stays all else it was', () => {
    load(house({ thickness: 0.3, bulge: 0.4, finish: { left: { kind: 'brick', color: 'terracotta' }, right: { kind: 'plaster', color: 'sage' } }, ends: { kind: 'wood', color: 'sage' } }))
    const { ...before } = wall()
    setWallLook('w', 'low')
    expect(wall()).toEqual({ ...before, low: 1 })
  })

  it('on a platform is 1 m over what it stands on', () => {
    const made = house()
    putBase(made.walls.w, 0.5)
    load(made)
    setWallLook('w', 'low')
    expect(top()).toBe(1.5)
  })

  it.each<[string, Partial<Wall>]>([
    ['tied to a storey’s top', { heightTo: 'l1' }],
    ['up to the roof', { toRoof: true }],
    ['as tall as was set', { height: 4 }],
  ])('%s takes both: what held its height lets go, as a height typed at it does', (_, change) => {
    load(house(change))
    expect([lookProblem(doc(), 'w', 'low'), lookProblem(doc(), 'w', 'wall')]).toEqual([null, null])
    setWallLook('w', 'low')
    expect(wall()).toMatchObject({ low: 1 })
    for (const gone of ['heightTo', 'toRoof', 'height']) expect(wall()).not.toHaveProperty(gone)
  })
})

describe('where it cannot be, the picture says why', () => {
  it('a door in it, and nothing changes', () => {
    load(addOpening(house(), 'd', 'w', 2))
    const before = doc()
    expect(lookProblem(doc(), 'w', 'low')).toMatch(/^A door reaches [\d.]+ m; lower it first$/)
    setWallLook('w', 'low')
    expect(doc()).toBe(before)
    expect(toasts()).toEqual([lookProblem(doc(), 'w', 'low')])
  })

  it('one that stands too high up for 1 m more', () => {
    const made = house()
    putBase(made.walls.w, 2.2)
    load(made)
    expect(lookProblem(doc(), 'w', 'low')).toBe('It stands too high up for a low wall')
  })

  it('a wall that one above has split is one wall: with a part of it locked it stays as it is', () => {
    const made = house({ bulge: 0.5 })
    const middle = pointAt(made.walls.w, arcLength(made.walls.w) / 2)
    made.walls.up = { ...made.walls.u, id: 'up', levelId: 'l1', a: middle, b: { x: middle.x, z: middle.z - 3 } }
    load(made)
    setWallHeight('w', 5.9)
    const [one, other] = Object.values(doc().walls).filter(({ heightTo }) => heightTo === 'l1')
    expect(other).toBeDefined()
    lock(other.id)
    const before = doc()
    for (const look of ['wall', 'low'] as const) expect(lookProblem(doc(), one.id, look)).toBe('Another part of this wall is locked')
    setWallLook(one.id, 'low')
    setWallHeight(one.id, 4)
    expect(doc()).toBe(before)
    useHouse.getState().undo()
    setWallHeight(one.id, 4)
    expect([top(one.id), top(other.id)]).toEqual([4, 4])
  })
})

describe('several', () => {
  it('change in one step, and one message says how many could not and why', () => {
    load(addOpening(house(), 'd', 'v', 2))
    setWallLook(['w', 'v', 'u'], 'low')
    expect([top('w'), top('v'), top('u')]).toEqual([1, 3, 1])
    expect(labels()).toEqual(['Wall height'])
    expect(toasts()).toHaveLength(1)
    expect(toasts()[0]).toContain('A door reaches')
    useHouse.getState().undo()
    expect([top('w'), top('u')]).toEqual([3, 3])
  })
})
