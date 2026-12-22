// An outline divided across its x into narrow upright strips, so that it can be bent (SPEC v50 rules 16, 17): its
// triangles, and its edge with every place a strip meets it. Every corner is one point however many strips share it, so
// what is lofted from it is watertight. Pure.
import { Vector2 } from 'three'
import { signedArea } from '../../core/geometry'

/** corners this close across stand on one line, metres */
const SAME = 1e-6

export interface Strips {
  points: Vector2[]
  /** counter-clockwise */
  triangles: [number, number, number][]
  /** the edge as points in order, counter-clockwise, then each hole's, clockwise */
  loops: number[][]
}

/** The outline, less the holes inside it, in strips at most `step` wide, with a line through every corner. */
export function outlineInStrips(outline: readonly Vector2[], step: number, holes: readonly (readonly Vector2[])[] = []): Strips {
  const rings = [outline, ...holes].map((ring, i) => (signedArea(ring.map(({ x, y }) => ({ x, z: y }))) < 0 === (i === 0) ? [...ring].reverse() : [...ring]))
  const lines: number[] = []
  for (const x of rings.flat().map((p) => p.x).sort((a, b) => a - b)) {
    const last = lines.at(-1)
    if (last !== undefined && x - last < SAME) continue
    const n = last === undefined ? 1 : Math.ceil((x - last) / step - 1e-9)
    for (let k = 1; k < n; k++) lines.push(last! + ((x - last!) * k) / n)
    lines.push(x)
  }
  const lineOf = (x: number) => {
    let [low, high] = [0, lines.length - 1]
    while (low < high) {
      const middle = (low + high + 1) >> 1
      if (lines[middle] <= x + SAME / 2) low = middle
      else high = middle - 1
    }
    return low
  }

  const points: Vector2[] = []
  /** the points of each line, by height */
  const on: Map<number, number>[] = lines.map(() => new Map())
  const pointAt = (line: number, y: number): number => {
    const known = on[line].get(y)
    if (known !== undefined) return known
    points.push(new Vector2(lines[line], y))
    on[line].set(y, points.length - 1)
    return points.length - 1
  }

  /** the edges over each strip, with their heights at its two lines */
  const over: { left: number; right: number }[][] = lines.map(() => [])
  const loops = rings.map((corners) => corners.flatMap((p, i) => {
    const loop: number[] = []
    const q = corners[(i + 1) % corners.length]
    const [from, to] = [lineOf(p.x), lineOf(q.x)]
    const height = (line: number) => (line === from ? p.y : line === to ? q.y : p.y + ((q.y - p.y) * (lines[line] - p.x)) / (q.x - p.x))
    loop.push(pointAt(from, p.y))
    const way = Math.sign(to - from)
    for (let line = from; line !== to; line += way) {
      const next = line + way
      if (next !== to) loop.push(pointAt(next, height(next)))
      const [left, right] = way > 0 ? [line, next] : [next, line]
      over[left].push({ left: height(left), right: height(right) })
    }
    return loop
  }))

  const triangles: [number, number, number][] = []
  const heights = on.map((line) => [...line.keys()].sort((a, b) => a - b))
  over.forEach((edges, line) => {
    edges.sort((a, b) => a.left + a.right - b.left - b.right)
    for (let i = 0; i + 1 < edges.length; i += 2) {
      const [low, high] = [edges[i], edges[i + 1]]
      const left = heights[line].filter((y) => y >= low.left && y <= high.left)
      const right = heights[line + 1].filter((y) => y >= low.right && y <= high.right)
      const [a, b] = [(k: number) => pointAt(line, left[k]), (k: number) => pointAt(line + 1, right[k])]
      // Up the two sides together, the lower one first.
      for (let [l, r] = [0, 0]; l + 1 < left.length || r + 1 < right.length; ) {
        if (r + 1 < right.length && (l + 1 === left.length || right[r + 1] - low.right <= left[l + 1] - low.left)) triangles.push([a(l), b(r), b(++r)])
        else triangles.push([a(l), b(r), a(++l)])
      }
    }
  })
  return { points, triangles, loops }
}
