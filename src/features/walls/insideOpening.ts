// For tests: what a scene draws inside the stretch of wall an opening takes up (SPEC v56 rule 6).
import { Vector3, type Mesh } from 'three'
import { levelBase, bottomOf } from '../../core/levels'
import { pickOf } from '../../core/pick'
import type { HouseDoc } from '../../core/types'
import { wallSides } from '../../core/wallFaces'
import { arcLength, leftNormalAt, pointAt } from './arc'
import { standingOf } from '../openings/runs'

type P3 = [number, number, number]
/** The part of a triangle on the side of a plane. */
const clipBy = (poly: P3[], f: (p: P3) => number): P3[] =>
  poly.flatMap((p, i) => {
  const q = poly[(i + 1) % poly.length]
  const [a, b] = [f(p), f(q)]
  const kept: P3[] = a >= 0 ? [p] : []
  if (a >= 0 !== b >= 0) {
    const t = a / (a - b)
    kept.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t])
  }
  return kept
})

const areaOf = (poly: P3[]) => {
  const sum = new Vector3()
  for (let i = 1; i + 1 < poly.length; i++) sum.add(new Vector3(...poly[i]).sub(new Vector3(...poly[0])).cross(new Vector3(...poly[i + 1]).sub(new Vector3(...poly[0]))))
  return sum.length() / 2
}
/**
 * What stands in the body of the walls along an opening: each mesh's tag and the area of its faces there, m². `inset`: how
 * far inside that body counts, past the 2 mm a slab's edge stands behind the wall's inner face (SLAB_PROUD).
 */
export function insideOpening(doc: HouseDoc, id: string, meshes: Mesh[], inset = 0.003): Record<string, number> {
  const found: Record<string, number> = {}
  const o = doc.openings[id]
  const own = doc.walls[o.wallId]
  const low = levelBase(doc, own.levelId) + bottomOf(own) + o.sill + inset
  const high = low + o.height - 2 * inset
  const { carriers } = standingOf(doc, o)
  for (const mesh of meshes) {
    const tag = pickOf(mesh)
    const position = mesh.geometry.getAttribute('position')
    if (!position) continue
    const index = mesh.geometry.getIndex()
    const count = index ? index.count : position.count
    let area = 0
    for (let i = 0; i + 2 < count; i += 3) {
      const tri = [0, 1, 2].map((k): P3 => { const v = new Vector3().fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld); return [v.x, v.y, v.z] })
      if (areaOf(tri) < 1e-9) continue
      const { wall, from, to } = carriers.find((c) => c.storey === 0)!
      const steps = wall.bulge ? 12 : 1
      for (let k = 0; k < steps; k++) {
        const [s, e] = [from + inset + ((to - from - 2 * inset) * k) / steps, from + inset + ((to - from - 2 * inset) * (k + 1)) / steps]
        const [a, b] = [pointAt(wall, Math.min(s, arcLength(wall))), pointAt(wall, Math.min(e, arcLength(wall)))]
        const n = leftNormalAt(wall, (s + e) / 2)
        const l = Math.hypot(b.x - a.x, b.z - a.z)
        const u = { x: (b.x - a.x) / l, z: (b.z - a.z) / l }
        const sides = wallSides(wall)
        let poly = clipBy(tri, (p) => p[1] - low)
        poly = clipBy(poly, (p) => high - p[1])
        poly = clipBy(poly, (p) => (p[0] - a.x) * u.x + (p[2] - a.z) * u.z)
        poly = clipBy(poly, (p) => l - ((p[0] - a.x) * u.x + (p[2] - a.z) * u.z))
        poly = clipBy(poly, (p) => sides.left - inset - ((p[0] - a.x) * n.x + (p[2] - a.z) * n.z))
        poly = clipBy(poly, (p) => (p[0] - a.x) * n.x + (p[2] - a.z) * n.z + sides.right - inset)
        if (poly.length > 2) area += areaOf(poly)
      }
    }
    if (area > 1e-5) {
      const name = !tag ? mesh.name || 'untagged' : 'room' in tag ? 'room ' + tag.room.levelId + ('part' in tag && tag.part ? ' ' + tag.part : '') : tag.selection.kind + ' ' + tag.selection.id
      found[name] = Math.round(((found[name] ?? 0) + area) * 1e5) / 1e5
    }
  }
  return found
}
