// v23 (SPEC v23 S1), v45 (SPEC v45 phase C): the street's meshes as plain geometry, pure so the tests can measure them.
// The extent less the carriageways makes up to four blocks of land; along each block edge on a carriageway lie a kerb
// and a sidewalk, the rest is grass (our lot excepted: the Diorama draws it). The carriageway lies KERB_HEIGHT down, and
// a block corner at a junction rounds its kerb on KERB_RADIUS. The houses are drawn by houses/houseGeometry.
import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three'
import type { Lot } from '../../core/types'
import type { Box, Road, Street } from '../site/street'
import { CARRIAGE_WIDTH, KERB_WIDTH, ROAD_WIDTH, roadBox } from '../site/street'

type UV = (p: Vector3) => [number, number]

/** Triangles with one normal per face, wound so the normal points away from `centre` (every piece here is convex). */
class Faces {
  readonly positions: number[] = []
  readonly normals: number[] = []
  readonly uvs: number[] = []
  readonly colours: number[] = []

  /** A convex flat polygon, fanned from its first corner; `uv` gives each corner's texture place, `colour` (linear) all of them. */
  polygon(points: Vector3[], centre: Vector3, uv?: UV, colour?: Color): void {
    const normal = new Vector3().subVectors(points[1], points[0]).cross(new Vector3().subVectors(points[2], points[0])).normalize()
    const middle = points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length)
    const ordered = normal.dot(middle.sub(centre)) < 0 ? [...points].reverse() : points
    if (ordered !== points) normal.negate()
    for (let i = 1; i + 1 < ordered.length; i++) {
      for (const p of [ordered[0], ordered[i], ordered[i + 1]]) {
        this.positions.push(p.x, p.y, p.z)
        this.normals.push(normal.x, normal.y, normal.z)
        if (uv) this.uvs.push(...uv(p))
        if (colour) this.colours.push(colour.r, colour.g, colour.b)
      }
    }
  }

  /** A flat rectangle facing up at height y. */
  up(x0: number, z0: number, x1: number, z1: number, y: number, uv?: UV, colour?: Color): void {
    const v = (x: number, z: number) => new Vector3(x, y, z)
    this.polygon([v(x0, z0), v(x1, z0), v(x1, z1), v(x0, z1)], new Vector3((x0 + x1) / 2, y - 1, (z0 + z1) / 2), uv, colour)
  }

  /** An axis-aligned box from (x0, y0, z0) to (x1, y1, z1); `top` false leaves its top off. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, uv?: (p: Vector3, axis: 'x' | 'y' | 'z') => [number, number], top = true): void {
    const c = new Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    const v = (x: number, y: number, z: number) => new Vector3(x, y, z)
    const on = (axis: 'x' | 'y' | 'z') => (uv ? (p: Vector3) => uv(p, axis) : undefined)
    this.polygon([v(x0, y0, z0), v(x1, y0, z0), v(x1, y0, z1), v(x0, y0, z1)], c, on('y'))
    if (top) this.polygon([v(x0, y1, z0), v(x1, y1, z0), v(x1, y1, z1), v(x0, y1, z1)], c, on('y'))
    this.polygon([v(x0, y0, z0), v(x1, y0, z0), v(x1, y1, z0), v(x0, y1, z0)], c, on('z'))
    this.polygon([v(x0, y0, z1), v(x1, y0, z1), v(x1, y1, z1), v(x0, y1, z1)], c, on('z'))
    this.polygon([v(x0, y0, z0), v(x0, y0, z1), v(x0, y1, z1), v(x0, y1, z0)], c, on('x'))
    this.polygon([v(x1, y0, z0), v(x1, y0, z1), v(x1, y1, z1), v(x1, y1, z0)], c, on('x'))
  }

  geometry(): BufferGeometry {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normals, 3))
    if (this.uvs.length > 0) geometry.setAttribute('uv', new Float32BufferAttribute(this.uvs, 2))
    if (this.colours.length > 0) geometry.setAttribute('color', new Float32BufferAttribute(this.colours, 3))
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
    return geometry
  }
}

/** how far the carriageway lies below the sidewalk: the kerb's face (rule C1) */
export const KERB_HEIGHT = 0.15
/** the radius a block's kerb rounds on at a junction (rule C2; Q14 asked 6 m, see SPEC) */
export const KERB_RADIUS = 4
/** a driveway's lift over the grass */
export const DRIVE_LIFT = 0.005
/** each painted band of the kerb, along it */
export const KERB_BAND = 0.5
/** the kerb's paint (the prototype's, 82 % over the raw concrete) and the driveway's concrete, sRGB */
export const KERB_WHITE = '#ddd9d0'
export const KERB_BLACK = '#2d2b28'
export const DRIVE_COLOUR = '#bdbab1'
/** a block's kerb and sidewalk together, from the carriageway's edge to the reserve's edge */
export const VERGE = (ROAD_WIDTH - CARRIAGE_WIDTH) / 2

