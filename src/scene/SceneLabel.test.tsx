// v57 (SPEC v57 rule 15): what a label in the scene says is never half hidden behind a panel.
import type { ReactNode } from 'react'
import { Object3D, PerspectiveCamera } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { layout } from '../features/bar/barLayout'
import { mountScene, type Rig } from '../features/walls/testRig'
import { SceneLabel } from './SceneLabel'

interface Given {
  ref: (element: unknown) => void
  calculatePosition: (object: Object3D, camera: PerspectiveCamera, size: { width: number; height: number }) => number[]
  children: ReactNode
}
const given = vi.hoisted(() => ({ now: null as unknown }))
vi.mock('@react-three/drei', () => ({ Html: (props: unknown) => ((given.now = props), null) }))

const VIEW = { width: 1280, height: 800 }
const camera = new PerspectiveCamera(50, VIEW.width / VIEW.height)
let rig: Rig

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('ResizeObserver', class { constructor(readonly told: () => void) {} observe() { this.told() } disconnect() {} })
  camera.position.set(0, 0, 10)
  camera.updateMatrixWorld()
})
afterEach(async () => {
  await rig.unmount()
  layout.panels = []
  layout.message = null
  vi.unstubAllGlobals()
})

async function shown(label: ReactNode) {
  rig = await mountScene(<>{label}</>)
  const html = given.now as Given
  html.ref({ offsetWidth: 200, offsetHeight: 30 })
  return { html, at: () => html.calculatePosition(new Object3D(), camera, VIEW) }
}

it('stands at its place, and beside a panel or a message that would hide it', async () => {
  const { html, at } = await shown(<SceneLabel at={[0, 0, 0]}>Walls must stay on the lot</SceneLabel>)
  expect(html.children).toBe('Walls must stay on the lot')
  expect(at()).toEqual([640, 400])
  layout.panels = [{ left: 16, top: 390, right: 1264, bottom: 716 }]
  expect(at()).toEqual([640, 390 - 8 - 15])
  layout.message = { left: 500, top: 340, right: 780, bottom: 382 }
  // 640, 367 is on the message now: over it.
  expect(at()).toEqual([640, 340 - 8 - 15])
})

it('beside the pointer it is right of and under it', async () => {
  const { at } = await shown(<SceneLabel at={[0, 0, 0]} beside>In the way</SceneLabel>)
  expect(at()).toEqual([640 + 18 + 100, 400 + 16 + 15])
})
