// v45 (SPEC v45 H3): the roofs a neighbour house may wear, each over one volume. Every roof returns its top (the
// highest y it reaches). Roof planes are slabs; the wall closing a pitched roof's end (a gable, a butterfly's or a
// shed's side) is a flat polygon in the wall's paint. All of it is massing.
import { Parts, type Paint, type Volume } from './parts'

const tan = (degrees: number) => Math.tan((degrees * Math.PI) / 180)

/** A flat roof: a slab `thick` over the volume, `over` past it every side, with a parapet `parapet` high (0: none). */
export function roofFlat(parts: Parts, v: Volume, over: number, thick: number, parapet: number, paint: Paint): number {
  parts.box(v.x0 - over, v.y1, v.z0 - over, v.x1 + over, v.y1 + thick, v.z1 + over, paint, 'massing')
  const y = v.y1 + thick
  if (parapet > 0) {
    const t = 0.18
    const [a, b, c, d] = [v.x0 - over, v.x1 + over, v.z0 - over, v.z1 + over]
    parts.box(a, y, c, b, y + parapet, c + t, paint, 'massing')
    parts.box(a, y, d - t, b, y + parapet, d, paint, 'massing')
    parts.box(a, y, c + t, a + t, y + parapet, d - t, paint, 'massing')
    parts.box(b - t, y, c + t, b, y + parapet, d - t, paint, 'massing')
  }
  return y + parapet
}

/**
 * A gable: its ridge along `axis` (x: the slopes fall to the front and back; z: a gable end faces the front), pitched
 * `pitch` degrees, its eaves `over` past the walls, its verges a little less.
 */
export function roofGable(parts: Parts, v: Volume, axis: 'x' | 'z', pitch: number, over: number, thick: number, roof: Paint, wall: Paint): number {
  const t = tan(pitch)
  const y = v.y1
  const verge = Math.min(over, 0.35)
  if (axis === 'x') {
    const zc = (v.z0 + v.z1) / 2
    const rise = ((v.z1 - v.z0) / 2) * t
    parts.poly(wall, [[v.x0, y, v.z0], [v.x0, y, v.z1], [v.x0, y + rise, zc]], 'massing')
    parts.poly(wall, [[v.x1, y, v.z0], [v.x1, y, v.z1], [v.x1, y + rise, zc]], 'massing')
    for (const ze of [v.z0 - over, v.z1 + over]) {
      parts.slab(roof, [[v.x0 - verge, y - over * t, ze], [v.x1 + verge, y - over * t, ze], [v.x1 + verge, y + rise, zc], [v.x0 - verge, y + rise, zc]], thick, 'massing')
    }
    return y + rise + thick
  }
  const xc = (v.x0 + v.x1) / 2
  const rise = ((v.x1 - v.x0) / 2) * t
  parts.poly(wall, [[v.x0, y, v.z0], [v.x1, y, v.z0], [xc, y + rise, v.z0]], 'massing')
  parts.poly(wall, [[v.x0, y, v.z1], [v.x1, y, v.z1], [xc, y + rise, v.z1]], 'massing')
  for (const xe of [v.x0 - over, v.x1 + over]) {
    parts.slab(roof, [[xe, y - over * t, v.z0 - verge], [xe, y - over * t, v.z1 + verge], [xc, y + rise, v.z1 + verge], [xc, y + rise, v.z0 - verge]], thick, 'massing')
  }
  return y + rise + thick
}

