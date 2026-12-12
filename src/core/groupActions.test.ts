// v14 rule 3: rotating or mirroring a lone platform carries what stands on it, as a move does (SPEC v13 rule 12).
import { beforeEach, describe, expect, it } from 'vitest'
import { referenceHouses } from '../dev/referenceHouses'
import { canTurn, mirrorGroup, rotateGroup } from './groupActions'
import { useHouse } from './store'
import { useUI } from './ui'

const house = () => useHouse.getState()
const ui = () => useUI.getState()

/** split-house: the platform at 0.45 m, and the walls standing on it. */
function splitPlatform() {
  const built = referenceHouses()['split-house']
  const platform = Object.values(built.floors).find((floor) => floor.height === 0.45)!
  return { built, platform }
}
const standing = () => Object.values(house().doc.walls).filter((wall) => wall.base === 0.45)

beforeEach(() => {
  const { built, platform } = splitPlatform()
  house().load(built)
  useUI.setState({ tool: 'select', selection: null, selected: [] })
  ui().setSelected([{ kind: 'floor', id: platform.id }])
})

describe('canTurn for a lone platform (v14 rule 3)', () => {
  it('is true for a platform with a turnable rider, the same clip the turn takes', () => {
    const { platform } = splitPlatform()
    expect(canTurn(house().doc, [{ kind: 'floor', id: platform.id }])).toBe(true)
  })
})

describe('a lone platform turned or mirrored', () => {
  it('rotate carries the wall standing on it: the wall moves, its base stays 0.45, one undo step', () => {
    const before = standing()
    expect(before.length).toBeGreaterThan(0)
    const steps = house().past.length
    expect(rotateGroup(Math.PI / 2)).toBe(true)
    const after = standing()
    expect(after).toHaveLength(before.length)
    expect(after.map((wall) => wall.a)).not.toEqual(before.map((wall) => wall.a))
    expect(house().past.length).toBe(steps + 1)
    // The platform stays the selection, as a move keeps it.
    expect(ui().selected).toEqual([{ kind: 'floor', id: splitPlatform().platform.id }])
    house().undo()
    expect(standing().map((wall) => wall.a)).toEqual(before.map((wall) => wall.a))
  })

  it('mirror carries the wall standing on it too', () => {
    const before = standing()
    // The wall runs along x, so the mirror across the line along x (z) moves it.
    expect(mirrorGroup('z')).toBe(true)
    expect(standing()).toHaveLength(before.length)
    expect(standing().map((wall) => wall.a)).not.toEqual(before.map((wall) => wall.a))
    expect(standing().every((wall) => wall.base === 0.45)).toBe(true)
  })
})
