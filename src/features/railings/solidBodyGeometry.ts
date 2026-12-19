// v42 (SPEC v42 rules R3, R5): a solid railing's body as one mesh: each run's outline (railingBody's solidOutlines)
// stood up from 0 to `height`, its top and underside flat, its sides square. The face where two runs meet is left out:
// it lies inside the body. UVs: along the sides in metres (u along, v up), the plan's x and z on the top and underside.
import { BufferGeometry, Float32BufferAttribute } from 'three'
import type { Vec2 } from '../../core/types'

const same = (p: Vec2, q: Vec2) => Math.abs(p.x - q.x) < 1e-9 && Math.abs(p.z - q.z) < 1e-9

/** `lift`: the height it stands at, so its sides' v counts from the house's ground (SPEC v43 J2). */
export function solidBodyGeometry(outlines: readonly Vec2[][], height: number, lift = 0): BufferGeometry {
  const position: number[] = []
  const normal: number[] = []
  const uv: number[] = []
  /** One triangle, wound so its normal points along `facing` (x, y, z). */
  const triangle = (corners: [number, number, number][], uvs: [number, number][], facing: [number, number, number]) => {
    const [a, b, c] = corners
    const n = [
      (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
      (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
      (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
    ]
    const flip = n[0] * facing[0] + n[1] * facing[1] + n[2] * facing[2] < 0
    const order = flip ? [0, 2, 1] : [0, 1, 2]
    const length = Math.hypot(...facing) || 1
    for (const k of order) {
      position.push(...corners[k])
      normal.push(facing[0] / length, facing[1] / length, facing[2] / length)
      uv.push(...uvs[k])
    }
  }
  outlines.forEach((quad, i) => {
    const centre = quad.reduce((sum, p) => ({ x: sum.x + p.x / quad.length, z: sum.z + p.z / quad.length }), { x: 0, z: 0 })
    for (const [y, up] of [
      [height, 1],
      [0, -1],
    ] as const) {
      const [a, b, c, d] = quad.map((p): [number, number, number] => [p.x, y, p.z])
      const flat = (p: [number, number, number]): [number, number] => [p[0], p[2]]
      triangle([a, b, c], [flat(a), flat(b), flat(c)], [0, up, 0])
      triangle([a, c, d], [flat(a), flat(c), flat(d)], [0, up, 0])
    }
    // A closed railing's first and last runs share a face too (the `same` test below finds it).
    const previous = outlines[i - 1] ?? (outlines.length > 2 ? outlines.at(-1) : undefined)
    const next = outlines[i + 1] ?? (outlines.length > 2 ? outlines[0] : undefined)
    quad.forEach((p, k) => {
      const q = quad[(k + 1) % quad.length]
      // The start face (3 → 0) shared with the run before, the end face (1 → 2) with the run after: inside the body.
      if (k === 3 && previous && same(previous[1], quad[0]) && same(previous[2], quad[3])) return
      if (k === 1 && next && same(next[0], quad[1]) && same(next[3], quad[2])) return
      const length = Math.hypot(q.x - p.x, q.z - p.z)
      if (length < 1e-9) return
      // Outward: square to the side, away from the outline's middle.
      let nx = (q.z - p.z) / length
      let nz = -(q.x - p.x) / length
      if (nx * ((p.x + q.x) / 2 - centre.x) + nz * ((p.z + q.z) / 2 - centre.z) < 0) [nx, nz] = [-nx, -nz]
      const corners: [number, number, number][] = [
        [p.x, 0, p.z],
        [q.x, 0, q.z],
        [q.x, height, q.z],
        [p.x, height, p.z],
      ]
      const uvs: [number, number][] = [
        [0, lift],
        [length, lift],
        [length, height + lift],
        [0, height + lift],
      ]
      triangle([corners[0], corners[1], corners[2]], [uvs[0], uvs[1], uvs[2]], [nx, 0, nz])
      triangle([corners[0], corners[2], corners[3]], [uvs[0], uvs[2], uvs[3]], [nx, 0, nz])
    })
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normal, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}
