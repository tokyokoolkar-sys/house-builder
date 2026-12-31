// v57 (SPEC v57 rules 42, 43): the two handles, a brass lever and a steel pull bar, as triangles. Pure: no three.js, no React.
// Each is built once, standing on the plane z = 0, pointing to +x and coming out towards +z, then mirrored: `towards` mirrors x and
// `side` mirrors z. Their vertices are relative to the part's position (OpeningPart.mesh).
import type { HandleMesh, PartMesh } from './openingModel'

type Vec3 = [number, number, number]
/** the handles' brass and a sliding door's steel: they take no finish */
export const METALS = { brass: '#c99a5e', steel: '#b9bec4' } as const

/** a lever's plate reaches this far above its axis, metres at full size */
export const LEVER_PLATE_TOP = 0.055
/** a pull bar stands this high above the floor, and reaches this far above its middle */
export const PULL_HEIGHT = 1
export const PULL_TOP = 0.168
/** how a tube ends: open, under a flat cap, or under a round one (rings at 30, 60 and 90 degrees) */
type Cap = 'open' | 'flat' | 'round'
interface Vertex {
  p: Vec3
  n: Vec3
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const plus = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]]
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k]
const unit = (a: Vec3): Vec3 => scale(a, 1 / Math.hypot(...a))
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/** Triangles being built. Each one is wound to face the way its vertices' normals point, flat or curved alike. */
class Triangles {
  private positions: number[] = []
  private normals: number[] = []
  private uvs: number[] = []
  private indices: number[] = []
  /** the index of each vertex made, by its place and normal to a billionth: one used again where it is the same */
  private made = new Map<string, number>()

  private vertex({ p, n }: Vertex): number {
    const known = [...p, ...n].map((v) => Math.round(v * 1e9)).join(',')
    const again = this.made.get(known)
    if (again !== undefined) return again
    this.positions.push(...p)
    this.normals.push(...n)
    this.uvs.push(p[1], p[2])
    const index = this.positions.length / 3 - 1
    this.made.set(known, index)
    return index
  }

  triangle(a: Vertex, b: Vertex, c: Vertex): void {
    const face = cross(sub(b.p, a.p), sub(c.p, a.p))
    if (Math.hypot(...face) < 1e-12) return
    const [i, j, k] = dot(face, plus(plus(a.n, b.n), c.n)) >= 0 ? [a, b, c] : [a, c, b]
    this.indices.push(this.vertex(i), this.vertex(j), this.vertex(k))
  }

  quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex): void {
    this.triangle(a, b, c)
    this.triangle(a, c, d)
  }

  /** two rings of the same number of points, joined as a band */
  band(from: Vertex[], to: Vertex[]): void {
    for (let j = 0; j < from.length; j++) {
      const k = (j + 1) % from.length
      this.quad(from[j], to[j], to[k], from[k])
    }
  }

  /** a fan from `centre` to a closed ring, every vertex with the one normal */
  fan(centre: Vec3, ring: Vec3[], normal: Vec3): void {
    const c = { p: centre, n: normal }
    for (let j = 0; j < ring.length; j++) this.triangle(c, { p: ring[j], n: normal }, { p: ring[(j + 1) % ring.length], n: normal })
  }

  done(): PartMesh {
    return { positions: this.positions, normals: this.normals, uvs: this.uvs, indices: this.indices }
  }
}

/** A path with each interior corner cut into a quarter circle of `radius`, four steps: from a stretch before the corner to one after. */
function bend(points: Vec3[], radius: number): Vec3[] {
  const out: Vec3[] = [points[0]]
  for (let i = 1; i + 1 < points.length; i++) {
    const corner = points[i]
    const dIn = unit(sub(corner, points[i - 1]))
    const dOut = unit(sub(points[i + 1], corner))
    const centre = plus(plus(corner, dIn, -radius), dOut, radius)
    for (let k = 0; k <= 4; k++) {
      const theta = (k * Math.PI) / 8
      out.push(plus(centre, plus(scale(dOut, -Math.cos(theta)), dIn, Math.sin(theta)), radius))
    }
  }
  out.push(points[points.length - 1])
  return out
}

