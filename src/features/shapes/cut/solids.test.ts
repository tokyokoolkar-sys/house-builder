import { BufferGeometry, Float32BufferAttribute } from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { loadManifold, solidInfo } from '../../../core/csg'
import type { Vec2 } from '../../../core/types'
import type { Prism } from '../../walls/footprint'
import { cleanOutline, closedPrism, joinGeometries, outlineSolid, withoutGroup } from './solids'

const at = (x: number, z: number): Vec2 => ({ x, z })

beforeAll(async () => {
  await loadManifold()
})

describe('cleanOutline', () => {
  it('drops repeated points and points on a straight run, as room outlines have at junctions', () => {
    const outline = [at(-2, -2), at(0, -2), at(2, -2), at(2, -2), at(2, 0), at(2, 2), at(-2, 2)]
    expect(cleanOutline(outline)).toEqual([at(-2, -2), at(2, -2), at(2, 2), at(-2, 2)])
  })

  it('keeps every corner of a curve', () => {
    const curve = Array.from({ length: 12 }, (_, i) => at(Math.cos((i / 12) * Math.PI * 2), Math.sin((i / 12) * Math.PI * 2)))
    expect(cleanOutline(curve)).toEqual(curve)
  })
})

describe('outlineSolid', () => {
  it('is a closed solid from the level floor to its top, even with points on a straight run', () => {
    const room = [at(-2, -2), at(0, -2), at(2, -2), at(2, 2), at(-2, 2), at(-2, 0)]
    const info = solidInfo(outlineSolid(room, 0.02, 1, 1))
    if (info instanceof Error) throw info
    expect(info.volume).toBeCloseTo(16 * 0.02, 6)
    expect(info.genus).toBe(0)
  })

  it('puts the top in group 0 with a floor’s metres, the sides and the underside in their groups', () => {
    const solid = outlineSolid([at(0, 0), at(3, 0), at(3, 2), at(0, 2)], 0.5, 1, 2)
    expect(solid.groups.map((g) => [g.materialIndex, g.count / 3])).toEqual([
      [0, 2],
      [1, 8],
      [2, 2],
    ])
    const position = solid.getAttribute('position')
    const uv = solid.getAttribute('uv')
    for (let i = 0; i < 6; i++) {
      expect(position.getY(i)).toBe(0.5)
      expect([uv.getX(i), uv.getY(i)]).toEqual([position.getX(i), position.getZ(i)])
    }
    // The sides: v up from the level floor, as a platform's sides are laid.
    for (let i = 6; i < 30; i++) expect(uv.getY(i)).toBeCloseTo(position.getY(i), 6)
  })
})

describe('closedPrism', () => {
  const prism: Prism = {
    bottom: 0,
    top: 3,
    corners: [
      { x: 0, z: 0.075, face: 'left', s: 0 },
      { x: 1, z: 0.075, face: null, s: 1 },
      { x: 1, z: -0.075, face: 'right', s: 1 },
      { x: 1e-9, z: -0.075, face: null, s: 0 },
      { x: 0, z: -0.075, face: 'chalk', s: 0 },
    ],
  }

  it('draws its seams as chalk and makes corners a hair apart one, keeping the edge that leaves them', () => {
    expect(closedPrism(prism).corners.map((corner) => corner.face)).toEqual(['left', 'chalk', 'right', 'chalk'])
    expect(closedPrism(prism).corners).toHaveLength(4)
  })
})

describe('withoutGroup', () => {
  it('copies an unindexed geometry without one group', () => {
    const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(Array.from({ length: 27 }, (_, i) => i), 3))
    geometry.addGroup(0, 3, 0)
    geometry.addGroup(3, 3, 1)
    geometry.addGroup(6, 3, 0)
    const kept = withoutGroup(geometry, 1)
    expect(Array.from(kept.getAttribute('position').array)).toEqual([...Array.from({ length: 9 }, (_, i) => i), ...Array.from({ length: 9 }, (_, i) => 18 + i)])
    expect(kept.groups).toEqual([
      { start: 0, count: 3, materialIndex: 0 },
      { start: 3, count: 3, materialIndex: 0 },
    ])
  })
})

describe('joinGeometries', () => {
  it('keeps where the runs its parts were laid by start again (SPEC v43 J2, for the fit check)', () => {
    const part = (x: number) => {
      const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([x, 0, 0, x + 1, 0, 0, x, 1, 0], 3))
      geometry.userData.runBreaks = [{ x, z: 0, n: { x: 0, z: 1 }, y: [0, 1] }]
      return geometry
    }
    const joined = joinGeometries([part(0), new BufferGeometry().setAttribute('position', new Float32BufferAttribute([5, 0, 0, 6, 0, 0, 5, 1, 0], 3)), part(2)])
    expect(joined.userData.runBreaks.map((b: { x: number }) => b.x)).toEqual([0, 2])
  })
})
