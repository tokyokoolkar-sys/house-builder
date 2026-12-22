// An outline divided across its x into narrow upright strips, so that it can be bent (SPEC v50 rules 16, 17): its
// triangles, and its edge with every place a strip meets it. Every corner is one point however many strips share it, so
// what is lofted from it is watertight. Pure.
import { Vector2 } from 'three'
import { signedArea } from '../../core/geometry'

/** corners this close across stand on one line, metres */
const SAME = 1e-6
/** Points nearer each other than this are one: past what csg.ts welds (its grid's diagonal, 1.8e-5), and a lot's float32 rounding. */
const APART = 3e-5

export interface StripsOf<P> {
  points: P[]
  /** counter-clockwise */
  triangles: [number, number, number][]
  /** the edge as points in order, counter-clockwise, then each hole's, clockwise */
  loops: number[][]
}
export type Strips = StripsOf<Vector2>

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
      // Edges that cross have no inside between them.
      if (!left.length || !right.length) continue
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

/**
 * The same with points too near each other made one, so that no face of what is lofted from it collapses when its corners
 * are welded: `apart` is how far two of them are from each other where the solid is narrowest.
 */
export function welded<P>({ points, triangles, loops }: StripsOf<P>, apart: (a: P, b: P) => number): StripsOf<P> {
  const into = points.map((_, i) => i)
  const root = (i: number): number => {
    while (into[i] !== i) i = into[i] = into[into[i]]
    return i
  }
  let near = false
  for (const [a, b, c] of triangles) {
    for (const [i, j] of [[a, b], [b, c], [c, a]]) {
      if (apart(points[i], points[j]) >= APART) continue
      near = true
      const [p, q] = [root(i), root(j)]
      into[Math.max(p, q)] = Math.min(p, q)
    }
  }
  if (!near) return { points, triangles, loops }
  const kept = triangles.map(([a, b, c]): [number, number, number] => [root(a), root(b), root(c)]).filter(([a, b, c]) => a !== b && b !== c && c !== a)
  const edges = loops.map((loop) => withoutSpikes(loop.map(root))).filter((loop) => loop.length > 2)
  const place = new Map([...new Set([...kept, ...edges].flat())].map((i, k) => [i, k]))
  const at = (i: number) => place.get(i)!
  return { points: [...place.keys()].map((i) => points[i]), triangles: kept.map(([a, b, c]) => [at(a), at(b), at(c)]), loops: edges.map((loop) => loop.map(at)) }
}

/** A closed run of points without the ones it stands still at, or goes out to and straight back from. */
function withoutSpikes(loop: readonly number[]): number[] {
  let ring = [...loop]
  for (let i = 0; i < ring.length && ring.length > 2; ) {
    const [next, after] = [(i + 1) % ring.length, (i + 2) % ring.length]
    const still = ring[next] === ring[i]
    if (!still && ring[after] !== ring[i]) i++
    else {
      ring = ring.filter((_, k) => k !== next && (still || k !== after))
      i = 0
    }
  }
  return ring
}
