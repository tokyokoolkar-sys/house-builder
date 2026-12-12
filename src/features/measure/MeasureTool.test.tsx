import { act } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import { useUI } from '../../core/ui'
import { GroundCatcher } from '../../scene/GroundCatcher'
import { groundSubscribers } from '../../scene/groundPointer'
import { click, mount, unmount } from '../sizes/pointerHarness'
import { MeasureTool } from './MeasureTool'
import { measureLabel } from './measure'
import { useMeasureStore } from './measureStore'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null }))

const points = () => useMeasureStore.getState()

beforeEach(() => {
  vi.clearAllMocks()
  useHouse.getState().load(emptyDoc())
  // A grid the points below land on (the wall grid comes in 1, 0.5 and 0.25 m); object snapping stays off.
  useUI.setState({
    tool: 'measure',
    editing: false,
    selection: null,
    toasts: [],
    objectSnap: false,
    gridSizes: { ...useUI.getState().gridSizes, wall: 0.25 },
  })
  useMeasureStore.getState().clear()
})

afterEach(async () => {
  await unmount()
  groundSubscribers.clear()
  useMeasureStore.getState().clear()
})

/** A box on the lot whose top is one metre up, away from the ground points below. */
const raised = <mesh position={[7, 0.5, 0]}><boxGeometry args={[4, 1, 4]} /></mesh>

describe('measure tool', () => {
  it('shows the length of two clicks on the ground', async () => {
    await mount(<><GroundCatcher /><MeasureTool />{raised}</>)
    await click([0, 0, 0])
    await click([3.5, 0, 0])
    expect(measureLabel(points().a!, points().b!)).toBe('3.5 m')
  })

  it('shows across and up for a point on a raised surface', async () => {
    await mount(<><GroundCatcher /><MeasureTool />{raised}</>)
    await click([0, 0, 0])
    await click([7, 1, 0])
    expect(points().b!.y).toBeCloseTo(1, 9)
    expect(measureLabel(points().a!, points().b!)).toBe('7.07 m · across 7 m · up 1 m')
  })

  it('a third click starts a new pair', async () => {
    await mount(<><GroundCatcher /><MeasureTool /></>)
    await click([0, 0, 0])
    await click([2, 0, 0])
    await click([0, 0, 2])
    expect(points().a).toMatchObject({ x: 0, z: 2 })
    expect(points().b).toBeNull()
  })

  it('Escape clears the points, and nothing is committed', async () => {
    await mount(<><GroundCatcher /><MeasureTool /></>)
    const before = useHouse.getState().doc
    await click([0, 0, 0])
    await click([2, 0, 0])
    await act(async () => void emitToolKey('Escape'))
    expect(points().a).toBeNull()
    expect(points().b).toBeNull()
    expect(useHouse.getState().doc).toBe(before)
  })
})

describe('measure tool: what counts as the house', () => {
  it('a helper that cannot be picked is not the house, and needs no camera to be skipped', async () => {
    // The raycast throws unless a camera is set, as the drei lines do; a helper like this must never be asked.
    const helper = (
      <mesh position={[0, 2, 0]} raycast={(raycaster: THREE.Raycaster) => { if (!raycaster.camera) throw new Error('Raycaster.camera needs to be set'); return null }}>
        <boxGeometry args={[6, 0.1, 6]} />
      </mesh>
    )
    await mount(<><GroundCatcher /><MeasureTool />{helper}</>)
    await click([0, 0, 0])
    expect(points().a!.y).toBeCloseTo(0, 9)
  })

  it('an invisible mesh is not the house', async () => {
    await mount(<><GroundCatcher /><MeasureTool /><mesh visible={false} position={[0, 1, 0]}><boxGeometry args={[2, 0.1, 2]} /></mesh></>)
    await click([0, 0, 0])
    expect(points().a!.y).toBeCloseTo(0, 9)
  })

  it('a surface below the ground, a sunken floor\'s bottom, is measurable at its own height', async () => {
    await mount(<><GroundCatcher /><MeasureTool /><mesh position={[5, -0.2, 0]}><boxGeometry args={[4, 0.1, 4]} /></mesh></>)
    await click([5, -0.15, 0])
    expect(points().a!.y).toBeCloseTo(-0.15, 3)
  })
})
