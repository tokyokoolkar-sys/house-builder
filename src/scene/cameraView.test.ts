import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import type { StreetContext } from '../core/types'
import { easeInOut, FAR, maxDistance, mixViews, readView, START_POSITION, START_VIEW, streetFar, TOP_POLAR, type CameraView } from './cameraView'
import { viewExtent } from './viewExtent'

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

describe('streetFar', () => {
  const street: StreetContext = { streets: ['top', 'left'], seed: 7, wind: 0 }
  const at = (size: number, withContext: boolean) => ({
    lot: { w: size, d: size },
    site: { latitude: 0, north: 0, ...(withContext ? { context: street } : {}) },
  })
  const diagonal = (doc: ReturnType<typeof at>) => {
    const box = viewExtent(doc)
    return Math.hypot(box.maxX - box.minX, box.maxZ - box.minZ)
  }

  it('is the far plane it always was without a street', () => {
    expect(FAR).toBe(250)
    for (const size of [10, 24, 60]) expect(streetFar(at(size, false))).toBe(250)
  })

  it("reaches the extent's far corner from the farthest orbit in a street", () => {
    const doc = at(24, true)
    expect(streetFar(doc)).toBeCloseTo(maxDistance(doc) + diagonal(doc) + 20)
    expect(streetFar(doc)).toBeGreaterThan(250)
  })

  it('is about 370 m on the largest street', () => {
    const doc = at(60, true)
    expect(streetFar(doc)).toBeCloseTo(maxDistance(doc) + diagonal(doc) + 20)
    expect(streetFar(doc)).toBeCloseTo(180 + 120 * Math.SQRT2 + 20, 6)
    expect(Math.abs(streetFar(doc) - 370)).toBeLessThan(1)
  })
})
