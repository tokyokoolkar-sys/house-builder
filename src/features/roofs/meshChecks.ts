// What the roof tests read off a mesh as drawn: the slopes straight over a plan point, and whether a solid is closed.
import type { BufferGeometry } from 'three'
import type { Vec2 } from '../../core/types'
import { GABLE_SLOPES } from './roofGeometry'

/** The highest and lowest the mesh's slopes (group GABLE_SLOPES) lie over a plan point; null where they do not. */
export function columnsOf(mesh: BufferGeometry): (p: Vec2) => { top: number; under: number } | null {
  const position = mesh.getAttribute('position').array
  const slopes: number[] = []
  for (const { start, count, materialIndex } of mesh.groups) if (materialIndex === GABLE_SLOPES) for (let v = start; v < start + count; v += 3) slopes.push(v)
  return (p) => {
    const heights: number[] = []
    for (const v of slopes) {
      const [a, b, c] = [0, 1, 2].map((k) => ({ x: position[(v + k) * 3], y: position[(v + k) * 3 + 1], z: position[(v + k) * 3 + 2] }))
      const twice = (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)
      if (Math.abs(twice) < 1e-9) continue
      const s = ((b.x - p.x) * (c.z - p.z) - (b.z - p.z) * (c.x - p.x)) / twice
      const t = ((c.x - p.x) * (a.z - p.z) - (c.z - p.z) * (a.x - p.x)) / twice
      const u = 1 - s - t
      if (s >= 0 && t >= 0 && u >= 0) heights.push(s * a.y + t * b.y + u * c.y)
    }
    return heights.length ? { top: Math.max(...heights), under: Math.min(...heights) } : null
  }
}

/**
 * How many sides of the mesh's triangles the cutter would refuse (closedProblem in core/csg.ts): on a closed solid every
 * one runs once each way, between corners it tells apart. A side used twice each way, or a face with no width, is not closed.
 */
export function openEdges(mesh: BufferGeometry): number {
  const position = mesh.getAttribute('position').array
  const key = (v: number) => [0, 1, 2].map((k) => Math.round(position[v * 3 + k] * 1e5)).join()
  const sides = new Map<string, number>()
  let flat = 0
  for (let v = 0; v < position.length / 3; v += 3) {
    const corners = [key(v), key(v + 1), key(v + 2)]
    if (new Set(corners).size < 3) flat++
    corners.forEach((from, k) => sides.set(`${from}|${corners[(k + 1) % 3]}`, (sides.get(`${from}|${corners[(k + 1) % 3]}`) ?? 0) + 1))
  }
  return flat + [...sides].filter(([side, count]) => count !== 1 || sides.get(side.split('|').reverse().join('|')) !== 1).length
}
