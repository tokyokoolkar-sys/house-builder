// The measure tool lands on a railing's parts, as it lands on a column's (SPEC v15: the measure tool reads railings).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { GroundCatcher } from '../../scene/GroundCatcher'
import { groundSubscribers } from '../../scene/groundPointer'
import { click, mount, unmount } from '../sizes/pointerHarness'
import { MeasureTool } from '../measure/MeasureTool'
import { useMeasureStore } from '../measure/measureStore'
import { RailingMeshes } from './RailingMeshes'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null }))

const points = () => useMeasureStore.getState()

beforeEach(() => {
  useHouse.getState().load({
    ...emptyDoc(),
    railings: {
      r: { id: 'r', levelId: GROUND_LEVEL_ID, nodes: [{ x: 0, z: 0 }, { x: 4, z: 0 }], kind: 'solid', height: 1, finish: DEFAULT_FINISH.steel() },
    },
  })
  useUI.setState({ tool: 'measure', editing: false, selection: null, toasts: [], objectSnap: false })
  useMeasureStore.getState().clear()
})

afterEach(async () => {
  await unmount()
  groundSubscribers.clear()
  useMeasureStore.getState().clear()
})

describe('measure tool on a railing', () => {
  it('a click on a railing\'s solid body reads the railing, not the ground behind it', async () => {
    await mount(<><GroundCatcher /><MeasureTool /><RailingMeshes /></>)
    await click([2, 0.5, 0])
    expect(points().a).not.toBeNull()
    expect(points().a!.y).toBeGreaterThan(0.4)
  })
})
