// SPEC v57 rules 42, 43: the handles' triangles face outwards, and their sizes are the brief's.
import { describe, expect, it } from 'vitest'
import { barMesh, leverMesh, meshSize } from './handles'
import type { PartMesh } from './openingModel'

const at = (mesh: PartMesh, i: number) => mesh.positions.slice(3 * i, 3 * i + 3) as [number, number, number]
const sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const normalAt = (mesh: PartMesh, i: number) => mesh.normals.slice(3 * i, 3 * i + 3)

/** every triangle, its winding's normal against its vertices' normals */
function outward(mesh: PartMesh): number[] {
  const dots: number[] = []
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const [a, b, c] = mesh.indices.slice(t, t + 3)
    const winding = cross(sub(at(mesh, b), at(mesh, a)), sub(at(mesh, c), at(mesh, a)))
    const sum = [a, b, c].map((i) => normalAt(mesh, i)).reduce((s, n) => [s[0] + n[0], s[1] + n[1], s[2] + n[2]])
    dots.push(winding[0] * sum[0] + winding[1] * sum[1] + winding[2] * sum[2])
  }
  return dots
}

const reach = (mesh: PartMesh, axis: number) => {
  const values = mesh.positions.filter((_, i) => i % 3 === axis)
  return [Math.min(...values), Math.max(...values)]
}

describe('the lever', () => {
  it.each([[1, 1], [1, -1], [-1, 1], [-1, -1]] as const)('has every triangle facing outwards (towards %i, side %i)', (towards, side) => {
    const dots = outward(leverMesh(towards, side))
    expect(dots.length).toBeGreaterThan(0)
    expect(dots.every((dot) => dot > 0)).toBe(true)
  })

  it('is 0.22 m high and reaches 0.054 m out of the leaf', () => {
    const mesh = leverMesh(1, 1)
    expect(meshSize(mesh)[1]).toBeCloseTo(0.22, 6)
    expect(reach(mesh, 2)[1]).toBeCloseTo(0.054, 6)
  })

  it('is half the size at half scale', () => {
    expect(meshSize(leverMesh(1, 1, 0.5))[1]).toBeCloseTo(0.11, 6)
  })

  it('points to the side its towards says', () => {
    expect(reach(leverMesh(-1, 1), 0)[0]).toBeLessThan(-0.1)
    expect(reach(leverMesh(1, 1), 0)[1]).toBeGreaterThan(0.1)
  })
})

describe('the ids of handles', () => {
  // Fails if the size-1 handles are made anew each time (the object would differ).
  it('gives the same object at size 1 each time, for a lever and for a bar', () => {
    expect(leverMesh(1, -1)).toBe(leverMesh(1, -1))
    expect(barMesh(1)).toBe(barMesh(1))
  })

  // Fails if two different handles were given one id (for instance if the id left out the side or the size).
  it('gives two different handles two different ids', () => {
    const ids = [1, -1].flatMap((towards) => [1, -1].flatMap((side) => [1, 0.85].map((size) => leverMesh(towards as 1 | -1, side as 1 | -1, size).id)))
    const bars = [1, -1].flatMap((side) => [1, 0.85].map((size) => barMesh(side as 1 | -1, size).id))
    expect(new Set([...ids, ...bars]).size).toBe(ids.length + bars.length)
  })
})

describe('the pull bar', () => {
  it.each([1, -1] as const)('has every triangle facing outwards (side %i)', (side) => {
    const dots = outward(barMesh(side))
    expect(dots.every((dot) => dot > 0)).toBe(true)
  })

  it('is 0.336 m high within a millimetre and reaches 0.048 m out', () => {
    const mesh = barMesh(1)
    expect(Math.abs(meshSize(mesh)[1] - 0.336)).toBeLessThan(0.001)
    // the bend's tangents lean a little where the bar turns, so its outer reach is 0.0480 to the tenth of a millimetre
    expect(reach(mesh, 2)[1]).toBeCloseTo(0.048, 4)
  })

  it('is half the size at half scale', () => {
    expect(meshSize(barMesh(1, 0.5))[1]).toBeCloseTo(0.168, 3)
  })
})
