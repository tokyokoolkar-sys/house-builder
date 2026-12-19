import { BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Matrix4, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { flatRoofGeometry, SLAB_TRIM } from '../roofs/roofGeometry'
import type { Vec2 } from '../../core/types'
import { layRuns, RunLookup } from './runs'
import { axialRoundUVs, metricUVs, roundUVs, uprightFaceUVs } from './uv'

describe('uprightFaceUVs', () => {
  // Two triangles of a wall standing along x at z = 1, from y = 0 to 2 (facing +z), and one flat floor triangle.
  const geometry = () => {
    const built = new BufferGeometry()
    built.setAttribute(
      'position',
      new Float32BufferAttribute([3, 0, 1, 5, 0, 1, 5, 2, 1, 3, 0, 1, 5, 2, 1, 3, 2, 1, 0, 0, 0, 0, 0, 1, 1, 0, 0], 3),
    )
    built.setAttribute('uv', new Float32BufferAttribute(new Array(18).fill(0.5), 2))
    return built
  }

  it('lays a wall face in metres, along it and up', () => {
    const built = uprightFaceUVs(geometry())
    const uv = built.getAttribute('uv')
    const along = [0, 1, 2].map((i) => uv.getX(i))
    // Two metres along x, in either direction; up is y.
    expect(Math.abs(along[1] - along[0])).toBeCloseTo(2)
    expect([0, 1, 2].map((i) => uv.getY(i))).toEqual([0, 0, 2])
  })

  it('leaves a top or underside alone', () => {
    const uv = uprightFaceUVs(geometry()).getAttribute('uv')
    expect([uv.getX(6), uv.getY(6)]).toEqual([0.5, 0.5])
  })

  it('continues the pattern from one face to the next along a straight run', () => {
    const uv = uprightFaceUVs(geometry()).getAttribute('uv')
    // The shared corner (3, 0, 1) has one coordinate in both triangles.
    expect(uv.getX(0)).toBe(uv.getX(3))
    expect(uv.getX(2)).toBe(uv.getX(4))
  })

  it('adds coordinates to a geometry that had none, and can be run again', () => {
    const bare = geometry()
    bare.deleteAttribute('uv')
    const once = uprightFaceUVs(bare).getAttribute('uv').array.slice()
    expect(Array.from(uprightFaceUVs(bare).getAttribute('uv').array)).toEqual(Array.from(once))
  })

  it('counts v from the house’s ground: lifted by the height its mesh is placed at (SPEC v43 J2)', () => {
    const uv = uprightFaceUVs(geometry(), undefined, { lift: 2.8 }).getAttribute('uv')
    expect([0, 1, 2].map((i) => uv.getY(i))).toEqual([2.8, 2.8, 4.8].map((v) => Math.fround(v)))
  })

  it('lays every group of the material, not only the first (a cut roof has one per piece)', () => {
    const built = geometry()
    built.addGroup(0, 3, 1)
    built.addGroup(3, 3, 1)
    built.addGroup(6, 3, 0)
    const uv = uprightFaceUVs(built, 1).getAttribute('uv')
    expect(uv.getY(2)).toBe(2)
    expect(uv.getY(5)).toBe(2)
    expect(uv.getY(6)).toBe(0.5)
  })

  it('works on one material group only', () => {
    const built = geometry()
    built.addGroup(0, 3, 0)
    built.addGroup(3, 6, 1)
    uprightFaceUVs(built, 1)
    const uv = built.getAttribute('uv')
    expect(uv.getX(0)).toBe(0.5)
    expect(uv.getY(5)).toBe(2)
  })
})

describe('metricUVs', () => {
  it('maps each face of a box in metres, the longer side along u', () => {
    const uv = metricUVs(new BoxGeometry(0.9, 2.1, 0.04)).getAttribute('uv')
    let widest = 0
    for (let i = 0; i < uv.count; i++) widest = Math.max(widest, uv.getX(i) - -uv.getX(i))
    // The long faces span 2.1 m in u (and 0.9 m in v), not the 0..1 of a plain box.
    expect(widest).toBeGreaterThan(2)
  })
})

describe('roundUVs', () => {
  it('stretches 0..1 to girth and height', () => {
    const uv = roundUVs(new BoxGeometry(1, 1, 1), 0.4, 2).getAttribute('uv')
    expect(Math.max(...Array.from({ length: uv.count }, (_, i) => uv.getX(i)))).toBeCloseTo(Math.PI * 0.4)
    expect(Math.max(...Array.from({ length: uv.count }, (_, i) => uv.getY(i)))).toBeCloseTo(2)
  })
})

describe('axialRoundUVs (SPEC v19 rule 3)', () => {
  it('runs u up a round column’s side and v round it, both in metres, so the grain (along u) runs along it', () => {
    const [diameter, height] = [0.3, 2.7]
    const geometry = axialRoundUVs(new CylinderGeometry(diameter / 2, diameter / 2, height, 24), diameter, height)
    const [position, normal, uv] = ['position', 'normal', 'uv'].map((name) => geometry.getAttribute(name))
    const side = Array.from({ length: uv.count }, (_, i) => i).filter((i) => Math.abs(normal.getY(i)) < 0.5)
    expect(side.length).toBeGreaterThan(0)
    // u follows the height, metre for metre; v goes once round the girth.
    for (const i of side) expect(uv.getX(i) - uv.getX(side[0])).toBeCloseTo(position.getY(i) - position.getY(side[0]), 6)
    const vs = side.map((i) => uv.getY(i))
    expect(Math.max(...vs) - Math.min(...vs)).toBeCloseTo(Math.PI * diameter, 6)
  })
})

describe('a flat roof’s edge (SPEC v19 rule 3)', () => {
  it('runs u along a 45° edge in metres, as along an axis', () => {
    // A right triangle: its long edge runs at 45°.
    const geometry = flatRoofGeometry([{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 0, z: 4 }])
    const group = geometry.groups.find((g) => g.materialIndex === SLAB_TRIM)!
    const [position, uv] = [geometry.getAttribute('position'), geometry.getAttribute('uv')]
    // The trim's corners on the slanting side: where x and z grow together, and the side faces out along (1, 1).
    const slanting: number[] = []
    for (let i = group.start; i < group.start + group.count; i += 3) {
      const [a, b, c] = [i, i + 1, i + 2].map((k) => ({ x: position.getX(k), y: position.getY(k), z: position.getZ(k) }))
      const nx = (b.y - a.y) * (c.z - a.z) - (b.z - a.z) * (c.y - a.y)
      const nz = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
      if (Math.abs(Math.abs(nx) - Math.abs(nz)) < 1e-6 && Math.abs(nx) > 1e-9) slanting.push(i, i + 1, i + 2)
    }
    expect(slanting.length).toBeGreaterThan(0)
    const plan = slanting.map((k) => ({ x: position.getX(k), z: position.getZ(k), u: uv.getX(k) }))
    const ends = [plan.reduce((p, q) => (q.x < p.x ? q : p)), plan.reduce((p, q) => (q.x > p.x ? q : p))]
    const length = Math.hypot(ends[1].x - ends[0].x, ends[1].z - ends[0].z)
    const us = plan.map((p) => p.u)
    expect(length).toBeGreaterThan(4)
    expect(Math.abs(Math.max(...us) - Math.min(...us) - length) / length).toBeLessThan(0.01)
  })

  it('counts its edge’s v from the house’s ground (SPEC v43 J2)', () => {
    const geometry = flatRoofGeometry([{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 3 }], { top: 5.6 })
    const group = geometry.groups.find((g) => g.materialIndex === SLAB_TRIM)!
    const [position, uv] = [geometry.getAttribute('position'), geometry.getAttribute('uv')]
    for (let i = group.start; i < group.start + group.count; i++) expect(uv.getY(i)).toBeCloseTo(position.getY(i), 6)
    expect(position.getY(group.start)).toBeGreaterThan(5)
  })

  it('keeps u continuous round the outline, its sides one after another', () => {
    const geometry = flatRoofGeometry([{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 3 }, { x: 0, z: 3 }], { overhangs: [0, 0, 0, 0], supports: [0, 0, 0, 0] })
    const group = geometry.groups.find((g) => g.materialIndex === SLAB_TRIM)!
    const uv = geometry.getAttribute('uv')
    const us = Array.from({ length: group.count }, (_, k) => uv.getX(group.start + k))
    // 14 m round: u runs the perimeter once, with no side starting again from its own 0.
    expect(Math.max(...us) - Math.min(...us)).toBeCloseTo(14, 6)
  })
})

describe('uprightFaceUVs’ runs (SPEC v43 J2)', () => {
  /** Upright quads standing 0..1 over these plan segments, as two triangles each, wound to face `out` of their middle. */
  function strip(segments: [Vec2, Vec2][], out: (mid: Vec2) => Vec2): BufferGeometry {
    const positions: number[] = []
    for (const [p, q] of segments) {
      const mid = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 }
      const n = out(mid)
      // Corners a0, b0, b1 face (b - a) × up = (-(b.z - a.z), b.x - a.x): wound so the face looks along n.
      const side = { x: -(q.z - p.z), z: q.x - p.x }
      const [a, b] = side.x * n.x + side.z * n.z >= 0 ? [p, q] : [q, p]
      positions.push(a.x, 0, a.z, b.x, 0, b.z, b.x, 1, b.z, a.x, 0, a.z, b.x, 1, b.z, a.x, 1, a.z)
    }
    const built = new BufferGeometry()
    built.setAttribute('position', new Float32BufferAttribute(positions, 3))
    return built
  }
  const arcSegments = (radius: number, from: number, to: number, count: number): [Vec2, Vec2][] =>
    Array.from({ length: count }, (_, k) => {
      const [s, t] = [from + ((to - from) * k) / count, from + ((to - from) * (k + 1)) / count]
      return [
        { x: radius * Math.cos(s), z: radius * Math.sin(s) },
        { x: radius * Math.cos(t), z: radius * Math.sin(t) },
      ]
    })
  /** every corner's u, by its plan point and height */
  const uvsAt = (built: BufferGeometry) => {
    const [position, uv] = [built.getAttribute('position'), built.getAttribute('uv')]
    return Array.from({ length: position.count }, (_, i) => ({ x: position.getX(i), y: position.getY(i), z: position.getZ(i), u: uv.getX(i), v: uv.getY(i) }))
  }

  it('runs u to your right as you face it', () => {
    const built = uprightFaceUVs(strip([[{ x: 0, z: 0 }, { x: 2, z: 0 }]], () => ({ x: 0, z: 1 })))
    for (const corner of uvsAt(built)) expect(corner.u).toBeCloseTo(corner.x, 6)
  })

  it('runs u on round a curved edge of its own, the same at every corner two chords share', () => {
    const built = uprightFaceUVs(strip(arcSegments(2, 0, Math.PI / 2, 30), (mid) => mid))
    const corners = uvsAt(built)
    for (const p of corners)
      for (const q of corners) if (Math.hypot(p.x - q.x, p.z - q.z) < 1e-6 && p.y === q.y) expect(Math.abs(p.u - q.u)).toBeLessThan(1e-5)
    const us = corners.map((p) => p.u)
    expect(Math.max(...us) - Math.min(...us)).toBeCloseTo(60 * Math.sin(Math.PI / 120) * 2, 4)
  })

  it('notes where a closed run of its own starts again, its one break (for the fit check)', () => {
    const ring = uprightFaceUVs(strip(arcSegments(3, 0, 2 * Math.PI, 40), (mid) => mid))
    expect(ring.userData.runBreaks).toHaveLength(1)
    expect(uprightFaceUVs(strip(arcSegments(3, 0, Math.PI, 20), (mid) => mid)).userData.runBreaks).toBeUndefined()
  })

  it('starts again at a real corner, each face at its place', () => {
    // A face along x facing +z (u = x), and round the corner one along z facing +x (u = -z).
    const built = uprightFaceUVs(strip([[{ x: 0, z: 0 }, { x: 2, z: 0 }], [{ x: 2, z: 0 }, { x: 2, z: -2 }]], (mid) => (mid.x > 1.5 ? { x: 1, z: 0 } : { x: 0, z: 1 })))
    const [position, uv] = [built.getAttribute('position'), built.getAttribute('uv')]
    for (let i = 0; i < 6; i++) expect(uv.getX(i)).toBeCloseTo(position.getX(i), 6)
    for (let i = 6; i < 12; i++) expect(uv.getX(i)).toBeCloseTo(-position.getZ(i), 6)
  })

  it('takes u from a run it lies in, ahead of its own', () => {
    // The run: a straight face to (0, 2), then round a curve; this face lies in the run's straight face, which is longest.
    const runs = new RunLookup(layRuns([{ a: { x: -3, z: 2 }, b: { x: 0, z: 2 }, facing: { x: 0, z: 1 } }, ...arcSegments(2, Math.PI / 2, 0, 30).map(([a, b]) => ({ a, b, facing: { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 } }))]))
    const curve = uprightFaceUVs(strip(arcSegments(2.001, 0.1, 1.4, 25), (mid) => mid), undefined, { runs: [runs] })
    for (const corner of uvsAt(curve)) {
      const face = runs.find({ x: corner.x / Math.hypot(corner.x, corner.z), z: corner.z / Math.hypot(corner.x, corner.z) }, [{ x: corner.x, z: corner.z }])!
      // The run's own line there (its chords sag under a millimetre from the curve).
      expect(corner.u).toBeCloseTo(face.c + corner.x * face.d.x + corner.z * face.d.z, 3)
    }
  })

  it('lays a turned and moved mesh at its place in the house', () => {
    // A face along x in the mesh, facing +z; the mesh turned a quarter (it faces +x) and moved to (5, 2, 1).
    const world = new Matrix4().makeTranslation(5, 2, 1).multiply(new Matrix4().makeRotationY(Math.PI / 2))
    const built = uprightFaceUVs(strip([[{ x: 0, z: 0 }, { x: 2, z: 0 }]], () => ({ x: 0, z: 1 })), undefined, { world })
    for (const corner of uvsAt(built)) {
      const at = new Vector3(corner.x, corner.y, corner.z).applyMatrix4(world)
      expect(corner.v).toBeCloseTo(at.y, 6)
      // Facing +x, your right is -z.
      expect(corner.u).toBeCloseTo(-at.z, 6)
    }
  })

  /** On each upright triangle, how many metres of u a metre along takes, and of u a metre up (one scale: 1 and 0). */
  function scales(geometry: BufferGeometry): { along: number; up: number }[] {
    const position = geometry.getAttribute('position')
    const uv = geometry.getAttribute('uv')
    const out: { along: number; up: number }[] = []
    for (let i = 0; i + 2 < position.count; i += 3) {
      const p = [i, i + 1, i + 2].map((k) => ({ x: position.getX(k), y: position.getY(k), z: position.getZ(k), u: uv.getX(k) }))
      const [e, f] = [p[1], p[2]].map((q) => ({ x: q.x - p[0].x, y: q.y - p[0].y, z: q.z - p[0].z, u: q.u - p[0].u }))
      const n = { x: e.y * f.z - e.z * f.y, z: e.x * f.y - e.y * f.x }
      const length = Math.hypot(n.x, n.z)
      if (length === 0) continue
      const d = { x: n.z / length, z: -n.x / length }
      // u = α·s + β·y over the triangle, s metres along it: two edges give two equations.
      const [s1, s2] = [e.x * d.x + e.z * d.z, f.x * d.x + f.z * d.z]
      const det = s1 * f.y - s2 * e.y
      out.push({ along: (e.u * f.y - f.u * e.y) / det, up: (s1 * f.u - s2 * e.u) / det })
    }
    return out
  }

  it('keeps one scale on a face that bridges a recess in a closed run, both its triangles on one line of u', () => {
    // A closed run (out of the box) with a recess in its front, and a face across the front's whole width.
    const loop: [Vec2, Vec2][] = [
      [{ x: 0, z: 0 }, { x: 4, z: 0 }],
      [{ x: 4, z: 0 }, { x: 4, z: -1 }],
      [{ x: 4, z: -1 }, { x: 6, z: -1 }],
      [{ x: 6, z: -1 }, { x: 6, z: 0 }],
      [{ x: 6, z: 0 }, { x: 10, z: 0 }],
      [{ x: 10, z: 0 }, { x: 10, z: 5 }],
      [{ x: 10, z: 5 }, { x: 0, z: 5 }],
      [{ x: 0, z: 5 }, { x: 0, z: 0 }],
    ]
    const centre = { x: 5, z: 2.5 }
    const outward = ([a, b]: [Vec2, Vec2]) => {
      const m = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
      return Math.abs(b.z - a.z) < 1e-9 ? { x: 0, z: m.z <= -1 ? -1 : m.z > centre.z ? 1 : m.x > 4 && m.x < 6 ? 1 : -1 } : { x: m.x > centre.x ? 1 : m.x < 0.5 ? -1 : m.x === 4 ? 1 : -1, z: 0 }
    }
    const runs = new RunLookup(layRuns(loop.map((segment) => ({ a: segment[0], b: segment[1], facing: outward(segment) }))))
    const built = uprightFaceUVs(strip([[{ x: 0, z: 0 }, { x: 10, z: 0 }]], () => ({ x: 0, z: -1 })), undefined, { runs: [runs] })
    // (to the positions' and uvs' float precision)
    for (const { along, up } of scales(built)) {
      expect(Math.abs(along)).toBeCloseTo(1, 4)
      expect(up).toBeCloseTo(0, 4)
    }
  })

  it('keeps one scale on every face of a curve laid from a run of other chords', () => {
    const runs = new RunLookup(layRuns(arcSegments(3, 0, Math.PI, 60).map(([a, b]) => ({ a, b, facing: { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 } }))))
    const built = uprightFaceUVs(strip(arcSegments(3, 0, Math.PI, 23), (mid) => mid), undefined, { runs: [runs] })
    // (to the positions' and uvs' float precision)
    for (const { along, up } of scales(built)) {
      expect(Math.abs(along)).toBeCloseTo(1, 4)
      expect(up).toBeCloseTo(0, 4)
    }
  })
})
