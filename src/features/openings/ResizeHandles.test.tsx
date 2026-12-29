import { createRoot, events, extend, type ReconcilerRoot } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COLOR_INVALID, COLOR_POP, HANDLE_COLOR, OPENING_PRESETS } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import { emitToolKey } from '../../core/toolKeys'
import type { OpeningSpec } from '../../core/types'
import { useUI } from '../../core/ui'
import { wallSides } from '../../core/wallFaces'
import { SelectLayer } from '../../hud/SelectLayer'
import { numberOf } from '../../scene/arrowTestKit'
import { GroundCatcher } from '../../scene/GroundCatcher'
import { wallLeftNormalAt, wallPointAt, wallsFeature } from '../walls'
import { useOpeningGhost } from './ghostStore'
import { OpeningsLayer } from './OpeningsLayer'
import { useResizePreview } from './resizeStore'

// Drives R3F's real event system, with a renderer that draws nothing. The walls and the
// select tool are there too, so a drag meets everything it would in the app.
vi.mock('@react-three/drei', () => ({ Html: () => null }))
extend(THREE as unknown as Parameters<typeof extend>[0])
Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

const SIZE = 800
const canvas = {
  width: SIZE,
  height: SIZE,
  style: {},
  addEventListener: () => {},
  removeEventListener: () => {},
} as unknown as HTMLCanvasElement

const renderer = () => ({
  domElement: canvas,
  render: () => {},
  setSize: () => {},
  setPixelRatio: () => {},
  shadowMap: {},
  xr: {
    addEventListener: () => {},
    removeEventListener: () => {},
    setAnimationLoop: () => {},
  },
  renderLists: { dispose: () => {} },
  forceContextLoss: () => {},
})

type World = [x: number, y: number, z: number]

let root: ReconcilerRoot<HTMLCanvasElement>
let store: ReturnType<ReconcilerRoot<HTMLCanvasElement>['render']>

async function mount(camera: World = [3, 1.5, 8], lookAt: World = [3, 1.5, 0]) {
  root = createRoot(canvas)
  await root.configure({
    gl: renderer as never,
    events,
    frameloop: 'never',
    size: { width: SIZE, height: SIZE, top: 0, left: 0 },
    camera: { position: camera, up: camera[1] > 7 ? [0, 0, -1] : [0, 1, 0] },
  })
  const Walls = wallsFeature.Layer
  await act(async () => {
    store = root.render(
      <>
        <GroundCatcher />
        <SelectLayer />
        <Walls />
        <OpeningsLayer />
      </>,
    )
  })
  store.getState().camera.lookAt(...lookAt)
  store.getState().camera.updateMatrixWorld()
  await frame()
}

let clock = 0
const frame = () => act(async () => store.getState().advance((clock += 1 / 60)))

const target = {
  setPointerCapture: () => {},
  releasePointerCapture: () => {},
  hasPointerCapture: () => true,
}

async function send(type: 'Down' | 'Move' | 'Up' | 'Click', [x, y, z]: World, buttons = 0, asDrawn = false) {
  const { camera, scene, events: manager } = store.getState()
  if (!asDrawn) scene.updateMatrixWorld(true)
  const ndc = new THREE.Vector3(x, y, z).project(camera)
  const offsetX = ((ndc.x + 1) / 2) * SIZE
  const offsetY = ((1 - ndc.y) / 2) * SIZE
  const name = type === 'Click' ? ('onClick' as const) : (`onPointer${type}` as const)
  await act(async () => {
    manager.handlers![name]({
      type: type.toLowerCase(),
      pointerId: 1,
      button: 0,
      buttons,
      offsetX,
      offsetY,
      clientX: offsetX,
      clientY: offsetY,
      target,
      stopPropagation: () => {},
      preventDefault: () => {},
    } as unknown as PointerEvent)
  })
  await frame()
}

/** The browser bubbles the release to the window after the canvas has handled it, then sends the click. */
async function release(at: World) {
  await send('Up', at)
  await act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 })))
  await send('Click', at)
}

