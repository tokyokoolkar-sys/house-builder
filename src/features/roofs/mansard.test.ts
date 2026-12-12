// A mansard roof (SPEC v17 rule 11): a hip's faces broken at the break, steep below it and shallow above it.
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  MANSARD_BREAK_DEFAULT,
  MANSARD_LOWER_DEFAULT,
  MANSARD_OVERHANG_MAX,
  MANSARD_UPPER_DEFAULT,
  WALL_HEIGHT,
  WALL_THICKNESS,
} from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { pointInPolygon } from '../../core/geometry'
import { useHouse } from '../../core/store'
import type { HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { at, docWith } from '../walls/testDocs'
import { raisedTop } from '../walls/toRoof'
import { commitRoof, restyled } from './edit'
import { faceTop, hipPieces, planeOf, type SlopeFace } from './pitched'
import { meetings } from '../../scene/walk/meets'
import { overlaps } from '../../scene/walk/plan'
import { drawnStyle, GABLE_SLOPES, pitchedPiecesOf, roofCutPieces, roofGeometry, SLOPE_THICKNESS, styleFits } from './roofGeometry'
import { roofCreases, roofSurfaceAt } from './surface'

const HALF_WALL = WALL_THICKNESS / 2
const rad = (deg: number) => (deg * Math.PI) / 180
const mansard = (nodes: Vec2[], patch: Partial<RoofShape> = {}): RoofShape => ({
  id: 'r',
  levelId: 'ground',
  nodes,
  bulges: nodes.map(() => 0),
  style: 'mansard',
  pitchDeg: 70,
  pitchDegB: 70,
  pitchDegUpper: 20,
  breakHeight: 1.8,
  ridgeAlongFirstEdge: true,
  overhangs: nodes.map(() => 0.1),
  baseOffset: 0,
  slabThickness: 0.2,
  slopes: { kind: 'shingle', color: 'sage' },
  ends: { kind: 'plaster', color: 'chalk' },
  ...patch,
})

const rect = [at(0, 0), at(8, 0), at(8, 6), at(0, 6)]
const L = [at(0, 0), at(6, 0), at(6, 2), at(2, 2), at(2, 6), at(0, 6)]

/** The highest face top over a point, as roofSurfaceAt reads it; null off every face. */
function topOver(faces: readonly SlopeFace[], p: Vec2): number | null {
  const tops = faces.filter((face) => pointInPolygon(p, face.polygon)).map((face) => faceTop(face, p))
  return tops.length ? Math.max(...tops) : null
}

/** The outline moved in by `by` on every edge: by hand, for an outline whose edges all run along x or z. */
const shrunk = (nodes: Vec2[], by: number, inward: (k: number) => Vec2): Vec2[] => nodes.map((p, k) => ({ x: p.x + inward(k).x * by, z: p.z + inward(k).z * by }))

describe('a mansard roof’s geometry (SPEC v17 rule 11)', () => {
  it('is drawn as a mansard on any outline a hip takes, and flat on a curve', () => {
    expect(drawnStyle(mansard(rect))).toBe('mansard')
    expect(drawnStyle(mansard(L))).toBe('mansard')
    expect(drawnStyle(mansard(rect, { bulges: [0, 1, 0, 0] }))).toBe('flat')
    expect(styleFits('mansard', L, L.map(() => 0))).toBe(true)
  })

  it.each([
    ['a rectangle', rect, [at(1, 1), at(-1, 1), at(-1, -1), at(1, -1)]],
    ['an L', L, [at(1, 1), at(-1, 1), at(-1, -1), at(-1, -1), at(-1, -1), at(1, -1)]],
  ])('above the break, %s is a hip of the upper pitch on the outline shrunk to the break, within 1 mm', (_, nodes, inward) => {
    const roof = mansard(nodes)
    const top = WALL_HEIGHT
    const faces = pitchedPiecesOf(roof, top)!.faces
    const tanLower = Math.tan(rad(70))
    // The break is breakHeight above the base, breakHeight / tan(lower) in from the wall's outer face.
    const by = 1.8 / tanLower
    const inner = shrunk(nodes, by, (k) => inward[k])
    // The upper slopes keep the lower slope's drop, so the hip to compare is as thick straight down.
    const drop = SLOPE_THICKNESS / Math.cos(rad(70))
    const hip = hipPieces(
      { nodes: inner, bulges: inner.map(() => 0), overhangs: inner.map(() => 0), pitchDeg: 20 },
      { base: top + 1.8, thickness: drop * Math.cos(rad(20)), reach: () => HALF_WALL },
    )!
    const xs = inner.map((p) => p.x)
    const zs = inner.map((p) => p.z)
    let seen = 0
    for (let i = 1; i < 40; i++) {
      for (let j = 1; j < 40; j++) {
        const p = at(Math.min(...xs) + ((Math.max(...xs) - Math.min(...xs)) * i) / 40, Math.min(...zs) + ((Math.max(...zs) - Math.min(...zs)) * j) / 40)
        if (!pointInPolygon(p, inner)) continue
        const want = topOver(hip.faces, p)
        const got = topOver(faces, p)
        if (want === null || got === null) continue
        seen++
        expect(Math.abs(got - want)).toBeLessThan(0.001)
      }
    }
    expect(seen).toBeGreaterThan(100)
  })

  it.each([
    ['a rectangle', rect],
    ['an L', L],
  ])('%s: its parts meet with no step, at the break and along the seams', (_, nodes) => {
    const faces = pitchedPiecesOf(mansard(nodes), WALL_HEIGHT)!.faces
    let worst = 0
    let seen = 0
    for (const f of faces) {
      for (const g of faces) {
        if (f === g) continue
        for (const p of f.polygon) {
          const on = g.polygon.some((a, i) => {
            const b = g.polygon[(i + 1) % g.polygon.length]
            const d = { x: b.x - a.x, z: b.z - a.z }
            const t = Math.max(0, Math.min(1, ((p.x - a.x) * d.x + (p.z - a.z) * d.z) / (d.x * d.x + d.z * d.z)))
            return Math.hypot(p.x - a.x - d.x * t, p.z - a.z - d.z * t) < 1e-6
          })
          if (!on) continue
          seen++
          worst = Math.max(worst, Math.abs(faceTop(f, p) - faceTop(g, p)))
        }
      }
    }
    expect(seen).toBeGreaterThan(nodes.length * 2)
    expect(worst).toBeLessThan(0.001)
  })

  it('splits every face in two planes: the lower one at the lower pitch, the upper at the upper pitch', () => {
    const faces = pitchedPiecesOf(mansard(rect), WALL_HEIGHT)!.faces
    const planes = new Map<number, SlopeFace>()
    faces.forEach((face, i) => planes.set(planeOf(face, i), face))
    expect(planes.size).toBe(8)
    const pitches = [...planes.values()].map((face) => Math.round((Math.atan(Math.hypot(face.g.x, face.g.z)) * 180) / Math.PI))
    expect(pitches.sort()).toEqual([20, 20, 20, 20, 70, 70, 70, 70])
  })
})

describe('a mansard’s surface (SPEC v17 rule 11)', () => {
  const doc = (): HouseDoc => {
    const house = emptyDoc()
    house.roofs.r = mansard(rect)
    return house
  }
  const drop = SLOPE_THICKNESS / Math.cos(rad(70))
  const tanL = Math.tan(rad(70))
  const tanU = Math.tan(rad(20))

  it('rises at the lower pitch below the break, measured from the wall line', () => {
    // 0.3 m in from the south edge (z = 0), in the middle of the long side.
    const s = roofSurfaceAt(doc(), doc().roofs.r, at(4, 0.3))!
    expect(s.top).toBeCloseTo(WALL_HEIGHT + drop + (0.3 + HALF_WALL) * tanL, 6)
    expect(s.under).toBeCloseTo(s.top - drop, 6)
    expect(s.under - WALL_HEIGHT).toBeLessThan(1.8)
  })

  it('rises at the upper pitch above it, from the break', () => {
    const d = 1.5
    const s = roofSurfaceAt(doc(), doc().roofs.r, at(4, d))!
    expect(s.under).toBeCloseTo(WALL_HEIGHT + 1.8 + (d + HALF_WALL - 1.8 / tanL) * tanU, 6)
    expect(s.top).toBeCloseTo(s.under + drop, 6)
  })

  it('carries on the lower slope over the overhang', () => {
    const s = roofSurfaceAt(doc(), doc().roofs.r, at(4, -0.1))!
    expect(s.top).toBeCloseTo(WALL_HEIGHT + drop + (-0.1 + HALF_WALL) * tanL, 6)
  })

  it('matches the mesh as drawn, top and underside', () => {
    const house = doc()
    house.roofs.r = mansard(L)
    const mesh = new Mesh(roofGeometry(house.roofs.r, WALL_HEIGHT), new MeshBasicMaterial({ side: DoubleSide }))
    const ray = new Raycaster()
    let seen = 0
    for (let i = 0; i < 30; i++) {
      for (let j = 0; j < 30; j++) {
        const p = at(-0.2 + (6.4 * i + 0.13) / 30, -0.2 + (6.4 * j + 0.07) / 30)
        const s = roofSurfaceAt(house, house.roofs.r, p)
        ray.set(new Vector3(p.x, 50, p.z), new Vector3(0, -1, 0))
        const hits = ray.intersectObject(mesh).map((h) => h.point.y)
        if (!s) {
          expect(hits).toHaveLength(0)
          continue
        }
        seen++
        expect(Math.abs(hits[0] - s.top)).toBeLessThan(0.001)
        expect(Math.abs(hits[hits.length - 1] - s.under)).toBeLessThan(0.001)
      }
    }
    expect(seen).toBeGreaterThan(300)
  })
})

describe('a mansard cut and walked (SPEC v17 rule 11)', () => {
  it('is cut as a solid per slope part, each on the mansard’s heights', () => {
    const house = emptyDoc()
    house.roofs.r = mansard(rect)
    const roof = house.roofs.r
    const pieces = roofCutPieces(roof, roofGeometry(roof, WALL_HEIGHT), WALL_HEIGHT)
    // A solid per piece of each face's split (v17 fix pass 2: the triangles cut at the break are not joined again).
    expect(pieces).toHaveLength(pitchedPiecesOf(roof, WALL_HEIGHT)!.faces.length)
    expect(pieces.length).toBeGreaterThanOrEqual(8)
    expect(pieces.every((piece) => piece.faceGroup === GABLE_SLOPES)).toBe(true)
    let worst = 0
    let seen = 0
    for (const { solid } of pieces) {
      const position = solid.getAttribute('position')
      for (let i = 0; i < position.count; i++) {
        const p = at(position.getX(i), position.getZ(i))
        const s = roofSurfaceAt(house, roof, p)
        // A corner on the eave's very edge may read as off the roof.
        if (!s) continue
        seen++
        const y = position.getY(i)
        // Every corner is on the top or the underside straight over it.
        worst = Math.max(worst, Math.min(Math.abs(y - s.top), Math.abs(y - s.under)))
      }
    }
    expect(seen).toBeGreaterThan(50)
    expect(worst).toBeLessThan(0.001)
  })

  it('stops the walker where its steep lower slope is', () => {
    const house = emptyDoc()
    house.roofs.r = mansard(rect)
    const p = at(4.1, 0.3)
    const s = roofSurfaceAt(house, house.roofs.r, p)!
    const cells = meetings(house).blockers.filter((solid) => overlaps(solid, p, 0))
    expect(cells.some((cell) => cell.bottom <= s.under + 1e-6 && cell.top >= s.top - 1e-6)).toBe(true)
  })
})

describe('a wall up to a mansard follows its break (SPEC v17 rule 11)', () => {
  it('has a crease where it passes under the break, and its top bends there', () => {
    const house = docWith({ s: [0, 0, 8, 0], e: [8, 0, 8, 6], n: [8, 6, 0, 6], w: [0, 6, 0, 0], mid: [4, 0, 4, 6] })
    house.roofs.r = mansard(rect)
    house.walls.mid.toRoof = true
    const tanL = Math.tan(rad(70))
    // The underside reaches the break 1.8 / tan(70) in from the wall's outer face, the south wall's at z = -HALF_WALL.
    const breakZ = 1.8 / tanL - HALF_WALL
    const creases = roofCreases(house, house.roofs.r, house.walls.mid.a, house.walls.mid.b)
    expect(creases.some((t) => Math.abs(t * 6 - breakZ) < 1e-6)).toBe(true)
    const top = raisedTop(house, house.walls.mid)!
    const corner = top.find((p) => Math.abs(p.s - breakZ) < 1e-6)
    expect(corner).toBeDefined()
    expect(corner!.top).toBeCloseTo(WALL_HEIGHT + 1.8, 6)
    // Under the upper slope the top keeps rising, slower.
    const further = top.find((p) => p.s > breakZ + 0.5)!
    expect((further.top - corner!.top) / (further.s - corner!.s)).toBeCloseTo(Math.tan(rad(20)), 3)
  })
})

describe('switching to mansard (SPEC v17 rule 11)', () => {
  beforeEach(() => {
    const doc = emptyDoc()
    doc.roofs.r = { ...mansard(rect), style: 'hip', pitchDeg: 35, pitchDegB: 35, overhangs: [0.5, 0.05, 0.3, 0.1] }
    delete doc.roofs.r.breakHeight
    delete doc.roofs.r.pitchDegUpper
    useHouse.getState().load(doc)
  })

  it('pulls every overhang to at most MANSARD_OVERHANG_MAX and sets the defaults, in one undo step', () => {
    const before = useHouse.getState().doc.roofs.r
    commitRoof('Change roof style', before, restyled(before, 'mansard'))
    const after = useHouse.getState().doc.roofs.r
    expect(after.style).toBe('mansard')
    expect(after.overhangs).toEqual([MANSARD_OVERHANG_MAX, 0.05, MANSARD_OVERHANG_MAX, 0.1])
    expect([after.pitchDeg, after.pitchDegUpper, after.breakHeight]).toEqual([MANSARD_LOWER_DEFAULT, MANSARD_UPPER_DEFAULT, MANSARD_BREAK_DEFAULT])
    expect(useHouse.getState().past).toHaveLength(1)
    useHouse.getState().undo()
    expect(useHouse.getState().doc.roofs.r).toEqual(before)
  })

  it('leaving it drops the break and upper pitch and brings the pitch back into range', () => {
    const roof = restyled(restyled(useHouse.getState().doc.roofs.r, 'mansard'), 'hip')
    expect(roof).not.toHaveProperty('breakHeight')
    expect(roof).not.toHaveProperty('pitchDegUpper')
    expect(roof.pitchDeg).toBe(60)
  })
})