/** A block of land between the carriageways, and which of its edges lie on one (the rest lie on the extent). */
export interface Block extends Box {
  kerbs: { minX: boolean; maxX: boolean; minZ: boolean; maxZ: boolean }
}

/** A block's edge on the extent, closed by a skirt; `out` is the way it faces. */
export interface Skirt {
  x0: number
  z0: number
  x1: number
  z1: number
  out: [number, number]
}

/** A road's carriageway: its reserve less a kerb and a sidewalk each side. */
export function carriageBox(road: Road): Box {
  const box = roadBox(road)
  return road.z0 === road.z1 ? { ...box, minZ: box.minZ + VERGE, maxZ: box.maxZ - VERGE } : { ...box, minX: box.minX + VERGE, maxX: box.maxX - VERGE }
}

/** [from, to] less the intervals `cuts`, in order. */
function intervals(from: number, to: number, cuts: readonly [number, number][]): [number, number][] {
  const out: [number, number][] = []
  let at = from
  for (const [a, b] of [...cuts].sort((p, q) => p[0] - q[0])) {
    if (a > at + 1e-9) out.push([at, Math.min(a, to)])
    at = Math.max(at, b)
  }
  if (to > at + 1e-9) out.push([at, to])
  return out
}

/**
 * v45 (SPEC v45 E4): the carriageways' outline in plan, as closed rings: each road's carriage box and, at each junction
 * corner, the fan between the block's corner and the kerb's arc (as streetSurfaces draws them).
 */
export function carriageOutline(street: Street): [number, number][][] {
  const rings: [number, number][][] = street.roads.map((road) => {
    const b = carriageBox(road)
    return [
      [b.minX, b.minZ],
      [b.maxX, b.minZ],
      [b.maxX, b.maxZ],
      [b.minX, b.maxZ],
      [b.minX, b.minZ],
    ]
  })
  const steps = Math.ceil((KERB_RADIUS * Math.PI) / 2 / 0.25)
  for (const block of blocksOf(street)) {
    for (const [xKey, zKey] of [
      ['minX', 'minZ'],
      ['maxX', 'minZ'],
      ['minX', 'maxZ'],
      ['maxX', 'maxZ'],
    ] as const) {
      if (!block.kerbs[xKey] || !block.kerbs[zKey]) continue
      const sx = xKey === 'minX' ? 1 : -1
      const sz = zKey === 'minZ' ? 1 : -1
      const [cx, cz] = [block[xKey], block[zKey]]
      const [ox, oz] = [cx + KERB_RADIUS * sx, cz + KERB_RADIUS * sz]
      const ring: [number, number][] = [[cx, cz]]
      for (let i = 0; i <= steps; i++) {
        const phi = (i / steps) * (Math.PI / 2)
        ring.push([ox - sx * Math.sin(phi) * KERB_RADIUS, oz - sz * Math.cos(phi) * KERB_RADIUS])
      }
      ring.push([cx, cz])
      rings.push(ring)
    }
  }
  return rings
}

/** The blocks of land: the extent cut by every carriageway (rule C2). */
export function blocksOf(street: Street): Block[] {
  const { extent, roads } = street
  const vertical = roads.filter((r) => r.z0 !== r.z1).map(carriageBox)
  const horizontal = roads.filter((r) => r.z0 === r.z1).map(carriageBox)
  const xs = intervals(extent.minX, extent.maxX, vertical.map((b) => [b.minX, b.maxX]))
  const zs = intervals(extent.minZ, extent.maxZ, horizontal.map((b) => [b.minZ, b.maxZ]))
  const e = 1e-9
  return xs.flatMap(([minX, maxX]) =>
    zs.map(([minZ, maxZ]) => ({
      minX,
      maxX,
      minZ,
      maxZ,
      kerbs: { minX: minX > extent.minX + e, maxX: maxX < extent.maxX - e, minZ: minZ > extent.minZ + e, maxZ: maxZ < extent.maxZ - e },
    })),
  )
}

