// v55 (SPEC v55 rule 37): the points the bar keeps clear of.
import { BoxGeometry, BufferAttribute, BufferGeometry, Group, InstancedMesh, Matrix4, Mesh, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { outermost } from './outermost'

const reach = (points: Vector3[], x: number, y: number, z: number) => Math.max(...points.map((point) => point.dot(new Vector3(x, y, z).normalize())))

describe('the outermost points of a thing', () => {
  it('are the corners of a box, where it stands', () => {
    const at = new Group()
    at.position.set(10, 0, 0)
    const box = new Mesh(new BoxGeometry(2, 4, 6))
    box.position.y = 2
    at.add(box)
    const points = outermost([box])
    expect([reach(points, 1, 0, 0), reach(points, 0, 1, 0), reach(points, 0, 0, 1), reach(points, -1, 0, 0)]).toEqual([11, 4, 3, -9])
  })

  it('follow a slope, where a box round it has a corner in the air', () => {
    const flight = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 4, 3, 0, 4, 0, 0]), 3))
    // Up and back over the foot of the flight: the box's corner (0, 3) would reach 2.1 m that way.
    expect(reach(outermost([new Mesh(flight)]), -1, 1, 0)).toBeCloseTo(0, 6)
  })

  it('count every copy of a part drawn many times', () => {
    const posts = new InstancedMesh(new BoxGeometry(0.1, 1, 0.1), undefined, 3)
    for (let i = 0; i < 3; i++) posts.setMatrixAt(i, new Matrix4().makeTranslation(i * 2, 0.5, 0))
    const points = outermost([posts])
    expect(reach(points, 1, 0, 0)).toBeCloseTo(4.05, 6)
    expect(-reach(points, -1, 0, 0)).toBeCloseTo(-0.05, 6)
  })

  it('are none for nothing', () => {
    expect(outermost([])).toEqual([])
    expect(outermost([new Mesh(new BufferGeometry())])).toEqual([])
  })
})
