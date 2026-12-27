import { DEFAULT_FINISH } from '../../core/finishes'
import { beforeEach, describe, expect, it } from 'vitest'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { stairRise } from '../../core/levels'
import { referenceHouses } from '../../dev/referenceHouses'
import { useHouse } from '../../core/store'
import type { Stair } from '../../core/types'
import { useUI } from '../../core/ui'
import { editStairClimb, placeStair } from './stairEdit'
import { STAIR_NO_ROOM, stairProblem } from './stairRules'

const finish = DEFAULT_FINISH.stair()

beforeEach(() => {
  useUI.setState({ toasts: [] })
  useHouse.getState().load(referenceHouses()['split-house'])
})

const labels = () => useHouse.getState().past.map((entry) => entry.label)
const stairs = () => Object.values(useHouse.getState().doc.stairs)
/** The stair the house holds that the split house did not: the one a test just placed. */
const newStair = (before: Stair[]): Stair | undefined => stairs().find((s) => !before.some((b) => b.id === s.id))

describe('placeStair on a platform (v13)', () => {
  it('sets the bottom in the commit that places it; the climb to the floor above is kept', () => {
    const before = stairs()
    // Foot on the 0.45 platform (x -5.5..-2.5, z 1.5..3.5), climbing +x; the head stays on the platform's level.
    expect(placeStair({ levelId: GROUND_LEVEL_ID, at: { x: -5.2, z: 2 }, dir: 0, width: 0.6, finish })).toBeTruthy()
    expect(labels()).toEqual(['Place stair'])
    const stair = newStair(before)
    expect(stair).toMatchObject({ base: 0.45 })
    expect(stair?.climb).toBeUndefined()
    expect(stair && stairRise(useHouse.getState().doc, stair)).toBe(1.05)
  })

  it('sets the climb to a platform under the head in the same commit', () => {
    const before = stairs()
    // Foot on the ground by the lounge, climbing +z: its head lands on the 0.45 platform.
    expect(placeStair({ levelId: GROUND_LEVEL_ID, at: { x: -4, z: -0.5 }, dir: 1, width: 0.9, finish })).toBeTruthy()
    expect(labels()).toEqual(['Place stair'])
    const stair = newStair(before)
    expect(stair?.base).toBeUndefined()
    expect(stair?.climb).toBe(0.45)
  })
})

describe('stairProblem: no room to climb (v13)', () => {
  it('refuses a stair whose climb is under the least step', () => {
    const doc = referenceHouses()['split-house']
    const stair = Object.values(doc.stairs)[0]
    expect(stairProblem(doc, { ...stair, climb: 0.1 })).toBe(STAIR_NO_ROOM)
  })
})

describe('editStairClimb (v13 Climb field)', () => {
  const ref = () => Object.values(useHouse.getState().doc.stairs)[0]

  it('sets a stair\'s climb in one commit', () => {
    editStairClimb(ref().id, 1.2)
    expect(ref().climb).toBe(1.2)
    expect(labels()).toEqual(['Edit stair'])
  })

  it('leaves the field out again when set back to the climb up to the floor above', () => {
    editStairClimb(ref().id, 1.2)
    editStairClimb(ref().id, 1.5)
    expect(ref().climb).toBeUndefined()
    expect(labels()).toEqual(['Edit stair', 'Edit stair'])
  })

  it('does nothing when the value is already the stair\'s', () => {
    editStairClimb(ref().id, 1.5)
    expect(labels()).toEqual([])
  })
})
