// Dormers (SPEC v17 rule 12): the face under a point, where a dormer fits, its shape, the cut it makes and the walker.
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3, type BufferGeometry } from 'three'
import { beforeEach, describe, expect, it } from 'vitest'
import { WALL_HEIGHT } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { signedArea } from '../../core/geometry'
import { useHouse } from '../../core/store'
import type { Dormer, HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { meetings } from '../../scene/walk/meets'
import { overlaps } from '../../scene/walk/plan'
import { commitDormer, newDormer, withDormer } from './dormerEdit'
import { dormerFootprints, dormerParts, fittedDormer, fittedDormers, roofFaces, topOf } from './dormers'
import { commitRoof } from './edit'
import { roofGeometry } from './roofGeometry'
import { roofFaceAt, roofSurfaceAt } from './surface'

const at = (x: number, z: number): Vec2 => ({ x, z })
const roofOf = (style: RoofShape['style'], nodes: Vec2[], patch: Partial<RoofShape> = {}): RoofShape => ({
  id: 'r',
  levelId: 'ground',
  nodes,
  bulges: nodes.map(() => 0),
  style,
  pitchDeg: 45,
  pitchDegB: 45,
  ridgeAlongFirstEdge: true,
  overhangs: nodes.map(() => 0.3),
  baseOffset: 0,
  slabThickness: 0.2,
  slopes: { kind: 'shingle', color: 'sage' },
  ends: { kind: 'plaster', color: 'chalk' },
  ...patch,
})
/** 8 × 8 m: a gable's ridge runs along x at z = 4. */
const square = [at(0, 0), at(8, 0), at(8, 8), at(0, 8)]
const houseWith = (roof: RoofShape): HouseDoc => {
  const doc = emptyDoc()
  doc.roofs.r = roof
  return doc
}
const dormer = (id: string, x: number, z: number, patch: Partial<Dormer> = {}): Dormer => ({
  ...newDormer(emptyDoc(), roofOf('gable', square), at(x, z), id),
  ...patch,
})

describe('roofFaceAt (SPEC v17 rule 12)', () => {
  it('gives a gable’s slope under a point, falling away from the ridge', () => {
    const doc = houseWith(roofOf('gable', square))
    const south = roofFaceAt(doc, doc.roofs.r, at(3, 1))!
    const north = roofFaceAt(doc, doc.roofs.r, at(3, 7))!
    expect(south.downslope.z).toBeCloseTo(-1, 9)
    expect(north.downslope.z).toBeCloseTo(1, 9)
    expect(south.plane).not.toBe(north.plane)
    // Its plane is the roof's top there.
    expect(topOf(south, at(3, 1))).toBeCloseTo(roofSurfaceAt(doc, doc.roofs.r, at(3, 1))!.top, 6)
  })

  it('gives a hip’s face, one per edge', () => {
    const doc = houseWith(roofOf('hip', [at(0, 0), at(8, 0), at(8, 6), at(0, 6)]))
    expect(roofFaceAt(doc, doc.roofs.r, at(4, 0.5))!.downslope.z).toBeCloseTo(-1, 9)
    expect(roofFaceAt(doc, doc.roofs.r, at(0.5, 3))!.downslope.x).toBeCloseTo(-1, 9)
  })

  it('gives a mansard’s face as two planes, below and above the break', () => {
    const doc = houseWith(roofOf('mansard', [at(0, 0), at(8, 0), at(8, 6), at(0, 6)], { pitchDeg: 70, pitchDegB: 70, pitchDegUpper: 20, breakHeight: 1.8, overhangs: [0.1, 0.1, 0.1, 0.1] }))
    const below = roofFaceAt(doc, doc.roofs.r, at(4, 0.3))!
    const above = roofFaceAt(doc, doc.roofs.r, at(4, 1.5))!
    expect(below.plane).not.toBe(above.plane)
    expect(Math.hypot(below.g.x, below.g.z)).toBeCloseTo(Math.tan((70 * Math.PI) / 180), 9)
    expect(Math.hypot(above.g.x, above.g.z)).toBeCloseTo(Math.tan((20 * Math.PI) / 180), 9)
    expect(above.downslope.z).toBeCloseTo(-1, 9)
  })

  it('is null off the roof, on the ridge, and on a flat roof or a cone', () => {
    const doc = houseWith(roofOf('gable', square))
    expect(roofFaceAt(doc, doc.roofs.r, at(20, 1))).toBeNull()
    expect(roofFaceAt(doc, doc.roofs.r, at(3, 4))).toBeNull()
    const flat = houseWith(roofOf('flat', square))
    expect(roofFaceAt(flat, flat.roofs.r, at(3, 1))).toBeNull()
    const cone = houseWith(roofOf('cone', [at(-2, 0), at(2, 0)], { bulges: [2, 2] }))
    expect(roofFaceAt(cone, cone.roofs.r, at(0, 0.5))).toBeNull()
  })
})

describe('where a dormer fits (SPEC v17 rule 12)', () => {
  const faces = () => roofFaces(roofOf('gable', square))

  it('fits in the middle of a gable’s slope', () => {
    expect(fittedDormer(faces(), dormer('d', 3, 0.8))).not.toBeNull()
  })

  it('does not fit straddling the ridge', () => {
    expect(fittedDormer(faces(), dormer('d', 3, 3))).toBeNull()
  })

  it('does not fit over another dormer, and does beside it', () => {
    const roof = roofOf('gable', square, { dormers: [dormer('a', 3, 0.8)] })
    expect(withDormer(roof, dormer('b', 3.5, 0.8))).toBeNull()
    expect(withDormer(roof, dormer('b', 6, 0.8))!.dormers!.map((d) => d.id)).toEqual(['a', 'b'])
  })

  it('does not fit as a shed as steep as its face', () => {
    expect(fittedDormer(faces(), dormer('d', 3, 0.8, { style: 'shed', pitchDeg: 45 }))).toBeNull()
    expect(fittedDormer(faces(), dormer('d', 3, 0.8, { style: 'shed', pitchDeg: 15 }))).not.toBeNull()
  })
})

describe('a roof edit that leaves a dormer without a face (SPEC v17 rule 12)', () => {
  beforeEach(() => {
    useHouse.getState().load(houseWith(roofOf('gable', square, { dormers: [dormer('a', 3, 0.8), dormer('b', 6, 3, { width: 1, frontHeight: 0.6 })] })))
    useUI.setState({ toasts: [] })
  })

  it('removes it in the same commit, with a toast', () => {
    const before = useHouse.getState().doc.roofs.r
    expect(fittedDormers(before)).toHaveLength(2)
    commitRoof('Change roof pitch', before, { ...before, pitchDeg: 25, pitchDegB: 25 })
    const after = useHouse.getState().doc.roofs.r
    expect(after.pitchDeg).toBe(25)
    expect(after).not.toHaveProperty('dormers')
    expect(useHouse.getState().past).toHaveLength(1)
    expect(useUI.getState().toasts.map((t) => t.message)).toContain('Removed 2 dormers that no longer fit')
    useHouse.getState().undo()
    expect(useHouse.getState().doc.roofs.r.dormers).toHaveLength(2)
  })

  it('keeps the ones that still fit', () => {
    const before = useHouse.getState().doc.roofs.r
    commitRoof('Change roof pitch', before, { ...before, pitchDeg: 40, pitchDegB: 40 })
    expect(useHouse.getState().doc.roofs.r.dormers?.map((d) => d.id)).toEqual(['a'])
    expect(useUI.getState().toasts.map((t) => t.message)).toContain('Removed 1 dormer that no longer fits')
  })

  it('refuses a dormer change that would not fit, with a toast', () => {
    const roof = useHouse.getState().doc.roofs.r
    expect(commitDormer('Change dormer width', roof, { ...roof.dormers![0], at: at(3, 3) })).toBe(false)
    expect(useHouse.getState().past).toHaveLength(0)
    expect(useUI.getState().toasts.map((t) => t.message)).toContain("A dormer doesn't fit there")
  })
})

/** The plan area of a geometry's faces that look up: what a ray from above can meet. */
function upwardArea(geometry: BufferGeometry): number {
  const position = geometry.getAttribute('position')
  let total = 0
  for (let i = 0; i < position.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(position, i + k))
    const normal = b.clone().sub(a).cross(c.clone().sub(a))
    if (normal.y > 1e-9) total += normal.y / 2
  }
  return total
}