/** A rectangle less another: up to four rectangles. */
function without(box: Box, hole: Box): Box[] {
  const minX = Math.max(box.minX, hole.minX)
  const maxX = Math.min(box.maxX, hole.maxX)
  const minZ = Math.max(box.minZ, hole.minZ)
  const maxZ = Math.min(box.maxZ, hole.maxZ)
  if (maxX - minX <= 1e-9 || maxZ - minZ <= 1e-9) return [box]
  return [
    { minX: box.minX, maxX: box.maxX, minZ: box.minZ, maxZ: minZ },
    { minX: box.minX, maxX: box.maxX, minZ: maxZ, maxZ: box.maxZ },
    { minX: box.minX, maxX: minX, minZ, maxZ },
    { minX: maxX, maxX: box.maxX, minZ, maxZ },
  ].filter((b) => b.maxX - b.minX > 1e-9 && b.maxZ - b.minZ > 1e-9)
}

/** One straight edge of a block on a carriageway: along `axis` at the fixed coordinate `at`, the block lying towards `inward`. */
interface Edge {
  axis: 'x' | 'z'
  at: number
  inward: 1 | -1
  from: number
  to: number
  /** the kerb's u at a place t along it: t itself, or on from a junction arc's end so the bands run on (rule C5) */
  slope: 1 | -1
  offset: number
}

/** A point `t` along an edge and `o` in from it, at height y. */
const onEdge = (edge: Edge, t: number, o: number, y: number) =>
  edge.axis === 'x' ? new Vector3(t, y, edge.at + edge.inward * o) : new Vector3(edge.at + edge.inward * o, y, t)

/** The band a place `u` metres along a kerb falls in: 0 white, 1 black. */
const bandOf = (u: number) => ((Math.floor(u / KERB_BAND) % 2) + 2) % 2

export interface Surfaces {
  carriage: BufferGeometry
  sidewalk: BufferGeometry
  kerb: BufferGeometry
  driveways: BufferGeometry
  /** the grass round the lot, in rectangles at the ground */
  grass: Box[]
  skirts: Skirt[]
}

/**
 * The street's surfaces (rules C1..C3, C6): the carriageway at -KERB_HEIGHT, the sidewalks and the kerb (its bands in
 * vertex colours) at the ground, the driveways DRIVE_LIFT over the grass, with UVs in metres (a sidewalk's u runs along
 * its road); and the grass and skirts, as plain shapes, for the ground's top band.
 */
