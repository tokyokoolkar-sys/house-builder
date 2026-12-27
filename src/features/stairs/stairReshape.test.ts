// v55 (SPEC v55 rules 2, 7, 9, 14, 15): the edits of a stair's landings, its style and its handrail, one commit each.
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { stairRise } from '../../core/levels'
import { useHouse } from '../../core/store'
import { stairArrival, stairPlan } from '../../core/stairs'
import type { FloorShape, HouseDoc, Stair, StairBend } from '../../core/types'
import { useUI } from '../../core/ui'
import { addWall } from '../voids/testDocs'
import { landingClimb, withStanding } from './landing'
import { editStairBends, editStairClimb, editStairGoing, editStairKind, editStairSplit, editStairTurn, editStairWidth, setStairHandrail, setStairStyle } from './stairEdit'
import { STAIR_TOO_FEW } from './stairFit'
import { STAIR_THROUGH_WALL, stairProblem } from './stairRules'
import { STAIR_NO_FOOTING } from './stairShape'

const right = (steps: number): StairBend => ({ steps, turn: 'right' })
const left = (steps: number): StairBend => ({ steps, turn: 'left' })
const base: Stair = { id: 's', levelId: 'ground', at: { x: -3, z: 0 }, dir: 0, width: 1, finish: DEFAULT_FINISH.stair() }

const platform = (height: number, [x1, z1, x2, z2]: number[], id = 'p'): FloorShape => ({
  id,
  levelId: 'ground',
  nodes: [
    { x: x1, z: z1 },
    { x: x2, z: z1 },
    { x: x2, z: z2 },
    { x: x1, z: z2 },
  ],
  finish: DEFAULT_FINISH.floor(),
  height,
  sideFinish: DEFAULT_FINISH.wall('chalk'),
})

function load(patch: Partial<Stair> = {}, floors: FloorShape[] = []) {
  const doc = emptyDoc()
  doc.stairs.s = { ...base, ...patch }
  doc.floors = Object.fromEntries(floors.map((floor) => [floor.id, floor]))
  useHouse.getState().load(doc)
  useUI.setState({ toasts: [] })
}
beforeEach(() => load())

const doc = (): HouseDoc => useHouse.getState().doc
const saved = () => doc().stairs.s
const commits = () => useHouse.getState().past.length
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)
/** The middle of the head, and how high it is. */
function head(stair = saved()) {
  const rise = stairRise(doc(), stair)
  const [[a, b]] = stairArrival({ ...stair, going: stair.going }, rise)
  return [(a.x + b.x) / 2, (stair.base ?? 0) + rise, (a.z + b.z) / 2]
}
const expectHead = (was: number[]) => head().forEach((value, i) => expect(Math.abs(value - was[i])).toBeLessThan(2e-6))

describe('editStairBends (rules 2 and 9)', () => {
  it('writes the landings, takes the kind away and keeps the head, in one commit', () => {
    load({ kind: 'u', turn: 'right', split: 6 })
    const was = head()
    editStairBends('s', [right(6), left(5)])
    expect(saved()).toMatchObject({ bends: [right(6), left(5)] })
    expect(saved()).not.toHaveProperty('kind')
    expect(commits()).toBe(1)
    expectHead(was)
    editStairBends('s', [right(6), left(5)])
    expect(commits()).toBe(1)
  })

  it('is refused with the reason, and nothing changes', () => {
    const before = saved()
    editStairBends('s', [right(9), left(9)])
    expect(toasts()).toEqual([STAIR_TOO_FEW])
    expect(saved()).toBe(before)
  })

  it('a foot that comes to rest on a platform climbs from it, the head still where it was', () => {
    load({ at: { x: 0, z: 0 }, bends: [right(9)] })
    const was = head()
    // Straight, the foot is about 4.8 m back along z from the head.
    const wide = platform(0.5, [was[0] - 1, was[2] - 6, was[0] + 1, was[2] - 2])
    load({ at: { x: 0, z: 0 }, bends: [right(9)] }, [wide])
    editStairBends('s', [])
    expect(toasts()).toEqual([])
    expect(saved().base).toBe(0.5)
    expectHead(was)
  })

  it('a foot that is on the platform only while it climbs from the floor is refused', () => {
    load({ at: { x: 0, z: 0 }, bends: [right(9)] })
    const was = head()
    const foot = (stairPlan({ ...base, bends: [], going: undefined }, was[1]).risers - 1) * 0.28
    const narrow = platform(0.5, [was[0] - 1, was[2] - foot - 1, was[0] + 1, was[2] - foot + 0.1])
    load({ at: { x: 0, z: 0 }, bends: [right(9)] }, [narrow])
    editStairBends('s', [])
    expect(toasts()).toEqual([STAIR_NO_FOOTING])
    expect(commits()).toBe(0)
  })

  it('a stair with a climb of its own keeps the height it reaches', () => {
    load({ climb: 1.5 })
    const was = head()
    editStairBends('s', [left(3)])
    expect(saved().climb).toBe(1.5)
    expectHead(was)
  })
})

