// v56 (SPEC v56 rule 6): a wall's pieces with what stands inside a neighbour's opening through more than one storey left out.
import { SLAB_THICKNESS } from '../../core/constants'
import { signedArea } from '../../core/geometry'
import { bottomOf, levelBase } from '../../core/levels'
import type { HouseDoc, Id, Vec2, Wall } from '../../core/types'
import { throughWindows } from '../openings/throughWindows'
import { clip, wallPrisms, type Corner, type FaceKind, type Prism } from './footprint'
import type { Band, HalfPlane } from './joins'

/** A stretch of another wall left clear, in this wall's heights (metres from its bottom). */
export interface Clear {
  /** its body on the plan, four corners round, the two on the other wall's left face first */
  body: readonly Vec2[]
  low: number
  high: number
}

const SLIVER = 1e-7
const EPS = 1e-6

/** The four sides of a body, each the half plane past it, with what the cut there is: along the other wall's face this wall's end, across it a jamb. */
function sidesOf(body: readonly Vec2[]): { past: HalfPlane; within: HalfPlane; from: Vec2; to: Vec2; face: FaceKind }[] {
  const turn = Math.sign(signedArea(body))
  return body.map((from, i) => {
    const to = body[(i + 1) % body.length]
    const length = Math.hypot(to.x - from.x, to.z - from.z) || 1
    const [nx, nz] = [(turn * (to.z - from.z)) / length, (-turn * (to.x - from.x)) / length]
    const min = nx * from.x + nz * from.z
    return { past: { nx, nz, min }, within: { nx: -nx, nz: -nz, min: -min }, from, to, face: i % 2 === 0 ? 'end' : 'chalk' }
  })
}

const solid = (ring: readonly Corner[]) => ring.length >= 3 && Math.abs(signedArea(ring)) > SLIVER

/**
 * A convex ring less the body, as convex rings: past its first side, then of what is left past the next, and so on. Where
 * two of these meet the cut is a seam, which is not drawn; only the stretch of it along the body itself is a face.
 */
function less(ring: Corner[], body: readonly Vec2[]): Corner[][] {
  const parts: Corner[][] = []
  let rest = ring
  for (const { past, within, from, to, face } of sidesOf(body)) {
    if (!solid(rest)) break
    const part = clip(rest, past, face)
    if (solid(part)) parts.push(faced(part, past, from, to, face))
    rest = clip(rest, within, null)
  }
  return parts
}

/** The part's cut along one side of the body: `face` where the body is (from `p` to `q`), a seam on either side of it. */
function faced(part: Corner[], { nx, nz, min }: HalfPlane, p: Vec2, q: Vec2, face: FaceKind): Corner[] {
  const on = (c: Vec2) => Math.abs(nx * c.x + nz * c.z - min) <= EPS
  const length = Math.hypot(q.x - p.x, q.z - p.z)
  const u = { x: (q.x - p.x) / length, z: (q.z - p.z) / length }
  const along = (c: Vec2) => (c.x - p.x) * u.x + (c.z - p.z) * u.z
  return part.flatMap((a, i): Corner[] => {
    const b = part[(i + 1) % part.length]
    if (!on(a) || !on(b)) return [a]
    const [s, t] = [along(a), along(b)]
    const at = (d: number): Corner => {
      const f = (d - s) / (t - s)
      return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, face, ...(a.s !== undefined && b.s !== undefined ? { s: a.s + (b.s - a.s) * f } : {}) }
    }
    const cuts = [0, length].filter((d) => d > Math.min(s, t) + EPS && d < Math.max(s, t) - EPS).sort((d, e) => (t > s ? d - e : e - d))
    const points = [a, ...cuts.map(at)]
    const ends = [s, ...cuts, t]
    return points.map((point, k) => {
      const middle = (ends[k] + ends[k + 1]) / 2
      return { ...point, face: middle > 0 && middle < length ? face : null }
    })
  })
}

/** Whether a piece stands in a cleared stretch. */
const meets = (prism: Prism, { body, low, high }: Clear): boolean =>
  Math.min(prism.top, high) - Math.max(prism.bottom, low) > EPS && solid(sidesOf(body).reduce((ring, { within }) => clip(ring, within, null), prism.corners))

/** The pieces with these stretches left out of them; the same array when none stands in one. */
export function clearPrisms(prisms: Prism[], clear: readonly Clear[]): Prism[] {
  return clear.reduce((all, one) => {
    if (!all.some((prism) => meets(prism, one))) return all
    return all.flatMap((prism) => {
      if (!meets(prism, one)) return [prism]
      const { corners, bottom, top, topFace, bottomFace } = prism
      const [low, high] = [Math.max(bottom, one.low), Math.min(top, one.high)]
      // A sloping top or a curved bottom, held to each stretch of height.
      const held = (from: number, to: number) =>
        corners.map((c) => ({
          ...c,
          ...(c.top === undefined ? {} : { top: Math.min(to, Math.max(from, c.top)) }),
          ...(c.bottom === undefined ? {} : { bottom: Math.min(to, Math.max(from, c.bottom)) }),
        }))
      const pieces: Prism[] = []
      if (low - bottom > EPS) pieces.push({ corners: held(bottom, low), bottom, top: low, ...(bottomFace ? { bottomFace } : {}) })
      const above = top - high > EPS
      for (const part of less(held(low, high), one.body))
        pieces.push({ corners: part, bottom: low, top: high, ...(topFace && !above ? { topFace } : {}), ...(bottomFace && low - bottom <= EPS ? { bottomFace } : {}) })
      if (above) pieces.push({ corners: held(high, top), bottom: high, top, ...(topFace ? { topFace } : {}) })
      return pieces
    })
  }, prisms)
}

/** The stretches other walls' openings through more than one storey leave clear, in this wall's heights. */
export function clearOf(doc: HouseDoc, wall: Wall): Clear[] {
  const bottom = levelBase(doc, wall.levelId) + bottomOf(wall)
  return throughWindows(doc).flatMap(({ walls, low, high, body }) => (walls.has(wall.id) ? [] : body.map((ring) => ({ body: ring, low: low - bottom, high: high - bottom }))))
}

/** Per wall, the stretches it would stand in, as its bands cut it; a wall that stands in none is not in it, and is drawn as it was. */
export function clearances(doc: HouseDoc, bands: ReadonlyMap<Id, readonly Band[]>): Map<Id, Clear[]> {
  const found = new Map<Id, Clear[]>()
  if (!throughWindows(doc).length) return found
  for (const wall of Object.values(doc.walls)) {
    const clear = clearOf(doc, wall)
    if (!clear.length) continue
    const own = bands.get(wall.id) ?? []
    // The strip under an upper wall is its lowest band carried down.
    const pieces = own.flatMap((band, i) => wallPrisms(wall, [], band.top, band.ends, i === 0 ? band.bottom - SLAB_THICKNESS : band.bottom))
    const met = clear.filter((one) => pieces.some((prism) => meets(prism, one)))
    if (met.length) found.set(wall.id, met)
  }
  return found
}
