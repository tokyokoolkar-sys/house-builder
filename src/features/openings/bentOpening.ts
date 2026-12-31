// A glass opening on a curved wall, bent along the arc. Pure data, like openingModel: the layout is the flat
// opening's own (openingParts), each box swept along the wall instead of laid on its chord, so the two never disagree.
import type { OpeningSpec, Wall } from '../../core/types'
import type { CornerCut } from './corner'
import { DEFAULT_SITE, type OpeningPart, type OpeningSite, type PartMaterial, type Slides } from './openingModel'
import { drawnParts } from './slidingDoor'
import { layGrain, profileMesh } from './profileMesh'
import { wallLine, type Line } from './runLine'
import type { GlassUnitData } from '../../scene/gi/glass/unitData'

/** A part as triangles in the world's x/z, y relative to the opening's centre. Normals are smooth along the arc. */
export interface BentPart {
  material: PartMaterial
  positions: number[]
  normals: number[]
  /** metres along the wall and up, or up and along where the grain runs up (layGrain) */
  uvs: number[]
  indices: number[]
  castShadow: boolean
  /** v35: a glass part's unit (OpeningPart.unit), marked bent: bent glass is never traced (SPEC v35 rule 2) */
  unit?: GlassUnitData
}

type Vec3 = [number, number, number]

/** A wall, or (v44) the line of the run an opening is drawn along. */
const lineOf = (along: Wall | Line): Line => ('a' in along ? wallLine(along) : along)

/**
 * `part` (laid out in the opening's own frame: x along the wall, z across it) swept along the line
 * around `offset`, sampled at the walls' own stations so the pieces of wall beside it meet it cleanly.
 * v44 (SPEC v44 D3): a part cut on a slant for a corner window's mitre has each end's row moved along the line, for
 * each point across, as its slant says; the stations it moves past are left out.
 */
function sweep(line: Line, part: OpeningPart, offset: number): BentPart {
  const { material, size, position, castShadow } = part
  if (part.mesh) return sweepMesh(line, part, offset)
  if (part.outline) return sweepOutline(line, part, offset)
  const out: BentPart = { material, positions: [], normals: [], uvs: [], indices: [], castShadow }
  const [from, to] = [offset + position[0] - size[0] / 2, offset + position[0] + size[0] / 2]
  const [y0, y1] = [position[1] - size[1] / 2, position[1] + size[1] / 2]
  const [z0, z1] = [position[2] - size[2] / 2, position[2] + size[2] / 2]
  const [slantStart, slantEnd] = part.slant ?? [0, 0]
  // How far either end's row may move along the line across the part's depth.
  const [reachStart, reachEnd] = [Math.abs(slantStart), Math.abs(slantEnd)].map((k) => (k * size[2]) / 2)
  const all = line.stations(from, to)
  const stations = all.filter((s, i) => i === 0 || i === all.length - 1 || (s > from + reachStart && s < to - reachEnd))
  const rows = stations.map((s, i) => {
    // The end rows move with z, from the part's middle, by their slant (none on a square end).
    const slant = i === 0 ? slantStart : i === stations.length - 1 ? slantEnd : 0
    const frame = (station: number) => ({ p: line.pointAt(station), n: line.leftNormalAt(station) })
    const still = frame(s)
    const t = line.tangentAt(s)
    // Local +z points toward the wall's right face, so it is minus the left normal.
    const at = (z: number, y: number): Vec3 => {
      const { p, n } = slant ? frame(s + slant * (z - position[2])) : still
      return [p.x - n.x * z, y, p.z - n.z * z]
    }
    const n = still.n
    return { s, at, slant, toRight: [-n.x, 0, -n.z] as Vec3, toLeft: [n.x, 0, n.z] as Vec3, ahead: [t.x, 0, t.z] as Vec3 }
  })

  // As on a straight wall's box, the grain runs along the longer side of each face, and up a leaf; glass keeps its pattern upright.
  const [layFace, layEnd] = [size[0], size[2]].map((wide) => layGrain(material === 'leaf' || (material !== 'glass' && size[1] > wide)))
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
        ([[p.s, y0], [q.s, y0], [q.s, y1], [p.s, y1]] as [number, number][]).map(layFace),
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
  // The two ends, square to the arc there; v44: a slanted end faces square to its mitre.
  for (const [row, sign] of [[rows[0], -1], [rows[rows.length - 1], 1]] as const) {
    const facing = row.ahead.map((v, i) => v - row.slant * row.toRight[i])
    const size = Math.hypot(...facing)
    const normal = (row.slant ? facing.map((v) => (v * sign) / size + 0) : row.ahead.map((v) => v * sign)) as Vec3
    quad(
      [row.at(z0, y0), row.at(z1, y0), row.at(z1, y1), row.at(z0, y1)],
      [normal, normal, normal, normal],
      ([[z0, y0], [z1, y0], [z1, y1], [z0, y1]] as [number, number][]).map(layEnd),
    )
  }
  return out
}

