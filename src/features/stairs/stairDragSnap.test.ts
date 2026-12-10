import type { ThreeEvent } from '@react-three/fiber'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { useHouse } from '../../core/store'
import type { Stair } from '../../core/types'
import { useUI } from '../../core/ui'
import { docWith } from '../walls/testDocs'
import { beginStairDrag, dragStairTo, endStairDrag, useStairDrag } from './stairDrag'

// The drag listens on the window and captures the pointer on its element: both are stubbed, as in stairDrag.test.
const element = { setPointerCapture: () => {}, releasePointerCapture: () => {} }
const press = { target: element, pointerId: 1, clientX: 0, clientY: 0, point: { x: -2, y: 0, z: 0 } } as unknown as ThreeEvent<PointerEvent>

// Climbing +z (dir 1). Walls along z: a face at x = 0.075 and, a gap away, the second face.
const stair: Stair = { id: 's1', levelId: 'ground', at: { x: -2, z: 0 }, dir: 1, width: 1, finish: { kind: 'wood', color: '#be9060' } }

beforeAll(() => {
  Object.assign(globalThis, { window: { addEventListener: () => {}, removeEventListener: () => {} } })
})

/** A house with the stair and two walls along z, the second's near face `gap` metres past the first's. */
function start(gap: number): void {
  const doc = docWith({ w: [0, -1, 0, 6], v: [gap + 0.15, -1, gap + 0.15, 6] })
  doc.stairs.s1 = structuredClone(stair)
  useHouse.getState().load(doc)
  useUI.setState({ toasts: [] })
  endStairDrag(false)
  beginStairDrag(stair, press)
}

const saved = () => useHouse.getState().doc.stairs.s1

describe('a stair drag fitted to walls (SPEC v11 Q11)', () => {
  beforeEach(() => endStairDrag(false))

  it('widens to a 1.05 m gap, centred, and commits the fit as one move', () => {
    start(1.05)
    dragStairTo({ x: 0.5, z: 0.1 }, { radius: 0.1 })
    expect(useStairDrag.getState().drag?.stair.width).toBeCloseTo(1.05, 9)
    expect(useStairDrag.getState().drag?.stair.at.x).toBeCloseTo(0.6, 9)
    endStairDrag(true)
    expect(saved().width).toBeCloseTo(1.05, 9)
    expect(saved().at.x).toBeCloseTo(0.6, 9)
  })

  it('v12: a gap of 0.85 m narrows the stair to fit it', () => {
    start(0.85)
    dragStairTo({ x: 0.5, z: 0.1 }, { radius: 0.1 })
    endStairDrag(true)
    expect(saved().width).toBeCloseTo(0.85, 9)
    expect(saved().at.x).toBeCloseTo(0.5, 9)
  })

  it('v12: a gap of 0.5 m fits nothing, says nothing, and a drop across a wall moves nothing', () => {
    start(0.5)
    dragStairTo({ x: 0.5, z: 0.1 }, { radius: 0.1 })
    expect(useStairDrag.getState().drag?.stair.width).toBe(1)
    endStairDrag(true)
    expect(useUI.getState().toasts).toEqual([])
    expect(saved().at).toEqual({ x: -2, z: 0 })
    expect(saved().width).toBe(1)
  })

  it('with Ctrl the stair is not fitted', () => {
    start(1.05)
    dragStairTo({ x: 0.5, z: 0.1 }, { radius: 0.1, ctrlKey: true })
    expect(useStairDrag.getState().drag?.stair.width).toBe(1)
    expect(useStairDrag.getState().drag?.stair.at).toEqual({ x: 0.5, z: 0 })
  })
})
