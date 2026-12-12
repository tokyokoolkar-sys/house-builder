// A finger's double-tap finishes a railing (SPEC v20 20c rule 1), as a double-click does: a finger's taps may carry no
// click count. Two mouse clicks with no count still only add points.
import * as THREE from 'three'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { onWindow } from '../../core/fingerTestKit'
import { forgetFingers, initPointerKind, useLastPointer } from '../../core/pointer'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { GroundCatcher } from '../../scene/GroundCatcher'
import { groundSubscribers } from '../../scene/groundPointer'
import { mount, send, unmount, type World } from '../sizes/pointerHarness'
import { clearPoints, useRailingDraft } from './railingDraft'
import { RailingTool } from './RailingTool'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null }))

let stop = () => {}
const railings = () => Object.values(useHouse.getState().doc.railings)

/** One tap at a point, by a finger or a mouse; a finger's is told to the window as the page does. */
async function tap(at: World, kind: 'touch' | 'mouse', detail?: number) {
  useLastPointer.setState({ kind })
  if (kind === 'touch') onWindow('pointerdown', 1, at[0] * 10, at[2] * 10)
  await send('Down', at, { buttons: 1 })
  await send('Up', at)
  if (kind === 'touch') await act(async () => onWindow('pointerup', 1, at[0] * 10, at[2] * 10))
  await send('Click', at, { detail })
}

beforeEach(async () => {
  vi.stubGlobal('window', new EventTarget())
  stop = initPointerKind(window)
  useHouse.getState().load(emptyDoc())
  useUI.setState({ tool: 'railing', activeLevelId: 'ground', selection: null, selected: [], toasts: [], objectSnap: false, pointerWorld: new THREE.Vector3() })
  await mount(<><GroundCatcher /><RailingTool /></>)
})
afterEach(async () => {
  await unmount()
  groundSubscribers.clear()
  clearPoints()
  stop()
  forgetFingers()
  useLastPointer.setState({ kind: 'mouse' })
  vi.unstubAllGlobals()
})

describe('finishing a railing', () => {
  it("finishes on a finger's double-tap, at the points the taps before it set", async () => {
    await tap([0, 0, 0], 'touch')
    await tap([4, 0, 0], 'touch')
    await tap([4, 0, 0], 'touch')
    expect(railings()).toHaveLength(1)
    const [a, b, ...rest] = railings()[0].nodes
    expect(rest).toEqual([])
    expect([a.x, a.z, b.x, b.z].map((n) => Math.round(n * 1e6) / 1e6 + 0)).toEqual([0, 0, 4, 0])
  })

  it("never finishes on a finger's click count: two taps 40 px apart are two points, even with detail 2", async () => {
    await tap([0, 0, 0], 'touch')
    await tap([4, 0, 0], 'touch', 2)
    expect(railings()).toHaveLength(0)
    expect(useRailingDraft.getState().points).toHaveLength(2)
  })

  it("finishes on a mouse's double-click count, as before v20", async () => {
    await tap([0, 0, 0], 'mouse', 1)
    await tap([4, 0, 0], 'mouse', 1)
    await tap([4, 0, 0], 'mouse', 2)
    expect(railings()).toHaveLength(1)
  })

  it('only adds points for two mouse clicks that carry no double-click count', async () => {
    await tap([0, 0, 0], 'mouse')
    await tap([4, 0, 0], 'mouse')
    await tap([4, 0, 0], 'mouse')
    expect(railings()).toHaveLength(0)
    expect(useRailingDraft.getState().points.length).toBeGreaterThan(1)
  })
})
