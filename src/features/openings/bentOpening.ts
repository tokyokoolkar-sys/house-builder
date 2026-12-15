// A glass opening on a curved wall, bent along the arc. Pure data, like openingModel: the layout is the flat
// opening's own (openingParts), each box swept along the wall instead of laid on its chord, so the two never disagree.
import type { OpeningSpec, Wall } from '../../core/types'
import { alongStations, wallLeftNormalAt, wallPointAt, wallTangentAt } from '../walls'
import { DEFAULT_SITE, openingParts, type OpeningPart, type OpeningSite, type PartMaterial } from './openingModel'
import { profileMesh } from './profileMesh'
import type { GlassUnitData } from '../../scene/gi/glass/unitData'

/** A part as triangles in the world's x/z, y relative to the opening's centre. Normals are smooth along the arc. */
export interface BentPart {
  material: PartMaterial
  positions: number[]
  normals: number[]
  /** metres along the wall, and up */
  uvs: number[]
  indices: number[]
  castShadow: boolean
  /** v35: a glass part's unit (OpeningPart.unit), marked bent: bent glass is never traced (SPEC v35 rule 2) */
  unit?: GlassUnitData
}

type Vec3 = [number, number, number]

/**
 * `part` (laid out in the opening's own frame: x along the wall, z across it) swept along the wall
 * around `offset`, sampled at the wall's own stations so the pieces of wall beside it meet it cleanly.
 */
function sweep(wall: Wall, part: OpeningPart, offset: number): BentPart {
  const { material, size, position, castShadow } = part
  if (part.outline) return sweepOutline(wall, part, offset)
  const out: BentPart = { material, positions: [], normals: [], uvs: [], indices: [], castShadow }
  const [from, to] = [offset + position[0] - size[0] / 2, offset + position[0] + size[0] / 2]
  const [y0, y1] = [position[1] - size[1] / 2, position[1] + size[1] / 2]
  const [z0, z1] = [position[2] - size[2] / 2, position[2] + size[2] / 2]
  const stations = alongStations(wall, from, to)
  const rows = stations.map((s) => {
    const p = wallPointAt(wall, s)
    const n = wallLeftNormalAt(wall, s)
    const t = wallTangentAt(wall, s)
    // Local +z points toward the wall's right face, so it is minus the left normal.
    const at = (z: number, y: number): Vec3 => [p.x - n.x * z, y, p.z - n.z * z]
    return { s, at, toRight: [-n.x, 0, -n.z] as Vec3, toLeft: [n.x, 0, n.z] as Vec3, ahead: [t.x, 0, t.z] as Vec3 }
  })

  // One quad, its triangles wound to face the way its normals point.
  const quad = (corners: [Vec3, Vec3, Vec3, Vec3], normals: [Vec3, Vec3, Vec3, Vec3], coords: [number, number][]) => {
    const base = out.positions.length / 3
    corners.forEach((c, i) => {
      out.positions.push(...c)
      out.normals.push(...normals[i])
      out.uvs.push(...coords[i])
    })
    const [a, b, c] = corners
    const cross: Vec3 = [
      (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
      (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
      (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
    ]
    const facing = cross[0] * (normals[0][0] + normals[2][0]) + cross[1] * (normals[0][1] + normals[2][1]) + cross[2] * (normals[0][2] + normals[2][2])
    out.indices.push(...(facing >= 0 ? [base, base + 1, base + 2, base, base + 2, base + 3] : [base, base + 2, base + 1, base, base + 3, base + 2]))
  }
  const UP: Vec3 = [0, 1, 0]
  const DOWN: Vec3 = [0, -1, 0]

  for (let i = 0; i + 1 < rows.length; i++) {
    const [p, q] = [rows[i], rows[i + 1]]
    // The two faces of the wall, then top and bottom: each quad runs from station p to station q.
    for (const [z, normalOf] of [[z0, 'toLeft'], [z1, 'toRight']] as const) {
      quad(
        [p.at(z, y0), q.at(z, y0), q.at(z, y1), p.at(z, y1)],
        [p[normalOf], q[normalOf], q[normalOf], p[normalOf]],
        [[p.s, y0], [q.s, y0], [q.s, y1], [p.s, y1]],
      )
    }
    for (const [y, normal] of [[y1, UP], [y0, DOWN]] as const) {
      quad(
        [p.at(z0, y), q.at(z0, y), q.at(z1, y), p.at(z1, y)],
        [normal, normal, normal, normal],
        [[p.s, z0], [q.s, z0], [q.s, z1], [p.s, z1]],
      )
    }
  }
  // The two ends, square to the arc there.
  for (const [row, sign] of [[rows[0], -1], [rows[rows.length - 1], 1]] as const) {
    const normal = row.ahead.map((v) => v * sign) as Vec3
    quad(
      [row.at(z0, y0), row.at(z1, y0), row.at(z1, y1), row.at(z0, y1)],
      [normal, normal, normal, normal],
      [[z0, y0], [z1, y0], [z1, y1], [z0, y1]],
    )
  }
  return out
}

/** v16: a part standing on an outline (an arch's head, shaped glass, a leaf under an arch), bent the same way. */
function sweepOutline(wall: Wall, part: OpeningPart, offset: number): BentPart {
  const xs = (part.outline ?? []).map(([x]) => x)
  const stations = alongStations(wall, offset + Math.min(...xs), offset + Math.max(...xs)).map((s) => s - offset)
  return profileMesh(
    part,
    (x, y, z) => {
      const p = wallPointAt(wall, offset + x)
      const n = wallLeftNormalAt(wall, offset + x)
      // Local +z points toward the wall's right face, so it is minus the left normal.
      return [p.x - n.x * z, y, p.z - n.z * z]
    },
    stations,
  )
}

/**
 * The parts of an opening (frame, glass, ledge, bars; v16: a door's leaves and handles too) bent along `wall` around
 * `offset`, in the order openingParts lists them. On a straight wall they are that opening's boxes to the vertex.
 */
export function bentOpeningParts(wall: Wall, spec: OpeningSpec, offset: number, site: OpeningSite = DEFAULT_SITE, flip = false): BentPart[] {
  return openingParts(spec, flip, site).map((part) => {
    const bent = sweep(wall, part, offset)
    return part.unit ? { ...bent, unit: { ...part.unit, bent: true } } : bent
  })
}

/** The whole opening as one bent box, frame depth through the wall: what the ghost shades. */
export function bentVolume(
  wall: Wall,
  { width, height }: Pick<OpeningSpec, 'width' | 'height'>,
  offset: number,
  site: OpeningSite = DEFAULT_SITE,
): BentPart {
  return sweep(wall, { material: 'glass', size: [width, height, site.frameDepth], position: [0, 0, site.frameZ], castShadow: false }, offset)
}
