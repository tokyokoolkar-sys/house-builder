import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { hasLevelAbove, levelTop } from '../../core/levels'
import type { HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { edgeSupports } from './edgeSupports'
import { drawnStyle, roofGeometry } from './roofGeometry'
import { roofSurfaceAt } from './surface'

const at = (x: number, z: number): Vec2 => ({ x, z })
const rectangle = [at(0, 0), at(4, 0), at(4, 3), at(0, 3)]

/** A roof on the ground, with the fields every roof has; `patch` changes what a test is about. */
function roofOf(nodes: Vec2[], patch: Partial<RoofShape>): RoofShape {
  return {
    id: 'r1',
    levelId: 'ground',
    nodes,
    bulges: nodes.map(() => 0),
    style: 'flat',
    pitchDeg: 35,
    pitchDegB: 35,
    ridgeAlongFirstEdge: true,
    overhangs: nodes.map(() => 0.3),
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: { kind: 'shingle', color: 'sage' },
    ends: { kind: 'plaster', color: 'chalk' },
    ...patch,
  }
}

/** A seeded run of points over the box, so a failure is the same every time. */
function pointsIn(nodes: Vec2[], count: number): Vec2[] {
  const xs = nodes.map((p) => p.x)
  const zs = nodes.map((p) => p.z)
  const [x0, x1, z0, z1] = [Math.min(...xs) - 1.2, Math.max(...xs) + 1.2, Math.min(...zs) - 1.2, Math.max(...zs) + 1.2]
  let seed = 7
  const next = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  return Array.from({ length: count }, () => at(x0 + (x1 - x0) * next(), z0 + (z1 - z0) * next()))
}

/**
 * Compares roofSurfaceAt with the roof as RoofMeshes builds it: a ray straight down from above each point must meet
 * the roof's top first and its underside last, within 1 mm; where the ray meets nothing, the surface is null.
 */
function expectMatchesMesh(doc: HouseDoc, roof: RoofShape, extra: Vec2[] = []) {
  const geometry = roofGeometry(roof, levelTop(doc, roof.levelId), hasLevelAbove(doc, roof.levelId), edgeSupports(doc, roof))
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide }))
  const ray = new Raycaster()
  let inside = 0
  let outside = 0
  for (const p of [...pointsIn(roof.nodes, 20), ...extra]) {
    ray.set(new Vector3(p.x, 50, p.z), new Vector3(0, -1, 0))
    const heights = ray.intersectObject(mesh, false).map((hit) => hit.point.y)
    const surface = roofSurfaceAt(doc, roof, p)
    if (surface === null) {
      expect(heights).toEqual([])
      outside += 1
      continue
    }
    inside += 1
    expect(heights.length).toBeGreaterThanOrEqual(2)
    expect(Math.abs(heights[0] - surface.top)).toBeLessThan(0.001)
    expect(Math.abs(heights[heights.length - 1] - surface.under)).toBeLessThan(0.001)
  }
  expect(inside).toBeGreaterThan(0)
  expect(outside).toBeGreaterThan(0)
}

