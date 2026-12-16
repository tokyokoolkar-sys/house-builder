import { Matrix4, Vector3 } from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { loadManifold, solidInfo } from '../../../core/csg'
import type { CellPart } from '../../../core/types'
import { BRICK_UV, CYLINDER_SIDES, copyMatrix, partGeometry, partKey, partMatrix, SOLID_UV } from './partGeometry'
import { copy, part } from './patternTestKit'

beforeAll(async () => {
  await loadManifold()
})

const at = (m: Matrix4, x: number, y: number, z: number) => new Vector3(x, y, z).applyMatrix4(m)
const uvsOf = (p: CellPart) => Array.from(partGeometry(p).getAttribute('uv').array as Float32Array)

describe('part geometry (SPEC v36 rule 7)', () => {
  const sideArea = (CYLINDER_SIDES / 2) * 0.25 * Math.sin((2 * Math.PI) / CYLINDER_SIDES)
  const cases: [CellPart['kind'], number, Partial<CellPart>][] = [
    ['box', 1, {}],
    ['wedge', 0.5, {}],
    ['cylinder', sideArea, {}],
    // An L of three quarters of its box, given clockwise: stretched to the unit square and wound the right way.
    ['prism', 0.75, { outline: [{ x: 0, z: 0 }, { x: 0, z: 2 }, { x: 1, z: 2 }, { x: 1, z: 1 }, { x: 2, z: 1 }, { x: 2, z: 0 }] }],
    ['panel', 1, { holes: { shape: 'round', pitch: 0.05, open: 0.3 } }],
    ['mesh', 1, {}],
  ]
  for (const [kind, volume, over] of cases) {
    it(`a ${kind} is a closed unit solid centred on the origin, unindexed`, () => {
      const geometry = partGeometry(part({ kind, ...over }))
      expect(geometry.index).toBeNull()
      const info = solidInfo(geometry)
      if (info instanceof Error) throw info
      expect(info.volume).toBeCloseTo(volume, 5)
      expect(info.genus).toBe(0)
      geometry.computeBoundingBox()
      expect(geometry.boundingBox!.min.toArray()).toEqual([-0.5, -0.5, -0.5])
      expect(geometry.boundingBox!.max.toArray()).toEqual([0.5, 0.5, 0.5])
    })
  }

  it('a wedge stands up: in plan its right angle is at the back left', () => {
    const position = partGeometry(part({ kind: 'wedge' })).getAttribute('position')
    const corners = new Set<string>()
    for (let i = 0; i < position.count; i++) corners.add(`${position.getX(i)},${position.getZ(i)}`)
    expect([...corners].sort()).toEqual(['-0.5,-0.5', '-0.5,0.5', '0.5,-0.5'])
  })

  it('is made once per shape: the same object for parts that differ only in place, turn or colour', () => {
    const a = partGeometry(part())
    expect(partGeometry(part({ x: 1, yaw: 30, material: { kind: 'concrete', color: '#000000' } }))).toBe(a)
    expect(partGeometry(part({ sx: 0.3 }))).not.toBe(a)
    expect(partKey(part({ material: { kind: 'brick', color: '#000000' } }))).not.toBe(partKey(part()))
  })

  it('takes coordinates in metres on its faces; a brick takes one point inside one brick', () => {
    const uvs = uvsOf(part({ sx: 0.4, sy: 0.2 }))
    expect(Math.max(...uvs)).toBeCloseTo(0.4, 6)
    expect(Math.min(...uvs)).toBeCloseTo(0, 6)
    const brick = uvsOf(part({ material: { kind: 'brick', color: '#b5603c' } }))
    for (let i = 0; i < brick.length; i += 2) expect([brick[i], brick[i + 1]]).toEqual([BRICK_UV[0], expect.closeTo(BRICK_UV[1], 6)])
  })

  it('a sheet takes metres on its front and back and a solid point on its edges', () => {
    const geometry = partGeometry(part({ kind: 'panel', sx: 0.5, sy: 0.5, sz: 0.01, holes: { shape: 'square', pitch: 0.05, open: 0.3 } }))
    const normal = geometry.getAttribute('normal')
    const uv = geometry.getAttribute('uv')
    let edges = 0
    for (let i = 0; i < normal.count; i++) {
      if (Math.abs(normal.getZ(i)) > 0.5) continue
      edges++
      expect([uv.getX(i), uv.getY(i)]).toEqual([...SOLID_UV])
    }
    expect(edges).toBe(24)
  })
})

describe('the instance matrix (SPEC v36 rule 7)', () => {
  it('a part is placed, turned and sized in its cell', () => {
    const m = partMatrix(part({ x: 0.1, y: 0.2, z: 0.05, sx: 0.2, sy: 0.1, sz: 0.1, yaw: 90 }))
    // The unit corner (0.5, 0, 0) is sized to 0.1 across, turned about y onto −z, then moved by (0.1, 0.2, 0.05).
    expect(at(m, 0.5, 0, 0).toArray().map((v) => +v.toFixed(9))).toEqual([0.1, 0.2, -0.05])
  })

  it('a copy is pushed out past the gap, turned, then stretched and sized', () => {
    const m = copyMatrix(copy({ x: 1, y: 2, push: 0.1, turn: 90, scale: 2, scaleX: 1.5 }), 0.05)
    // (1, 0, 0) is stretched to 3 across, turned about y onto −z, and moved to (1, 2, 0.15).
    const p = at(m, 1, 0, 0)
    expect([p.x, p.y, p.z].map((v) => +v.toFixed(9))).toEqual([1, 2, -2.85])
    // Up the cell: scaleY is 1, so only the scale of 2.
    expect(at(m, 0, 1, 0).y).toBeCloseTo(4, 9)
  })

  it('tilt turns the copy about its horizontal axis along the face, after the turn about its vertical one', () => {
    const tilted = copyMatrix(copy({ tilt: 90 }), 0)
    // Up the face tips out of it.
    expect(at(tilted, 0, 1, 0).toArray().map((v) => +v.toFixed(9))).toEqual([0, 0, 1])
    const both = copyMatrix(copy({ tilt: 90, turn: 90 }), 0)
    // The tilt's up-and-out is then turned: out of the face (+z) turns onto +x.
    expect(at(both, 0, 1, 0).toArray().map((v) => +v.toFixed(9))).toEqual([1, 0, 0])
  })
})
