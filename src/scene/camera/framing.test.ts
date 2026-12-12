// Review fixes (v14): Elevation frames everything that is drawn, every level's line and label, and stays sane on a
// narrow screen.
import { OrthographicCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { stairFootprint } from '../../core/stairs'
import type { FreeShape, HouseDoc } from '../../core/types'
import { stairRise } from '../../core/levels'
import { docWith } from '../../features/walls/testDocs'
import { elevationFrame, elevationMarks, houseBox, MARK_LABEL_HEIGHT_PX, MARK_LABEL_PX, type HouseBox } from './framing'

const shape = (mode: FreeShape['mode']): FreeShape => ({
  id: 'sh-' + mode,
  levelId: 'ground',
  kind: 'box',
  mode,
  at: { x: 10, z: -9 },
  lift: 2,
  size: { x: 2, y: 4, z: 2 },
  rotation: { yaw: 0, pitch: 0, roll: 0 },
  finish: { kind: 'plaster', color: 'chalk' },
})

const room = (): HouseDoc => docWith({ w1: [-2, -2, 2, -2], w2: [2, -2, 2, 2], w3: [2, 2, -2, 2], w4: [-2, 2, -2, -2] })

/** A camera standing as the frame says, on a screen of this many pixels. */
function cameraFor(box: HouseBox, side: 0 | 1 | 2 | 3, width: number, height: number): OrthographicCamera {
  const frame = elevationFrame(box, side, width / height, width)
  const camera = new OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, 0.1, 400)
  camera.position.copy(frame.position)
  camera.lookAt(frame.target)
  camera.zoom = width / frame.width
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  return camera
}

const pixels = (point: Vector3, camera: OrthographicCamera, width: number, height: number) => {
  const seen = point.clone().project(camera)
  return { x: ((seen.x + 1) / 2) * width, y: ((1 - seen.y) / 2) * height }
}

describe('houseBox', () => {
  it.each(['solid', 'cut'] as const)('takes in a %s free shape', (mode) => {
    const doc = room()
    doc.shapes['sh-' + mode] = shape(mode)
    const box = houseBox(doc)
    expect(box.max.x).toBeCloseTo(11)
    expect(box.min.z).toBeCloseTo(-10)
    expect(box.top).toBeCloseTo(6)
  })

  it("takes in a stair's whole footprint, not only its foot", () => {
    const doc = room()
    doc.levels.push({ id: 'l1', height: 3 })
    doc.stairs.s = { id: 's', levelId: 'ground', at: { x: 0, z: 0 }, dir: 0, width: 1, finish: { kind: 'wood', color: '#b98a5e' } } as HouseDoc['stairs'][string]
    const far = Math.max(...stairFootprint(doc.stairs.s, stairRise(doc, doc.stairs.s)).map((p) => p.x))
    expect(far).toBeGreaterThan(2)
    expect(houseBox(doc).max.x).toBeCloseTo(far)
  })

  it("reaches up to an empty upper level's floor", () => {
    const doc = room()
    doc.levels.push({ id: 'l1', height: 3 }, { id: 'l2', height: 3 })
    expect(houseBox(doc).top).toBeGreaterThanOrEqual(6.4)
  })
})

describe('elevationFrame', () => {
  it.each([
    [917, 1296],
    [1600, 900],
    [300, 900],
  ])("keeps every level's line and label on a %i x %i screen, empty levels too", (width, height) => {
    const doc = room()
    doc.levels.push({ id: 'l1', height: 3 }, { id: 'l2', height: 3 }, { id: 'l3', height: 3 })
    const box = houseBox(doc)
    for (const side of [0, 1, 2, 3] as const) {
      const camera = cameraFor(box, side, width, height)
      for (const level of elevationMarks(doc, box, side).levels) {
        const at = pixels(level.labelAt, camera, width, height)
        // The label stands right-aligned at labelAt, above its line.
        expect(at.x - MARK_LABEL_PX).toBeGreaterThanOrEqual(0)
        expect(at.y - MARK_LABEL_HEIGHT_PX).toBeGreaterThanOrEqual(0)
        expect(pixels(level.from, camera, width, height).x).toBeGreaterThanOrEqual(0)
      }
    }
  })

  it('falls back to the plain margin on a screen too narrow for the labels', () => {
    const box = houseBox(room())
    for (const width of [60, 112, 140]) {
      const frame = elevationFrame(box, 0, width / 400, width)
      expect(Number.isFinite(frame.width)).toBe(true)
      expect(frame.width).toBeGreaterThan(0)
      // At most what the height needs, or the house plus 10% each side.
      const plain = Math.max(4 * 1.2, ((box.top * 1.1) / 0.92) * (width / 400))
      expect(frame.width).toBeLessThanOrEqual(plain + 1e-9)
    }
  })

  it("frames an empty house round the lot's middle", () => {
    const box = houseBox(emptyDoc())
    expect(box.min).toEqual({ x: -4, z: -4 })
    expect(box.max).toEqual({ x: 4, z: 4 })
  })
})