/**
 * A round bar along a path that lies in one plane; `across` is that plane's normal, a unit vector. At each point the tangent is the
 * mean direction of the two segments there (of its one segment, at an end), and the ring round it has `sides` points.
 */
function tube(out: Triangles, path: Vec3[], radius: number, across: Vec3, caps: [Cap, Cap], sides = 10): void {
  const last = path.length - 1
  const tangents = path.map((p, i) => {
    if (i === 0) return unit(sub(path[1], p))
    if (i === last) return unit(sub(p, path[i - 1]))
    return unit(plus(unit(sub(p, path[i - 1])), unit(sub(path[i + 1], p))))
  })
  const normals = tangents.map((t) => unit(cross(across, t)))
  /** the ring round `p` with tangent `t`: at `alpha` round a cap's end (0 along the bar), its centre `radius sin alpha` further on */
  const ring = (p: Vec3, t: Vec3, n: Vec3, alpha: number): Vertex[] =>
    Array.from({ length: sides }, (_, j) => {
      const angle = (2 * Math.PI * j) / sides
      const radial = plus(scale(n, Math.cos(angle)), across, Math.sin(angle))
      const [s, c] = [Math.sin(alpha), Math.cos(alpha)]
      return { p: plus(plus(p, t, radius * s), radial, radius * c), n: plus(scale(t, s), radial, c) }
    })
  const rings = path.map((p, i) => ring(p, tangents[i], normals[i], 0))
  for (let i = 0; i < last; i++) out.band(rings[i], rings[i + 1])
  const cap = (end: number, dir: 1 | -1, kind: Cap) => {
    const t = scale(tangents[end], dir)
    if (kind === 'flat') out.fan(path[end], rings[end].map(({ p }) => p), t)
    if (kind !== 'round') return
    let prev = rings[end]
    for (const alpha of [Math.PI / 6, Math.PI / 3, Math.PI / 2]) {
      const next = ring(path[end], t, normals[end], alpha)
      out.band(prev, next)
      prev = next
    }
  }
  cap(0, -1, caps[0])
  cap(last, 1, caps[1])
}

/** A rectangle with round corners, as points counter-clockwise seen from +z, four steps to each corner. */
function roundedRect(x0: number, x1: number, y0: number, y1: number, r: number): [number, number][] {
  const corners: [number, number, number][] = [
    [x0 + r, y0 + r, Math.PI],
    [x1 - r, y0 + r, (3 * Math.PI) / 2],
    [x1 - r, y1 - r, 0],
    [x0 + r, y1 - r, Math.PI / 2],
  ]
  return corners.flatMap(([cx, cy, from]) =>
    Array.from({ length: 5 }, (_, k): [number, number] => [cx + r * Math.cos(from + (k * Math.PI) / 8), cy + r * Math.sin(from + (k * Math.PI) / 8)]),
  )
}

/** The brass lever: a plate on the leaf's face, a neck out of it with a bend, and a round boss for the key hole. */
function lever(): PartMesh {
  const out = new Triangles()
  // The plate: its sides rise to z 0.006, then a slant to the front face at z 0.008, which is 2 mm smaller all round. No back.
  const outer = roundedRect(-0.02, 0.02, -0.165, LEVER_PLATE_TOP, 0.012)
  const inner = roundedRect(-0.018, 0.018, -0.163, 0.053, 0.01)
  const at = ([x, y]: [number, number], z: number): Vec3 => [x, y, z]
  outer.forEach((a, i) => {
    const b = outer[(i + 1) % outer.length]
    const outward = unit([b[1] - a[1], a[0] - b[0], 0])
    const slant = unit(plus(outward, [0, 0, 1]))
    const c = inner[(i + 1) % inner.length]
    const d = inner[i]
    out.quad({ p: at(a, 0), n: outward }, { p: at(b, 0), n: outward }, { p: at(b, 0.006), n: outward }, { p: at(a, 0.006), n: outward })
    out.quad({ p: at(a, 0.006), n: slant }, { p: at(b, 0.006), n: slant }, { p: at(c, 0.008), n: slant }, { p: at(d, 0.008), n: slant })
  })
  const middle: Vec3 = [0, 0, 0.008]
  out.fan(middle, inner.map((q) => at(q, 0.008)), [0, 0, 1])
  // The neck: out from the plate, a bend of radius 0.014, then along +x at z 0.045, rounded at its end.
  tube(out, bend([[0, 0, 0.006], [0, 0, 0.045], [0.115, 0, 0.045]], 0.014), 0.009, [0, 1, 0], ['flat', 'round'])
  // The key hole: a round boss of 12 sides from z 0.006 to 0.012, with its front face.
  const boss = Array.from({ length: 12 }, (_, j) => (2 * Math.PI * j) / 12)
  const bossRing = (z: number): Vertex[] => boss.map((a) => ({ p: [0.009 * Math.cos(a), -0.09 + 0.009 * Math.sin(a), z], n: [Math.cos(a), Math.sin(a), 0] }))
  out.band(bossRing(0.006), bossRing(0.012))
  out.fan([0, -0.09, 0.012], bossRing(0.012).map(({ p }) => p), [0, 0, 1])
  return out.done()
}

