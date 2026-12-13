// v23 (SPEC v23 D1): the site diagram's root group is scenery, so the New look's shadow box leaves its arrows out.
import { createRoot, events, extend, type ReconcilerRoot } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../../core/ui'
import { SiteDiagramLayer } from './SiteDiagramLayer'
import { useSiteDiagram } from './siteDiagramStore'

// Arrows are drawn with drei's Line and Html; a node test has no DOM, so both are stubbed.
vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null }))
extend(THREE as unknown as Parameters<typeof extend>[0])
Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

const SIZE = 100
const canvas = { width: SIZE, height: SIZE, style: {}, addEventListener: () => {}, removeEventListener: () => {} } as unknown as HTMLCanvasElement

// A renderer that draws nothing, as in StairsLayer.test.
const renderer = () => ({
  domElement: canvas,
  render: () => {},
  setSize: () => {},
  setPixelRatio: () => {},
  shadowMap: {},
  xr: { addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
  renderLists: { dispose: () => {} },
  forceContextLoss: () => {},
})

let root: ReconcilerRoot<HTMLCanvasElement> | undefined

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
})

beforeEach(() => {
  useUI.setState({ cameraMode: 'plan' })
  useSiteDiagram.setState({ diagram: true })
})

describe('the site diagram layer', () => {
  it("its root group is scenery, so the house's shadow box leaves the arrows out", async () => {
    root = createRoot(canvas)
    await root.configure({
      gl: renderer as never,
      events,
      frameloop: 'never',
      size: { width: SIZE, height: SIZE, top: 0, left: 0 },
      camera: { position: [0, 20, 0], up: [0, 0, -1] },
    })
    let store!: ReturnType<ReconcilerRoot<HTMLCanvasElement>['render']>
    await act(async () => {
      store = root!.render(<SiteDiagramLayer />)
    })
    const groups = store.getState().scene.children.filter((object) => object.type === 'Group')
    expect(groups).toHaveLength(1)
    expect(groups[0].userData.scenery).toBe(true)
  })
})