/**
 * v57: a part that is triangles (a handle), each vertex carried to the wall the same way as the boxes': its place along the line,
 * then its distance across; its normal turned with the wall at that place.
 */
function sweepMesh(line: Line, part: OpeningPart, offset: number): BentPart {
  const { positions, normals, uvs, indices } = part.mesh!
  const [px, py, pz] = part.position
  const out: BentPart = { material: part.material, positions: [], normals: [], uvs: [...uvs], indices: [...indices], castShadow: part.castShadow }
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = [px + positions[i], py + positions[i + 1], pz + positions[i + 2]]
    const p = line.pointAt(offset + x)
    const n = line.leftNormalAt(offset + x)
    const t = line.tangentAt(offset + x)
    // Local +z points toward the wall's right face, so it is minus the left normal.
    out.positions.push(p.x - n.x * z, y, p.z - n.z * z)
    const [nx, ny, nz] = [normals[i], normals[i + 1], normals[i + 2]]
    out.normals.push(t.x * nx - n.x * nz, ny, t.z * nx - n.z * nz)
  }
  return out
}

/** v16: a part standing on an outline (an arch's head, shaped glass, a leaf under an arch), bent the same way. */
function sweepOutline(line: Line, part: OpeningPart, offset: number): BentPart {
  const xs = (part.outline ?? []).map(([x]) => x)
  const stations = line.stations(offset + Math.min(...xs), offset + Math.max(...xs)).map((s) => s - offset)
  return profileMesh(
    part,
    (x, y, z) => {
      const p = line.pointAt(offset + x)
      const n = line.leftNormalAt(offset + x)
      // Local +z points toward the wall's right face, so it is minus the left normal.
      return [p.x - n.x * z, y, p.z - n.z * z]
    },
    stations,
  )
}

/**
 * The parts of an opening (frame, glass, ledge, bars; v16: a door's leaves and handles too) bent along `wall` around
 * `offset`, in the order openingParts lists them. On a straight wall they are that opening's boxes to the vertex.
 * v44: along a run's line too; and with its corner windows' mitres (SPEC v44 D3), each cut given in the line's frame.
 */
export function bentOpeningParts(
  along: Wall | Line,
  spec: OpeningSpec,
  offset: number,
  site: OpeningSite = DEFAULT_SITE,
  flip = false,
  corners: readonly CornerCut[] = [],
  slides: Slides = false,
): BentPart[] {
  const line = lineOf(along)
  // v57: a sliding door's panels and a glass door's leaves follow the wall too (SPEC v57 rules 44 and 55).
  return drawnParts(spec, flip, slides, site, corners).map((part) => {
    const bent = sweep(line, part, offset)
    return part.unit ? { ...bent, unit: { ...part.unit, bent: true } } : bent
  })
}

/** v57: parts as they are laid out on a straight wall, bent along the line: a ghost's. */
export const bentParts = (line: Line, parts: readonly OpeningPart[], offset: number): BentPart[] => parts.map((part) => sweep(line, part, offset))
