import type { ThreeEvent } from '@react-three/fiber'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { FreeShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { docWith } from '../walls/testDocs'
import { newShape } from './shapeRules'
import { beginShapeMove, endShapeDrag, moveShapeTo, useShapeDrag } from './shapeDrag'

// The move listens on the window and captures the pointer on its element: both are stubbed, as in the stair tests.
const element = { setPointerCapture: () => {}, releasePointerCapture: () => {} }

/** A 1 m box, its centre under a press at (0, 2). */
const box: FreeShape = newShape('b', 'ground', 'box', 'solid', { x: 0, z: 2 })
const press = { target: element, pointerId: 1, clientX: 0, clientY: 0, point: { x: 0, y: 0, z: 2 } } as unknown as ThreeEvent<PointerEvent>

beforeAll(() => {
  Object.assign(globalThis, { window: { addEventListener: () => {}, removeEventListener: () => {} } })
})

beforeEach(() => {
  endShapeDrag(false)
  const doc = docWith({ w: [-4, 0, 4, 0] })
  doc.shapes.b = structuredClone(box)
  useHouse.getState().load(doc)
  useUI.setState({ toasts: [] })
  beginShapeMove(box, press)
})

describe('a free shape moved with object snapping (SPEC v11 rule 1)', () => {
  it('lands on a wall face in reach with the wall line out of reach, the grid being the fallback', () => {
    // The wall lies along x at z = 0: its near face is 7.5 cm out, and the shape centre rides on it (zoomed in).
    moveShapeTo({ x: 2.05, z: 0.09 }, { radius: 0.05 })
    const at = useShapeDrag.getState().drag?.shape.at
    expect(at?.x).toBeCloseTo(2, 9)
    expect(at?.z).toBeCloseTo(0.075, 9)
    // v42 S2: with the wall's line in reach too, the line wins.
    moveShapeTo({ x: 2.05, z: 0.1 }, { radius: 0.3 })
    expect(useShapeDrag.getState().drag?.shape.at.z).toBeCloseTo(0, 9)
  })

  it('goes to the grid with Ctrl', () => {
    moveShapeTo({ x: 2.05, z: 0.1 }, { radius: 0.3, ctrlKey: true })
    expect(useShapeDrag.getState().drag?.shape.at).toEqual({ x: 2, z: 0 })
  })

  it('without a reach it is the grid as before', () => {
    moveShapeTo({ x: 2.05, z: 0.1 })
    expect(useShapeDrag.getState().drag?.shape.at).toEqual({ x: 2, z: 0 })
  })

  it('does not catch on itself', () => {
    const house = emptyDoc()
    house.shapes.b = structuredClone(box)
    useHouse.getState().load(house)
    endShapeDrag(false)
    beginShapeMove(box, press)
    moveShapeTo({ x: 0.05, z: 2.05 }, { radius: 0.3 })
    expect(useShapeDrag.getState().drag?.shape.at).toEqual({ x: 0, z: 2 })
  })
})
