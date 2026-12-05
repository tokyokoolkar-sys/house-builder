import { describe, expect, it } from 'vitest'
import { WALL_HEIGHT, WALL_THICKNESS } from '../../core/constants'
import type { Vec2 } from '../../core/types'
import { gableFrame } from './geometry'
import { gableLift, gableRoofGeometry, SLOPE_THICKNESS } from './roofGeometry'

const rectangle: Vec2[] = [
  { x: 0, z: 0 },
  { x: 4, z: 0 },
  { x: 4, z: 3 },
  { x: 0, z: 3 },
]

/** The slope's underside, `w` metres horizontally from the ridge, for a gable built on `pitchDeg`. */
function undersideAt(pitchDeg: number, w: number): number {
  const frame = gableFrame(rectangle, pitchDeg, true, 3)
  const top = frame.ridgeHeight + gableLift(pitchDeg)
  const tan = Math.tan((pitchDeg * Math.PI) / 180)
  const cos = Math.cos((pitchDeg * Math.PI) / 180)
  return top - w * tan - SLOPE_THICKNESS / cos
}

describe('gable clearance over the walls', () => {
  // The walls are centred on the node line, so their outer top edge is half a wall out.
  const outerEdge = 1.5 + WALL_THICKNESS / 2

  for (const pitch of [15, 60]) {
    it(`keeps the underside above the outer wall top edge at ${pitch} degrees`, () => {
      expect(undersideAt(pitch, outerEdge)).toBeGreaterThanOrEqual(WALL_HEIGHT - 1e-9)
    })
  }

  it('lifts the mesh so its peak is the lifted ridge', () => {
    const geometry = gableRoofGeometry(rectangle, 60, true)
    geometry.computeBoundingBox()
    expect(geometry.boundingBox!.max.y).toBeCloseTo(gableFrame(rectangle, 60, true, 3).ridgeHeight + gableLift(60), 5)
  })
})
