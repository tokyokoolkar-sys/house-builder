// v29 DDGI (stage 2 item 8): the traced set follows the view, with one BVH rebuild per cutaway toggle and per walls-down
// toggle, none on idle frames and none for a selection (its outline never enters the set). The 40-room dev house is
// mounted through the real feature layers on a renderer that draws nothing; the system runs on its CPU side only (no
// environment, so nothing is traced), on a clock the test steps, 16 ms a frame.
import { act, createElement } from 'react'
import type { Mesh, Object3D, Scene } from 'three'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { bigHouse } from '../../dev/bigHouse'
import { useCutStore } from '../../features/walls/cutStore'
import { mountScene, type Rig } from '../../features/walls/testRig'
import { allFeatures } from '../../hud/tools'
import { Diorama } from '../Diorama'
import { DDGISystem } from './ddgiSystem'
import { giMeshes } from './giSource'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null, Text: () => null }))

/** A 2D context that draws nothing (the labels' and textures' canvases). */
const context: unknown = new Proxy(
  {},
  {
    get: (_target, key) => {
      if (key === 'getImageData') return (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(180) })
      if (key === 'measureText') return () => ({ width: 1 })
      if (key === 'canvas') return {}
      if (key === 'createLinearGradient' || key === 'createRadialGradient' || key === 'createPattern') return () => ({ addColorStop() {} })
      return () => {}
    },
    set: () => true,
  },
)

let clock = 0
let rig: Rig
let scene: Scene
let system: DDGISystem

/** Frames on the test's clock; the rebuild's own steps (promises) run between them. */
async function frames(count: number) {
  for (let i = 0; i < count; i++) {
    clock += 16
    system.frame()
    await new Promise((resolve) => setImmediate(resolve))
  }
}

/** The rebuilds made while `change` reaches the scene and a second after, and in two idle seconds after that. */
async function rebuildsFor(change: () => void) {
  const before = system.bvhBuilds
  await act(async () => change())
  await frames(60)
  const made = system.bvhBuilds - before
  const settled = system.bvhBuilds
  await frames(120)
  return { made, idle: system.bvhBuilds - settled, traced: giMeshes(scene).length, pending: system.rebuildPending }
}

beforeAll(async () => {
  vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => context, addEventListener() {}, toDataURL: () => '' }) })
  vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { search: '' }, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) }))
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  useHouse.getState().load(bigHouse())
  useUI.setState({ selection: null, selected: [], activeLevelId: 'ground', cutaway: 'up' })
  rig = await mountScene(createElement('group', null, createElement(Diorama), ...allFeatures.map(({ Layer }, i) => createElement(Layer, { key: i }))))
  let top: Object3D | undefined
  rig.find((object): object is Mesh => {
    top ??= object
    return false
  })
  while (top?.parent) top = top.parent
  scene = top as Scene
  const content = scene.children.find((child) => child.children.length > 5) ?? scene
  system = new DDGISystem({ library: { materialNodes: new Map() }, compute() {} } as never, scene, () => content)
  system.setEnabled(true)
  await frames(60)
  const walls = Object.values(useHouse.getState().doc.walls as unknown as Record<string, { id: string }>)
  useCutStore.setState({ cut: new Set(walls.slice(0, 12).map((wall) => wall.id)) })
}, 60_000)

afterAll(async () => {
  system?.dispose()
  await rig?.unmount()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('the traced set and the view (40-room house)', () => {
  it('builds once at the start, and not again on idle frames', async () => {
    expect(system.bvhBuilds).toBe(1)
    expect(system.giMeshCount).toBeGreaterThan(500)
    await frames(120)
    expect(system.bvhBuilds).toBe(1)
  })

  it('rebuilds once per cutaway toggle, each way, and not on the idle frames after', async () => {
    const all = giMeshes(scene).length
    const cut = await rebuildsFor(() => useUI.getState().setCutaway('cutaway'))
    expect(cut).toMatchObject({ made: 1, idle: 0, pending: false })
    expect(cut.traced).toBeLessThan(all)
    expect(system.giMeshCount).toBe(cut.traced)
    const back = await rebuildsFor(() => useUI.getState().setCutaway('up'))
    expect(back).toEqual({ made: 1, idle: 0, traced: all, pending: false })
  })

  it('rebuilds once per walls-down toggle, each way', async () => {
    const all = giMeshes(scene).length
    const down = await rebuildsFor(() => useUI.getState().setCutaway('down'))
    expect(down).toMatchObject({ made: 1, idle: 0, pending: false })
    expect(down.traced).toBeLessThan(all)
    const back = await rebuildsFor(() => useUI.getState().setCutaway('up'))
    expect(back).toEqual({ made: 1, idle: 0, traced: all, pending: false })
  })

  it('does not rebuild for a selection or its clearing, and the outline is not traced', async () => {
    const all = giMeshes(scene).length
    const wall = Object.values(useHouse.getState().doc.walls as unknown as Record<string, { id: string }>)[0]
    const select = await rebuildsFor(() => useUI.getState().setSelected([{ kind: 'wall', id: wall.id } as never]))
    expect(useUI.getState().selected).toHaveLength(1)
    expect(select).toEqual({ made: 0, idle: 0, traced: all, pending: false })
    const clear = await rebuildsFor(() => useUI.getState().setSelected([]))
    expect(clear).toEqual({ made: 0, idle: 0, traced: all, pending: false })
  })
})
