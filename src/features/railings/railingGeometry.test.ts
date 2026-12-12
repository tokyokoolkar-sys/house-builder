import { describe, expect, it } from 'vitest'
import { GLASS_RAIL_THICKNESS, PARAPET_THICKNESS, RAILING_POST_GAP } from '../../core/constants'
import {
  barCount,
  MIN_BLOCKER_THICKNESS,
  POST_MAX_GAP,
  POST_SIZE,
  postStations,
  railingBoxes,
  railingWalls,
  railingThickness,
} from './railingGeometry'

const run = (length: number, kind: 'bars' | 'glass' | 'solid' = 'bars', height = 1) => ({
  nodes: [{ x: 0, z: 0 }, { x: length, z: 0 }],
  kind,
  height,
})

describe('postStations', () => {
  it('puts a post at each end and at most POST_MAX_GAP apart', () => {
    const stations = postStations(2.5)
    expect(stations[0]).toBe(0)
    expect(stations.at(-1)).toBeCloseTo(2.5)
    for (let i = 1; i < stations.length; i++) expect(stations[i] - stations[i - 1]).toBeLessThanOrEqual(POST_MAX_GAP + 1e-9)
  })

  it('takes one bay for a short run', () => {
    expect(postStations(0.4)).toEqual([0, 0.4])
  })
})

describe('barCount', () => {
  it('keeps the clear gap between vertical bars at least RAILING_POST_GAP', () => {
    const bay = 1
    const bars = barCount(bay)
    expect(bars).toBeGreaterThan(0)
    const spacing = (bay - POST_SIZE) / (bars + 1)
    expect(spacing - 0.012).toBeGreaterThanOrEqual(RAILING_POST_GAP - 1e-6)
  })

  it('has no bars in a bay too narrow for one', () => {
    expect(barCount(0.1)).toBe(0)
  })
})

describe('railingBoxes', () => {
  it('draws bars as steel only, with posts and a top rail', () => {
    const boxes = railingBoxes(run(2))
    expect(boxes.every((b) => b.part === 'steel')).toBe(true)
    const posts = boxes.filter((b) => Math.abs(b.thickness - POST_SIZE) < 1e-9 && b.height > 0.9)
    expect(posts.length).toBe(postStations(2).length)
    expect(boxes.some((b) => b.length > 1.9 && Math.abs(b.y - 0.98) < 1e-6)).toBe(true)
  })

  it('draws glass as a clear panel between posts, and nothing else of glass', () => {
    const boxes = railingBoxes(run(2, 'glass'))
    const glass = boxes.filter((b) => b.part === 'glass')
    expect(glass.length).toBe(postStations(2).length - 1)
    expect(glass.every((b) => b.thickness === GLASS_RAIL_THICKNESS)).toBe(true)
  })

  it('draws a solid railing as one body, PARAPET_THICKNESS thick, with no posts', () => {
    const boxes = railingBoxes(run(3, 'solid', 0.8))
    expect(boxes).toHaveLength(1)
    expect(boxes[0]).toMatchObject({ part: 'body', thickness: PARAPET_THICKNESS, height: 0.8, length: 3 })
  })

  it('centres the first run on its middle and turns it along the run', () => {
    const [box] = railingBoxes(run(4, 'solid'))
    expect(box.x).toBeCloseTo(2)
    expect(box.z).toBeCloseTo(0)
    expect(box.yaw).toBeCloseTo(0)
  })

  it('stands the boxes on its own base: y is metres above it', () => {
    const boxes = railingBoxes(run(1, 'bars', 1.2))
    expect(Math.max(...boxes.map((b) => b.y + b.height / 2))).toBeCloseTo(1.2)
  })
})

describe('railingWalls', () => {
  it('blocks the walker with at least MIN_BLOCKER_THICKNESS, and the solid kind its own', () => {
    const bars = railingWalls(run(2).nodes, 'bars')
    const solid = railingWalls(run(2).nodes, 'solid')
    const width = (outline: { x: number; z: number }[]) => Math.abs(outline[0].z - outline[3].z)
    expect(width(bars[0])).toBeCloseTo(Math.max(POST_SIZE, MIN_BLOCKER_THICKNESS))
    expect(width(solid[0])).toBeCloseTo(PARAPET_THICKNESS)
    expect(railingThickness('glass')).toBe(MIN_BLOCKER_THICKNESS)
  })

  it('makes one rectangle per segment', () => {
    expect(railingWalls([{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 }], 'glass')).toHaveLength(2)
  })
})