export function streetSurfaces(lot: Lot, street: Street): Surfaces {
  const carriage = new Faces()
  const sidewalk = new Faces()
  const kerb = new Faces()
  const driveways = new Faces()
  const white = new Color(KERB_WHITE)
  const black = new Color(KERB_BLACK)
  const world: UV = (p) => [p.x, p.z]
  const turned: UV = (p) => [p.z, p.x]
  const grass: Box[] = []
  const skirts: Skirt[] = []
  const lotBox: Box = { minX: -lot.w / 2, maxX: lot.w / 2, minZ: -lot.d / 2, maxZ: lot.d / 2 }
  const R = KERB_RADIUS
  const H = KERB_HEIGHT

  // the carriageways: every horizontal one whole, every vertical one between them (the junctions drawn once)
  const horizontal = street.roads.filter((r) => r.z0 === r.z1).map(carriageBox)
  for (const box of horizontal) carriage.up(box.minX, box.minZ, box.maxX, box.maxZ, -H, world)
  for (const road of street.roads.filter((r) => r.z0 !== r.z1)) {
    const box = carriageBox(road)
    for (const [z0, z1] of intervals(box.minZ, box.maxZ, horizontal.map((h) => [h.minZ, h.maxZ]))) carriage.up(box.minX, z0, box.maxX, z1, -H, world)
  }

  for (const block of blocksOf(street)) {
    const { kerbs } = block
    const junction = (x: 'minX' | 'maxX', z: 'minZ' | 'maxZ') => kerbs[x] && kerbs[z]
    /**
     * A z edge's kerb u: on from the arc of its junction corner (if any), whose u runs from the x edge's (rule C5, the
     * bands unbroken round the corner); else z itself. With at most two streets an edge meets at most one junction.
     */
    const zEdgeU = (xKey: 'minX' | 'maxX'): Pick<Edge, 'slope' | 'offset'> => {
      const zKey = junction(xKey, 'minZ') ? 'minZ' : junction(xKey, 'maxZ') ? 'maxZ' : null
      if (!zKey) return { slope: 1, offset: 0 }
      const sx = xKey === 'minX' ? 1 : -1
      const sz = zKey === 'minZ' ? 1 : -1
      const [ox, oz] = [block[xKey] + R * sx, block[zKey] + R * sz]
      // u = uEnd - sx * sz * (z - oz), uEnd the arc's u at its z edge tangent (see corner)
      const uEnd = ox - sx * R * (Math.PI / 2)
      return { slope: (-sx * sz) as 1 | -1, offset: uEnd + sx * sz * oz }
    }
    // the straight edges, each trimmed by R at a junction corner
    const edges: Edge[] = []
    const plain = { slope: 1, offset: 0 } as const
    if (kerbs.minZ) edges.push({ axis: 'x', at: block.minZ, inward: 1, from: block.minX + (junction('minX', 'minZ') ? R : 0), to: block.maxX - (junction('maxX', 'minZ') ? R : 0), ...plain })
    if (kerbs.maxZ) edges.push({ axis: 'x', at: block.maxZ, inward: -1, from: block.minX + (junction('minX', 'maxZ') ? R : 0), to: block.maxX - (junction('maxX', 'maxZ') ? R : 0), ...plain })
    if (kerbs.minX) edges.push({ axis: 'z', at: block.minX, inward: 1, from: block.minZ + (junction('minX', 'minZ') ? R : 0), to: block.maxZ - (junction('minX', 'maxZ') ? R : 0), ...zEdgeU('minX') })
    if (kerbs.maxX) edges.push({ axis: 'z', at: block.maxX, inward: -1, from: block.minZ + (junction('maxX', 'minZ') ? R : 0), to: block.maxZ - (junction('maxX', 'maxZ') ? R : 0), ...zEdgeU('maxX') })
    for (const edge of edges) {
      if (edge.to - edge.from <= 1e-9) continue
      // its uv: u along the road, v the other world coordinate
      const along: UV = (p) => (edge.axis === 'x' ? [p.x, p.z] : [p.z, p.x])
      const s0 = onEdge(edge, edge.from, KERB_WIDTH, 0)
      const s1 = onEdge(edge, edge.to, VERGE, 0)
      sidewalk.up(Math.min(s0.x, s1.x), Math.min(s0.z, s1.z), Math.max(s0.x, s1.x), Math.max(s0.z, s1.z), 0, along)
      // the kerb, cut at every band boundary of its u
      const uOf = (t: number) => edge.slope * t + edge.offset
      const [u0, u1] = [uOf(edge.from), uOf(edge.to)].sort((p, q) => p - q)
      const cuts = [edge.from, edge.to]
      for (let k = Math.floor(u0 / KERB_BAND) + 1; k * KERB_BAND < u1 - 1e-9; k++) cuts.push((k * KERB_BAND - edge.offset) * edge.slope)
      cuts.sort((p, q) => p - q)
      for (let i = 0; i + 1 < cuts.length; i++) {
        const [a, b] = [cuts[i], cuts[i + 1]]
        if (b - a <= 1e-9) continue
        const colour = bandOf(uOf((a + b) / 2)) === 0 ? white : black
        const tOf = (p: Vector3) => (edge.axis === 'x' ? p.x : p.z)
        const top = (p: Vector3): [number, number] => [uOf(tOf(p)), Math.abs((edge.axis === 'x' ? p.z : p.x) - edge.at)]
        kerb.polygon([onEdge(edge, a, 0, 0), onEdge(edge, b, 0, 0), onEdge(edge, b, KERB_WIDTH, 0), onEdge(edge, a, KERB_WIDTH, 0)], onEdge(edge, (a + b) / 2, KERB_WIDTH / 2, -1), top, colour)
        const face = (p: Vector3): [number, number] => [uOf(tOf(p)), p.y]
        kerb.polygon([onEdge(edge, a, 0, -H), onEdge(edge, b, 0, -H), onEdge(edge, b, 0, 0), onEdge(edge, a, 0, 0)], onEdge(edge, (a + b) / 2, 1, -H / 2), face, colour)
      }
    }
    // the junction corners: the kerb on an arc, the sidewalk filling to the square corner, the carriageway to the block's corner
    for (const [xKey, zKey] of [
      ['minX', 'minZ'],
      ['maxX', 'minZ'],
      ['minX', 'maxZ'],
      ['maxX', 'maxZ'],
    ] as const) {
      if (!junction(xKey, zKey)) continue
      const sx = xKey === 'minX' ? 1 : -1
      const sz = zKey === 'minZ' ? 1 : -1
      corner(block[xKey], block[zKey], sx, sz)
    }
    // the grass: the block less its kerbs and sidewalks, less our lot
    const inner: Box = {
      minX: block.minX + (kerbs.minX ? VERGE : 0),
      maxX: block.maxX - (kerbs.maxX ? VERGE : 0),
      minZ: block.minZ + (kerbs.minZ ? VERGE : 0),
      maxZ: block.maxZ - (kerbs.maxZ ? VERGE : 0),
    }
    if (inner.maxX - inner.minX > 1e-9 && inner.maxZ - inner.minZ > 1e-9) grass.push(...without(inner, lotBox))
    // the skirts on the extent
    if (!kerbs.minZ) skirts.push({ x0: block.minX, z0: block.minZ, x1: block.maxX, z1: block.minZ, out: [0, -1] })
    if (!kerbs.maxZ) skirts.push({ x0: block.minX, z0: block.maxZ, x1: block.maxX, z1: block.maxZ, out: [0, 1] })
    if (!kerbs.minX) skirts.push({ x0: block.minX, z0: block.minZ, x1: block.minX, z1: block.maxZ, out: [-1, 0] })
    if (!kerbs.maxX) skirts.push({ x0: block.maxX, z0: block.minZ, x1: block.maxX, z1: block.maxZ, out: [1, 0] })
  }

  /**
   * One junction corner at (cx, cz), the block lying towards (sx, sz). The arc's centre O is R in from the corner both
   * ways; at angle phi (0 at the tangent on the edge along x, 90 degrees at the edge along z) a ray from O meets the
   * kerb's face at R, its back at R - KERB_WIDTH, and the sidewalk's square back corner where it meets the back lines.
   */
  function corner(cx: number, cz: number, sx: number, sz: number): void {
    const ox = cx + R * sx
    const oz = cz + R * sz
    const dir = (phi: number): [number, number] => [-sx * Math.sin(phi), -sz * Math.cos(phi)]
    const at = (phi: number, r: number, y: number) => {
      const [dx, dz] = dir(phi)
      return new Vector3(ox + dx * r, y, oz + dz * r)
    }
    const back = (phi: number) => {
      const reach = R - VERGE
      const t = Math.min(Math.cos(phi) > 1e-12 ? reach / Math.cos(phi) : Infinity, Math.sin(phi) > 1e-12 ? reach / Math.sin(phi) : Infinity)
      return at(phi, t, 0)
    }
    // the kerb's u runs on from the edge along x: away from its strip, towards cx
    const u0 = ox
    const u = (phi: number) => u0 - sx * R * phi
    // the angles: 0, 45 and 90 degrees, every band boundary, and enough between that no step passes 0.25 m
    const end = Math.PI / 2
    const angles = new Set<number>([0, Math.PI / 4, end])
    const step = 0.25 / R
    for (let phi = step; phi < end; phi += step) angles.add(phi)
    for (let k = -1000; k <= 1000; k++) {
      const phi = (u0 - k * KERB_BAND) / (sx * R)
      if (phi > 1e-9 && phi < end - 1e-9) angles.add(phi)
    }
    const phis = [...angles].sort((a, b) => a - b).filter((phi, i, all) => i === 0 || phi - all[i - 1] > 1e-9)
    const centreDown = new Vector3(ox, -1, oz)
    const cornerPoint = new Vector3(cx, -H, cz)
    for (let i = 0; i + 1 < phis.length; i++) {
      const [a, b] = [phis[i], phis[i + 1]]
      const colour = bandOf((u(a) + u(b)) / 2) === 0 ? white : black
      const arcUV = (phi: number, v: number): [number, number] => [u(phi), v]
      // kerb top, outer edge at R, inner at R - KERB_WIDTH
      const topPoints = [at(a, R, 0), at(b, R, 0), at(b, R - KERB_WIDTH, 0), at(a, R - KERB_WIDTH, 0)]
      const topUV = [arcUV(a, 0), arcUV(b, 0), arcUV(b, KERB_WIDTH), arcUV(a, KERB_WIDTH)]
      polygonWith(kerb, topPoints, centreDown, topUV, colour)
      // kerb face, facing away from O
      const facePoints = [at(a, R, -H), at(b, R, -H), at(b, R, 0), at(a, R, 0)]
      const faceUV = [arcUV(a, -H), arcUV(b, -H), arcUV(b, 0), arcUV(a, 0)]
      polygonWith(kerb, facePoints, new Vector3(ox, -H / 2, oz), faceUV, colour)
      // the sidewalk between the kerb's back and the square corner, its uv turned at 45 degrees as the walk turns from
      // along x to along z (its broom lines across the walk on each side)
      sidewalk.polygon([at(a, R - KERB_WIDTH, 0), at(b, R - KERB_WIDTH, 0), back(b), back(a)], centreDown, (a + b) / 2 < Math.PI / 4 ? world : turned)
      // the carriageway between the block's corner and the arc
      carriage.polygon([cornerPoint, at(a, R, -H), at(b, R, -H)], new Vector3(ox, -H - 1, oz), world)
    }
  }

  for (const l of street.lots) {
    if (!l.drive) continue
    const d = l.drive
    driveways.up(d.minX, d.minZ, d.maxX, d.maxZ, DRIVE_LIFT, world, new Color(DRIVE_COLOUR))
  }

  return { carriage: carriage.geometry(), sidewalk: sidewalk.geometry(), kerb: kerb.geometry(), driveways: driveways.geometry(), grass, skirts }
}

