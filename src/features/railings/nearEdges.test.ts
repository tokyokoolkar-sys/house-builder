import { Matrix4, OrthographicCamera, PerspectiveCamera, Vector3, type Camera } from 'three'
import { describe, expect, it } from 'vitest'
import { bundled, nearEdges, type Edges, type Near, type Sight } from './nearEdges'

const [width, height] = [800, 600]

function perspective(from: [number, number, number], to: [number, number, number]) {
  const camera = new PerspectiveCamera(35, width / height, 0.5, 200)
  camera.position.set(...from)
  camera.lookAt(...to)
  camera.updateMatrixWorld()
  return camera
}

/** straight down, ten metres across */
function plan() {
  const camera = new OrthographicCamera(-5, 5, 3.75, -3.75, 0.5, 200)
  camera.position.set(0, 50, 0)
  camera.up.set(0, 0, -1)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  return camera
}

const here = new Matrix4()
const at = (camera: Camera, [x, y, z]: [number, number, number], right = 0, down = 0): Sight => {
  const p = new Vector3(x, y, z).project(camera)
  return { camera, width, height, x: ((p.x + 1) / 2) * width + right, y: ((1 - p.y) / 2) * height + down }
}
const nearestEdge = (edges: Edges, place: Matrix4, sight: Sight, reach: number): Near | null => nearEdges(edges, place, sight, reach)[0] ?? null
const upright = (x: number, z = 0) => [x, 0, z, x, 1, z]

describe('the edge nearest to a point of the screen', () => {
  const front = perspective([0, 0.5, 10], [0, 0.5, 0])
  const one = bundled(new Float32Array(upright(0)))

  it('is as many pixels away as it is drawn', () => {
    expect(nearestEdge(one, here, at(front, [0, 0.5, 0], 4), 6)!.pixels).toBeCloseTo(4, 3)
    expect(nearestEdge(one, here, at(front, [0, 1, 0], 3, -4), 6)!.pixels).toBeCloseTo(5, 3)
  })

  it('is none past the reach', () => {
    expect(nearestEdge(one, here, at(front, [0, 0.5, 0], 6.5), 6)).toBeNull()
    expect(nearestEdge(one, here, at(front, [0, 0.5, 0], 6.5), 14)).not.toBeNull()
  })

  it('says where on the edge, also on one that runs away from the camera', () => {
    const away = bundled(new Float32Array([1, 0, 5, 1, 0, -20]))
    const camera = perspective([0, 3, 10], [0, 0, 0])
    const near = nearestEdge(away, here, at(camera, [1, 0, -7]), 6)!
    expect(near.point.toArray().map((v) => Number(v.toFixed(3)))).toEqual([1, 0, -7])
  })

  it('finds the part before the camera of one that runs on behind it', () => {
    const past = bundled(new Float32Array([1, 0, -20, 1, 0, 30]))
    const camera = perspective([0, 2, 10], [0, 1, 0])
    const near = nearestEdge(past, here, at(camera, [1, 0, 2]), 6)!
    expect(near.pixels).toBeLessThan(0.01)
    expect(near.point.z).toBeCloseTo(2, 2)
    expect(nearestEdge(bundled(new Float32Array([1, 0, 12, 1, 0, 30])), here, at(camera, [1, 0, 2]), 6)).toBeNull()
  })

  it('is measured where the railing stands', () => {
    const moved = new Matrix4().makeRotationY(Math.PI / 2).setPosition(2, 1, 0)
    const near = nearestEdge(bundled(new Float32Array([1, 0, 0, 1, 1, 0])), moved, at(front, [2, 1.5, -1], 2), 6)!
    expect(near.pixels).toBeCloseTo(2, 3)
    expect(near.point.x).toBeCloseTo(2)
  })

  it('is the same in Plan, where nothing is smaller for being farther', () => {
    const camera = plan()
    const line = bundled(new Float32Array([-2, 1, 1, 2, 1, 1]))
    const near = nearestEdge(line, here, at(camera, [1, 1, 1], 0, 5), 6)!
    expect(near.pixels).toBeCloseTo(5, 3)
    expect(near.point.x).toBeCloseTo(1)
    expect(nearestEdge(line, here, at(camera, [1, 1, 1], 0, 7), 6)).toBeNull()
  })

  it('finds in a long railing what looking at every edge finds', () => {
    const ends = new Float32Array(Array.from({ length: 900 }, (_, i) => upright(i * 0.1 - 45, (i % 7) * 0.02)).flat())
    const all = Array.from({ length: 900 }, (_, i) => bundled(ends.slice(i * 6, i * 6 + 6)))
    const long = bundled(ends)
    for (const camera of [perspective([12, 9, 14], [0, 0, 0]), perspective([-44, 2, 1], [0, 0, 0]), plan()])
      for (let i = 0; i < 60; i++) {
        const sight = { camera, width, height, x: (i * 137) % width, y: (i * 71) % height }
        const best = Math.min(...all.map((edge) => nearestEdge(edge, here, sight, 6)?.pixels ?? Infinity))
        expect(nearestEdge(long, here, sight, 6)?.pixels ?? Infinity).toBeCloseTo(best, 6)
      }
  })

  it('gives what is near of every bundle, the nearest first', () => {
    const lying = Array.from({ length: 96 }, (_, i) => [-1, 0.5 + (i < 48 ? 0 : 0.03), 0, 1, 0.5 + (i < 48 ? 0 : 0.03), 0]).flat()
    const found = nearEdges(bundled(new Float32Array(lying)), here, at(front, [0, 0.53, 0]), 6)
    expect(found.map(({ point }) => Number(point.y.toFixed(2)))).toEqual([0.53, 0.5])
  })

  it('has nothing to find in nothing', () => {
    expect(nearestEdge(bundled(new Float32Array()), here, at(front, [0, 0, 0]), 6)).toBeNull()
  })
})
