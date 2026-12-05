import type { BufferGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import { ROOF_OVERHANG, WALL_HEIGHT, WALL_THICKNESS } from '../../core/constants'
import type { Vec2 } from '../../core/types'
import { gableFrame } from './geometry'
import { flatRoofGeometry, FLAT_THICKNESS, gableLift, gableRoofGeometry, SLOPE_THICKNESS } from './roofGeometry'

const at = (x: number, z: number): Vec2 => ({ x, z })
const rectangle = [at(0, 0), at(4, 0), at(4, 3), at(0, 3)]

// Vertices are Float32, so compare to 1e-5 m rather than the 1e-9 the maths reaches.
function extent(geometry: BufferGeometry, axis: 'x' | 'y' | 'z') {
  geometry.computeBoundingBox()
  const box = geometry.boundingBox!
  return { min: box.min[axis], max: box.max[axis] }
}

describe('flatRoofGeometry', () => {
  it('sits on the wall tops and is one slab thick', () => {
    const y = extent(flatRoofGeometry(rectangle), 'y')
    expect(y.min).toBeCloseTo(WALL_HEIGHT, 5)
    expect(y.max).toBeCloseTo(WALL_HEIGHT + FLAT_THICKNESS, 5)
  })

  it('reaches the overhang beyond every wall', () => {
    const geometry = flatRoofGeometry(rectangle)
    const x = extent(geometry, 'x')
    const z = extent(geometry, 'z')
    expect(x.min).toBeCloseTo(-(ROOF_OVERHANG + WALL_THICKNESS / 2), 5)
    expect(x.max).toBeCloseTo(4 + ROOF_OVERHANG + WALL_THICKNESS / 2, 5)
    expect(z.min).toBeCloseTo(-(ROOF_OVERHANG + WALL_THICKNESS / 2), 5)
    expect(z.max).toBeCloseTo(3 + ROOF_OVERHANG + WALL_THICKNESS / 2, 5)
  })

  it('splits the top and bottom from the trim into two groups', () => {
    expect(flatRoofGeometry(rectangle).groups).toHaveLength(2)
  })
})

describe('gableRoofGeometry', () => {
  const pitch = 35
  const frame = gableFrame(rectangle, pitch, true, 3)

  it('peaks at the ridge height and dips below the wall tops at the eaves', () => {
    const y = extent(gableRoofGeometry(rectangle, pitch, true), 'y')
    expect(y.max).toBeCloseTo(frame.ridgeHeight + gableLift(pitch), 5)
    expect(y.min).toBeLessThan(WALL_HEIGHT)
    expect(y.min).toBeGreaterThan(WALL_HEIGHT - 0.5)
  })

  it('runs the ridge past both gable ends by the overhang', () => {
    const x = extent(gableRoofGeometry(rectangle, pitch, true), 'x')
    expect(x.min).toBeCloseTo(-(ROOF_OVERHANG + WALL_THICKNESS / 2), 5)
    expect(x.max).toBeCloseTo(4 + ROOF_OVERHANG + WALL_THICKNESS / 2, 5)
  })

  it('has slope faces and chalk gable ends as separate groups', () => {
    expect(gableRoofGeometry(rectangle, pitch, true).groups.map((g) => g.materialIndex)).toEqual([0, 1])
  })

  it('builds each gable end as a wall-thick block flush with the walls below it', () => {
    const geometry = gableRoofGeometry(rectangle, pitch, true)
    const positions = geometry.getAttribute('position')
    const ends = geometry.groups.find((g) => g.materialIndex === 1)!
    const xs: number[] = []
    const ys: number[] = []
    const zs: number[] = []
    for (let i = ends.start; i < ends.start + ends.count; i++) {
      xs.push(positions.getX(i))
      ys.push(positions.getY(i))
      zs.push(positions.getZ(i))
    }
    const half = WALL_THICKNESS / 2
    // The ridge runs along x, so the ends stand at x = 0 and x = 4, each a wall thick.
    expect(new Set(xs.map((x) => x.toFixed(4)))).toEqual(new Set([-half, half, 4 - half, 4 + half].map((x) => x.toFixed(4))))
    expect(Math.min(...zs)).toBeCloseTo(-half, 5)
    expect(Math.max(...zs)).toBeCloseTo(3 + half, 5)
    expect(Math.min(...ys)).toBeCloseTo(WALL_HEIGHT, 5)
    // The top meets the slope's underside at the ridge, leaving no gap and no overlap.
    const cos = Math.cos((pitch * Math.PI) / 180)
    expect(Math.max(...ys)).toBeCloseTo(frame.ridgeHeight + gableLift(pitch) - SLOPE_THICKNESS / cos, 5)
  })

  it('turns the slope tops up and the slope undersides down', () => {
    const geometry = gableRoofGeometry(rectangle, pitch, true)
    const normals = geometry.getAttribute('normal')
    const slopes = geometry.groups.find((g) => g.materialIndex === 0)!
    let up = 0
    let down = 0
    for (let i = slopes.start; i < slopes.start + slopes.count; i += 3) {
      // Flat shading: one normal per triangle, so its first corner speaks for it.
      // A 35 degree slope's top has y = cos 35 (about 0.82); its ridge and eave faces reach at most sin 35 (about 0.57).
      if (normals.getY(i) > 0.8) up++
      if (normals.getY(i) < -0.8) down++
    }
    // Two slopes, each with a top of two triangles, and the same again for undersides.
    expect(up).toBe(4)
    expect(down).toBe(4)
  })
})

describe('overhang from the outer wall face', () => {
  it('an overhang of 0 is flush: the roof edge sits half a wall thickness out from the outline', () => {
    const x = extent(flatRoofGeometry(rectangle, { overhang: 0 }), 'x')
    expect(x.min).toBeCloseTo(-WALL_THICKNESS / 2, 5)
    expect(x.max).toBeCloseTo(4 + WALL_THICKNESS / 2, 5)
  })
})
