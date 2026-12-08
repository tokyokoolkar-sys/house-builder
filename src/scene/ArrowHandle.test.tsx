// The shared arrow: drag along its line, snap, refuse, commit once, cancel.
import { MeshBasicMaterial, Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COLOR_POP, HANDLE_COLOR } from '../core/constants'
import { useUI } from '../core/ui'
import { emitToolKey } from '../core/toolKeys'
import { groundSubscribers } from './groundPointer'
import { isMesh, mountScene, type Rig, type World } from '../features/walls/testRig'
import { ArrowHandle, type ArrowHandleProps } from './ArrowHandle'
import { METRE_STEPS } from './arrowMath'
import { HANDLE_RIM_COLOR } from './handleLook'

vi.mock('@react-three/drei', () => ({ Html: () => null }))

let rig: Rig
const onDrag = vi.fn<ArrowHandleProps['onDrag']>()
const onEnd = vi.fn<ArrowHandleProps['onEnd']>()

/** An arrow lying along +x from the origin, at ground height, for a value of 1 m. The test camera looks straight down. */
async function open(extra: Partial<ArrowHandleProps> = {}) {
  rig = await mountScene(
    <ArrowHandle
      name="test"
      at={{ x: 0, y: 0, z: 0 }}
      direction={{ x: 1, y: 0, z: 0 }}
      value={1}
      rule={{ min: 0, max: 30, ...METRE_STEPS }}
      format={(v) => `${v} m`}
      onDrag={onDrag}
      onEnd={onEnd}
      label="Change test"
      {...extra}
    />,
  )
}

const hit = () => rig.find((o): o is Object3D => o.name === 'arrow:test')[0]

/** Press on the arrow, move to each point, release. */
async function drag(points: World[], { release = true } = {}) {
  await rig.send('Down', [0.2, 0, 0], 1)
  for (const p of points) await rig.send('Move', p, 1)
  if (release) {
    await rig.send('Up', points.at(-1) ?? [0.2, 0, 0])
    window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 }))
  }
}

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget())
  vi.clearAllMocks()
  useUI.setState({ toasts: [] })
})
afterEach(async () => {
  await rig.unmount()
  groundSubscribers.clear()
  vi.unstubAllGlobals()
})

describe('ArrowHandle', () => {
  it('is there to be picked', async () => {
    await open()
    expect(hit()).toBeDefined()
  })

  it('moves the value by the distance dragged along it, snapped, and commits once', async () => {
    await open()
    await drag([[2, 0, 0], [5.03, 0, 0]])
    // 4.83 m from the press: 1 + 4.83 = 5.83, snapped to 5.85.
    expect(onDrag).toHaveBeenLastCalledWith(5.85)
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onEnd).toHaveBeenCalledWith(5.85)
  })

  it('stays in its range', async () => {
    await open()
    await drag([[90, 0, 0]])
    expect(onEnd).toHaveBeenCalledWith(30)
  })

  it('reads a value through valueAt, from the value at the press', async () => {
    await open({ valueAt: (along, start) => start + along * 10, rule: { min: 0, max: 100, step: 1, fineStep: 0.1 } })
    await drag([[3.2, 0, 0]])
    expect(onEnd).toHaveBeenCalledWith(31)
  })

  it('stops at the last value allowed when a value is refused, and toasts once', async () => {
    onDrag.mockImplementation((v) => (v > 4 ? 'Too high' : null))
    await open()
    await drag([[3, 0, 0], [3.9, 0, 0], [6, 0, 0], [7, 0, 0]])
    // Pressed at x 0.2: x 3 asks 3.8, x 3.9 asks 4.7 (refused), so the drag walks up to 4 and holds there.
    expect(onEnd).toHaveBeenCalledWith(4)
    expect(useUI.getState().toasts.filter((t) => t.message === 'Too high')).toHaveLength(1)
    onDrag.mockReset()
  })

  it('commits nothing for a click, a drag back to the start, or Escape', async () => {
    await open()
    await drag([])
    expect(onEnd).toHaveBeenLastCalledWith(null)
    await drag([[3, 0, 0], [0.2, 0, 0]])
    expect(onEnd).toHaveBeenLastCalledWith(null)
    await drag([[3, 0, 0]], { release: false })
    emitToolKey('Escape')
    expect(onEnd).toHaveBeenLastCalledWith(null)
  })

  it('is white with a dark rim at rest, and pop while held', async () => {
    await open()
    const colours = () =>
      rig
        .find(isMesh)
        .filter((mesh) => mesh.renderOrder === 11)
        .map((mesh) => `#${(mesh.material as MeshBasicMaterial).color.getHexString()}`)
    expect(colours()).toEqual([HANDLE_COLOR, HANDLE_COLOR])
    const rims = rig.find(isMesh).filter((mesh) => mesh.renderOrder === 10 && mesh.name === '')
    expect(rims.map((mesh) => `#${(mesh.material as MeshBasicMaterial).color.getHexString()}`)).toEqual([HANDLE_RIM_COLOR, HANDLE_RIM_COLOR])
    await drag([[3, 0, 0]], { release: false })
    expect(colours()).toEqual([COLOR_POP, COLOR_POP])
    emitToolKey('Escape')
  })
})
