import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { OrthographicCamera, Vector3, type Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useHouse } from '../../core/store'
import { useUI, type ElevationSide } from '../../core/ui'
import { referenceHouses } from '../../dev/referenceHouses'
import { chooseCameraMode, stepElevationSide } from '../../features/view/cameraMode'
import { ElevationArrows } from '../../hud/ElevationArrows'
import { CameraRig } from '../CameraRig'
import { ELEVATION_FROM, ELEVATION_GROUND, elevationFrame, elevationMarks, houseBox, MARK_LABEL_PX, markLabel } from './framing'
import { resetOrbitMemory } from './orthoRig'
import { controlsOf, mountRig, WIDTH, type RigRoot } from './rigHarness'

let rig: RigRoot
const cottage = referenceHouses().cottage

beforeEach(async () => {
  useHouse.getState().load(cottage)
  useUI.setState({ activeLevelId: 'ground', cameraMode: 'orbit', elevationSide: 0, viewing: null, cutaway: 'up', tool: 'select' })
  resetOrbitMemory()
  rig = await mountRig(<CameraRig />)
  await rig.run(0.1)
})
afterEach(async () => {
  await rig.unmount()
  useUI.setState({ viewing: null, cameraMode: 'orbit' })
})

const elevation = () => act(async () => chooseCameraMode('elevation'))
const side = (next: ElevationSide) => act(async () => useUI.getState().setElevationSide(next))

/** The 8 corners of the house's box, from the ground to its top. */
function corners(): Vector3[] {
  const { min, max, top } = houseBox(cottage)
  return [min.x, max.x].flatMap((x) => [0, top].flatMap((y) => [min.z, max.z].map((z) => new Vector3(x, y, z))))
}

describe('the elevation rig', () => {
  it.each([0, 1, 2, 3] as const)('looks level at the house from side %i', async (from) => {
    await elevation()
    await side(from)
    const camera = rig.state().camera
    expect(camera).toBeInstanceOf(OrthographicCamera)
    const forward = camera.getWorldDirection(new Vector3())
    const expected = ELEVATION_FROM[from]
    expect(forward.x).toBeCloseTo(-expected.x, 6)
    expect(forward.y).toBeCloseTo(0, 6)
    expect(forward.z).toBeCloseTo(-expected.z, 6)
  })

  it.each([0, 1, 2, 3] as const)('frames the whole cottage from side %i, the ground a little above the bottom', async (from) => {
    await elevation()
    await side(from)
    const { camera } = rig.state()
    camera.updateMatrixWorld()
    for (const corner of corners()) {
      const seen = corner.clone().project(camera)
      expect(Math.abs(seen.x)).toBeLessThan(1)
      expect(Math.abs(seen.y)).toBeLessThan(1)
    }
    const ground = new Vector3(0, 0, 0).project(camera)
    expect(ground.y).toBeCloseTo(-1 + 2 * ELEVATION_GROUND, 6)
  })

  it.each([0, 1, 2, 3] as const)('keeps every level label and line end on screen from side %i', async (from) => {
    await elevation()
    await side(from)
    const { camera } = rig.state()
    camera.updateMatrixWorld()
    const pixelX = (point: Vector3) => ((point.clone().project(camera).x + 1) / 2) * WIDTH
    for (const level of elevationMarks(cottage, houseBox(cottage), from).levels) {
      // The label is right-aligned at labelAt, so its left end is MARK_LABEL_PX further left.
      expect(pixelX(level.labelAt) - MARK_LABEL_PX).toBeGreaterThanOrEqual(0)
      expect(pixelX(level.from)).toBeGreaterThanOrEqual(0)
      expect(pixelX(level.to)).toBeLessThanOrEqual(WIDTH)
    }
  })

  it("shows the house whole: the top level's slice, roofs on", async () => {
    const doc = useHouse.getState().doc
    await act(async () => useUI.getState().setActiveLevel('ground'))
    await elevation()
    const { viewing, activeLevelId, cutaway } = useUI.getState()
    expect(viewing?.slice).toBe(doc.levels.at(-1)!.id)
    expect(viewing?.roofs).toBe(true)
    expect(activeLevelId).toBe(doc.levels.at(-1)!.id)
    expect(cutaway).toBe('up')
  })

  it('draws one line per level and the ground, only in Elevation', async () => {
    const marks = () => {
      const found: Object3D[] = []
      rig.state().scene.traverse((o) => {
        if (o.name === 'elevation-marks') found.push(o)
      })
      return found
    }
    expect(marks()).toEqual([])
    await elevation()
    const [group] = marks()
    // The ground's line, then one group (line and label) per level.
    expect(group.children).toHaveLength(1 + cottage.levels.length)
  })

  it('puts the orbit camera back on leaving', async () => {
    const orbitCamera = rig.state().camera
    const position = orbitCamera.position.clone()
    const target = controlsOf(rig.state()).target.clone()
    await elevation()
    await side(2)
    await act(async () => chooseCameraMode('orbit'))
    await rig.run(0.1)
    expect(rig.state().camera).toBe(orbitCamera)
    expect(orbitCamera.position.distanceTo(position)).toBeLessThan(1e-6)
    expect(controlsOf(rig.state()).target.distanceTo(target)).toBeLessThan(1e-6)
    expect(useUI.getState().viewing).toBeNull()
  })
})