describe('roofSurfaceAt', () => {
  const ground = () => emptyDoc()

  it('matches a flat roof on its base and thickness', () => {
    const doc = ground()
    const roof = roofOf(rectangle, { style: 'flat', baseOffset: 0.2, slabThickness: 0.3 })
    expectMatchesMesh(doc, roof)
    expect(roofSurfaceAt(doc, roof, at(2, 1.5))).toEqual({ top: 3 + 0.2 + 0.3, under: 3 + 0.2 })
  })

  it('matches a flat roof with a level above it, which hangs over its edge', () => {
    const doc = ground()
    doc.levels.push({ id: 'upper', height: 2.7 })
    expectMatchesMesh(doc, roofOf(rectangle, { style: 'flat' }))
  })

  it('matches a flat roof with a curved edge', () => {
    expectMatchesMesh(ground(), roofOf(rectangle, { style: 'flat', bulges: [0.5, 0, 0, 0] }))
  })

  it('matches a gable across its ridge and under its eaves, where the two slopes overlap', () => {
    // The ridge sits near x = 2.93 and the eaves near x = -0.3 and 4.3 (see gableFrame): the slabs overlap there.
    const ridgeAndEaves = [2.8, 2.86, 2.9, 2.93, 2.95, 2.98, 3.02, 3.06].map((x) => at(x, 1.5))
    const eaves = [-0.34, -0.31, -0.28, 4.26, 4.29, 4.32, 4.36].map((x) => at(x, 1.5))
    const roof = roofOf(rectangle, { style: 'gable', ridgeAlongFirstEdge: false, pitchDeg: 50, pitchDegB: 25 })
    expectMatchesMesh(ground(), roof, [...ridgeAndEaves, ...eaves])
  })

  it.each([
    ['ridge along the first edge, equal pitches', true, 35, 35],
    ['ridge along the second edge, equal pitches', false, 35, 35],
    ['ridge along the first edge, unequal pitches', true, 25, 50],
    ['ridge along the second edge, unequal pitches', false, 50, 25],
  ])('matches a gable, %s', (_name, ridgeAlongFirstEdge, pitchDeg, pitchDegB) => {
    const roof = roofOf(rectangle, { style: 'gable', ridgeAlongFirstEdge, pitchDeg, pitchDegB })
    expect(drawnStyle(roof)).toBe('gable')
    expectMatchesMesh(ground(), roof)
  })

  it('matches a cone', () => {
    const roof = roofOf([at(-2, 0), at(2, 0)], { style: 'cone', bulges: [2, 2], overhangs: [0.3, 0.3], pitchDeg: 30, pitchDegB: 30 })
    expect(drawnStyle(roof)).toBe('cone')
    expectMatchesMesh(ground(), roof)
  })

  it.each([0, 1, 2, 3])('matches a shed whose high side is edge %i', (highEdge) => {
    const roof = roofOf(rectangle, { style: 'shed', highEdge, pitchDeg: 20, overhangs: [0.3, 0.1, 0.5, 0.2] })
    expect(drawnStyle(roof)).toBe('shed')
    expectMatchesMesh(ground(), roof)
  })

  it.each([
    ['ridge along the first edge, equal pitches', true, 20, 20],
    ['ridge along the second edge, unequal pitches', false, 15, 30],
  ])('matches a butterfly, %s', (_name, ridgeAlongFirstEdge, pitchDeg, pitchDegB) => {
    const roof = roofOf(rectangle, { style: 'butterfly', ridgeAlongFirstEdge, pitchDeg, pitchDegB })
    expect(drawnStyle(roof)).toBe('butterfly')
    // Across the valley, where the two slopes meet.
    const valley = [1.9, 1.98, 2.02, 2.1].map((x) => at(x, 1.5))
    expectMatchesMesh(ground(), roof, ridgeAlongFirstEdge ? valley.map(({ x, z }) => at(2, z - 1.5 + x - 0.5)) : valley)
  })

  it.each([
    ['rectangle', rectangle, [0.3, 0.3, 0.3, 0.3]],
    ['rectangle with uneven overhangs', rectangle, [0.1, 0.5, 0.3, 0]],
    ['L', [at(0, 0), at(6, 0), at(6, 2), at(2, 2), at(2, 6), at(0, 6)], [0.3, 0.3, 0.3, 0.3, 0.3, 0.3]],
    ['pentagon', [at(0, 0), at(5, -0.5), at(6.5, 2.5), at(3, 5), at(-0.8, 3)], [0.2, 0.4, 0.3, 0.3, 0.1]],
  ])('matches a hip roof on a %s', (_name, nodes, overhangs) => {
    const roof = roofOf(nodes, { style: 'hip', pitchDeg: 30, overhangs })
    expect(drawnStyle(roof)).toBe('hip')
    expectMatchesMesh(ground(), roof)
  })

  it('reads a hip roof on a level above with its base offset', () => {
    const doc = ground()
    doc.levels.push({ id: 'upper', height: 2.7 })
    const roof = roofOf(rectangle, { style: 'hip', levelId: 'upper', baseOffset: 0.4 })
    expectMatchesMesh(doc, roof)
  })
})
