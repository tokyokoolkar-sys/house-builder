import { createRoot, events, extend, type ReconcilerRoot } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { railingOf } from './railingPlace'
import { RailingMeshes } from './RailingMeshes'

// A railing drawn under the Railing tool kept its no-op raycast after the switch to Select, so it could not be
// clicked until a reload (found 2026-12-13).
vi.mock('@react-three/drei', () => ({ Html: () => null }))
extend(THREE as unknown as Parameters<typeof extend>[0])
Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

const SIZE = 400
const canvas = { width: SIZE, height: SIZE, style: {}, addEventListener: () => {}, removeEventListener: () => {} } as unknown as HTMLCanvasElement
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

let root: ReconcilerRoot<HTMLCanvasElement> | null = null

afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
})

describe('RailingMeshes', () => {
  it('can be hit once the tool turns to Select, after being drawn under the Railing tool', async () => {
    const doc = emptyDoc()
    doc.railings.r1 = railingOf('r1', doc.levels[0].id, [{ x: 0, z: 0 }, { x: 2, z: 0 }], 'picket', 0)
    useHouse.getState().load(doc)
    useUI.getState().setTool('railing')
    root = createRoot(canvas)
    await root.configure({ gl: renderer as never, events, frameloop: 'never', size: { width: SIZE, height: SIZE, top: 0, left: 0 } })
    let store: ReturnType<ReconcilerRoot<HTMLCanvasElement>['render']> | undefined
    await act(async () => {
      store = root!.render(<RailingMeshes />)
    })
    await act(async () => useUI.getState().setTool('select'))
    const meshes: THREE.InstancedMesh[] = []
    store!.getState().scene.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) meshes.push(o)
    })
    expect(meshes.length).toBeGreaterThan(0)
    for (const mesh of meshes) expect(mesh.raycast).toBe(THREE.InstancedMesh.prototype.raycast)
  })
})