describe('elevation marks', () => {
  it('label each level at its floor, the ground "G"', () => {
    const doc = structuredClone(cottage)
    doc.levels = [{ id: 'ground', height: 3 }, { id: 'l1', height: 3 }]
    const box = houseBox(doc)
    const { levels, ground } = elevationMarks(doc, box, 0)
    expect(levels.map((level) => level.label)).toEqual(['G', '+3.2'])
    expect(levels.map((level) => level.from.y)).toEqual([0, 3.2])
    // From the south the line runs west to east, 1 m past the house each side.
    expect(levels[0].from.x).toBeCloseTo(box.min.x - 1)
    expect(levels[0].to.x).toBeCloseTo(box.max.x + 1)
    expect(ground.from.y).toBe(0)
    expect(ground.to.x - ground.from.x).toBeGreaterThan(levels[0].to.x - levels[0].from.x)
  })

  it('run along the screen from each side, left end first', () => {
    const box = houseBox(cottage)
    // From the east (+x), the screen's left is +z.
    const { levels } = elevationMarks(cottage, box, 1)
    expect(levels[0].from.z).toBeCloseTo(box.max.z + 1)
    expect(levels[0].to.z).toBeCloseTo(box.min.z - 1)
  })

  it.each([
    [917, 1296],
    [1600, 900],
    [400, 800],
  ])('leave room for the labels on a %i x %i screen, for a small house and a wide one', (width, height) => {
    const small = { min: { x: -2, z: -2 }, max: { x: 2, z: 2 }, top: 6 }
    const wide = { min: { x: -15, z: -4 }, max: { x: 15, z: 4 }, top: 4 }
    for (const box of [small, wide, houseBox(cottage)]) {
      for (const from of [0, 1, 2, 3] as const) {
        const frame = elevationFrame(box, from, width / height, width)
        const camera = new OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, 0.1, 400)
        camera.position.copy(frame.position)
        camera.lookAt(frame.target)
        camera.zoom = width / frame.width
        camera.updateProjectionMatrix()
        camera.updateMatrixWorld()
        for (const level of elevationMarks(cottage, box, from).levels) {
          const x = ((level.labelAt.clone().project(camera).x + 1) / 2) * width
          expect(x - MARK_LABEL_PX).toBeGreaterThanOrEqual(0)
        }
      }
    }
  })

  it('write heights to one decimal', () => {
    expect(markLabel(0, 0)).toBe('G')
    expect(markLabel(2, 6.4)).toBe('+6.4')
    expect(markLabel(1, 1.5)).toBe('+1.5')
  })
})

describe('the elevation arrows', () => {
  const html = () => {
    const first = useUI.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, useUI.getState())
    const markup = renderToStaticMarkup(<ElevationArrows />)
    Object.assign(first, saved)
    return markup
  }

  it('show only in Elevation, left and right', () => {
    useUI.setState({ cameraMode: 'orbit' })
    expect(html()).toBe('')
    useUI.setState({ cameraMode: 'elevation' })
    const markup = html()
    expect([...markup.matchAll(/aria-label="([^"]*)"/g)].map(([, label]) => label)).toEqual(['Turn left', 'Turn right'])
    expect(markup).toContain('◀')
    expect(markup).toContain('▶')
  })

  it('step the side, wrapping', () => {
    useUI.setState({ elevationSide: 0 })
    stepElevationSide(-1)
    expect(useUI.getState().elevationSide).toBe(3)
    stepElevationSide(1)
    stepElevationSide(1)
    expect(useUI.getState().elevationSide).toBe(1)
  })
})
