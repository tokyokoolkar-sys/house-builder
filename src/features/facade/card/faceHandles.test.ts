import { describe, expect, it } from 'vitest'
import type { FacadeDriver, FacadePattern } from '../../../core/types'
import { faceFrame, faceToWorld, worldToFace } from './faceFrame'
import { curvePoints, handleSpecs, placedDriver } from './faceHandles'
import { presetNamed } from './presets'

const wall = { a: { x: 1, z: 2 }, b: { x: 1, z: 6 }, thickness: 0.2 }

const stack = (): FacadePattern => {
  const preset = presetNamed('Stack')
  if (!preset || !('make' in preset)) throw new Error('Stack')
  return preset.make().pattern!
}

describe("a face's frame (face metres from the wall's start and bottom)", () => {
  it("starts at the wall's start node on the face, and runs along a → b", () => {
    // a → b runs +z; its left normal (dz, -dx) points +x.
    const left = faceFrame(wall, 'left', 0.5)!
    expect(left.origin).toEqual([1.1, 0.5, 2])
    expect(left.out).toEqual([1, 0])
    expect(faceToWorld(left, 4, 3)).toEqual([1.1, 3.5, 6])
    const right = faceFrame(wall, 'right', 0.5)!
    expect(right.origin).toEqual([0.9, 0.5, 2])
    expect(right.out).toEqual([-1, 0])
  })

  it('takes a world point back to the face, whatever its distance out', () => {
    const frame = faceFrame({ a: { x: 0, z: 0 }, b: { x: 3, z: 4 } }, 'right', 2.7)!
    const p = worldToFace(frame, faceToWorld(frame, 1.25, 0.8, 0.3))
    expect(p.x).toBeCloseTo(1.25, 9)
    expect(p.y).toBeCloseTo(0.8, 9)
  })

  it('a wall of no length has none', () => {
    expect(faceFrame({ a: { x: 1, z: 1 }, b: { x: 1, z: 1 } }, 'left', 0)).toBeNull()
  })
})

describe('the face handles (SPEC v36 rule 11)', () => {
  const pattern = (): FacadePattern => ({
    ...stack(),
    band: { x0: 0.5, x1: 3.5, y0: 1, y1: 2 },
    rules: [
      { property: 'push', driver: { kind: 'point', x: 1, y: 1.5, radius: 1 }, min: 0, max: 0.05, ease: 'linear' },
      { property: 'turn', driver: { kind: 'curve', points: [{ x: 0, z: 0 }, { x: 2, z: 2 }], radius: 0.5 }, min: 0, max: 10, ease: 'linear' },
      { property: 'size', driver: { kind: 'height' }, min: 1, max: 1.2, ease: 'linear' },
    ],
  })

  it('shows each point, curve vertex and band edge', () => {
    const specs = handleSpecs(pattern())
    expect(specs.map((s) => [s.name, s.x, s.y])).toEqual([
      ['point:0', 1, 1.5],
      ['curve:1:0', 0, 0],
      ['curve:1:1', 2, 2],
      ['band:x0', 0.5, 1.5],
      ['band:x1', 3.5, 1.5],
      ['band:y0', 2, 1],
      ['band:y1', 2, 2],
    ])
  })

  it('a drag moves only its own point, vertex or edge', () => {
    const p = pattern()
    const [point, , vertex, x0, , y0] = handleSpecs(p)
    expect(point.drag({ x: 2.5, y: 0.4 })(p).rules[0].driver).toEqual({ kind: 'point', x: 2.5, y: 0.4, radius: 1 })
    expect(vertex.drag({ x: 3, y: 1 })(p).rules[1].driver).toEqual({ kind: 'curve', points: [{ x: 0, z: 0 }, { x: 3, z: 1 }], radius: 0.5 })
    expect(x0.drag({ x: 1.2, y: 9 })(p).band).toEqual({ x0: 1.2, x1: 3.5, y0: 1, y1: 2 })
    expect(y0.drag({ x: 9, y: 0.25 })(p).band).toEqual({ x0: 0.5, x1: 3.5, y0: 0.25, y1: 2 })
  })

  it('a click places a point; a curve needs two points, and a double click\'s repeat is one', () => {
    const point: FacadeDriver = { kind: 'point', x: 0, y: 0, radius: 1 }
    expect(placedDriver(point, 'point', { x: 1.5, y: 2 }, [])).toEqual({ kind: 'point', x: 1.5, y: 2, radius: 1 })
    const curve: FacadeDriver = { kind: 'curve', points: [{ x: 0, z: 0 }, { x: 1, z: 0 }], radius: 0.5 }
    const clicks = [{ x: 0, z: 1 }, { x: 2, z: 1 }, { x: 2, z: 1 }, { x: 2.005, z: 1 }]
    expect(curvePoints(clicks)).toEqual([{ x: 0, z: 1 }, { x: 2, z: 1 }])
    expect(placedDriver(curve, 'curve', null, clicks)).toEqual({ kind: 'curve', points: [{ x: 0, z: 1 }, { x: 2, z: 1 }], radius: 0.5 })
    expect(placedDriver(curve, 'curve', null, [{ x: 1, z: 1 }, { x: 1, z: 1 }])).toBeNull()
    expect(placedDriver(curve, 'point', { x: 1, y: 1 }, [])).toBeNull()
  })
})