/** A polygon whose uv is given per corner (the corners are reordered with their uvs when the winding flips). */
function polygonWith(faces: Faces, points: Vector3[], centre: Vector3, uvs: [number, number][], colour: Color): void {
  const byPoint = new Map(points.map((p, i) => [p, uvs[i]]))
  faces.polygon(points, centre, (p) => byPoint.get(p)!, colour)
}

/** The extent less our lot, as up to four rectangles in plan: the full-width strips above and below, the sides between. */
export function groundAround(lot: Lot, extent: Box): Box[] {
  const hx = lot.w / 2
  const hz = lot.d / 2
  return [
    { minX: extent.minX, maxX: extent.maxX, minZ: extent.minZ, maxZ: -hz },
    { minX: extent.minX, maxX: extent.maxX, minZ: hz, maxZ: extent.maxZ },
    { minX: extent.minX, maxX: -hx, minZ: -hz, maxZ: hz },
    { minX: hx, maxX: extent.maxX, minZ: -hz, maxZ: hz },
  ].filter((box) => box.maxX - box.minX > 1e-9 && box.maxZ - box.minZ > 1e-9)
}

/** The top band's extras over the street (rule C4): its boxes start at `boxTop`; the grass and the skirts close it. */
export interface TopBand {
  boxTop: number
  grass: readonly Box[]
  skirts: readonly Skirt[]
}

