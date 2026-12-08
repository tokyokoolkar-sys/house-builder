// The shared arrow: drag along its line, snap, refuse, commit once, cancel.
import { MeshBasicMaterial, Quaternion, Vector3, type BoxGeometry, type Mesh, type Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COLOR_POP, HANDLE_COLOR } from '../core/constants'
import { useUI } from '../core/ui'
import { emitToolKey } from '../core/toolKeys'
import { groundSubscribers } from './groundPointer'
import { isMesh, mountScene, worldBox, type Rig, type World } from '../features/walls/testRig'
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

describe('ArrowHandle as a wedge', () => {
  const faces = () => rig.find(isMesh).filter((mesh) => mesh.renderOrder === 11)
  const rims = () => rig.find(isMesh).filter((mesh) => mesh.renderOrder === 10 && mesh.name === '')
  const colour = (mesh: Mesh) => `#${(mesh.material as MeshBasicMaterial).color.getHexString()}`

  it('drags, snaps, refuses and commits as the arrow does', async () => {
    onDrag.mockImplementation((v) => (v > 4 ? 'Too high' : null))
    await open({ shape: 'wedge' })
    expect(hit()).toBeDefined()
    // Pressed at x 0.2: x 3 asks 3.8, x 6 asks 6.8 (refused), so it walks up to 4 and holds there.
    await drag([[3, 0, 0], [6, 0, 0]])
    expect(onDrag).toHaveBeenCalledWith(3.8)
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onEnd).toHaveBeenCalledWith(4)
    expect(useUI.getState().toasts.filter((t) => t.message === 'Too high')).toHaveLength(1)
    onDrag.mockReset()
  })

  it('commits nothing on Escape', async () => {
    await open({ shape: 'wedge' })
    await drag([[3, 0, 0]], { release: false })
    emitToolKey('Escape')
    expect(onEnd).toHaveBeenLastCalledWith(null)
  })

  it('is one low prism, white with a dark rim at rest and pop while held', async () => {
    await open({ shape: 'wedge' })
    expect(faces().map(colour)).toEqual([HANDLE_COLOR])
    expect(rims().map(colour)).toEqual([HANDLE_RIM_COLOR])
    await drag([[3, 0, 0]], { release: false })
    expect(faces().map(colour)).toEqual([COLOR_POP])
    emitToolKey('Escape')
  })

  it('is about 0.6 of the arrow long, wider than it is thick, and its rim a little larger all round', async () => {
    await open({ shape: 'wedge' })
    const box = (mesh: Mesh) => worldBox(mesh).getSize(new Vector3())
    const [face] = faces()
    const [rim] = rims()
    // Lying along +x on the ground: long in x, broad in z, thin in y.
    expect(box(face).x).toBeCloseTo(0.6, 6)
    expect(box(face).z).toBeGreaterThan(box(face).y)
    expect(box(face).x).toBeGreaterThan(box(face).z)
    for (const axis of ['x', 'y', 'z'] as const) expect(box(rim)[axis]).toBeGreaterThan(box(face)[axis])
  })

  it.each<[string, [number, number, number]]>([
    ['east', [1, 0, 0]],
    ['north', [0, 0, -1]],
    ['across', [1, 0, 1]],
    ['and slanted', [1, 1, 0]],
  ])('points its tip %s and lies with its thin side up', async (_where, direction) => {
    await open({ shape: 'wedge', direction: { x: direction[0], y: direction[1], z: direction[2] } })
    const turn = faces()[0].getWorldQuaternion(new Quaternion())
    const tip = new Vector3(0, 1, 0).applyQuaternion(turn)
    const thin = new Vector3(0, 0, 1).applyQuaternion(turn)
    const want = new Vector3(...direction).normalize()
    expect(tip.distanceTo(want)).toBeCloseTo(0, 6)
    // The thin side is as near straight up as a tip that is not itself straight up allows: it has no sideways lean.
    expect(Math.abs(thin.y)).toBeGreaterThan(0.5)
    expect(thin.dot(tip)).toBeCloseTo(0, 6)
    expect(thin.clone().cross(tip).y).toBeCloseTo(0, 6)
  })

  it('turns a wedge pointing straight up to some flat side, not to nothing', async () => {
    await open({ shape: 'wedge', direction: { x: 0, y: 1, z: 0 } })
    const turn = faces()[0].getWorldQuaternion(new Quaternion())
    expect(new Vector3(0, 1, 0).applyQuaternion(turn).distanceTo(new Vector3(0, 1, 0))).toBeCloseTo(0, 6)
    expect(Number.isFinite(turn.x + turn.y + turn.z + turn.w)).toBe(true)
  })

  it('takes the pointer over the wedge, not over a whole arrow\'s length', async () => {
    await open({ shape: 'wedge' })
    const box = (hit() as unknown as Mesh).geometry as BoxGeometry
    expect(box.parameters.height).toBeCloseTo(0.6, 6)
    expect((hit() as unknown as Mesh).position.y).toBeCloseTo(0.3, 6)
  })

  it('leaves the arrow as it was: four parts, a whole arrow long', async () => {
    await open()
    expect(faces()).toHaveLength(2)
    expect(rims()).toHaveLength(2)
    const box = (hit() as unknown as Mesh).geometry as BoxGeometry
    expect(box.parameters.height).toBe(1)
    expect((hit() as unknown as Mesh).position.y).toBe(0.5)
  })
})
