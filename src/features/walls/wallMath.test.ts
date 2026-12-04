import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { wallDirection, wallHit, wallLeftNormal, wallLength, wallRotationY } from './wallMath'
import { wall } from './testDocs'

const east = wall('e', [1, 1, 5, 1])
const south = wall('s', [0, 0, 0, 3])

describe('wall maths', () => {
  it('measures a wall', () => {
    expect(wallLength(east)).toBe(4)
  })

  it('points from a to b', () => {
    expect(wallDirection(east)).toEqual({ x: 1, z: 0 })
    expect(wallDirection(south)).toEqual({ x: 0, z: 1 })
  })

  it('puts left of an eastward wall towards -z, as seen from above', () => {
    expect(wallLeftNormal(east)).toEqual({ x: 0, z: -1 })
    expect(wallLeftNormal(south)).toEqual({ x: 1, z: 0 })
  })

  it('gives a zero-length wall no direction rather than NaN', () => {
    expect(wallDirection(wall('z', [2, 2, 2, 2]))).toEqual({ x: 0, z: 0 })
  })

  it.each([east, south, wall('w', [5, 1, 1, 1]), wall('n', [0, 3, 0, 0])])(
    'turns local +x along the wall and local -z to its left ($id)',
    (w) => {
      const turned = (v: Vector3) => v.applyAxisAngle(new Vector3(0, 1, 0), wallRotationY(w))
      const along = turned(new Vector3(1, 0, 0))
      const left = turned(new Vector3(0, 0, -1))
      expect(along.x).toBeCloseTo(wallDirection(w).x)
      expect(along.z).toBeCloseTo(wallDirection(w).z)
      expect(left.x).toBeCloseTo(wallLeftNormal(w).x)
      expect(left.z).toBeCloseTo(wallLeftNormal(w).z)
    },
  )
})

describe('wallHit', () => {
  it('reports how far along, how high and on which side', () => {
    expect(wallHit(east, { x: 2.5, y: 1.2, z: 0.925 })).toEqual({
      wallId: 'e',
      along: 1.5,
      y: 1.2,
      side: 'left',
      point: { x: 2.5, z: 0.925 },
    })
    expect(wallHit(east, { x: 2.5, y: 1.2, z: 1.075 }).side).toBe('right')
  })

  it('clamps along to the wall', () => {
    expect(wallHit(east, { x: 0.9, y: 1, z: 1 }).along).toBe(0)
    expect(wallHit(east, { x: 5.07, y: 1, z: 1 }).along).toBe(4)
  })
})
