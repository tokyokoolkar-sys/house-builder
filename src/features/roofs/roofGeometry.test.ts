import type { BufferGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import { ROOF_OVERHANG, WALL_HEIGHT, WALL_THICKNESS } from '../../core/constants'
import type { Vec2 } from '../../core/types'
import { gableFrame } from './geometry'
import { golden } from './gableGolden'
import { flatRoofGeometry, FLAT_THICKNESS, gableLift, gableProfile, gableRoofGeometry, SLOPE_THICKNESS } from './roofGeometry'

const at = (x: number, z: number): Vec2 => ({ x, z })
const rectangle = [at(0, 0), at(4, 0), at(4, 3), at(0, 3)]

// Vertices are Float32, so compare to 1e-5 m rather than the 1e-9 the maths reaches.
function extent(geometry: BufferGeometry, axis: 'x' | 'y' | 'z') {
  geometry.computeBoundingBox()
  const box = geometry.boundingBox!
  return { min: box.min[axis], max: box.max[axis] }
}

describe("flatRoofGeometry", () => {
  it("sits on the wall tops and is one slab thick", () => {
    const y = extent(flatRoofGeometry(rectangle), 'y')
    expect(y.min).toBeCloseTo(WALL_HEIGHT, 5)
    expect(y.max).toBeCloseTo(WALL_HEIGHT + FLAT_THICKNESS, 5)
  })

  it("reaches the overhang beyond every wall", () => {
    const geometry = flatRoofGeometry(rectangle)
    const x = extent(geometry, 'x')
    const z = extent(geometry, 'z')
    expect(x.min).toBeCloseTo(-(ROOF_OVERHANG + WALL_THICKNESS / 2), 5)
    expect(x.max).toBeCloseTo(4 + ROOF_OVERHANG + WALL_THICKNESS / 2, 5)
    expect(z.min).toBeCloseTo(-(ROOF_OVERHANG + WALL_THICKNESS / 2), 5)
    expect(z.max).toBeCloseTo(3 + ROOF_OVERHANG + WALL_THICKNESS / 2, 5)
  })

  it("splits the top and bottom from the trim into two groups", () => {
    expect(flatRoofGeometry(rectangle).groups).toHaveLength(2)
  })
})

describe("gableRoofGeometry", () => {
  const pitch = 35
  const frame = gableFrame(rectangle, pitch, true, 3)

  it("peaks at the ridge height and dips below the wall tops at the eaves", () => {
    const y = extent(gableRoofGeometry(rectangle, pitch, true), 'y')
    expect(y.max).toBeCloseTo(frame.ridgeHeight + gableLift(pitch), 5)
    expect(y.min).toBeLessThan(WALL_HEIGHT)
    expect(y.min).toBeGreaterThan(WALL_HEIGHT - 0.5)
  })

  it("runs the ridge past both gable ends by the overhang", () => {
    const x = extent(gableRoofGeometry(rectangle, pitch, true), 'x')
    expect(x.min).toBeCloseTo(-(ROOF_OVERHANG + WALL_THICKNESS / 2), 5)
    expect(x.max).toBeCloseTo(4 + ROOF_OVERHANG + WALL_THICKNESS / 2, 5)
  })

  it("has slope faces and chalk gable ends as separate groups", () => {
    expect(gableRoofGeometry(rectangle, pitch, true).groups.map((g) => g.materialIndex)).toEqual([0, 1])
  })

  it("builds each gable end as a wall-thick block flush with the walls below it", () => {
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

  it("turns the slope tops up and the slope undersides down", () => {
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

describe("overhang from the outer wall face", () => {
  it("an overhang of 0 is flush: the roof edge sits half a wall thickness out from the outline", () => {
    const x = extent(flatRoofGeometry(rectangle, { overhangs: [0, 0, 0, 0] }), 'x')
    expect(x.min).toBeCloseTo(-WALL_THICKNESS / 2, 5)
    expect(x.max).toBeCloseTo(4 + WALL_THICKNESS / 2, 5)
  })
})

describe("flatRoofGeometry with an overhang per edge", () => {
  it("extends only the side whose overhang is larger", () => {
    const geometry = flatRoofGeometry(rectangle, { overhangs: [0.8, 0.3, 0.3, 0.3] })
    const half = WALL_THICKNESS / 2
    // Edge 0 runs along z = 0.
    expect(extent(geometry, 'z').min).toBeCloseTo(-(0.8 + half), 5)
    expect(extent(geometry, 'z').max).toBeCloseTo(3 + 0.3 + half, 5)
    expect(extent(geometry, 'x').min).toBeCloseTo(-(0.3 + half), 5)
    expect(extent(geometry, 'x').max).toBeCloseTo(4 + 0.3 + half, 5)
  })

  it("reaches a curved edge's own overhang round its arc", () => {
    const bowed = flatRoofGeometry(rectangle, { bulges: [1, 0, 0, 0], overhangs: [0.8, 0.3, 0.3, 0.3] })
    expect(extent(bowed, 'z').min).toBeCloseTo(-(1 + 0.8 + WALL_THICKNESS / 2), 1)
  })
})

/** the triangles of a group whose normal points where `test` says, as [normal, y of the corner...] */
function facing(geometry: BufferGeometry, group: number, test: (n: { x: number; y: number; z: number }) => boolean) {
  const normals = geometry.getAttribute('normal')
  const positions = geometry.getAttribute('position')
  const { start, count } = geometry.groups.find((g) => g.materialIndex === group)!
  const found: { n: { x: number; y: number; z: number }; corners: { x: number; y: number; z: number }[] }[] = []
  for (let i = start; i < start + count; i += 3) {
    const n = { x: normals.getX(i), y: normals.getY(i), z: normals.getZ(i) }
    if (test(n)) {
      found.push({ n, corners: [0, 1, 2].map((k) => ({ x: positions.getX(i + k), y: positions.getY(i + k), z: positions.getZ(i + k) })) })
    }
  }
  return found
}

describe("gableRoofGeometry with equal pitches", () => {
  const nodes = [at(1, 0.5), at(5, 0.5), at(5, 3.5), at(1, 3.5)]

  it.each([true, false])("is the geometry v6 drew when pitchDegB equals the pitch (ridge along first edge: %s)", (first) => {
    const built = gableRoofGeometry(nodes, 35, first, { overhangs: [0.3, 0.3, 0.3, 0.3], pitchDegB: 35, baseOffset: 0.2, top: 3 })
    const positions = Array.from(built.getAttribute('position').array)
    const expected = golden[String(first) as 'true' | 'false']
    expect(positions).toHaveLength(expected.length)
    positions.forEach((v, i) => expect(v).toBeCloseTo(expected[i], 5))
  })

  it("takes pitchDegB as the pitch when it is left out", () => {
    const a = gableRoofGeometry(nodes, 35, true, { overhangs: [0.3, 0.3, 0.3, 0.3] }).getAttribute('position').array
    const b = gableRoofGeometry(nodes, 35, true, { overhangs: [0.3, 0.3, 0.3, 0.3], pitchDegB: 35 }).getAttribute('position').array
    expect(Array.from(a)).toEqual(Array.from(b))
  })
})

describe("gableRoofGeometry with an overhang per side", () => {
  const half = WALL_THICKNESS / 2

  it("reaches each eave and each end by its own overhang", () => {
    // Ridge along x: edge 0 (z = 0) and edge 2 (z = 3) are the eaves, edges 1 (x = 4) and 3 (x = 0) the ends.
    const geometry = gableRoofGeometry(rectangle, 35, true, { overhangs: [0.8, 0.5, 0.2, 0.9] })
    expect(extent(geometry, 'z').min).toBeCloseTo(-(0.8 + half), 5)
    expect(extent(geometry, 'z').max).toBeCloseTo(3 + 0.2 + half, 5)
    expect(extent(geometry, 'x').max).toBeCloseTo(4 + 0.5 + half, 5)
    expect(extent(geometry, 'x').min).toBeCloseTo(-(0.9 + half), 5)
  })

  it("finds the sides from the frame, not from the order of the points", () => {
    // The same rectangle started at another corner: now the ridge runs along z, and edge 0 (x = 4)
    // is an eave on the side the frame calls A.
    const turned = [at(4, 0), at(4, 3), at(0, 3), at(0, 0)]
    const geometry = gableRoofGeometry(turned, 35, true, { overhangs: [0.8, 0.5, 0.2, 0.9] })
    expect(extent(geometry, 'x').max).toBeCloseTo(4 + 0.8 + half, 5)
    expect(extent(geometry, 'z').max).toBeCloseTo(3 + 0.5 + half, 5)
    expect(extent(geometry, 'x').min).toBeCloseTo(-(0.2 + half), 5)
    expect(extent(geometry, 'z').min).toBeCloseTo(-(0.9 + half), 5)
  })

  it("makes each eave dip by its own overhang below the wall top", () => {
    const geometry = gableRoofGeometry(rectangle, 35, true, { overhangs: [0.8, 0.3, 0.3, 0.3] })
    // Slope A (z small) has the long eave: its lowest corner is further below than slope B's.
    const lowA = Math.min(...facing(geometry, 0, (n) => n.z < -0.4 && n.y > 0.8).flatMap((t) => t.corners.map((c) => c.y)))
    const lowB = Math.min(...facing(geometry, 0, (n) => n.z > 0.4 && n.y > 0.8).flatMap((t) => t.corners.map((c) => c.y)))
    expect(lowA).toBeLessThan(lowB - 0.2)
  })
})

describe("gableProfile", () => {
  it("puts the ridge in the middle when both slopes have the same pitch", () => {
    expect(gableProfile(1.5, 35, 35).ridgeAcross).toBe(0)
  })

  it("moves the ridge toward the steeper slope, and keeps it inside the roof", () => {
    expect(gableProfile(1.5, 50, 35).ridgeAcross).toBeLessThan(0)
    expect(gableProfile(1.5, 35, 50).ridgeAcross).toBeGreaterThan(0)
    for (const [a, b] of [[60, 15], [15, 60]]) expect(Math.abs(gableProfile(0.3, a, b).ridgeAcross)).toBeLessThan(0.3)
  })

  it.each([
    [15, 60],
    [60, 15],
  ])("keeps both slopes clear of a narrow roof's walls when the ridge is held back (%d° and %d°)", (a, b) => {
    // 0.5 m wide: the meeting point of the two lines lies outside the walls, so the ridge is clamped.
    const half = 0.25
    const { ridgeAcross, ridgeHeight } = gableProfile(half, a, b)
    expect(Math.abs(ridgeAcross)).toBeLessThan(half)
    const wall = WALL_THICKNESS / 2
    const rad = (deg: number) => (deg * Math.PI) / 180
    // Each slope's underside, at the outer face of the wall it stands over, is not below the wall top.
    const undersideA = ridgeHeight - (ridgeAcross + half + wall) * Math.tan(rad(a)) - SLOPE_THICKNESS / Math.cos(rad(a))
    const undersideB = ridgeHeight - (half + wall - ridgeAcross) * Math.tan(rad(b)) - SLOPE_THICKNESS / Math.cos(rad(b))
    expect(undersideA).toBeGreaterThanOrEqual(-1e-9)
    expect(undersideB).toBeGreaterThanOrEqual(-1e-9)
  })

  it("has both slopes arrive at the same height at the ridge", () => {
    const H = 1.5
    const { ridgeAcross: x, ridgeHeight } = gableProfile(H, 50, 35)
    const fromA = gableLift(50) + (x + H) * Math.tan((50 * Math.PI) / 180)
    const fromB = gableLift(35) + (H - x) * Math.tan((35 * Math.PI) / 180)
    expect(fromA).toBeCloseTo(fromB, 9)
    expect(ridgeHeight).toBeCloseTo(fromA, 9)
  })
})

describe("gableRoofGeometry with a pitch per slope", () => {
  const steep = gableRoofGeometry(rectangle, 50, true, { overhangs: [0.3, 0.3, 0.3, 0.3], pitchDegB: 35 })
  const level = gableRoofGeometry(rectangle, 35, true, { overhangs: [0.3, 0.3, 0.3, 0.3], pitchDegB: 35 })
  const rad = (deg: number) => (deg * Math.PI) / 180

  it("slides the ridge toward the steeper slope A, which is the side of small z here", () => {
    const { ridgeAcross, ridgeHeight } = gableProfile(1.5, 50, 35)
    const top = extent(steep, 'y').max
    expect(top).toBeCloseTo(WALL_HEIGHT + ridgeHeight, 5)
    const ridge = facing(steep, 0, (n) => n.y > 0.5).flatMap((t) => t.corners).filter((c) => Math.abs(c.y - top) < 1e-4)
    expect(ridge.length).toBeGreaterThan(0)
    for (const c of ridge) expect(c.z).toBeCloseTo(1.5 + ridgeAcross, 5)
    expect(ridgeAcross).toBeLessThan(0)
  })

  it("leaves slope B at its own pitch and gives slope A the steeper one", () => {
    // A slope's top has the normal (0, cos p, ±sin p), the sign being its side of the ridge.
    const tops = (g: BufferGeometry, side: 1 | -1, deg: number) =>
      facing(g, 0, (n) => Math.abs(n.y - Math.cos(rad(deg))) < 1e-5 && Math.abs(n.z - side * Math.sin(rad(deg))) < 1e-5)
    expect(tops(steep, -1, 50)).toHaveLength(2)
    expect(tops(steep, 1, 35)).toHaveLength(2)
    // B is untouched by changing A: when both were 35° it had the same two faces.
    expect(tops(level, 1, 35)).toHaveLength(2)
    expect(tops(steep, -1, 35)).toHaveLength(0)
  })

  it("keeps both eaves below the wall tops, each by its own slope", () => {
    const slopes = steep.groups.find((g) => g.materialIndex === 0)!
    const positions = steep.getAttribute('position')
    const lowest = { a: Infinity, b: Infinity }
    for (let i = slopes.start; i < slopes.start + slopes.count; i++) {
      const side = positions.getZ(i) < 1.5 ? 'a' : 'b'
      lowest[side] = Math.min(lowest[side], positions.getY(i))
    }
    expect(lowest.a).toBeLessThan(WALL_HEIGHT)
    expect(lowest.b).toBeLessThan(WALL_HEIGHT)
    // Slope A is the steeper, and its eave reaches as far: it dips further.
    expect(lowest.a).toBeLessThan(lowest.b)
  })

  it("stands its gable ends in a triangle under the slopes, apex over the ridge", () => {
    const { ridgeAcross } = gableProfile(1.5, 50, 35)
    const ends = facing(steep, 1, () => true)
    expect(ends.length).toBeGreaterThanOrEqual(4)
    const apexes = ends.flatMap((t) => t.corners).filter((c) => c.y > WALL_HEIGHT + 0.5)
    expect(apexes.length).toBeGreaterThan(0)
    for (const c of apexes) expect(c.z).toBeCloseTo(1.5 + ridgeAcross, 5)
    // Nothing of the end sticks out above the slope tops.
    expect(Math.max(...ends.flatMap((t) => t.corners.map((c) => c.y)))).toBeLessThan(extent(steep, 'y').max)
  })
})
