// The shared arrow: drag along its line, snap, refuse, commit once, cancel.
import { act } from 'react'
import { MeshBasicMaterial, Quaternion, Vector3, type BoxGeometry, type Group, type Mesh, type Object3D, type PerspectiveCamera } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COLOR_POP, HANDLE_COLOR } from '../core/constants'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'
import { emitToolKey } from '../core/toolKeys'
import { groundSubscribers } from './groundPointer'
import { isMesh, mountScene, worldBox, type Rig, type World } from '../features/walls/testRig'
import { ARROW_PX, ArrowHandle, type ArrowHandleProps } from './ArrowHandle'
import { METRE_STEPS } from './arrowMath'
import { arrowStart, pixelsApart } from './arrowTestKit'
import { START_POSITION } from './cameraView'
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

  // Escape puts the handle back; until the next frame it is found where the drag had it, so what is behind it is under the pointer.
  it('keeps the click its press ends in, also when it is no longer under the pointer; the next click is anyone\'s', async () => {
    const onClick = vi.fn()
    const scene = (at: number) => (
      <>
        <mesh onClick={onClick} position-y={-1}>
          <boxGeometry args={[40, 1, 40]} />
        </mesh>
        <ArrowHandle name="test" at={{ x: at, y: 0, z: 0 }} direction={{ x: 1, y: 0, z: 0 }} value={1} rule={{ min: 0, max: 30, ...METRE_STEPS }} format={String} onDrag={onDrag} onEnd={onEnd} label="Change test" />
      </>
    )
    rig = await mountScene(scene(0))
    await drag([[3, 0, 0]], { release: false })
    await rig.render(scene(5))
    emitToolKey('Escape')
    await rig.send('Up', [0.2, 0, 0])
    await rig.send('Click', [0.2, 0, 0])
    expect(onEnd).toHaveBeenLastCalledWith(null)
    expect(onClick).not.toHaveBeenCalled()
    // The next press, which the window hears first.
    window.dispatchEvent(new Event('pointerdown'))
    await rig.click([0.2, 0, 0])
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('commits nothing when the house changes while it is held (an undo, say), and drops the preview', async () => {
    await open()
    await drag([[3, 0, 0]], { release: false })
    expect(onDrag).toHaveBeenLastCalledWith(3.8)
    await act(async () => useHouse.getState().commit('Something else', (draft) => void (draft.levels[0].height = 2.8)))
    await rig.send('Up', [3, 0, 0])
    window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 }))
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onEnd).toHaveBeenLastCalledWith(null)
  })

  it('is white with a dark rim at rest, and pop while held', async () => {
    await open()
    const colours = () =>
      rig
        .find(isMesh)
        .filter((mesh) => mesh.renderOrder === 11)
        .map((mesh) => `#${(mesh.material as MeshBasicMaterial).color.getHexString()}`)
    expect(colours()).toEqual([HANDLE_COLOR])
    const rims = rig.find(isMesh).filter((mesh) => mesh.renderOrder === 10 && mesh.name === '')
    expect(rims.map((mesh) => `#${(mesh.material as MeshBasicMaterial).color.getHexString()}`)).toEqual([HANDLE_RIM_COLOR])
    await drag([[3, 0, 0]], { release: false })
    expect(colours()).toEqual([COLOR_POP])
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

  it('is one prism, white with a dark rim at rest and pop while held', async () => {
    await open({ shape: 'wedge' })
    expect(faces().map(colour)).toEqual([HANDLE_COLOR])
    expect(rims().map(colour)).toEqual([HANDLE_RIM_COLOR])
    await drag([[3, 0, 0]], { release: false })
    expect(faces().map(colour)).toEqual([COLOR_POP])
    emitToolKey('Escape')
  })

  it('is 0.7 of the arrow long, broader than it is thick, and its rim a little larger all round', async () => {
    await open({ shape: 'wedge' })
    const box = (mesh: Mesh) => worldBox(mesh).getSize(new Vector3())
    const [face] = faces()
    const [rim] = rims()
    // Lying along +x on the ground: long in x, broad in z, thin in y; as long now as it is broad.
    expect(box(face).x).toBeCloseTo(0.7, 6)
    expect(box(face).z).toBeGreaterThan(box(face).y)
    expect(box(face).x).toBeCloseTo(box(face).z, 6)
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
    expect(box.parameters.height).toBeCloseTo(0.7, 6)
    expect((hit() as unknown as Mesh).position.y).toBeCloseTo(0.35, 6)
  })

  it('is an arrow with its rim all round it, its tail too, and nothing of what is behind comes through that (v57)', async () => {
    await open()
    const [face, rim] = [worldBox(faces()[0]), worldBox(rims()[0])]
    // Lying along +x: its tail is at its least x.
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(rim.min[axis]).toBeLessThan(face.min[axis] - 0.05)
      expect(rim.max[axis]).toBeGreaterThan(face.max[axis] + 0.05)
    }
    expect((rims()[0].material as MeshBasicMaterial).opacity).toBe(1)
  })

  it('keeps the arrow one face, one rim and a whole arrow long to grab', async () => {
    await open()
    expect(faces()).toHaveLength(1)
    expect(rims()).toHaveLength(1)
    const box = (hit() as unknown as Mesh).geometry as BoxGeometry
    expect(box.parameters.height).toBe(1)
    expect((hit() as unknown as Mesh).position.y).toBe(0.5)
  })
})