const object = (name: string) => store.getState().scene.getObjectByName(name)
function handleAt(name: string): World {
  const found = object(name)
  if (!found) throw new Error(`no ${name}`)
  store.getState().scene.updateMatrixWorld(true)
  return found.getWorldPosition(new THREE.Vector3()).toArray()
}

/** Presses a handle, moves to a point, and holds there. */
async function pull(edge: string, to: World) {
  await send('Down', handleAt(`resize-${edge}`), 1)
  await send('Move', to, 1)
}

async function dragHandle(edge: string, to: World) {
  await pull(edge, to)
  await release(to)
}

const opening = () => useHouse.getState().doc.openings.x
const labels = () => useHouse.getState().past.map((entry) => entry.label)
const ghostColor = () => {
  const box = object('opening-ghost')?.children[0].children[0] as THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>
  return box && `#${box.material.color.getHexString()}`
}

// A 6 m wall along +x with one selected opening at 3: by default a small window spanning x 2.6..3.4, y 1.2..2.
async function setUp(spec: Partial<OpeningSpec> = {}, bulge = 0) {
  const doc = emptyDoc()
  doc.walls.w = {
    id: 'w',
    levelId: 'ground',
    a: { x: 0, z: 0 },
    b: { x: 6, z: 0 },
    bulge,
    finish: {
      left: { kind: 'plaster', color: 'chalk' },
      right: { kind: 'plaster', color: 'chalk' },
    },
  }
  doc.openings.x = {
    id: 'x',
    wallId: 'w',
    offset: 3,
    flip: false,
    frame: { kind: 'painted', color: '#f6f1e7' },
    leaf: { kind: 'wood', color: '#b98a5e' },
    ...structuredClone(OPENING_PRESETS.windowSmall),
    ...spec,
  }
  useHouse.getState().load(doc)
  useUI.getState().setTool('select')
  useUI.getState().setSelection({ kind: 'opening', id: 'x' })
}

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  useUI.setState({
    tool: 'select',
    editing: false,
    selection: null,
    cutaway: 'up',
    toasts: [],
  })
  useResizePreview.setState({ preview: null })
  useOpeningGhost.getState().hide()
})
afterEach(async () => {
  await act(async () => root.unmount())
  vi.unstubAllGlobals()
})

