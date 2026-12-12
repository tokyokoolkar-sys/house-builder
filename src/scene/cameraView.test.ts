import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { easeInOut, mixViews, readView, START_POSITION, START_VIEW, TOP_POLAR, type CameraView } from './cameraView'

const home: CameraView = { radius: 30, polar: 1, azimuth: 0.4, target: new Vector3(2, 0, -1) }

describe('readView', () => {
  it('reads where the camera is round the point it orbits', () => {
    const position = new Vector3().setFromSphericalCoords(home.radius, home.polar, home.azimuth).add(home.target)
    const view = readView(position, home.target)
    expect(view.radius).toBeCloseTo(home.radius)
    expect(view.polar).toBeCloseTo(home.polar)
    expect(view.azimuth).toBeCloseTo(home.azimuth)
    expect(view.target.distanceTo(home.target)).toBeLessThan(1e-9)
  })

  it('opens on the start position round the lot centre', () => {
    expect(START_VIEW.radius).toBeCloseTo(START_POSITION.length())
    expect(START_VIEW.target.length()).toBe(0)
  })
})

describe('mixViews', () => {
  it('runs from one view to the other', () => {
    const top = { ...home, polar: TOP_POLAR, target: new Vector3(0, 3, 0) }
    expect(mixViews(home, top, 0).polar).toBeCloseTo(home.polar)
    expect(mixViews(home, top, 1).polar).toBeCloseTo(TOP_POLAR)
    expect(mixViews(home, top, 0.5).target.y).toBeCloseTo(1.5)
  })

  it('turns the short way round', () => {
    const from = { ...home, azimuth: 3 }
    const to = { ...home, azimuth: -3 }
    expect(mixViews(from, to, 0.5).azimuth).toBeCloseTo(Math.PI)
  })

  it('eases in and out between 0 and 1', () => {
    expect(easeInOut(0)).toBe(0)
    expect(easeInOut(0.5)).toBeCloseTo(0.5)
    expect(easeInOut(1)).toBe(1)
  })
})
