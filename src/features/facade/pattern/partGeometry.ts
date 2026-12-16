// v36 (SPEC v36 rule 7): a cell part's solid, built once per part (cached by the fields that shape it): unit-size and
// centred, so a part's matrix (partMatrix) gives it its place, turn and size. Plain, non-indexed geometry with flat
// normals and coordinates in metres on the part's faces, so the drawn finishes and the hole textures keep their size.
import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, Euler, Matrix4, Quaternion, ShapeUtils, Vector2, Vector3 } from 'three'
import type { CellPart, Vec2 } from '../../../core/types'
import { HeldCache } from './heldCache'
import type { Copy } from './placeCopies'

const DEG = Math.PI / 180
/** A cylinder's sides. */
export const CYLINDER_SIDES = 16

/**
 * How a part's faces take their texture coordinates: metres on the face (most), one point inside one brick of the
 * drawn brick finish (a brick part is one brick, never a patch of the wall's coursing), a sheet's (panel, mesh):
 * metres on its front and back, and on its edges a point of the hole texture that is always solid, or a timber
 * solid's grain: metres with u along the part's longest side on every face that has it (the grain runs along u).
 */
export type UvMode = 'metres' | 'brick' | 'sheet' | 'grain'

/**
 * A point inside one brick both of the wall's drawn brick tile (one metre: 4 bricks across, 16 courses up; the first
 * brick of the top course spans u 0..0.25, v 0.9375..1) and of the photo brick map (one metre too, at the same repeat:
 * in brick_diff.jpg the brick it lands in spans about x 104..290, y 22..72 of 1024 from the top; the point is at x 178,
 * y 43), so a brick part is one brick's colour with photo textures on or off.
 */
export const BRICK_UV: readonly [number, number] = [0.174, 0.958]
/** A corner of a hole or mesh tile: solid in every one (holes are centred, a mesh's threads cross at the corners). */
export const SOLID_UV: readonly [number, number] = [0, 0]

export function uvModeOf(part: Pick<CellPart, 'kind' | 'material'>): UvMode {
  if (part.kind === 'panel' || part.kind === 'mesh') return 'sheet'
  return part.material.kind === 'brick' ? 'brick' : part.material.kind === 'timber' ? 'grain' : 'metres'
}

/** What shapes a part's geometry, as a key: its kind, its sizes (its coordinates are metres), its outline and its UV mode. */
export function partKey(part: CellPart): string {
  const outline = part.kind === 'prism' ? (part.outline ?? []).map((p) => `${p.x},${p.z}`).join(' ') : ''
  return [part.kind, part.sx, part.sy, part.sz, uvModeOf(part), outline].join('|')
}

/** A part's place in its cell: T(x, y, z) × R(pitch, yaw, roll) × S(sx, sy, sz). */
export function partMatrix(part: CellPart, target = new Matrix4()): Matrix4 {
  const turn = new Quaternion().setFromEuler(new Euler(part.pitch * DEG, part.yaw * DEG, part.roll * DEG))
  return target.compose(new Vector3(part.x, part.y, part.z), turn, new Vector3(part.sx, part.sy, part.sz))
}

/**
 * A copy's place on the face, from the face's start and bottom: T(x, y, gap + push) × R(turn about y, tilt about x) ×
 * S(scale·scaleX, scale·scaleY, scale). A part's instance matrix is this times its partMatrix.
 */
export function copyMatrix(copy: Copy, gap: number, target = new Matrix4()): Matrix4 {
  const turn = new Quaternion().setFromEuler(new Euler(copy.tilt * DEG, copy.turn * DEG, 0, 'YXZ'))
  return target.compose(new Vector3(copy.x, copy.y, gap + copy.push), turn, new Vector3(copy.scale * copy.scaleX, copy.scale * copy.scaleY, copy.scale))
}

/** An outline (counter-clockwise, in x and y) extruded from z −0.5 to 0.5: caps and sides, unindexed. */
function extrude(outline: readonly Vector2[]): BufferGeometry {
  const positions: number[] = []
  const corner = (p: Vector2, z: number) => positions.push(p.x, p.y, z)
  for (const triangle of ShapeUtils.triangulateShape([...outline], [])) {
    // Each cap triangle counter-clockwise seen from the front, whichever way the triangulator wound it.
    const [a, b, c] = ShapeUtils.isClockWise(triangle.map((i) => outline[i])) ? [triangle[0], triangle[2], triangle[1]] : triangle
    corner(outline[a], 0.5)
    corner(outline[b], 0.5)
    corner(outline[c], 0.5)
    corner(outline[a], -0.5)
    corner(outline[c], -0.5)
    corner(outline[b], -0.5)
  }
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length]
    corner(p, -0.5)
    corner(q, -0.5)
    corner(q, 0.5)
    corner(p, -0.5)
    corner(q, 0.5)
    corner(p, 0.5)
  })
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  return geometry
}

/**
 * A prism's outline (x along, z up, as its Vec2s hold them) stretched to the unit square, counter-clockwise; null when
 * it encloses nothing.
 */