describe('resize handles', () => {
  it('sit on the edges, on the wall face the camera looks at', async () => {
    await setUp()
    await mount()
    expect(handleAt('resize-start')).toEqual([expect.closeTo(2.6), expect.closeTo(1.6), expect.closeTo(0.095)])
    expect(handleAt('resize-end')[0]).toBeCloseTo(3.4)
    // The head and the sill are the arrows' (OpeningArrows), not handles.
    expect(object('resize-top')).toBeUndefined()
    expect(object('resize-bottom')).toBeUndefined()
  })

  it('are white at rest and pop while held (SPEC v9 Q3)', async () => {
    await setUp()
    await mount()
    const colour = () => `#${((object('resize-end') as THREE.Mesh).material as THREE.MeshBasicMaterial).color.getHexString()}`
    expect(colour()).toBe(HANDLE_COLOR)
    await send('Down', handleAt('resize-end'), 1)
    expect(colour()).toBe(COLOR_POP)
    await release(handleAt('resize-end'))
    expect(colour()).toBe(HANDLE_COLOR)
  })

  it('are not there in edit mode (SPEC v9 Q4)', async () => {
    await setUp()
    await mount()
    await act(async () => useUI.getState().setEditing(true))
    expect(object('resize-end')).toBeUndefined()
    await act(async () => useUI.getState().setEditing(false))
    expect(object('resize-end')).toBeDefined()
  })

  it('move to the other face when the camera is behind the wall', async () => {
    await setUp()
    await mount([3, 1.5, -8])
    expect(handleAt('resize-end')[2]).toBeCloseTo(-0.095)
  })

  it('resize the width in one commit, holding the far edge, and undo restores it', async () => {
    await setUp()
    await mount()
    await dragHandle('end', [4.03, 1.6, 0.095])
    expect(opening()).toMatchObject({
      width: 1.4,
      offset: 3.3,
      height: 0.8,
      sill: 1.2,
    })
    expect(labels()).toEqual(['Resize window'])
    expect(useUI.getState().selection).toEqual({ kind: 'opening', id: 'x' })
    await act(async () => useHouse.getState().undo())
    expect(opening()).toMatchObject({ width: 0.8, offset: 3 })
    await act(async () => useHouse.getState().redo())
    expect(opening()).toMatchObject({ width: 1.4, offset: 3.3 })
  })

  it('taken hold of by the press that keeps a typed width, pull on from that width', async () => {
    await setUp()
    await mount()
    const [x, y, z] = handleAt('resize-end')
    // No frame between the two: the handle is still drawn where it was.
    await act(async () => numberOf('resize-end').ask(1.4))
    await send('Down', [x, y, z], 1, true)
    await send('Move', [x + 0.4, y, z], 1)
    await release([x + 0.4, y, z])
    expect(opening()).toMatchObject({ width: 1.8, offset: 3.5 })
    expect(labels()).toEqual(['Resize window', 'Resize window'])
  })

  it('show the new size as a ghost and commit nothing until the release', async () => {
    await setUp()
    await mount()
    await pull('start', [1.98, 1.6, 0.095])
    expect(useResizePreview.getState().preview?.placed).toMatchObject({
      offset: 2.7,
      spec: { width: 1.4 },
    })
    expect(ghostColor()).toBe(COLOR_POP)
    expect(labels()).toEqual([])
    await release([1.98, 1.6, 0.095])
    expect(opening()).toMatchObject({ width: 1.4, offset: 2.7 })
    expect(object('opening-ghost')).toBeUndefined()
  })

  it('show red for an illegal size, then revert on release and say why', async () => {
    await setUp()
    await mount()
    // The start edge dragged to x = -0.5: past the wall's end.
    await pull('start', [-0.5, 1.6, 0.095])
    expect(ghostColor()).toBe(COLOR_INVALID)
    await release([-0.5, 1.6, 0.095])
    expect(opening()).toMatchObject({ width: 0.8, offset: 3 })
    expect(labels()).toEqual([])
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual(['Too close to the wall end'])
    expect(useUI.getState().selection).toEqual({ kind: 'opening', id: 'x' })
  })

  it('treat a press that does not travel as a click: nothing committed, still selected', async () => {
    await setUp()
    await mount()
    const at = handleAt('resize-end')
    await send('Down', at, 1)
    await release(at)
    expect(labels()).toEqual([])
    expect(useUI.getState().selection).toEqual({ kind: 'opening', id: 'x' })
    expect(useResizePreview.getState().preview).toBeNull()
  })

  it('revert on Escape and on a tool switch', async () => {
    await setUp()
    await mount()
    await pull('end', [4, 1.6, 0.095])
    await act(async () => void emitToolKey('Escape'))
    await release([4, 1.6, 0.095])
    expect(useResizePreview.getState().preview).toBeNull()

    await act(async () => useUI.getState().setSelection({ kind: 'opening', id: 'x' }))
    await frame()
    await pull('end', [4, 1.6, 0.095])
    await act(async () => useUI.getState().setTool('wall'))
    await act(async () => void window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 })))
    expect(useResizePreview.getState().preview).toBeNull()
    expect(opening().width).toBe(0.8)
    expect(labels()).toEqual([])
  })

  it('are read on the level plane from above, where the wall plane is edge-on', async () => {
    await setUp()
    await mount([3, 9, 0], [3, 0, 0])
    const [, y, z] = handleAt('resize-end')
    await dragHandle('end', [4.02, y, z])
    expect(opening()).toMatchObject({ width: 1.4, offset: 3.3 })
  })

  it('resize an opening on a curved wall', async () => {
    // A gentle bow toward -z.
    await setUp({}, 0.5)
    const camera: World = [3, 1.5, 8]
    await mount(camera)
    const [x, y, z] = handleAt('resize-end')
    await dragHandle('end', [x + 0.4, y, z])
    expect(opening().width).toBeGreaterThan(1.1)
    // The far edge stays where it was, in metres along the arc.
    expect(opening().offset - opening().width / 2).toBeCloseTo(2.6, 6)
    expect(labels()).toEqual(['Resize window'])
  })

  describe('pulled from a straight wall onto the curve it runs on into (SPEC v44 E2)', () => {
    // The 6 m wall, then a quarter circle of radius 1 leaving it smoothly at (6, 0) and bending toward +z, to (7, 1):
    // the curve a Curve drag of one grid square across lays. The window, glass, ends 0.4 m short of the joint.
    async function onCurve(camera: World, lookAt: World, onTheCurve = false) {
      await setUp()
      const doc = structuredClone(useHouse.getState().doc)
      doc.openings.x.offset = 5.2
      doc.walls.c = { ...doc.walls.w, id: 'c', a: { x: 6, z: 0 }, b: { x: 7, z: 1 }, bulge: 1 - Math.SQRT1_2 }
      // Or a window on the curve itself, 0.6 m to 1.2 m from the joint.
      if (onTheCurve) Object.assign(doc.openings.x, { wallId: 'c', offset: 0.9, width: 0.6 })
      useHouse.getState().load(doc)
      useUI.getState().setSelection({ kind: 'opening', id: 'x' })
      await mount(camera, lookAt)
    }
    /**
     * The point of the curve's face `side` (1 outside the bend, its left; -1 inside) `along` metres from the joint, at
     * the handles' height; null where that face looks away from the camera there, so another part is under the pointer.
     */
    function onFace(along: number, camera: World, side: 1 | -1, wallId = 'c'): World | null {
      const wall = useHouse.getState().doc.walls[wallId]
      const [p, n] = [wallPointAt(wall, along), wallLeftNormalAt(wall, along)]
      if (((camera[0] - p.x) * n.x + (camera[2] - p.z) * n.z) * side <= 0) return null
      const face = side * (side === 1 ? wallSides(wall).left : wallSides(wall).right)
      return [p.x + n.x * face, (object('resize-end') ? handleAt('resize-end') : handleAt('resize-start'))[1], p.z + n.z * face]
    }
    const edge = () => {
      const placed = useResizePreview.getState().preview!.placed
      return placed.offset + placed.spec.width / 2
    }

    for (const [view, camera, lookAt, side] of [
      ['in front of the straight wall, outside the bend', [4, 1.8, -7], [6, 1.5, 0], 1],
      ['outside the bend', [9, 1.8, -3], [6.5, 1.5, 0.3], 1],
      ['inside the bend', [4.5, 1.8, 5], [6.3, 1.5, 0.3], -1],
    ] as [string, World, World, 1 | -1][]) {
      it(`keep the edge under the pointer along the curve, seen ${view}`, async () => {
        await onCurve(camera, lookAt)
        await send('Down', handleAt('resize-end'), 1)
        const seen = [0.3, 0.6, 0.9, 1.2, 1.5].filter((along) => onFace(along, camera, side))
        // Before v44's fix the edge fell behind the pointer here, and in front of the straight wall went back.
        expect(seen.length).toBeGreaterThanOrEqual(3)
        for (const along of seen) {
          await send('Move', onFace(along, camera, side)!, 1)
          expect(edge()).toBeCloseTo(6 + along, 1)
        }
      })
    }

    it('hold the edge where it was when the pointer rises off the wall above the window', async () => {
      const camera: World = [4, 1.8, -7]
      await onCurve(camera, [6, 1.5, 0])
      await send('Down', handleAt('resize-end'), 1)
      const [x, y, z] = onFace(0.6, camera, 1)!
      await send('Move', [x, y, z], 1)
      expect(edge()).toBeCloseTo(6.6, 1)
      // Read on a plane fixed at the press, this fell back behind the pointer.
      for (const rise of [1, 1.6, 2.5]) {
        await send('Move', [x, y + rise, z], 1)
        expect(edge()).toBeGreaterThanOrEqual(6.6 - 1e-9)
      }
    })

    it('hold the edge over a straight wall seen at a slant when the pointer rises off it', async () => {
      const camera: World = [1, 1.8, -2]
      await onCurve(camera, [6, 1.5, 0])
      await send('Down', handleAt('resize-end'), 1)
      const y = handleAt('resize-end')[1]
      await send('Move', [5.8, y, -0.075], 1)
      expect(edge()).toBeCloseTo(5.8, 1)
      // Before, every point of the wall seen this far off along it was taken for hidden, and the side fell back to 5.
      // Seen this close, the wall runs off steeply on screen: the point of it nearest a pointer above lies further on.
      for (const top of [3.1, 3.4, 4]) {
        await send('Move', [5.8, top, -0.075], 1)
        expect(edge()).toBeGreaterThanOrEqual(5.8 - 1e-9)
        expect(edge()).toBeLessThanOrEqual(6 + Math.PI / 2 + 1e-9)
      }
    })

    it('take the side to the end of the curve when the pointer goes on past it', async () => {
      const camera: World = [9, 1.8, -3]
      await onCurve(camera, [6.5, 1.5, 0.3])
      await send('Down', handleAt('resize-end'), 1)
      await send('Move', onFace(1.2, camera, 1)!, 1)
      const y = handleAt('resize-end')[1]
      for (const past of [[7.3, y, 1.5], [7.3, y, 2.5]] as World[]) {
        await send('Move', past, 1)
        // The curve is 1.571 m long; the side lands on the size grid at its end.
        expect(edge()).toBeGreaterThanOrEqual(7.5)
      }
    })

    it('pull a window on the curve back across the joint onto the straight wall, under the pointer', async () => {
      const camera: World = [9, 1.8, -3]
      await onCurve(camera, [6, 1.5, 0], true)
      await send('Down', handleAt('resize-start'), 1)
      for (const back of [0.2, 0.6, 1.2]) {
        await send('Move', onFace(6 - back, camera, 1, 'w')!, 1)
        const placed = useResizePreview.getState().preview!.placed
        // In the curve's own metres, the straight wall lies before 0.
        expect(placed.offset - placed.spec.width / 2).toBeCloseTo(-back, 1)
      }
    })
  })

  it('are hidden while the cutaway hides the opening', async () => {
    await setUp()
    await mount()
    await act(async () => useUI.getState().setCutaway('down'))
    await frame()
    expect(object('resize-end')).toBeUndefined()
  })

  it('do not let a shaky click on a resized opening move it off its spot', async () => {
    await setUp()
    await mount()
    // The centre lands at 3.3, off the 0.25 m grid a move snaps to.
    await dragHandle('end', [4.03, 1.6, 0.095])
    await send('Down', [3, 1.8, 0.095], 1)
    await send('Move', [3.02, 1.8, 0.095], 1)
    await release([3.02, 1.8, 0.095])
    expect(labels()).toEqual(['Resize window'])
    expect(opening().offset).toBe(3.3)
  })

  it('leave dragging the opening itself to move it', async () => {
    await setUp()
    await mount()
    const at: World = [2.8, 1.8, 0.095]
    await send('Down', at, 1)
    await send('Move', [1.8, 1.8, 0.095], 1)
    expect(object('resize-end')).toBeUndefined()
    await release([1.8, 1.8, 0.095])
    expect(labels()).toEqual(['Move window'])
  })

  it('move nothing, and keep the redo, when an undo lands while the opening is held', async () => {
    await setUp()
    await act(async () => useHouse.getState().commit('Paint 1 part', (draft) => void (draft.walls.w.finish.left = { kind: 'plaster', color: 'sand' })))
    await mount()
    await send('Down', [2.8, 1.8, 0.095], 1)
    await send('Move', [1.8, 1.8, 0.095], 1)
    await act(async () => useHouse.getState().undo())
    await release([1.8, 1.8, 0.095])
    expect(opening().offset).toBe(3)
    expect(useHouse.getState().future.map((entry) => entry.label)).toEqual(['Paint 1 part'])
  })

  it('resize nothing, and keep the redo, when an undo lands while a handle is held', async () => {
    await setUp()
    await act(async () => useHouse.getState().commit('Paint 1 part', (draft) => void (draft.walls.w.finish.left = { kind: 'plaster', color: 'sand' })))
    await mount()
    await pull('end', [4.03, 1.6, 0.095])
    await act(async () => useHouse.getState().undo())
    await release([4.03, 1.6, 0.095])
    expect(opening()).toMatchObject({ width: 0.8, offset: 3 })
    expect(useHouse.getState().future.map((entry) => entry.label)).toEqual(['Paint 1 part'])
  })
})
