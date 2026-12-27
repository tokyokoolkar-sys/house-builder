import { createRoot, events, extend, type ReconcilerRoot } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { moveWhole, useRailingEditDraft } from './railingDrag'
import { railingOf } from './railingPlace'
import { RailingHandles } from './RailingHandles'

// A selected railing's handles once read their own name before it was declared, which threw on every render and
// blanked the app (found 2026-12-13). Mounting them with a railing selected is the whole test.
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

describe('RailingHandles', () => {
  it('draws the handles of a selected railing without throwing', async () => {
    const doc = emptyDoc()
    const railing = railingOf('r1', doc.levels[0].id, [{ x: 0, z: 0 }, { x: 2, z: 0 }], 'bars', 0)
    doc.railings.r1 = railing
    useHouse.getState().load(doc)
    useUI.getState().setTool('select')
    useUI.getState().setSelection({ kind: 'railing', id: 'r1' })
    root = createRoot(canvas)
    await root.configure({ gl: renderer as never, events, frameloop: 'never', size: { width: SIZE, height: SIZE, top: 0, left: 0 } })
    let store: ReturnType<ReconcilerRoot<HTMLCanvasElement>['render']> | undefined
    await act(async () => {
      store = root!.render(<RailingHandles />)
    })
    const names: string[] = []
    store!.getState().scene.traverse((o) => names.push(o.name))
    expect(names.some((n) => n.startsWith('railing-handle:'))).toBe(true)

    // While one of them is dragged, all go along with the railing as the drag has it, the arrow for its height too.
    const at = () => {
      const { scene } = store!.getState()
      scene.updateMatrixWorld(true)
      const where = (name: string) => scene.getObjectByName(name)!.getWorldPosition(new THREE.Vector3())
      return ['railing-handle:node:0', 'railing-handle:node:1', 'railing-handle:run:0', 'arrow:railing-height'].map((name) => where(name))
    }
    const before = at()
    await act(async () => useRailingEditDraft.getState().setEdit({ from: railing, railing: moveWhole(railing, 3, -1), handle: 'r1/run:0' }))
    at().forEach((point, i) => {
      expect(point.x - before[i].x).toBeCloseTo(3, 6)
      expect(point.z - before[i].z).toBeCloseTo(-1, 6)
    })
    await act(async () => useRailingEditDraft.getState().setEdit(null))
    expect(at()).toEqual(before)
  })
})
