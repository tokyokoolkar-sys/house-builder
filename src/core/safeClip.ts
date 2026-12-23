// polygon-clipping on whole numbers (v51, SPEC v51 rule 18; first the lower roofs', v49 phase 4). On plain metres it
// throws on corners a hair apart and, now and then, is silently wrong (END-LIST 30); on a 0.1 mm grid it has been neither.
// Every corner given comes back where it was, and a new one where its two sides cross, not where the grid put it.
import type { Pair } from 'polygon-clipping'
import { signedArea } from './geometry'
import type { Vec2 } from './types'

/** the grid, per metre */
export const GRID = 10000
/** how close (m) two new corners are taken for one: so pieces that met along a line still meet exactly */
const SAME = 1e-9

type Ring = readonly Vec2[]
type Side = readonly [Vec2, Vec2]

const sidesOf = (rings: readonly Ring[]): Side[] => rings.flatMap((ring) => ring.map((p, k): Side => [p, ring[(k + 1) % ring.length]]))

/** How far a side lies from p (m), along its whole length. */
function distanceTo(p: Vec2, [a, b]: Side): number {
  const [dx, dz] = [b.x - a.x, b.z - a.z]
  const length = dx * dx + dz * dz
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / length))
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t)
}

/** The sine of the angle two sides cross at. */
function sineOf([a, b]: Side, [c, d]: Side): number {
  const [r, s] = [{ x: b.x - a.x, z: b.z - a.z }, { x: d.x - c.x, z: d.z - c.z }]
  return Math.abs(r.x * s.z - r.z * s.x) / (Math.hypot(r.x, r.z) * Math.hypot(s.x, s.z))
}

/**
 * A new corner, off the grid: where one of `these` sides and one of `those` it stands on cross, so a slanted cut stays
 * on its line (rounded, it leans by up to half a cell, more where the two sides cross at a slant). Null when it is on no
 * one side of each, or they are all but parallel.
 */
function exactly(p: Vec2, these: readonly Side[], those: readonly Side[]): Vec2 | null {
  // The clipper's corner, on sides each off by up to half a cell, is off along them by up to that over the sine of the
  // angle they cross at. Sides closer than about 6 degrees do not say where (a corner never moves more than 2 mm).
  const nearest = (all: readonly Side[], but?: Side) => {
    let [best, gap] = [undefined as Side | undefined, 1.5 / GRID]
    for (const side of all) {
      if (but && !(sineOf(side, but) >= 0.1)) continue
      const d = distanceTo(p, side)
      if (d <= gap) [best, gap] = [side, d]
    }
    return best
  }
  const f = nearest(these)
  const g = f && nearest(those, f)
  if (!f || !g) return null
  const [r, s] = [{ x: f[1].x - f[0].x, z: f[1].z - f[0].z }, { x: g[1].x - g[0].x, z: g[1].z - g[0].z }]
  const t = ((g[0].x - f[0].x) * s.z - (g[0].z - f[0].z) * s.x) / (r.x * s.z - r.z * s.x)
  // A side square to an axis keeps its coordinate bit for bit (a wall's face at x = -0.075 stays at -0.075).
  const q = {
    x: s.x === 0 ? g[0].x : r.x === 0 ? f[0].x : f[0].x + r.x * t,
    z: s.z === 0 ? g[0].z : r.z === 0 ? f[0].z : f[0].z + r.z * t,
  }
  return Math.hypot(q.x - p.x, q.z - p.z) <= 2 / GRID / sineOf(f, g) ? q : null
}

/** m: a side this short, or a corner this little off a straight side, is the clipper's rounding, not the outline */
const HAIR = 1e-6

/**
 * A cut piece (SafeGrid.back) without what the grid left on it: a corner on top of the last, one on the straight line
 * between its neighbours (a triangulation skips it, and a solid would be left open there), a spike out and back no wider
 * than a cell, and a crumb smaller than one of its cells (none at all).
 */
export function cleaned(points: readonly Vec2[]): Vec2[] {
  const ring = [...points]
  for (let k = 0; ring.length >= 3 && k < ring.length; ) {
    const [a, b, c] = [ring[(k + ring.length - 1) % ring.length], ring[k], ring[(k + 1) % ring.length]]
    const [ab, bc] = [Math.hypot(b.x - a.x, b.z - a.z), Math.hypot(c.x - b.x, c.z - b.z)]
    const cross = (b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x)
    const back = (a.x - b.x) * (c.x - b.x) + (a.z - b.z) * (c.z - b.z) > 0
    if (ab <= HAIR || Math.abs(cross) <= (back ? 1 / GRID : HAIR) * Math.max(ab, bc)) {
      ring.splice(k, 1)
      k = Math.max(k - 1, 0)
    } else k++
  }
  return ring.length >= 3 && Math.abs(signedArea(ring)) > 1 / GRID / GRID ? ring : []
}

export interface SafeGrid {
  /** A ring for the clipper, closed. */
  onGrid: (ring: Ring) => Pair[]
  /** A ring of the clipper's as plan points, not closed. */
  back: (ring: readonly Pair[]) => Vec2[]
}

/**
 * The grid for clipping `subjects` with `clips`; every ring handed to the clipper must be among them. A new corner lies
 * where a side of a subject crosses one of a clip, or two clips' sides cross inside a subject; with `clips` left out,
 * where any two sides do (an outline crossing itself, or three sets of rings one after another).
 */
export function safeGrid(subjects: readonly Ring[], clips?: readonly Ring[]): SafeGrid {
  const given = [...subjects, ...(clips ?? [])]
  const all = given.flat()
  // The grid's origin a whole 100 m below everything cut: the clipper compares coordinates relative to their size, and
  // loses its way on crossings a hair off zero (a roof at the plan's origin, turned).
  const [ox, oz] = [Math.floor(Math.min(...all.map((p) => p.x))) - 100, Math.floor(Math.min(...all.map((p) => p.z))) - 100]
  const toGrid = (p: Vec2): Pair => [Math.round((p.x - ox) * GRID), Math.round((p.z - oz) * GRID)]
  const own = new Map<string, Vec2>()
  for (const p of all) {
    const key = toGrid(p).join()
    if (!own.has(key)) own.set(key, p)
  }
  const these = sidesOf(subjects)
  const those = clips ? sidesOf(clips) : these
  // Where a subject's side crosses a clip's; else where two clips' do, inside the subject; else as the grid has it.
  const corner = (p: Vec2): Vec2 => exactly(p, these, those) ?? (clips ? exactly(p, those, those) : null) ?? p
  const made: Vec2[] = []
  const place = (pair: Pair): Vec2 => {
    const mine = own.get(pair.join())
    if (mine) return mine
    const p = corner({ x: ox + pair[0] / GRID, z: oz + pair[1] / GRID })
    const found = made.find((q) => Math.abs(q.x - p.x) <= SAME && Math.abs(q.z - p.z) <= SAME)
    if (!found) made.push(p)
    return found ?? p
  }
  return {
    onGrid: (ring) => [...ring, ring[0]].map(toGrid),
    back: (ring) => ring.slice(0, -1).map(place),
  }
}
