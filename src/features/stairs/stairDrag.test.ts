import type { ThreeEvent } from '@react-three/fiber'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { Stair } from '../../core/types'
import { beginStairDrag, dragStairTo, endStairDrag, useStairDrag } from './stairDrag'

// The tests run in node: the drag listens on the window and captures the pointer on its element, so both are stubbed.
const element = {
  setPointerCapture: () => {},
  releasePointerCapture: () => {},
}

/** A press 2 m up the stair, 1 m along it and a little to the side. */
const press = { target: element, pointerId: 1, clientX: 0, clientY: 0, point: { x: 1, y: 2, z: 0.2 } } as unknown as ThreeEvent<PointerEvent>

const stair: Stair = {
  id: 's1',
  levelId: 'ground',
  at: { x: 0, z: 0 },
  dir: 0,
  width: 1,
  finish: { kind: 'wood', color: '#be9060' },
}

beforeAll(() => {
  Object.assign(globalThis, {
    window: { addEventListener: () => {}, removeEventListener: () => {} },
  })
})

beforeEach(() => {
  endStairDrag(false)
  const doc = emptyDoc()
  doc.stairs.s1 = structuredClone(stair)
  useHouse.getState().load(doc)
  beginStairDrag(stair, press)
})

const labels = () => useHouse.getState().past.map((entry) => entry.label)
const saved = () => useHouse.getState().doc.stairs.s1

describe('a stair drag', () => {
  it('keeps the grip: the foot moves as far as the pointer does, snapped to the grid', () => {
    dragStairTo({ x: 3.1, z: 2.35 })

    expect(useStairDrag.getState().drag?.stair.at).toEqual({ x: 2, z: 2 })
    expect(saved().at).toEqual({ x: 0, z: 0 })
  })

  it('commits a moved stair as one undo step', () => {
    dragStairTo({ x: 2, z: 2.2 })
    dragStairTo({ x: 3, z: 3.2 })
    endStairDrag(true)

    expect(labels()).toEqual(['Move stair'])
    expect(saved().at).toEqual({ x: 2, z: 3 })
    expect(useStairDrag.getState().drag).toBeNull()
  })

  it('reverts when abandoned', () => {
    dragStairTo({ x: 3, z: 3.2 })
    endStairDrag(false)

    expect(labels()).toEqual([])
    expect(useStairDrag.getState().drag).toBeNull()
  })

  it('reverts when released where the stair cannot stand', () => {
    dragStairTo({ x: 11, z: 0.2 })
    endStairDrag(true)

    expect(labels()).toEqual([])
    expect(saved().at).toEqual({ x: 0, z: 0 })
  })

  it('commits nothing when the stair ends where it started', () => {
    endStairDrag(true)

    expect(labels()).toEqual([])
  })

  it('commits nothing, and keeps the redo, when an undo lands while it is held', () => {
    endStairDrag(false)
    useHouse.getState().commit('Edit stair', (draft) => void (draft.stairs.s1.width = 1.2))
    beginStairDrag(saved(), press)
    dragStairTo({ x: 3, z: 3.2 })
    useHouse.getState().undo()
    endStairDrag(true)

    expect(saved()).toMatchObject({ at: { x: 0, z: 0 }, width: 1 })
    expect(useHouse.getState().future.map((entry) => entry.label)).toEqual(['Edit stair'])
    expect(useStairDrag.getState().drag).toBeNull()
  })
})