export function unitOutline(outline: readonly Vec2[]): Vector2[] | null {
  if (outline.length < 3) return null
  const xs = outline.map((p) => p.x)
  const ys = outline.map((p) => p.z)
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  if (!(x1 - x0 > 1e-9 && y1 - y0 > 1e-9)) return null
  const points = outline.map((p) => new Vector2((p.x - x0) / (x1 - x0) - 0.5, (p.z - y0) / (y1 - y0) - 0.5))
  const area = ShapeUtils.area(points)
  if (Math.abs(area) < 1e-9) return null
  return area < 0 ? points.reverse() : points
}

/** The unit solid of a kind, unindexed, positions only (normals and coordinates are added after). */
function unitSolid(part: CellPart): BufferGeometry {
  switch (part.kind) {
    case 'wedge': {
      // A triangular prism standing up: in plan its right angle is at the back left, its slope runs from the back right to the front left.
      const wedge = extrude([new Vector2(-0.5, -0.5), new Vector2(0.5, -0.5), new Vector2(-0.5, 0.5)])
      return wedge.rotateX(Math.PI / 2)
    }
    case 'cylinder':
      return new CylinderGeometry(0.5, 0.5, 1, CYLINDER_SIDES, 1).toNonIndexed()
    case 'prism': {
      const outline = unitOutline(part.outline ?? [])
      return outline ? extrude(outline) : new BoxGeometry(1, 1, 1).toNonIndexed()
    }
    default:
      // box, and the panel's and mesh's thin sheet: their thickness is their size out of the face
      return new BoxGeometry(1, 1, 1).toNonIndexed()
  }
}

/**
 * Coordinates per triangle from its normal's main axis, in metres of the part (its unit corner times its size), or
 * the fixed points of the brick and sheet modes; in grain mode the face's two metre coordinates are swapped where the
 * second runs along the longest side (x when sides tie), so u runs along it. Exported for the cut copies, whose cap
 * faces are set the same way.
 */
export function setUvs(geometry: BufferGeometry, mode: UvMode, size: readonly [number, number, number], only?: (triangle: number) => boolean): void {
  const position = geometry.getAttribute('position')
  const uv = (geometry.getAttribute('uv') as BufferAttribute | undefined) ?? new BufferAttribute(new Float32Array(position.count * 2), 2)
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()]
  const [sx, sy, sz] = size
  // The axis the grain runs along: 0 x, 1 y, 2 z.
  const long = sx >= sy && sx >= sz ? 0 : sy >= sz ? 1 : 2
  for (let t = 0; t < position.count / 3; t++) {
    if (only && !only(t)) continue
    a.fromBufferAttribute(position, 3 * t)
    b.fromBufferAttribute(position, 3 * t + 1).sub(a)
    c.fromBufferAttribute(position, 3 * t + 2).sub(a)
    const normal = b.cross(c)
    const [nx, ny, nz] = [Math.abs(normal.x), Math.abs(normal.y), Math.abs(normal.z)]
    const facing = nz >= nx && nz >= ny
    for (let i = 3 * t; i < 3 * t + 3; i++) {
      if (mode === 'brick') uv.setXY(i, BRICK_UV[0], BRICK_UV[1])
      else if (mode === 'sheet' && !facing) uv.setXY(i, SOLID_UV[0], SOLID_UV[1])
      else {
        const metres = [(position.getX(i) + 0.5) * sx, (position.getY(i) + 0.5) * sy, (position.getZ(i) + 0.5) * sz]
        // The face's axes, u then v: x, y facing out; z, y facing along x; x, z facing up or down.
        const [a, b] = facing ? [0, 1] : nx >= ny ? [2, 1] : [0, 2]
        if (mode === 'grain' && b === long) uv.setXY(i, metres[b], metres[a])
        else uv.setXY(i, metres[a], metres[b])
      }
    }
  }
  geometry.setAttribute('uv', uv)
  uv.needsUpdate = true
}

/** How many part geometries are kept beyond those a mounted mesh holds (the cell editor drags sizes: each is a key). */
export const PART_GEOMETRY_MAX = 64

const cache = new HeldCache<BufferGeometry>(PART_GEOMETRY_MAX, (geometry) => geometry.dispose())

/**
 * The part's unit geometry, the same object for every part shaped alike (see partKey) while it is kept. A mesh drawing
 * it holds it (holdPartGeometry) so it is never disposed under it; past PART_GEOMETRY_MAX the least recently used
 * unheld ones are.
 */
export function partGeometry(part: CellPart): BufferGeometry {
  return cache.get(partKey(part), () => {
    const geometry = unitSolid(part)
    geometry.deleteAttribute('uv')
    // Flat faces everywhere but round a cylinder, which keeps its own smooth normals.
    if (part.kind !== 'cylinder') {
      geometry.deleteAttribute('normal')
      geometry.computeVertexNormals()
    }
    setUvs(geometry, uvModeOf(part), [part.sx, part.sy, part.sz])
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
    return geometry
  })
}

/** Keeps a part geometry from being disposed until the returned release is called: an effect's body and cleanup. */
export const holdPartGeometry = (geometry: BufferGeometry): (() => void) => cache.hold(geometry)

/** How many part geometries are kept, for the tests. */
export const partGeometryCount = () => cache.size
