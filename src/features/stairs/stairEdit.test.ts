import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { Stair } from '../../core/types'
import { useUI } from '../../core/ui'
import { stairFootprint } from '../../core/stairs'
import { editStairSide, editStairWidth, placeStair, rotateStair, widenSide } from './stairEdit'
import { STAIR_REFUSED } from './stairRules'

const stair: Stair = {
  id: 's1',
  levelId: 'ground',
  at: { x: 0, z: 0 },
  dir: 0,
  width: 1,
  finish: { kind: 'wood', color: '#be9060' },
}

beforeEach(() => {
  useUI.setState({ toasts: [] })
  const doc = emptyDoc()
  doc.stairs.s1 = structuredClone(stair)
  useHouse.getState().load(doc)
})

const labels = () => useHouse.getState().past.map((entry) => entry.label)
const toasts = () => useUI.getState().toasts.map((toast) => toast.message)
const saved = () => useHouse.getState().doc.stairs.s1

/** A wall along z = at on the ground. */
function addWall(z: number) {
  useHouse.getState().commit('Wall', (draft) => {
    draft.walls.w1 = {
      id: 'w1',
      levelId: 'ground',
      a: { x: -3, z },
      b: { x: 6, z },
      bulge: 0,
      finish: {
        left: { kind: 'plaster', color: 'chalk' },
        right: { kind: 'plaster', color: 'chalk' },
      },
    }
  })
}

describe('placeStair', () => {
  it('places a valid stair as one commit', () => {
    expect(
      placeStair({
        levelId: 'ground',
        at: { x: -5, z: 5 },
        dir: 1,
        width: 1.1,
        finish: { kind: 'wood', color: '#be9060' },
      }),
    ).toBe(true)

    expect(labels()).toEqual(['Place stair'])
    const placed = Object.values(useHouse.getState().doc.stairs).find((s) => s.id !== 's1')
    expect(placed).toMatchObject({
      levelId: 'ground',
      at: { x: -5, z: 5 },
      dir: 1,
      width: 1.1,
      finish: { kind: 'wood', color: '#be9060' },
    })
  })

  it('does nothing for an invalid stair', () => {
    expect(
      placeStair({
        levelId: 'ground',
        at: { x: 11, z: 0 },
        dir: 0,
        width: 1,
        finish: { kind: 'wood', color: '#be9060' },
      }),
    ).toBe(false)

    expect(labels()).toEqual([])
    expect(toasts()).toEqual([])
  })
})

describe('rotateStair', () => {
  it('turns a quarter about the foot as one commit, and from 3 back to 0', () => {
    for (let i = 0; i < 4; i++) rotateStair('s1')

    expect(labels()).toEqual(['Rotate stair', 'Rotate stair', 'Rotate stair', 'Rotate stair'])
    expect(saved()).toEqual(stair)
  })

  it('refuses with a toast when the turned stair would cross a wall', () => {
    addWall(2) // dir 1 would run into it

    rotateStair('s1')

    expect(saved().dir).toBe(0)
    expect(labels()).toEqual(['Wall'])
    expect(toasts()).toEqual([STAIR_REFUSED])
  })
})

describe('editStairWidth', () => {
  it('sets the width as one commit', () => {
    editStairWidth('s1', 1.15)

    expect(labels()).toEqual(['Edit stair'])
    expect(saved().width).toBe(1.15)
  })

  it('commits nothing when the width does not change', () => {
    editStairWidth('s1', 1)

    expect(labels()).toEqual([])
  })

  it('refuses with a toast when the wider stair would cross a wall', () => {
    addWall(0.575) // touches the side of the 1 m stair

    editStairWidth('s1', 1.05)

    expect(saved().width).toBe(1)
    expect(labels()).toEqual(['Wall'])
    expect(toasts()).toEqual([STAIR_REFUSED])
  })
})

describe('widenSide', () => {
  it('pulling the right side out moves the foot by half the change toward it', () => {
    // Climbing +x, right is +z.
    expect(widenSide(stair, 'right', 1.2)).toEqual({ width: 1.2, at: { x: 0, z: 0.1 } })
    expect(widenSide(stair, 'left', 1.2)).toEqual({ width: 1.2, at: { x: 0, z: -0.1 } })
  })

  it('follows the climb direction: for dir 1 right is -x', () => {
    expect(widenSide({ ...stair, dir: 1 }, 'right', 1.1).at).toEqual({ x: -0.05, z: 0 })
  })

  it('leaves the other side exactly where it was, for every direction', () => {
    for (const dir of [0, 1, 2, 3] as const) {
      const before = { ...stair, dir, at: { x: 1, z: 2 } }
      const after = { ...before, ...widenSide(before, 'right', 1.15) }
      const [, , leftHead, leftFoot] = stairFootprint(before, 3)
      const [, , headAfter, footAfter] = stairFootprint(after, 3)
      expect(headAfter.x).toBeCloseTo(leftHead.x)
      expect(headAfter.z).toBeCloseTo(leftHead.z)
      expect(footAfter.x).toBeCloseTo(leftFoot.x)
      expect(footAfter.z).toBeCloseTo(leftFoot.z)
    }
  })

  it('narrows the same way', () => {
    expect(widenSide(stair, 'left', 0.9)).toEqual({ width: 0.9, at: { x: 0, z: 0.05 } })
  })
})

describe('editStairSide', () => {
  it('is one commit that changes the width and the foot', () => {
    editStairSide('s1', 'right', 1.2)
    expect(saved()).toMatchObject({ width: 1.2, at: { x: 0, z: 0.1 } })
    expect(labels()).toEqual(['Edit stair'])
  })

  it('is refused with the stair toast where the new footprint would cross a wall', () => {
    addWall(0.75)
    const before = structuredClone(saved())
    editStairSide('s1', 'right', 1.2)
    expect(saved()).toEqual(before)
    expect(toasts()).toEqual([STAIR_REFUSED])
  })
})
