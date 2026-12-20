// v45 (SPEC v45 H6): every neighbour house merged into three geometries by kind (massing, detail, glass), each with
// its palette colours in a colour attribute, so the whole street's houses draw in three calls. Pure, so the tests can
// count triangles and read bounds.
import { BufferGeometry, Color, Float32BufferAttribute } from 'three'
import { PAINTS, type Kind, type Part, type Point } from './parts'

/** a house's parts, placed: its room's frame turned by `facing` (0 keeps its front to +z, 90 turns it to +x) then moved to (x, z) */
export interface PlacedHouse {
  parts: readonly Part[]
  x: number
  z: number
  facing: 0 | 90 | 180 | 270
}

type V = [number, number, number]

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const mean = (points: readonly Point[]): V => {
  const s: V = [0, 0, 0]
  for (const p of points) for (let i = 0; i < 3; i++) s[i] += p[i] / points.length
  return s
}

class Writer {
  readonly positions: number[] = []
  readonly normals: number[] = []
  readonly colors: number[] = []
  private readonly colour = new Color()
  private cos = 1
  private sin = 0
  private x = 0
  private z = 0

  /** the turn and place the next parts are written with */
  place(cos: number, sin: number, x: number, z: number): void {
    ;[this.cos, this.sin, this.x, this.z] = [cos, sin, x, z]
  }

  /** one triangle, its normal from its winding; a triangle with no area is skipped */
  tri(a: Point, b: Point, c: Point, paint: keyof typeof PAINTS): void {
    const n = cross(sub(b as V, a as V), sub(c as V, a as V))
    const length = Math.hypot(n[0], n[1], n[2])
    if (length < 1e-12) return
    this.colour.set(PAINTS[paint])
    const [nx, ny, nz] = [n[0] / length, n[1] / length, n[2] / length]
    for (const [px, py, pz] of [a, b, c]) {
      this.positions.push(px * this.cos + pz * this.sin + this.x, py, -px * this.sin + pz * this.cos + this.z)
      this.normals.push(nx * this.cos + nz * this.sin, ny, -nx * this.sin + nz * this.cos)
      this.colors.push(this.colour.r, this.colour.g, this.colour.b)
    }
  }

  /** a convex flat polygon fanned from its first corner, wound to face away from `inside` */
  face(points: readonly Point[], inside: V, paint: keyof typeof PAINTS): void {
    if (points.length < 3) return
    let n: V = [0, 0, 0]
    for (let i = 1; i + 1 < points.length && Math.hypot(...n) < 1e-12; i++) n = cross(sub(points[i] as V, points[0] as V), sub(points[i + 1] as V, points[0] as V))
    const ordered = dot(n, sub(mean(points), inside)) < 0 ? [...points].reverse() : points
    for (let i = 1; i + 1 < ordered.length; i++) this.tri(ordered[0], ordered[i], ordered[i + 1], paint)
  }

  part(part: Part): void {
    if (part.type === 'box') {
      const [x0, y0, z0] = part.min
      const [x1, y1, z1] = part.max
      const c: V = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]
      const faces: Point[][] = [
        [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
        [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]],
        [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]],
        [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
        [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]],
        [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]],
      ]
      for (const f of faces) this.face(f, c, part.paint)
    } else if (part.type === 'poly') {
      // drawn from both sides: a gable end or a glazed gable has no inside of its own
      const p = part.points
      for (let i = 1; i + 1 < p.length; i++) {
        this.tri(p[0], p[i], p[i + 1], part.paint)
        this.tri(p[0], p[i + 1], p[i], part.paint)
      }
    } else {
      const bottom = part.points
      const top = bottom.map(([x, y, z]): Point => [x, y + part.thickness, z])
      const inside = mean([...bottom, ...top])
      this.face(bottom, inside, part.paint)
      this.face(top, inside, part.paint)
      for (let i = 0; i < bottom.length; i++) {
        const j = (i + 1) % bottom.length
        this.face([bottom[i], bottom[j], top[j], top[i]], inside, part.paint)
      }
    }
  }
}

const KINDS: readonly Kind[] = ['massing', 'detail', 'glass']

/** The placed houses as three geometries, one per kind (rule H6). */
export function houseGeometry(placed: readonly PlacedHouse[]): Record<Kind, BufferGeometry> {
  const writers = Object.fromEntries(KINDS.map((kind) => [kind, new Writer()])) as Record<Kind, Writer>
  for (const house of placed) {
    const angle = (house.facing * Math.PI) / 180
    // exact quarter turns, so a turned house's walls stay square to the street
    const [cos, sin] = [Math.round(Math.cos(angle)), Math.round(Math.sin(angle))]
    for (const kind of KINDS) writers[kind].place(cos, sin, house.x, house.z)
    for (const part of house.parts) writers[part.kind].part(part)
  }
  const result = {} as Record<Kind, BufferGeometry>
  for (const kind of KINDS) {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(writers[kind].positions, 3))
    geometry.setAttribute('normal', new Float32BufferAttribute(writers[kind].normals, 3))
    geometry.setAttribute('color', new Float32BufferAttribute(writers[kind].colors, 3))
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
    result[kind] = geometry
  }
  return result
}

/** how many triangles a geometry holds */
export const triangles = (geometry: BufferGeometry): number => geometry.getAttribute('position').count / 3
