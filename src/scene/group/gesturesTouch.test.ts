// A finger on empty ground (SPEC v20 20c rule 6): in Orbit it turns the view, so the group gestures draw no box there;
// in Plan the box stays. A mouse keeps its box everywhere.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cancelPlacing } from '../../core/groupActions'
import { useLastPointer } from '../../core/pointer'
import { useHouse } from '../../core/store'
import type { CameraMode } from '../../core/types'
import { useUI } from '../../core/ui'
import { docWith } from '../../features/walls/testDocs'
import { createGestures, useGroupDrag, type Gestures, type Pointer, type Under } from './gestures'
import type { Screen } from './math'

let gestures: Gestures
const nothing: Under = { handle: false, tag: null, point: null }
let clock = 0
const at = (x: number, z: number, extra: Partial<Pointer> = {}): Pointer => ({
  x: x * 10,
  y: z * 10,
  button: 0,
  buttons: 1,
  shiftKey: false,
  timeStamp: (clock += 1000),
  isPrimary: true,
  ...extra,
})

beforeEach(() => {
  useHouse.getState().load(docWith({ a: [0, 0, 4, 0] }))
  useUI.setState({ tool: 'select', editing: false, activeLevelId: 'ground', selection: null, selected: [], cameraMode: 'orbit' })
  cancelPlacing()
  gestures = createGestures({
    under: () => nothing,
    onPlane: ({ x, y }: Screen) => ({ x: x / 10, z: y / 10 }),
    project: ({ x, z }) => ({ x: x * 10, y: z * 10 }),
  })
})
afterEach(() => {
  gestures.dispose()
  useLastPointer.setState({ kind: 'mouse' })
  useUI.setState({ cameraMode: 'orbit' })
})

/** A press on empty ground and a drag across it: whether the move was kept as a box. */
function boxDrag() {
  gestures.down(at(1, 1))
  const kept = gestures.move(at(3, 3))
  const box = useGroupDrag.getState().box
  gestures.up(at(3, 3, { buttons: 0 }))
  return { kept, box }
}

describe('one finger on empty ground', () => {
  it('draws no box in Orbit: the view turns instead', () => {
    useLastPointer.setState({ kind: 'touch' })
    expect(boxDrag()).toEqual({ kept: false, box: null })
  })

  it.each<CameraMode>(['plan', 'elevation'])('keeps the box in %s', (mode) => {
    useUI.setState({ cameraMode: mode })
    useLastPointer.setState({ kind: 'touch' })
    expect(boxDrag()).toMatchObject({ kept: true, box: { left: 10, top: 10, right: 30, bottom: 30 } })
  })

  it('keeps the box for a mouse in Orbit', () => {
    expect(boxDrag()).toMatchObject({ kept: true, box: { left: 10, top: 10, right: 30, bottom: 30 } })
  })
})