/**
 * One soil band (top to bottom, as the Diorama's) under the ground round the lot: one box per piece, from `bottom`
 * to `top`. Its texture coordinates are in `perMetre` repeats along the ground, so the speckles keep the lot's size
 * across the pieces; up a side face, v runs `upRepeat` times over the band's thickness, as the Diorama's sides do.
 * The top band over a street (`band`) starts its boxes lower, with no lids, and draws the grass at `top` and a skirt
 * from the boxes up to `top` along each edge on the extent, its texture running on as if the band were whole.
 */
export function bandGeometry(pieces: readonly Box[], top: number, bottom: number, perMetre: [number, number], upRepeat: number, band?: TopBand): BufferGeometry {
  const faces = new Faces()
  const [u, v] = perMetre
  const uv = (p: Vector3, axis: 'x' | 'y' | 'z'): [number, number] => {
    const up = ((p.y - bottom) / (top - bottom)) * upRepeat
    if (axis === 'y') return [p.x * u, p.z * v]
    return axis === 'z' ? [p.x * u, up] : [p.z * u, up]
  }
  const boxTop = band ? band.boxTop : top
  for (const box of pieces) faces.box(box.minX, bottom, box.minZ, box.maxX, boxTop, box.maxZ, uv, !band)
  if (band) {
    for (const g of band.grass) faces.up(g.minX, g.minZ, g.maxX, g.maxZ, top, (p) => uv(p, 'y'))
    for (const s of band.skirts) {
      const axis = s.z0 === s.z1 ? 'z' : 'x'
      const points = [new Vector3(s.x0, boxTop, s.z0), new Vector3(s.x1, boxTop, s.z1), new Vector3(s.x1, top, s.z1), new Vector3(s.x0, top, s.z0)]
      const inside = new Vector3((s.x0 + s.x1) / 2 - s.out[0], (boxTop + top) / 2, (s.z0 + s.z1) / 2 - s.out[1])
      faces.polygon(points, inside, (p) => uv(p, axis))
    }
  }
  return faces.geometry()
}
