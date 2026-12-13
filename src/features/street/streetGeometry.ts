// v23 (SPEC v23 S1): the street's meshes as plain geometry, pure so the tests can count them. Every neighbour goes into
// ONE geometry (one draw call for the whole street); the roads into one for the carriageways and one for the pavements;
// the ground round the lot into one per soil band.
import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'
import type { Lot } from '../../core/types'
import type { Box, Neighbour, Road } from '../site/street'
import { roadBox } from '../site/street'

/** a gable's pitch, degrees */
export const GABLE_PITCH = 35
const TAN_PITCH = Math.tan((GABLE_PITCH * Math.PI) / 180)

/** A gable's ridge height over its eaves: half the house's depth (the slope runs across d) at the pitch. */
export const gableRise = (n: Neighbour): number => (n.roof === 'gable' ? (n.d / 2) * TAN_PITCH : 0)

/** Triangles with one normal per face, wound so the normal points away from `centre` (every piece here is convex). */
class Faces {
  readonly positions: number[] = []
  readonly normals: number[] = []
  readonly uvs: number[] = []

  /** A convex flat polygon, fanned from its first corner; `uv` gives each corner's texture place. */
  polygon(points: Vector3[], centre: Vector3, uv?: (p: Vector3) => [number, number]): void {
    const normal = new Vector3().subVectors(points[1], points[0]).cross(new Vector3().subVectors(points[2], points[0])).normalize()
    const middle = points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(points.length)
    const ordered = normal.dot(middle.sub(centre)) < 0 ? [...points].reverse() : points
    if (ordered !== points) normal.negate()
    for (let i = 1; i + 1 < ordered.length; i++) {
      for (const p of [ordered[0], ordered[i], ordered[i + 1]]) {
        this.positions.push(p.x, p.y, p.z)
        this.normals.push(normal.x, normal.y, normal.z)
        if (uv) this.uvs.push(...uv(p))
      }
    }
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
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
    return geometry
  }
}

/**
 * Every neighbour house as one geometry, standing on the ground (y = 0): a box to its eaves, and on a gable a
 * triangular prism over it, its ridge along w (the frontage) at GABLE_PITCH. A flat roof is just the box's top.
 */
export function neighbourGeometry(neighbours: readonly Neighbour[]): BufferGeometry {
  const faces = new Faces()
  for (const n of neighbours) {
    // In the house's own frame: a along w, b along d; turn 90 puts w along z.
    const world = (a: number, y: number, b: number) => (n.turn === 0 ? new Vector3(n.cx + a, y, n.cz + b) : new Vector3(n.cx + b, y, n.cz + a))
    const hw = n.w / 2
    const hd = n.d / 2
    const gable = n.roof === 'gable'
    const lowA = world(-hw, 0, -hd)
    const highA = world(hw, n.height, hd)
    faces.box(Math.min(lowA.x, highA.x), 0, Math.min(lowA.z, highA.z), Math.max(lowA.x, highA.x), n.height, Math.max(lowA.z, highA.z), undefined, !gable)
    if (!gable) continue
    const ridge = n.height + gableRise(n)
    // inside the prism (a third of the way up its triangle), so every face is wound outward from it
    const centre = world(0, n.height + (ridge - n.height) / 3, 0)
    for (const side of [-1, 1]) {
      // the slope from this eave up to the ridge
      faces.polygon([world(-hw, n.height, side * hd), world(hw, n.height, side * hd), world(hw, ridge, 0), world(-hw, ridge, 0)], centre)
      // the gable end at this end of the ridge
      faces.polygon([world(side * hw, n.height, -hd), world(side * hw, n.height, hd), world(side * hw, ridge, 0)], centre)
    }
  }
  return faces.geometry()
}

/** how high the pavements and carriageways float over the ground: a hair, the carriageway a hair more (so it wins at a junction) */
export const PAVEMENT_LIFT = 0.005
export const CARRIAGE_LIFT = 0.007
const PAVEMENT = 1

/** Flat strips, facing up: the carriageways in one geometry, the pavements (1 m each side) in another. */
export function roadGeometry(roads: readonly Road[]): { carriage: BufferGeometry; pavement: BufferGeometry } {
  const carriage = new Faces()
  const pavement = new Faces()
  const up = (into: Faces, x0: number, z0: number, x1: number, z1: number, y: number) =>
    into.polygon([new Vector3(x0, y, z0), new Vector3(x1, y, z0), new Vector3(x1, y, z1), new Vector3(x0, y, z1)], new Vector3((x0 + x1) / 2, y - 1, (z0 + z1) / 2))
  for (const road of roads) {
    const box = roadBox(road)
    if (road.z0 === road.z1) {
      up(pavement, box.minX, box.minZ, box.maxX, box.minZ + PAVEMENT, PAVEMENT_LIFT)
      up(carriage, box.minX, box.minZ + PAVEMENT, box.maxX, box.maxZ - PAVEMENT, CARRIAGE_LIFT)
      up(pavement, box.minX, box.maxZ - PAVEMENT, box.maxX, box.maxZ, PAVEMENT_LIFT)
    } else {
      up(pavement, box.minX, box.minZ, box.minX + PAVEMENT, box.maxZ, PAVEMENT_LIFT)
      up(carriage, box.minX + PAVEMENT, box.minZ, box.maxX - PAVEMENT, box.maxZ, CARRIAGE_LIFT)
      up(pavement, box.maxX - PAVEMENT, box.minZ, box.maxX, box.maxZ, PAVEMENT_LIFT)
    }
  }
  return { carriage: carriage.geometry(), pavement: pavement.geometry() }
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

/**
 * One soil band (top to bottom, as the Diorama's) under the ground round the lot: one box per piece, from `bottom`
 * to `top`. Its texture coordinates are in `perMetre` repeats along the ground, so the speckles keep the lot's size
 * across the pieces; up a side face, v runs `upRepeat` times over the band's thickness, as the Diorama's sides do.
 */
export function bandGeometry(pieces: readonly Box[], top: number, bottom: number, perMetre: [number, number], upRepeat: number): BufferGeometry {
  const faces = new Faces()
  const [u, v] = perMetre
  const uv = (p: Vector3, axis: 'x' | 'y' | 'z'): [number, number] => {
    const up = ((p.y - bottom) / (top - bottom)) * upRepeat
    if (axis === 'y') return [p.x * u, p.z * v]
    return axis === 'z' ? [p.x * u, up] : [p.z * u, up]
  }
  for (const box of pieces) faces.box(box.minX, bottom, box.minZ, box.maxX, top, box.maxZ, uv)
  return faces.geometry()
}