describe('how big a handle reads', () => {
  const faces = () => rig.find(isMesh).filter((mesh) => mesh.renderOrder === 11)
  /** what a mesh's geometry was made from: radius, height and so on */
  const made = (mesh: Mesh) => (mesh.geometry as unknown as { parameters: Record<string, number> }).parameters
  /** the arrow as drawn, in its own units: how thick it is at its tail, the widest there is, where that is, and its two ends */
  function profile() {
    const position = faces()[0].geometry.getAttribute('position')
    const points = Array.from({ length: position.count }, (_, i) => ({ y: position.getY(i), out: Math.hypot(position.getX(i), position.getZ(i)) }))
    const tail = Math.min(...points.map((p) => p.y))
    const broad = Math.max(...points.map((p) => p.out))
    return { tail, tip: Math.max(...points.map((p) => p.y)), shaft: Math.max(...points.filter((p) => p.y - tail < 1e-6).map((p) => p.out)), broad, broadAt: points.find((p) => p.out === broad)!.y }
  }

  /**
   * The white parts as they land on a screen seen through the camera the app opens with, in pixels: the arrow
   * measures itself in them, so they hold whatever the size of the test's screen. Sets the camera and lets one
   * frame size the handle.
   */
  async function onScreen() {
    const camera = rig.camera() as PerspectiveCamera
    camera.fov = 35
    camera.up.set(0, 1, 0)
    camera.position.copy(START_POSITION)
    camera.lookAt(0, 0, 0)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    await rig.frame()
    const points: [number, number][] = []
    for (const mesh of faces()) {
      const position = mesh.geometry.getAttribute('position')
      for (let i = 0; i < position.count; i++) {
        const p = new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).project(camera)
        points.push([((p.x + 1) / 2) * 100, ((1 - p.y) / 2) * 100])
      }
    }
    const xs = points.map((p) => p[0])
    const ys = points.map((p) => p[1])
    return { across: Math.max(...xs) - Math.min(...xs), down: Math.max(...ys) - Math.min(...ys), area: hullArea(points) }
  }

  /** The three ways a handle lying flat can face the camera: straight at it, across the view, and between. */
  const lying = (): Record<string, { x: number; y: number; z: number }> => {
    const toward = new Vector3(START_POSITION.x, 0, START_POSITION.z).normalize()
    const across = new Vector3(-toward.z, 0, toward.x)
    const between = toward.clone().add(across).normalize()
    return { toward, across, between }
  }
  const aimed = Object.keys(lying())

  it('is 40 px long on screen, whatever the distance', async () => {
    await open({ at: { x: 0, y: 0, z: 0 } })
    await rig.frame()
    // The scale the drawn parts end up with, whatever groups lie between them and the one the frame loop sizes.
    const scale = faces()[0].getWorldScale(new Vector3()).x
    // The test camera looks straight down from 20 m at a screen 100 px high, so a metre there is this many pixels.
    const camera = rig.camera() as PerspectiveCamera
    const pixelsPerMetre = (camera.projectionMatrix.elements[5] * 100) / 2 / 20
    expect(scale * pixelsPerMetre).toBeCloseTo(40, 6)
  })

  it('is a chunky arrow: a thick shaft and a broad head, a whole unit long between them', async () => {
    await open()
    const { tail, tip, shaft, broad, broadAt } = profile()
    expect(shaft).toBeCloseTo(0.11, 6)
    expect(broad).toBeCloseTo(0.28, 6)
    // The head is 0.42 long.
    expect(broadAt).toBeCloseTo(0.58, 6)
    // The tail is at the origin and the tip at the end of the unit, where the label and the grab box count on it.
    expect(tail).toBeCloseTo(0, 6)
    expect(tip).toBeCloseTo(1, 6)
  })

  it.each(aimed)('reads at a glance seen from the default camera, pointing %s', async (where) => {
    await open({ at: { x: 0, y: 3, z: 0 }, direction: lying()[where] })
    const { across, down, area } = await onScreen()
    // The 28 px arrow it replaces came to about 11 by 16 px (120 px²) when it pointed at the camera.
    expect(Math.min(across, down)).toBeGreaterThan(20)
    expect(area).toBeGreaterThan(350)
  })

  it.each(aimed)('reads a wedge as a solid block, not a sliver, seen from the default camera, pointing %s', async (where) => {
    await open({ shape: 'wedge', at: { x: 0, y: 3, z: 0 }, direction: lying()[where] })
    const { across, down, area } = await onScreen()
    // The 0.6 wedge it replaces came to about 14 by 12 px (115 px²).
    expect(Math.min(across, down)).toBeGreaterThan(22)
    expect(area).toBeGreaterThan(450)
  })

  it('gives a wedge about as much to see as an arrow', async () => {
    await open({ at: { x: 0, y: 3, z: 0 }, direction: lying().across })
    const arrow = (await onScreen()).area
    await rig.unmount()
    await open({ shape: 'wedge', at: { x: 0, y: 3, z: 0 }, direction: lying().across })
    const wedge = (await onScreen()).area
    expect(wedge).toBeGreaterThan(arrow * 0.75)
    expect(wedge).toBeLessThan(arrow * 1.5)
  })

  it('is at least as easy to grab as it was: a box a head and a half across, and wider on screen', async () => {
    await open()
    const { width } = made(hit() as unknown as Mesh)
    // It was 0.55 for a head 0.4 across, at 28 px: 1.375 heads, 15 px.
    expect(width / (2 * profile().broad)).toBeGreaterThanOrEqual(0.55 / 0.4)
    expect(width * ARROW_PX).toBeGreaterThanOrEqual(0.55 * 28)
  })

  it('gives a wedge a grab box that goes round it with room to spare', async () => {
    await open({ shape: 'wedge' })
    const { width, height } = made(hit() as unknown as Mesh)
    // Its drawing is 0.7 broad and 0.7 long; the box was a tenth wider than the 0.5 drawing before.
    expect(width / 0.7).toBeGreaterThanOrEqual(0.55 / 0.5)
    expect(height).toBeCloseTo(0.7, 6)
  })
})

