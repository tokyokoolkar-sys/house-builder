// polygon-clipping on whole numbers (v51, SPEC v51 rule 18; first the lower roofs', v49 phase 4). On plain metres it
// throws on corners a hair apart and, now and then, is silently wrong (END-LIST 30); on a 0.1 mm grid it has been neither.
// Every corner given comes back where it was, and a new one where its two sides cross, not where the grid put it.
import type { Pair } from 'polygon-clipping'
import { signedArea } from './geometry'
import type { Vec2 } from './types'

/** the grid, per metre */
export const GRID = 10000
/**
 * How close (m) a new corner is taken for another, given or new: so pieces that met along a line still meet exactly, and
 * no two corners of theirs are closer than the cutter tells apart (WELD, core/csg.ts).
 */
const SAME = 2e-5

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
function exactly(p: Vec2, these: readonly Side[], those: readonly Side[], cell: number): Vec2 | null {
  // The clipper's corner, on sides each off by up to half a cell, is off along them by up to that over the sine of the
  // angle they cross at. Sides closer than about 6 degrees do not say where (a corner never moves more than 2 mm).
  const nearest = (all: readonly Side[], but?: Side) => {
    let [best, gap] = [undefined as Side | undefined, 1.5 * cell]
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
  return Math.hypot(q.x - p.x, q.z - p.z) <= (2 * cell) / sineOf(f, g) ? q : null
}

/** m: a corner this little off a straight side is the clipper's rounding, not the outline; a triangulation may turn it inside out */
const HAIR = 2e-5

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
    if (ab <= SAME || Math.abs(cross) <= (back ? 1 / GRID : HAIR) * Math.max(ab, bc)) {
      ring.splice(k, 1)
      k = Math.max(k - 1, 0)
    } else k++
  }
  return ring.length >= 3 && Math.abs(signedArea(ring)) > 1 / GRID / GRID ? ring : []
}

/**
 * A cleaned piece in as many as it has where it is wider than a cell: parted at every corner that lies on a side across
 * it. Two cuts a hair apart leave such a neck between them, and no triangulation closes it.
 */
export function parted(ring: readonly Vec2[]): Vec2[][] {
  const count = ring.length
  for (let k = 0; k < count; k++)
    // From the corner round to a side across: at least a triangle either way.
    for (let on = 2; on < count - 2; on++) {
      if (distanceTo(ring[k], [ring[(k + on) % count], ring[(k + on + 1) % count]]) > 1 / GRID) continue
      const from = (start: number, corners: number) => Array.from({ length: corners }, (_, i) => ring[(start + i) % count])
      return [from(k, on + 1), from(k + on + 1, count - on)].map(cleaned).filter((piece) => piece.length).flatMap(parted)
    }
  return ring.length ? [[...ring]] : []
}

export interface SafeGrid {
  /** A ring for the clipper, closed. */
  onGrid: (ring: Ring) => Pair[]
  /** A ring of the clipper's as plan points, not closed. */
  back: (ring: readonly Pair[]) => Vec2[]
}

/** Corners looked up by where they are: the first put in no further than SAME off, across and along. */
function cornersByPlace() {
  const cells = new Map<string, Vec2[]>()
  const cell = (n: number) => Math.floor(n / SAME)
  return {
    near: (p: Vec2): Vec2 | undefined => {
      const [i, k] = [cell(p.x), cell(p.z)]
      for (let di = -1; di <= 1; di++)
        for (let dk = -1; dk <= 1; dk++) {
          const found = cells.get(`${i + di},${k + dk}`)?.find((q) => Math.abs(q.x - p.x) <= SAME && Math.abs(q.z - p.z) <= SAME)
          if (found) return found
        }
    },
    put: (p: Vec2) => {
      const key = `${cell(p.x)},${cell(p.z)}`
      cells.set(key, [...(cells.get(key) ?? []), p])
    },
  }
}

/**
 * The grid for clipping `subjects` with `clips`; every ring handed to the clipper must be among them. A new corner lies
 * where a side of a subject crosses one of a clip, or two clips' sides cross inside a subject; with `clips` left out,
 * where any two sides do (an outline crossing itself, or three sets of rings one after another). `per` and `shift`: its
 * cells per metre, and how far of one it lies off whole ones (clipped).
 */
export function safeGrid(subjects: readonly Ring[], clips?: readonly Ring[], per = GRID, shift = 0): SafeGrid {
  const given = [...subjects, ...(clips ?? [])]
  const all = given.flat()
  // The grid's origin a whole 100 m below everything cut: the clipper compares coordinates relative to their size, and
  // loses its way on crossings a hair off zero (a roof at the plan's origin, turned).
  const [ox, oz] = [Math.floor(Math.min(...all.map((p) => p.x))) - 100 + shift / per, Math.floor(Math.min(...all.map((p) => p.z))) - 100 + shift / per]
  const toGrid = (p: Vec2): Pair => [Math.round((p.x - ox) * per), Math.round((p.z - oz) * per)]
  const own = new Map<string, Vec2>()
  const placed = cornersByPlace()
  for (const p of all) {
    const key = toGrid(p).join()
    if (own.has(key)) continue
    own.set(key, p)
    placed.put(p)
  }
  const these = sidesOf(subjects)
  const those = clips ? sidesOf(clips) : these
  // Where a subject's side crosses a clip's; else where two clips' do, inside the subject; else as the grid has it.
  const corner = (p: Vec2): Vec2 => exactly(p, these, those, 1 / per) ?? (clips ? exactly(p, those, those, 1 / per) : null) ?? p
  const place = (pair: Pair): Vec2 => {
    const mine = own.get(pair.join())
    if (mine) return mine
    // A side running through a given corner crosses there a hair off the grid's own: it is that corner.
    const p = corner({ x: ox + pair[0] / per, z: oz + pair[1] / per })
    const found = placed.near(p)
    if (!found) placed.put(p)
    return found ?? p
  }
  return {
    onGrid: (ring) => [...ring, ring[0]].map(toGrid),
    back: (ring) => ring.slice(0, -1).map(place),
  }
}

/** The grids `clipped` tries, cells per metre and how far off whole ones: rounded another way, the clipper finds its way again. */
const TRIES: readonly (readonly [number, number])[] = [[GRID, 0], [GRID, 0.37], [GRID / 2, 0.21], [GRID / 5, 0.43]]

/**
 * `cut` done on the safe grid for `subjects` and `clips` (safeGrid). Now and then the clipper still gives up on it (a
 * throw): then on the same grid shifted, then on coarser ones, up to half a millimetre; its last throw when all fail.
 */
export function clipped<T>(subjects: readonly Ring[], clips: readonly Ring[] | undefined, cut: (grid: SafeGrid) => T): T {
  let gaveUp: unknown
  for (const [per, shift] of TRIES) {
    try {
      return cut(safeGrid(subjects, clips, per, shift))
    } catch (error) {
      gaveUp = error
    }
  }
  throw gaveUp
}