describe("the card's Shape, Turn and Landing after", () => {
  it('on a stair from before v55 they write what they did', () => {
    editStairKind('s', 'l')
    editStairTurn('s', 'right')
    editStairSplit('s', 5)
    expect(saved()).toEqual({ ...base, kind: 'l', turn: 'right', split: 5 })
  })

  it('on a stair with bends they write those', () => {
    load({ bends: [right(6), left(5)] })
    editStairTurn('s', 'left')
    expect(saved().bends).toEqual([left(6), right(5)])
    editStairSplit('s', 4)
    expect(saved().bends).toEqual([left(4), right(5)])
    editStairKind('s', 'u')
    expect(saved().bends).toEqual([{ ...left(4), half: true }])
    editStairKind('s', 'l')
    expect(saved().bends).toEqual([left(4)])
    editStairKind('s', 'straight')
    expect(saved().bends).toEqual([])
    expect(saved()).not.toHaveProperty('kind')
  })

  it('a spiral keeps the landings, and turned back it has them again', () => {
    load({ at: { x: 0, z: 0 }, bends: [right(6), left(5)] })
    editStairKind('s', 'spiral')
    expect(saved()).toMatchObject({ kind: 'spiral', turn: 'right', bends: [right(6), left(5)] })
    editStairKind('s', 'l')
    expect(saved()).toEqual({ ...base, at: { x: 0, z: 0 }, bends: [right(6), left(5)] })
  })

  it('a width it cannot have is refused for the rule it breaks', () => {
    // A stair whose level was lowered under it: it stands, and is refused any change but one that mends it.
    load({ bends: [right(9), left(9)] })
    editStairWidth('s', 1.2)
    expect(toasts()).toEqual([STAIR_TOO_FEW])
  })
})

describe('style and handrail', () => {
  it('sets a style and takes it off again, one commit each', () => {
    setStairStyle('s', 'glass')
    expect(saved()).toMatchObject({ style: 'glass', frame: { kind: 'painted', color: '#f3efe7' } })
    setStairStyle('s', 'glass')
    expect(commits()).toBe(1)
    setStairStyle('s', undefined)
    expect(saved()).toEqual(base)
  })

  it('takes "auto"', () => {
    setStairHandrail('s', 'auto')
    expect(saved().handrail).toBe('auto')
  })
})

describe('standing and walls (rule 7, v13, v25)', () => {
  it('a stair with bends climbs to the platform its head is over when it climbs that high', () => {
    // 1 m up it has 6 steps: 3 along x, the landing, and 2 treads on along z.
    const stair = { ...base, at: { x: 0, z: 0 }, bends: [right(3)] }
    load(stair, [platform(1, [0.6, 0.9, 1.6, 2])])
    expect(landingClimb(doc(), stair)).toBe(1)
    expect(withStanding(doc(), stair).climb).toBe(1)
    load(stair, [platform(1, [0.6, 3, 1.6, 6])])
    expect(landingClimb(doc(), stair)).toBeUndefined()
  })

  it('a low wall may stand under any of its landings, as high as each leaves room for', () => {
    const stair = { ...base, at: { x: 0, z: 0 }, bends: [right(6), left(8)] }
    const under = (low: number, x: number, z: number) => {
      load(stair)
      const chalk = DEFAULT_FINISH.wall('chalk')
      const house = structuredClone(doc())
      house.walls.w = { id: 'w', levelId: 'ground', a: { x: x - 0.3, z }, b: { x: x + 0.3, z }, bulge: 0, low, finish: { left: chalk, right: chalk } }
      return stairProblem(house, stair)
    }
    expect([under(0.7, 1.9, 0), under(1, 1.9, 0)]).toEqual([null, STAIR_THROUGH_WALL])
    expect([under(2, 1.9, 3), under(2.5, 1.9, 3)]).toEqual([null, STAIR_THROUGH_WALL])
  })
})

describe('why a stair is refused, in words for the player (rule 7)', () => {
  it('a wall in the way', () => {
    load({ bends: [] })
    // Clear of the straight stair, across the first flight of one that turns.
    useHouse.getState().commit('wall', (draft) => void addWall(draft, 'w', 'ground', { x: -6, z: 0.8 }, { x: 6, z: 0.8 }))
    editStairBends('s', [right(6)])
    expect(toasts()).toEqual(['It would go through a wall'])
    // The card's width asks another way.
    useUI.setState({ toasts: [] })
    editStairWidth('s', 2)
    expect(toasts()).toEqual(['It would go through a wall'])
    expect(saved()).toMatchObject({ width: 1, bends: [] })
  })

  it('the edge of the lot', () => {
    load({ at: { x: 7, z: 0 }, bends: [] })
    editStairGoing('s', 0.3)
    expect(toasts()).toEqual(['It would leave the lot'])
    // The climb of a stair from before v55 says its reason too.
    load({ at: { x: 7.2, z: 0 } })
    editStairClimb('s', 3.6)
    expect(toasts()).toEqual(['It would leave the lot'])
  })
})