/** The steel pull bar: a U standing out of the panel's face, its ends open, the corners round. */
function bar(): PartMesh {
  const out = new Triangles()
  tube(out, bend([[0, -0.16, 0], [0, -0.16, 0.04], [0, 0.16, 0.04], [0, 0.16, 0]], 0.015), 0.008, [1, 0, 0], ['open', 'open'])
  return out.done()
}

/** A mesh with every vertex scaled; its normals are as they were. */
function scaled(mesh: PartMesh, k: number): PartMesh {
  return { ...mesh, positions: mesh.positions.map((v) => v * k) }
}

/**
 * Mirrored: x by `towards`, z by `side`. When exactly one of them is -1 the mirror turns the triangles inside out, so every
 * triangle is turned round as well, and each still faces the way its normals do.
 */
function mirrored(mesh: PartMesh, towards: 1 | -1, side: 1 | -1): PartMesh {
  const mirror = (v: number[]) => v.map((value, i) => (i % 3 === 0 ? value * towards : i % 3 === 2 ? value * side : value))
  const turn = towards * side < 0
  const indices = turn ? mesh.indices.map((index, i) => (i % 3 === 1 ? mesh.indices[i + 1] : i % 3 === 2 ? mesh.indices[i - 1] : index)) : mesh.indices
  return { positions: mirror(mesh.positions), normals: mirror(mesh.normals), uvs: mesh.uvs, indices }
}

const LEVER = lever()
const BAR = bar()

/** The size of a mesh's box, metres: how far its vertices reach in each direction. */
export function meshSize(mesh: PartMesh): Vec3 {
  const axis = (k: number) => {
    const values = mesh.positions.filter((_, i) => i % 3 === k)
    return Math.max(...values) - Math.min(...values)
  }
  return [axis(0), axis(1), axis(2)]
}

/** A handle with the id that says which triangles it is, and its box. */
const named = (id: string, mesh: PartMesh): HandleMesh => ({ ...mesh, id, size: meshSize(mesh) })

/** At size 1, nearly every door's: the same object each time, so a redraw of a door finds it as it was. Others are made anew. */
const kept = new Map<string, HandleMesh>()
const keptOr = (id: string, size: number, make: () => HandleMesh): HandleMesh => {
  if (size !== 1) return make()
  let mesh = kept.get(id)
  if (!mesh) {
    mesh = make()
    kept.set(id, mesh)
  }
  return mesh
}

/** The brass lever, at `size` times its size, its axis at the origin, turned to `towards` and standing on the `side` of the leaf. */
export function leverMesh(towards: 1 | -1, side: 1 | -1, size = 1): HandleMesh {
  const id = `lever:${towards}:${side}:${size}`
  return keptOr(id, size, () => named(id, mirrored(scaled(LEVER, size), towards, side)))
}

/** The steel pull bar, at `size` times its size, its middle at the origin, standing out of the `side` of the panel. */
export function barMesh(side: 1 | -1, size = 1): HandleMesh {
  const id = `bar:${side}:${size}`
  return keptOr(id, size, () => named(id, mirrored(scaled(BAR, size), 1, side)))
}
