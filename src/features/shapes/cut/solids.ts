// The targets as the closed solids a cut needs, where what they draw is not one (SPEC v10 Q17, Q22): a floor
// is a sheet and a platform has no underside, and a curved or mitred wall is many prisms with their seams left
// out. Pure, and tested.
import { BufferAttribute, BufferGeometry } from 'three'
import type { Vec2 } from '../../../core/types'
import { uprightFaceUVs, type UprightPlace } from '../../finishes/uv'
import { platformSides } from '../../floors/platformGeometry'
import { floorTriangles } from '../../floors/triangulate'
import type { Corner, Prism } from '../../walls/footprint'

/** Points closer than this are one, and a corner bent by less than this (twice the triangle's area, m²) is no corner. */
const HAIR = 1e-6

/**
 * The outline without repeated points or points on a straight run. Earcut leaves such a point out of its
 * triangles while the sides keep it, which would leave the solid open there; room outlines have one at
 * every junction along a wall.
 */
export function cleanOutline(nodes: readonly Vec2[]): Vec2[] {
  const points = [...nodes]
  // Taking one point out can put its neighbours on a straight run, so go round until nothing changes.
  for (let dropped = true; dropped; ) {
    dropped = false
    for (let i = 0; points.length > 3 && i < points.length; i++) {
      const [before, point, after] = [points[(i + points.length - 1) % points.length], points[i], points[(i + 1) % points.length]]
      const twice = (point.x - before.x) * (after.z - before.z) - (point.z - before.z) * (after.x - before.x)
      if (Math.hypot(point.x - before.x, point.z - before.z) >= HAIR && Math.abs(twice) >= HAIR) continue
      points.splice(i--, 1)
      dropped = true
    }
  }
  return points
}

/**
 * An outline standing from y = 0 to `top`, closed: the top in group 0 with a floor's coordinates (x, z in
 * metres), the sides in `sidesGroup` with an upright face's (as a platform's sides, at `place`), the underside in
 * `bottomGroup`.
 */
export function outlineSolid(nodes: readonly Vec2[], top: number, sidesGroup: number, bottomGroup: number, place: UprightPlace = {}): BufferGeometry {
  const outline = cleanOutline(nodes)
  const positions: number[] = []
  const uvs: number[] = []
  const counts: number[] = []
  const cap = (y: number, up: boolean) => {
    const { positions: at, uvs: uv, indices } = floorTriangles(outline, y)
    for (let i = 0; i < indices.length; i += 3) {
      // floorTriangles' faces point up; the underside's are turned over.
      for (const corner of up ? [indices[i], indices[i + 1], indices[i + 2]] : [indices[i], indices[i + 2], indices[i + 1]]) {
        positions.push(at[corner * 3], at[corner * 3 + 1], at[corner * 3 + 2])
        uvs.push(uv[corner * 2], uv[corner * 2 + 1])
      }
    }
    counts.push(indices.length)
  }
  cap(top, true)
  const sides = platformSides(outline, top)
  for (const corner of sides.indices) {
    positions.push(sides.positions[corner * 3], sides.positions[corner * 3 + 1], sides.positions[corner * 3 + 2])
    uvs.push(0, 0)
  }
  counts.push(sides.indices.length)
  cap(0, false)

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2))
  geometry.addGroup(0, counts[0], 0)
  geometry.addGroup(counts[0], counts[1], sidesGroup)
  geometry.addGroup(counts[0] + counts[1], counts[2], bottomGroup)
  return uprightFaceUVs(geometry, sidesGroup, place)
}

/**
 * A wall prism closed on its own: its seams (left out where it meets the next prism) drawn too, as chalk, and
 * corners a hair apart made one. A cut that opens a seam shows it; anywhere else it is inside the wall.
 */
export function closedPrism(prism: Prism): Prism {
  const corners: Corner[] = []
  for (const corner of prism.corners) {
    const last = corners.at(-1)
    // A corner on top of the one before: the edge on from here is the one that counts.
    if (last && Math.hypot(corner.x - last.x, corner.z - last.z) < HAIR) last.face = corner.face ?? 'chalk'
    else corners.push({ ...corner, face: corner.face ?? 'chalk' })
  }
  const [first, last] = [corners[0], corners.at(-1)]
  if (corners.length > 1 && Math.hypot(first.x - last!.x, first.z - last!.z) < HAIR) corners.pop()
  return { ...prism, corners }
}

/**
 * Unindexed geometries joined in one, in order, each keeping its material groups (a geometry with none is all
 * group 0). Only the attributes every one of them has are kept.
 */
export function joinGeometries(parts: readonly BufferGeometry[]): BufferGeometry {
  const flat = parts.map((part) => (part.getIndex() ? part.toNonIndexed() : part))
  const names = Object.keys(flat[0]?.attributes ?? {}).filter((name) => flat.every((part) => part.getAttribute(name)))
  const joined = new BufferGeometry()
  for (const name of names) {
    const itemSize = flat[0].getAttribute(name).itemSize
    const values = new Float32Array(flat.reduce((sum, part) => sum + part.getAttribute(name).count * itemSize, 0))
    let at = 0
    for (const part of flat) {
      const { array } = part.getAttribute(name) as BufferAttribute
      values.set(array as Float32Array, at)
      at += array.length
    }
    joined.setAttribute(name, new BufferAttribute(values, itemSize))
  }
  let start = 0
  flat.forEach((part, i) => {
    const count = part.getAttribute('position').count
    const groups = part.groups.length ? part.groups : [{ start: 0, count, materialIndex: 0 }]
    for (const group of groups) joined.addGroup(start + group.start, group.count, group.materialIndex ?? 0)
    start += count
    // An unindexed copy made here is no one else's.
    if (part !== parts[i]) part.dispose()
  })
  // v43 (SPEC v43 J2): where the runs its parts were laid by start again, for the fit check.
  const breaks = parts.flatMap((part) => part.userData.runBreaks ?? [])
  if (breaks.length) joined.userData.runBreaks = breaks
  return joined
}

/** A copy of an unindexed geometry without the faces of one material group. */
export function withoutGroup(geometry: BufferGeometry, hidden: number): BufferGeometry {
  const kept = geometry.groups.filter(({ materialIndex }) => materialIndex !== hidden)
  const total = kept.reduce((sum, { count }) => sum + count, 0)
  const copy = new BufferGeometry()
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    const { itemSize, array } = attribute as BufferAttribute
    const values = new Float32Array(total * itemSize)
    let at = 0
    for (const { start, count } of kept) {
      values.set(array.subarray(start * itemSize, (start + count) * itemSize), at)
      at += count * itemSize
    }
    copy.setAttribute(name, new BufferAttribute(values, itemSize))
  }
  let start = 0
  for (const { count, materialIndex } of kept) {
    copy.addGroup(start, count, materialIndex)
    start += count
  }
  return copy
}
