import { Matrix4, Vector3 } from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { loadManifold, solidInfo } from '../../../core/csg'
import type { CellPart, FacadeMaterial } from '../../../core/types'
import { cutPiece } from './cutCopies'
import { settleHeldCaches } from './heldCache'
import { BRICK_UV, CYLINDER_SIDES, copyMatrix, holdPartGeometry, PART_GEOMETRY_MAX, partGeometry, partGeometryCount, partKey, partMatrix, SOLID_UV, uvModeOf } from './partGeometry'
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
    for (let i = 0; i < brick.length; i += 2) expect([brick[i], brick[i + 1]]).toEqual([expect.closeTo(BRICK_UV[0], 6), expect.closeTo(BRICK_UV[1], 6)])
  })

  it('timber’s grain runs along the part’s longest side: u is metres along it on every face that has it (SPEC v36 rule 15)', () => {
    const timber: FacadeMaterial = { kind: 'timber', color: '#a0703c' }
    expect(uvModeOf(part({ material: timber }))).toBe('grain')
    expect(uvModeOf(part({ kind: 'panel', material: timber }))).toBe('sheet')
    expect(uvModeOf(part({ material: { kind: 'corten', color: '#8a4a2a' } }))).toBe('metres')
    // A slat along x, a fin up y, a blade out along z: on each face holding the long side, u spans it and v the other side.
    for (const [size, long] of [[[2, 0.05, 0.1], 0], [[0.05, 3, 0.2], 1], [[0.1, 0.05, 1.5], 2]] as const) {
      const [sx, sy, sz] = size
      const geometry = partGeometry(part({ sx, sy, sz, material: timber }))
      const position = geometry.getAttribute('position')
      const uv = geometry.getAttribute('uv')
      const normal = geometry.getAttribute('normal')
      for (let t = 0; t < position.count / 3; t++) {
        const n = [normal.getX(3 * t), normal.getY(3 * t), normal.getZ(3 * t)].map(Math.abs)
        const across = n.indexOf(Math.max(...n))
        if (across === long) continue // the end grain
        const other = [0, 1, 2].find((axis) => axis !== long && axis !== across)!
        for (let i = 3 * t; i < 3 * t + 3; i++) {
          const metres = [position.getX(i) + 0.5, position.getY(i) + 0.5, position.getZ(i) + 0.5].map((p, axis) => p * size[axis])
          expect([uv.getX(i), uv.getY(i)]).toEqual([expect.closeTo(metres[long], 6), expect.closeTo(metres[other], 6)])
        }
      }
    }
    // The same slat as concrete keeps today's coordinates.
    expect(uvsOf(part({ sx: 0.05, sy: 3, sz: 0.2 }))).not.toEqual(uvsOf(part({ sx: 0.05, sy: 3, sz: 0.2, material: timber })))
  })

  it('a cut timber copy keeps its whole faces’ grain coordinates, so it reads as its whole copies do', () => {
    const fin = part({ sx: 0.05, sy: 2, sz: 0.2, material: { kind: 'timber', color: '#a0703c' } })
    const placement = partMatrix(fin, new Matrix4().makeTranslation(1, 1, 0))
    // An opening's clear rectangle takes the fin's top half.
    const piece = cutPiece(fin, placement, { shown: { x0: -10, y0: -10, x1: 10, y1: 10 }, clears: [{ x0: 0, y0: 1, x1: 2, y1: 3 }] })!
    const whole = partGeometry(fin)
    const wholeUv = whole.getAttribute('uv')
    // A corner of a face: where it is (placed) and which way its face looks (the placement only moves and sizes).
    const cornerKey = (p: Vector3, n: Vector3) => [...p.toArray().map((v) => v.toFixed(4)), ...n.toArray().map((v) => Math.round(v))].join(',')
    const corners = new Map<string, [number, number]>()
    const [wholePosition, wholeNormal] = [whole.getAttribute('position'), whole.getAttribute('normal')]
    for (let i = 0; i < wholePosition.count; i++) {
      const placed = at(placement, wholePosition.getX(i), wholePosition.getY(i), wholePosition.getZ(i))
      corners.set(cornerKey(placed, new Vector3().fromBufferAttribute(wholeNormal, i)), [wholeUv.getX(i), wholeUv.getY(i)])
    }
    // Every corner of the piece's bottom (uncut) half that is a corner of the whole fin's face keeps its coordinates.
    const [position, normal, uv] = [piece.getAttribute('position'), piece.getAttribute('normal'), piece.getAttribute('uv')]
    let kept = 0
    for (let i = 0; i < position.count; i++) {
      const key = cornerKey(new Vector3().fromBufferAttribute(position, i), new Vector3().fromBufferAttribute(normal, i))
      const [u, v] = corners.get(key) ?? []
      if (u === undefined || position.getY(i) > 0.5) continue
      expect([uv.getX(i), uv.getY(i)]).toEqual([expect.closeTo(u, 5), expect.closeTo(v!, 5)])
      kept++
    }
    expect(kept).toBeGreaterThan(0)
  })

  it('keeps at most PART_GEOMETRY_MAX geometries nobody holds, never disposing a held one', () => {
    const held = partGeometry(part({ sx: 0.1234 }))
    const release = holdPartGeometry(held)
    let disposed = false
    held.addEventListener('dispose', () => void (disposed = true))
    for (let i = 0; i < 3 * PART_GEOMETRY_MAX; i++) partGeometry(part({ sx: 0.2 + i * 0.001 }))
    // Nothing is swept before a whole settle has passed unused (heldCache).
    settleHeldCaches()
    settleHeldCaches()
    expect(partGeometryCount()).toBeLessThanOrEqual(PART_GEOMETRY_MAX)
    expect(disposed).toBe(false)
    expect(partGeometry(part({ sx: 0.1234 }))).toBe(held)
    release()
    for (let i = 0; i < 2 * PART_GEOMETRY_MAX; i++) partGeometry(part({ sy: 0.2 + i * 0.001 }))
    settleHeldCaches()
    settleHeldCaches()
    expect(disposed).toBe(true)
  })

  it('the brick point lies inside a brick of the drawn tile and of the photo map', () => {
    const [u, v] = BRICK_UV
    // Drawn (patterns.ts, 256 px a metre): the first brick of the top course, x 1..63 px, y 1..15 px from the top.
    expect(u).toBeGreaterThan(1 / 256)
    expect(u).toBeLessThan(63 / 256)
    expect(v).toBeGreaterThan(1 - 15 / 256)
    expect(v).toBeLessThan(1 - 1 / 256)
    // Photo (brick_diff.jpg, 1024 px a metre, flipped on load): the brick at x 104..290, y 22..72 px from the top.
    expect(u).toBeGreaterThan(104 / 1024)
    expect(u).toBeLessThan(290 / 1024)
    expect(v).toBeGreaterThan(1 - 72 / 1024)
    expect(v).toBeLessThan(1 - 22 / 1024)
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
