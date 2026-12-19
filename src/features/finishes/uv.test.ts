import { BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute } from 'three'
import { describe, expect, it } from 'vitest'
import { flatRoofGeometry, SLAB_TRIM } from '../roofs/roofGeometry'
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