/** A butterfly: two planes falling to a valley along x at the middle, their high edges `over` past the front and back. */
export function roofButterfly(parts: Parts, v: Volume, pitch: number, over: number, thick: number, roof: Paint, wall: Paint): number {
  const t = tan(pitch)
  const y = v.y1
  const zc = (v.z0 + v.z1) / 2
  const rise = ((v.z1 - v.z0) / 2) * t
  for (const x of [v.x0, v.x1]) {
    parts.poly(wall, [[x, y, v.z0], [x, y + rise, v.z0], [x, y, zc]], 'massing')
    parts.poly(wall, [[x, y, v.z1], [x, y + rise, v.z1], [x, y, zc]], 'massing')
  }
  // the front and back walls carried up to the high edges
  parts.box(v.x0, y, v.z0, v.x1, y + rise, v.z0 + 0.02, wall, 'massing')
  parts.box(v.x0, y, v.z1 - 0.02, v.x1, y + rise, v.z1, wall, 'massing')
  const verge = Math.min(over, 0.5)
  for (const ze of [v.z0 - over, v.z1 + over]) {
    parts.slab(roof, [[v.x0 - verge, y + rise + over * t, ze], [v.x1 + verge, y + rise + over * t, ze], [v.x1 + verge, y, zc], [v.x0 - verge, y, zc]], thick, 'massing')
  }
  return y + rise + over * t + thick
}

/** A shed: one plane rising to the back (`highBack`) or the front, `over` past the low edge. */
export function roofShed(parts: Parts, v: Volume, highBack: boolean, pitch: number, over: number, thick: number, roof: Paint, wall: Paint): number {
  const t = tan(pitch)
  const y = v.y1
  const rise = (v.z1 - v.z0) * t
  const zh = highBack ? v.z0 : v.z1
  const zl = highBack ? v.z1 : v.z0
  for (const x of [v.x0, v.x1]) parts.poly(wall, [[x, y, zl], [x, y, zh], [x, y + rise, zh]], 'massing')
  // the high wall's strip up to the roof
  parts.box(v.x0, y, highBack ? v.z0 : v.z1 - 0.02, v.x1, y + rise, highBack ? v.z0 + 0.02 : v.z1, wall, 'massing')
  // outward past each wall: -z past the back, +z past the front
  const sign = highBack ? 1 : -1
  const verge = Math.min(over, 0.3)
  parts.slab(
    roof,
    [
      [v.x0 - verge, y + rise + verge * t, zh - sign * verge],
      [v.x1 + verge, y + rise + verge * t, zh - sign * verge],
      [v.x1 + verge, y - over * t, zl + sign * over],
      [v.x0 - verge, y - over * t, zl + sign * over],
    ],
    thick,
    'massing',
  )
  return y + rise + verge * t + thick
}

/** A hip: four planes from eaves `over` past every wall, its ridge along the longer side. */
export function roofHip(parts: Parts, v: Volume, pitch: number, over: number, thick: number, roof: Paint): number {
  const t = tan(pitch)
  const [x0, x1, z0, z1] = [v.x0 - over, v.x1 + over, v.z0 - over, v.z1 + over]
  const ye = v.y1 - over * t
  if (x1 - x0 >= z1 - z0) {
    const h = (z1 - z0) / 2
    const yr = ye + h * t
    const zc = (z0 + z1) / 2
    parts.slab(roof, [[x0, ye, z1], [x1, ye, z1], [x1 - h, yr, zc], [x0 + h, yr, zc]], thick, 'massing')
    parts.slab(roof, [[x0, ye, z0], [x1, ye, z0], [x1 - h, yr, zc], [x0 + h, yr, zc]], thick, 'massing')
    parts.slab(roof, [[x0, ye, z0], [x0, ye, z1], [x0 + h, yr, zc]], thick, 'massing')
    parts.slab(roof, [[x1, ye, z0], [x1, ye, z1], [x1 - h, yr, zc]], thick, 'massing')
    return yr + thick
  }
  const h = (x1 - x0) / 2
  const yr = ye + h * t
  const xc = (x0 + x1) / 2
  parts.slab(roof, [[x1, ye, z0], [x1, ye, z1], [xc, yr, z1 - h], [xc, yr, z0 + h]], thick, 'massing')
  parts.slab(roof, [[x0, ye, z0], [x0, ye, z1], [xc, yr, z1 - h], [xc, yr, z0 + h]], thick, 'massing')
  parts.slab(roof, [[x0, ye, z0], [x1, ye, z0], [xc, yr, z0 + h]], thick, 'massing')
  parts.slab(roof, [[x0, ye, z1], [x1, ye, z1], [xc, yr, z1 - h]], thick, 'massing')
  return yr + thick
}
