// v12 stairs of any shape (SPEC rules 6–8): where they may stand, the hole they cut, and the card's edits.
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { stairClimb } from '../../core/levels'
import { stairFootprint } from '../../core/stairs'
import { useHouse } from '../../core/store'
import type { HouseDoc, Stair, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { slabTest, stairHoles } from '../floors/slab'
import { addWall, house } from '../voids/testDocs'
import { editStairKind, editStairSplit, editStairTurn, placeStair, setStairRailing } from './stairEdit'
import { STAIR_NARROW, STAIR_OFF_LOT, STAIR_REFUSED, STAIR_THROUGH_WALL, stairProblem, stairWidthWarning } from './stairRules'

const at = (x: number, z: number): Vec2 => ({ x, z })
const finish = { kind: 'wood', color: '#be9060' } as const

/**
 * On the 3 m ground of house() (climb 3.2 m: 18 risers, 9 before the landing), climbing +x, 0.9 m wide. An L turning
 * right: the first flight x from at.x to at.x + 2.24, the landing to + 3.14, the second flight +z to at.z + 2.69.
 */
const lStair = (x: number, z: number, turn: Stair['turn'] = 'right'): Stair => ({
  id: 'l',
  levelId: 'ground',
  at: at(x, z),
  dir: 0,
  width: 0.9,
  finish,
  kind: 'l',
  turn,
  railing: true,
})

describe('stairProblem with the real outline', () => {
  const doc = (a: Vec2, b: Vec2): HouseDoc => {
    const one = emptyDoc()
    one.levels.push({ id: 'up', height: 3 })
    return addWall(one, 'w', 'ground', a, b)
  }

  it('refuses an L whose second flight a wall crosses', () => {
    // From the origin, turning right: the second flight covers x 2.24 … 3.14, z 0.45 … 2.69.
    expect(stairProblem(doc(at(-1, 1.5), at(2.6, 1.5)), lStair(0, 0))).toBe(STAIR_THROUGH_WALL)
  })

  it('accepts a wall standing in the L\'s notch, which a box round it would have refused', () => {
    expect(stairProblem(doc(at(-1, 1.5), at(2, 1.5)), lStair(0, 0))).toBeNull()
  })

  it('refuses a spiral whose circle a wall cuts, and not one clear of it', () => {
    const spiral: Stair = { id: 's', levelId: 'ground', at: at(0, 0), dir: 0, width: 0.9, finish, kind: 'spiral' }
    expect(stairProblem(doc(at(-3, 0.9), at(3, 0.9)), spiral)).toBe(STAIR_THROUGH_WALL)
    expect(stairProblem(doc(at(-3, 1.2), at(3, 1.2)), spiral)).toBeNull()
  })

  it('refuses an L that would leave the lot round its turn', () => {
    expect(stairProblem(emptyDoc(), lStair(0, 10))).toBe(STAIR_OFF_LOT)
  })
})

describe('placing L and U stairs on a two-level house', () => {
  beforeEach(() => {
    useUI.setState({ toasts: [] })
    useHouse.getState().load(house())
  })

  // The 6 × 4 m room: wall faces at x = ±2.925, z = ±1.925.
  it.each([
    ['an L 0.9 m wide turning left', { kind: 'l' as const, turn: 'left' as const, at: at(-2.5, 1.4) }],
    ['a U turning right', { kind: 'u' as const, turn: 'right' as const, at: at(-2.5, -1.4) }],
  ])('%s fits the room, and cuts exactly its outline out of the slab above', (_, { kind, turn, at: foot }) => {
    expect(placeStair({ levelId: 'ground', at: foot, dir: 0, width: 0.9, finish, kind, turn, railing: true })).toBeTruthy()
    const doc = useHouse.getState().doc
    const stair = Object.values(doc.stairs)[0]
    const outline = stairFootprint(stair, stairClimb(doc, 'ground'))
    expect(stairHoles(doc, 'l1')).toEqual([outline])
    const floor = slabTest(doc, 'l1')
    const minX = Math.min(...outline.map((p) => p.x))
    const maxX = Math.max(...outline.map((p) => p.x))
    // Just inside the foot's corner (part of the hole) and the middle of the far landing edge; outside it, floor.
    expect(floor(at(minX + 0.05, foot.z))).toBe(false)
    expect(floor(at(maxX - 0.05, foot.z))).toBe(false)
    expect(floor(at(maxX + 0.05, foot.z))).toBe(true)
  })

  it('leaves the floor in an L\'s notch', () => {
    expect(placeStair({ levelId: 'ground', at: at(-2.5, -1.4), dir: 0, width: 0.9, finish, kind: 'l', turn: 'right', railing: true })).toBeTruthy()
    const floor = slabTest(useHouse.getState().doc, 'l1')
    // The notch: beside the first flight on the turn side, before the second flight.
    expect(floor(at(-1.5, 0.5))).toBe(true)
    expect(floor(at(0.2, 0.5))).toBe(false)
  })
})

describe("the selected stair's card edits", () => {
  const stored = () => useHouse.getState().doc.stairs.s
  const labels = () => useHouse.getState().past.map((entry) => entry.label)
  const toasts = () => useUI.getState().toasts.map((toast) => toast.message)

  beforeEach(() => {
    useUI.setState({ toasts: [] })
    const doc = house()
    // An old stair: no kind, no turn, no railing. Straight, 4.76 m long, in a 6 m room.
    doc.stairs.s = { id: 's', levelId: 'ground', at: at(-2.5, 0), dir: 0, width: 0.9, finish }
    useHouse.getState().load(doc)
  })

  it('a shape that fits is one commit', () => {
    editStairKind('s', 'l')
    // Turning left from z = 0 needs 2.69 m towards -z: the wall at z = -2 is in the way.
    expect(toasts()).toEqual([STAIR_REFUSED])
    expect(stored().kind).toBeUndefined()
    // Moved to z = 1.4 the L turning left fits.
    useHouse.getState().commit('Move', (draft) => void (draft.stairs.s.at = at(-2.5, 1.4)))
    editStairKind('s', 'l')
    expect(stored().kind).toBe('l')
    expect(labels()).toEqual(['Move', 'Edit stair'])
  })

  it('turn and "Landing after" are one commit each, refused when the new shape would cross a wall', () => {
    useHouse.getState().commit('Move', (draft) => void Object.assign(draft.stairs.s, { at: at(-2.5, 1.4), kind: 'l' }))
    // Fewer risers after the landing: a shorter second flight. More would run it into the wall at z = -2.
    editStairSplit('s', 6)
    expect(toasts()).toEqual([STAIR_REFUSED])
    useUI.setState({ toasts: [] })
    editStairSplit('s', 11)
    expect(stored().split).toBe(11)
    editStairTurn('s', 'right')
    // Turning right from z = 1.4 runs into the wall at z = 2.
    expect(toasts()).toEqual([STAIR_REFUSED])
    expect(stored().turn).toBeUndefined()
    expect(labels()).toEqual(['Move', 'Edit stair'])
  })

  it('switches the railing of an old stair on, and off again', () => {
    expect(stored().railing).toBeUndefined()
    setStairRailing('s', true)
    expect(stored().railing).toBe(true)
    setStairRailing('s', true)
    setStairRailing('s', false)
    expect(stored().railing).toBe(false)
    expect(labels()).toEqual(['Edit stair', 'Edit stair'])
  })
})

describe('the width warning', () => {
  it('shows below 0.9 m only', () => {
    expect(stairWidthWarning(0.85)).toBe(STAIR_NARROW)
    expect(stairWidthWarning(0.6)).toBe('Narrower than 0.9 m: fine for a loft, tight for a home')
    expect(stairWidthWarning(0.9)).toBeNull()
    expect(stairWidthWarning(1.5)).toBeNull()
  })
})