describe('the cut a dormer makes in its roof (SPEC v17 rule 12)', () => {
  it.each([['gable'], ['hip']] as const)('takes its footprint out of a %s roof’s top, and nothing else', (style) => {
    const roof = roofOf(style, square, { dormers: [dormer('a', 3, 0.8)] })
    const footprint = dormerFootprints(roof)
    expect(footprint).toHaveLength(1)
    const whole = roofGeometry(roof, WALL_HEIGHT)
    // A gable with dormers is drawn as plane slabs: the same roof with a hole far off its slopes is what this one lost from.
    const far = [[at(50, 50), at(51, 50), at(51, 51)]]
    const holed = roofGeometry(roof, WALL_HEIGHT, false, undefined, undefined, footprint)
    expect(upwardArea(roofGeometry(roof, WALL_HEIGHT, false, undefined, undefined, far)) - upwardArea(holed)).toBeCloseTo(Math.abs(signedArea(footprint[0])), 3)
    // A ray down through the footprint meets nothing of the main roof.
    const middle = footprint[0].reduce((sum, p) => ({ x: sum.x + p.x / footprint[0].length, z: sum.z + p.z / footprint[0].length }), at(0, 0))
    const ray = new Raycaster(new Vector3(middle.x, 50, middle.z), new Vector3(0, -1, 0))
    expect(ray.intersectObject(new Mesh(holed, new MeshBasicMaterial({ side: DoubleSide })))).toHaveLength(0)
    expect(ray.intersectObject(new Mesh(whole, new MeshBasicMaterial({ side: DoubleSide }))).length).toBeGreaterThan(0)
  })
})