describe('a handle with a gap', () => {
  const faces = () => rig.find(isMesh).filter((mesh) => mesh.renderOrder === 11)
  const along = new Vector3(1, 0, 0)

  /** How far out along its line, in pixels on the test screen, the drawn handle begins: its white part nearest the foot at the origin. */
  function drawnFrom(): number {
    let nearest = Infinity
    for (const mesh of faces()) {
      const position = mesh.geometry.getAttribute('position')
      for (let i = 0; i < position.count; i++) {
        nearest = Math.min(nearest, new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).dot(along))
      }
    }
    return pixelsApart(rig, [0, 0, 0], along.clone().multiplyScalar(nearest).toArray())
  }

  it.each(['arrow', 'wedge'] as const)('draws and grabs an %s gapPx further out along its direction on screen, at any zoom', async (shape) => {
    await open({ shape, gapPx: 14 })
    const camera = rig.camera()
    // The test camera looks straight down at the handle lying flat, from 20 m and then from 10 m.
    for (const height of [20, 10]) {
      camera.position.set(0, height, 0)
      camera.updateMatrixWorld()
      await rig.frame()
      expect(drawnFrom()).toBeCloseTo(14, 6)
      expect(pixelsApart(rig, [0, 0, 0], arrowStart(rig, 'test')!)).toBeCloseTo(14, 6)
    }
  })

  it('draws a handle from its own foot when it is given no gap', async () => {
    await open()
    await rig.frame()
    expect(drawnFrom()).toBeCloseTo(0, 6)
    expect(pixelsApart(rig, [0, 0, 0], arrowStart(rig, 'test')!)).toBeCloseTo(0, 6)
  })

  it('reads a drag as before: the same pointer path along its line gives the same values with a gap or without', async () => {
    const valuesFor = async (gapPx: number) => {
      vi.clearAllMocks()
      await open({ gapPx })
      await rig.frame()
      // 6 m out lies on both grab boxes at this zoom: the plain one runs from the foot, the gapped one from 4.3 m.
      await rig.send('Down', [6, 0, 0], 1)
      for (const x of [7.8, 10.83]) await rig.send('Move', [x, 0, 0], 1)
      await rig.send('Up', [10.83, 0, 0])
      window.dispatchEvent(Object.assign(new Event('pointerup'), { button: 0 }))
      return { drags: [...onDrag.mock.calls], ends: [...onEnd.mock.calls] }
    }
    const plain = await valuesFor(0)
    await rig.unmount()
    const gapped = await valuesFor(14)
    // 4.83 m from the press: 1 + 4.83 = 5.83, snapped to 5.85.
    expect(plain).toEqual({ drags: [[2.8], [5.85]], ends: [[5.85]] })
    expect(gapped).toEqual(plain)
  })

  it('keeps a gapped handle drawn over the house: each part sorts in the handle\'s group order', async () => {
    await open({ gapPx: 14 })
    // three.js sorts a mesh by the render order of the nearest group above it, so every such group must be the handle's.
    for (const mesh of rig.find(isMesh).filter((one) => one.renderOrder >= 10)) {
      let group = mesh.parent
      while (group && !(group as Group).isGroup) group = group.parent
      expect(group?.renderOrder).toBe(10)
    }
  })
})

/** The area of the smallest convex shape round the points (Andrew's monotone chain, then the shoelace). */
function hullArea(points: [number, number][]): number {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (list: [number, number][]) => {
    const chain: [number, number][] = []
    for (const p of list) {
      while (chain.length >= 2 && cross(chain[chain.length - 2], chain[chain.length - 1], p) <= 0) chain.pop()
      chain.push(p)
    }
    return chain.slice(0, -1)
  }
  const hull = [...half(sorted), ...half(sorted.reverse())]
  return Math.abs(hull.reduce((sum, p, i) => sum + p[0] * hull[(i + 1) % hull.length][1] - hull[(i + 1) % hull.length][0] * p[1], 0)) / 2
}