describe('a dormer’s parts (SPEC v17 rule 12)', () => {
  const roof = roofOf('gable', square)
  const face = roofFaceAt(houseWith(roof), roof, at(3, 1))!

  it('a gable: its front corners on the main roof, its ridge running back into the main roof’s plane', () => {
    const d = dormer('d', 3, 0.8)
    const shape = fittedDormer(roofFaces(roof), d)!
    const parts = dormerParts(d, shape)
    const foot = topOf(face, at(3, 0.8))
    // Front corners: 0.7 m either side of the middle, on the front line, the eave frontHeight above the foot.
    const [left, right] = parts.walls
    expect([left.outline[1].x, left.outline[1].z, left.outline[1].y - foot]).toEqual([expect.closeTo(3.7, 9), expect.closeTo(0.8, 9), expect.closeTo(1.3, 9)])
    expect([right.outline[1].x, right.outline[1].z]).toEqual([expect.closeTo(2.3, 9), expect.closeTo(0.8, 9)])
    const ridgeEnd = parts.roofs[0].top[2]
    expect(Math.abs(topOf(face, ridgeEnd) - ridgeEnd.y)).toBeLessThan(0.001)
    expect(ridgeEnd.y - foot).toBeCloseTo(1.3 + 0.7 * Math.tan((35 * Math.PI) / 180), 9)
    // Each cheek's back corner at the eave is on the main roof too.
    expect(Math.abs(topOf(face, left.outline[2]) - left.outline[2].y)).toBeLessThan(0.001)
    expect(parts.window.width).toBeCloseTo(1.2, 9)
  })

  it('a shed: one slope from the front’s top back into the main roof', () => {
    const d = dormer('d', 3, 0.8, { style: 'shed', pitchDeg: 15 })
    const parts = dormerParts(d, fittedDormer(roofFaces(roof), d)!)
    expect(parts.roofs).toHaveLength(1)
    const [frontLeft, frontRight, backRight, backLeft] = parts.roofs[0].top
    const foot = topOf(face, at(3, 0.8))
    expect(frontLeft.y - foot).toBeCloseTo(1.3, 9)
    expect(frontRight.y - foot).toBeCloseTo(1.3, 9)
    for (const p of [backLeft, backRight]) expect(Math.abs(topOf(face, p) - p.y)).toBeLessThan(0.001)
    // Rising at its own pitch, back from the front.
    const run = Math.hypot(backLeft.x - frontLeft.x, backLeft.z - frontLeft.z)
    expect((backLeft.y - frontLeft.y) / run).toBeCloseTo(Math.tan((15 * Math.PI) / 180), 9)
    expect(parts.walls).toHaveLength(2)
  })

  it('stands on a mansard’s upper face too', () => {
    const mansard = roofOf('mansard', [at(0, 0), at(14, 0), at(14, 8), at(0, 8)], { pitchDeg: 70, pitchDegB: 70, pitchDegUpper: 30, breakHeight: 1.8, overhangs: [0.1, 0.1, 0.1, 0.1] })
    const faces = roofFaces(mansard)
    for (const style of ['gable', 'shed'] as const) {
      const d = dormer('d', 7, 1.5, { frontHeight: 0.6, width: 1.2, style, pitchDeg: 15 })
      const shape = fittedDormer(faces, d)!
      expect(shape).not.toBeNull()
      expect(Math.atan(Math.hypot(shape.face.g.x, shape.face.g.z))).toBeCloseTo((30 * Math.PI) / 180, 9)
    }
    // Its front's foot below the break, and its back above it: two planes, so it does not fit.
    expect(fittedDormer(faces, dormer('d', 7, 0.4, { frontHeight: 0.6, width: 1.2 }))).toBeNull()
  })
})

describe('the walker and a dormer (SPEC v17 rule 12)', () => {
  it('is stopped by its front, and the roof under the dormer is gone', () => {
    const doc = houseWith(roofOf('gable', square, { dormers: [dormer('a', 3, 0.8)] }))
    const shape = fittedDormers(doc.roofs.r)[0].shape
    // Just behind the front's outer face, in its middle.
    const p = at(3, 0.85)
    const blockers = meetings(doc).blockers.filter((solid) => overlaps(solid, p, 0))
    expect(blockers.some((solid) => solid.bottom <= shape.foot && solid.top >= shape.eave - 1e-6)).toBe(true)
    // The middle of the footprint, past the front: no main-roof cell there, only the dormer's own roof over it.
    const inside = at(3, 1.6)
    const over = meetings(doc).blockers.filter((solid) => overlaps(solid, inside, 0))
    const main = roofSurfaceAt(doc, doc.roofs.r, inside)!
    expect(over.some((solid) => solid.bottom <= main.top && solid.top >= main.under && solid.top < shape.eave - 0.1)).toBe(false)
    // roofSurfaceAt itself ignores dormers.
    expect(main.top).toBeCloseTo(topOf(shape.face, inside), 6)
  })
})
